import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Volume2, VolumeX, RotateCcw } from 'lucide-react';

// Web Audio API Sound Synthesizer (Zero external dependencies)
class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }
  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }
  shoot() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(110, this.ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.12);
    } catch (e) {}
  }
  hit() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(40, this.ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.35, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.18);
    } catch (e) {}
  }
  explode() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const bufferSize = this.ctx.sampleRate * 0.35;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(500, this.ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(60, this.ctx.currentTime + 0.35);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.45, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.35);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start();
    } catch (e) {}
  }
  powerup() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(350, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.25, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.18);
    } catch (e) {}
  }
}

const sfx = new SoundFX();

export default function TankArenaGame({ players, socket, onBackToLobby, onGameWin }) {
  const canvasRef = useRef(null);
  const [soundOn, setSoundOn] = useState(true);
  const [matchWinner, setMatchWinner] = useState(null);
  const [round, setRound] = useState(1);
  const [leaderboard, setLeaderboard] = useState({});
  const roundEndTimeoutRef = useRef(null);

  // Game Engine State Refs
  const engineRef = useRef({
    tanks: {},
    bullets: [],
    particles: [],
    powerups: [],
    treads: [],
    obstacles: [
      { x: 180, y: 140, w: 90, h: 90 },
      { x: 730, y: 140, w: 90, h: 90 },
      { x: 180, y: 370, w: 90, h: 90 },
      { x: 730, y: 370, w: 90, h: 90 },
      { x: 450, y: 240, w: 100, h: 120 }, // Center bunker
    ],
    width: 1000,
    height: 600,
    roundActive: true,
    lastFrameTime: performance.now(),
  });

  const inputsRef = useRef({});
  const playersRef = useRef(players);
  playersRef.current = players;

  // Initialize & Preserve Leaderboard across rounds
  useEffect(() => {
    setLeaderboard((prev) => {
      const updated = { ...prev };
      players.forEach((p) => {
        if (!updated[p.id]) updated[p.id] = { kills: 0, wins: 0 };
      });
      return updated;
    });
  }, [players]);

  // Handle incoming controller inputs
  useEffect(() => {
    const handleInput = (data) => {
      const { playerId, type } = data;
      if (!inputsRef.current[playerId]) {
        inputsRef.current[playerId] = { x: 0, y: 0, shoot: false, boost: false };
      }

      if (type === 'JOYSTICK') {
        inputsRef.current[playerId].x = data.x;
        inputsRef.current[playerId].y = data.y;
      } else if (type === 'BTN_DOWN') {
        if (data.btn === 'A') {
          inputsRef.current[playerId].shoot = true;
        } else if (data.btn === 'B') {
          inputsRef.current[playerId].boost = true;
        }
      } else if (type === 'BTN_UP') {
        if (data.btn === 'B') {
          inputsRef.current[playerId].boost = false;
        }
      }
    };

    socket.on('controller:input', handleInput);
    return () => socket.off('controller:input', handleInput);
  }, [socket]);

  // Dynamic Player Entity Sync (DOES NOT RESET ENGINE WHEN PLAYERS JOIN/DISCONNECT)
  useEffect(() => {
    const engine = engineRef.current;
    const spawnPoints = [
      { x: 110, y: 110, angle: Math.PI / 4 },
      { x: 890, y: 490, angle: -Math.PI * 0.75 },
      { x: 890, y: 110, angle: Math.PI * 0.75 },
      { x: 110, y: 490, angle: -Math.PI / 4 },
    ];

    // Prune tanks for players permanently removed / kicked from room
    const activePlayerIds = new Set(players.map((p) => p.id));
    Object.keys(engine.tanks).forEach((id) => {
      if (!activePlayerIds.has(id)) {
        delete engine.tanks[id];
        delete inputsRef.current[id];
      }
    });

    players.forEach((p, idx) => {
      if (!engine.tanks[p.id]) {
        // Add new tank entity dynamically
        const sp = spawnPoints[idx % spawnPoints.length];
        engine.tanks[p.id] = {
          id: p.id,
          name: p.name,
          color: p.color,
          avatar: p.avatar,
          playerIndex: p.playerIndex,
          x: sp.x,
          y: sp.y,
          radius: 22,
          angle: sp.angle,
          turretAngle: sp.angle,
          speed: 3.5,
          hp: 100,
          maxHp: 100,
          alive: true,
          connected: p.connected !== false,
          lastShootTime: 0,
          shieldUntil: 0,
          speedBoostUntil: 0,
          tripleShotUntil: 0,
        };
      } else {
        // Update connection & info without resetting position
        engine.tanks[p.id].name = p.name;
        engine.tanks[p.id].color = p.color;
        const wasConnected = engine.tanks[p.id].connected;
        engine.tanks[p.id].connected = p.connected !== false;

        // Immediately zero out held controls if player dropped connection
        if (wasConnected && p.connected === false && inputsRef.current[p.id]) {
          inputsRef.current[p.id] = { x: 0, y: 0, shoot: false, boost: false };
        }
      }
    });
  }, [players]);

  // Round Setup Routine
  const setupRound = (roundNum) => {
    const engine = engineRef.current;
    const spawnPoints = [
      { x: 110, y: 110, angle: Math.PI / 4 },
      { x: 890, y: 490, angle: -Math.PI * 0.75 },
      { x: 890, y: 110, angle: Math.PI * 0.75 },
      { x: 110, y: 490, angle: -Math.PI / 4 },
    ];

    playersRef.current.forEach((p, idx) => {
      const sp = spawnPoints[idx % spawnPoints.length];
      engine.tanks[p.id] = {
        id: p.id,
        name: p.name,
        color: p.color,
        avatar: p.avatar,
        playerIndex: p.playerIndex,
        x: sp.x,
        y: sp.y,
        radius: 22,
        angle: sp.angle,
        turretAngle: sp.angle,
        speed: 3.5,
        hp: 100,
        maxHp: 100,
        alive: true,
        connected: p.connected !== false,
        lastShootTime: 0,
        shieldUntil: 0,
        speedBoostUntil: 0,
        tripleShotUntil: 0,
      };
    });

    engine.bullets = [];
    engine.particles = [];
    engine.powerups = [];
    engine.treads = [];
    engine.roundActive = true;
    inputsRef.current = {};
    setMatchWinner(null);
  };

  // Main 60 FPS Engine Lifecycle with Delta Time
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const WIDTH = 1000;
    const HEIGHT = 600;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;

    setupRound(round);

    // Powerup Spawner Timer
    const powerupInterval = setInterval(() => {
      const engine = engineRef.current;
      if (engine.powerups.length < 3 && engine.roundActive) {
        const types = ['shield', 'speed', 'triple', 'health'];
        const type = types[Math.floor(Math.random() * types.length)];
        
        // Spawn avoiding obstacles
        let px = 150 + Math.random() * (WIDTH - 300);
        let py = 150 + Math.random() * (HEIGHT - 300);
        const inObstacle = engine.obstacles.some(
          (obs) => px > obs.x - 20 && px < obs.x + obs.w + 20 && py > obs.y - 20 && py < obs.y + obs.h + 20
        );

        if (!inObstacle) {
          engine.powerups.push({
            id: Math.random(),
            x: px,
            y: py,
            type,
            radius: 18,
            pulse: 0,
          });
        }
      }
    }, 11000);

    let animationFrameId;
    engineRef.current.lastFrameTime = performance.now();

    const render = (nowPerf) => {
      const now = Date.now();
      const engine = engineRef.current;
      const dt = Math.min(2.5, (nowPerf - engine.lastFrameTime) / 16.67);
      engine.lastFrameTime = nowPerf;

      // 1. CLEAR & ARENA BACKGROUND
      ctx.fillStyle = '#080a14';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Arena Grid
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.05)';
      ctx.lineWidth = 1;
      for (let x = 0; x < WIDTH; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, HEIGHT);
        ctx.stroke();
      }
      for (let y = 0; y < HEIGHT; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WIDTH, y);
        ctx.stroke();
      }

      // Outer Border
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, WIDTH - 4, HEIGHT - 4);

      // 2. TREAD MARKS
      engine.treads.forEach((t) => {
        ctx.fillStyle = `rgba(255, 255, 255, ${t.alpha})`;
        ctx.fillRect(t.x - 2, t.y - 2, 4, 4);
        t.alpha -= 0.002 * dt;
      });
      engine.treads = engine.treads.filter((t) => t.alpha > 0);

      // 3. OBSTACLES (Bunkers)
      engine.obstacles.forEach((obs) => {
        ctx.fillStyle = 'rgba(16, 22, 42, 0.9)';
        ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);

        ctx.strokeStyle = 'rgba(0, 240, 255, 0.15)';
        ctx.beginPath();
        ctx.moveTo(obs.x, obs.y);
        ctx.lineTo(obs.x + obs.w, obs.y + obs.h);
        ctx.moveTo(obs.x + obs.w, obs.y);
        ctx.lineTo(obs.x, obs.y + obs.h);
        ctx.stroke();
      });

      // 4. POWERUPS
      engine.powerups.forEach((pw) => {
        pw.pulse += 0.05 * dt;
        const pulseScale = 1 + Math.sin(pw.pulse) * 0.15;
        ctx.save();
        ctx.translate(pw.x, pw.y);

        const colors = { shield: '#00F0FF', speed: '#FFE600', triple: '#FF007F', health: '#00FF88' };
        const color = colors[pw.type] || '#fff';

        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.shadowColor = color;
        ctx.shadowBlur = 15;
        ctx.beginPath();
        ctx.arc(0, 0, pw.radius * pulseScale, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `${color}33`;
        ctx.fill();

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px "JetBrains Mono"';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const icons = { shield: '🛡️', speed: '⚡', triple: '💥', health: '❤️' };
        ctx.fillText(icons[pw.type] || '?', 0, 0);
        ctx.restore();
      });

      // 5. TANKS UPDATE & RENDER
      Object.values(engine.tanks).forEach((tank) => {
        if (!tank.alive) return;

        const input = inputsRef.current[tank.id] || { x: 0, y: 0, shoot: false, boost: false };

        // Speed calculation
        let currentSpeed = tank.speed;
        if (tank.speedBoostUntil > now || input.boost) currentSpeed *= 1.6;

        // Move tank if joystick magnitude > deadzone
        const joyDist = Math.hypot(input.x, input.y);
        if (joyDist > 0.15) {
          const moveAngle = Math.atan2(input.y, input.x);
          tank.angle = moveAngle;
          tank.turretAngle = moveAngle;

          const stepSpeed = currentSpeed * Math.min(1, joyDist) * dt;
          let newX = tank.x + Math.cos(moveAngle) * stepSpeed;
          let newY = tank.y + Math.sin(moveAngle) * stepSpeed;

          // Smooth Axis-Aligned Wall & Obstacle Sliding
          const canFitAt = (testCx, testCy) => {
            if (testCx < tank.radius + 6 || testCx > WIDTH - tank.radius - 6) return false;
            if (testCy < tank.radius + 6 || testCy > HEIGHT - tank.radius - 6) return false;
            for (let i = 0; i < engine.obstacles.length; i++) {
              const obs = engine.obstacles[i];
              if (
                testCx + tank.radius > obs.x &&
                testCx - tank.radius < obs.x + obs.w &&
                testCy + tank.radius > obs.y &&
                testCy - tank.radius < obs.y + obs.h
              ) {
                return false;
              }
            }
            return true;
          };

          if (canFitAt(newX, newY)) {
            tank.x = newX;
            tank.y = newY;
            if (Math.random() < 0.25) engine.treads.push({ x: tank.x, y: tank.y, alpha: 0.35 });
          } else if (canFitAt(newX, tank.y)) {
            // Horizontal slide
            tank.x = newX;
            if (Math.random() < 0.25) engine.treads.push({ x: tank.x, y: tank.y, alpha: 0.35 });
          } else if (canFitAt(tank.x, newY)) {
            // Vertical slide
            tank.y = newY;
            if (Math.random() < 0.25) engine.treads.push({ x: tank.x, y: tank.y, alpha: 0.35 });
          }
        }

        // Shooting check
        if (input.shoot && now - tank.lastShootTime > 320) {
          tank.lastShootTime = now;
          input.shoot = false;
          sfx.shoot();

          const barrelLen = 32;
          const bulletSpeed = 9;

          if (tank.tripleShotUntil > now) {
            [-0.22, 0, 0.22].forEach((offset) => {
              const a = tank.turretAngle + offset;
              engine.bullets.push({
                x: tank.x + Math.cos(a) * barrelLen,
                y: tank.y + Math.sin(a) * barrelLen,
                vx: Math.cos(a) * bulletSpeed,
                vy: Math.sin(a) * bulletSpeed,
                ownerId: tank.id,
                color: tank.color,
                bounces: 0,
                maxBounces: 1,
              });
            });
          } else {
            engine.bullets.push({
              x: tank.x + Math.cos(tank.turretAngle) * barrelLen,
              y: tank.y + Math.sin(tank.turretAngle) * barrelLen,
              vx: Math.cos(tank.turretAngle) * bulletSpeed,
              vy: Math.sin(tank.turretAngle) * bulletSpeed,
              ownerId: tank.id,
              color: tank.color,
              bounces: 0,
              maxBounces: 1,
            });
          }
        }

        // Powerup collision
        engine.powerups = engine.powerups.filter((pw) => {
          if (Math.hypot(tank.x - pw.x, tank.y - pw.y) < tank.radius + pw.radius) {
            sfx.powerup();
            if (pw.type === 'shield') tank.shieldUntil = now + 9000;
            if (pw.type === 'speed') tank.speedBoostUntil = now + 8000;
            if (pw.type === 'triple') tank.tripleShotUntil = now + 9000;
            if (pw.type === 'health') tank.hp = Math.min(tank.maxHp, tank.hp + 40);

            // Targeted emit to player's controller
            socket.emit('game:event', {
              type: 'TANK_POWERUP',
              targetPlayerId: tank.id,
              powerup: pw.type,
            });
            return false;
          }
          return true;
        });

        // Draw Tank Body
        ctx.save();
        ctx.translate(tank.x, tank.y);
        ctx.rotate(tank.angle);

        // Treads
        ctx.fillStyle = '#1c2234';
        ctx.fillRect(-22, -20, 44, 8);
        ctx.fillRect(-22, 12, 44, 8);

        // Hull
        ctx.fillStyle = tank.color;
        ctx.shadowColor = tank.color;
        ctx.shadowBlur = 12;
        ctx.fillRect(-18, -14, 36, 28);

        // Barrel
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, -4, 28, 8);

        // Dome
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fillStyle = '#0f1322';
        ctx.fill();
        ctx.strokeStyle = tank.color;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.restore();

        // Shield Bubble
        if (tank.shieldUntil > now) {
          ctx.beginPath();
          ctx.arc(tank.x, tank.y, tank.radius + 10, 0, Math.PI * 2);
          ctx.strokeStyle = '#00F0FF';
          ctx.lineWidth = 3;
          ctx.shadowColor = '#00F0FF';
          ctx.shadowBlur = 15;
          ctx.stroke();
        }

        // HEALTH BAR (Fixed hex colors, no invalid CSS var strings!)
        const barW = 54;
        const barH = 6;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(tank.x - barW / 2, tank.y - 38, barW, barH);
        const hpPct = Math.max(0, tank.hp / tank.maxHp);
        ctx.fillStyle = hpPct > 0.4 ? '#00FF88' : '#FF0055';
        ctx.fillRect(tank.x - barW / 2, tank.y - 38, barW * hpPct, barH);

        // Name Tag
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px Outfit';
        ctx.textAlign = 'center';
        ctx.fillText(`${tank.avatar} P${tank.playerIndex}`, tank.x, tank.y - 44);
      });

      // 6. BULLETS UPDATE & RESOLVE OBSTACLE COLLISIONS PROPERLY
      engine.bullets.forEach((b) => {
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Arena Outer Boundary Bounce
        if (b.x <= 8) {
          b.x = 9;
          b.vx = Math.abs(b.vx);
          b.bounces += 1;
        } else if (b.x >= WIDTH - 8) {
          b.x = WIDTH - 9;
          b.vx = -Math.abs(b.vx);
          b.bounces += 1;
        }

        if (b.y <= 8) {
          b.y = 9;
          b.vy = Math.abs(b.vy);
          b.bounces += 1;
        } else if (b.y >= HEIGHT - 8) {
          b.y = HEIGHT - 9;
          b.vy = -Math.abs(b.vy);
          b.bounces += 1;
        }

        // Obstacle Penetration Fix: calculate collision surface & push bullet outside!
        engine.obstacles.forEach((obs) => {
          if (b.x > obs.x && b.x < obs.x + obs.w && b.y > obs.y && b.y < obs.y + obs.h) {
            const fromLeft = b.x - obs.x;
            const fromRight = obs.x + obs.w - b.x;
            const fromTop = b.y - obs.y;
            const fromBottom = obs.y + obs.h - b.y;
            const minSide = Math.min(fromLeft, fromRight, fromTop, fromBottom);

            if (minSide === fromLeft) {
              b.x = obs.x - 3;
              b.vx = -Math.abs(b.vx);
            } else if (minSide === fromRight) {
              b.x = obs.x + obs.w + 3;
              b.vx = Math.abs(b.vx);
            } else if (minSide === fromTop) {
              b.y = obs.y - 3;
              b.vy = -Math.abs(b.vy);
            } else if (minSide === fromBottom) {
              b.y = obs.y + obs.h + 3;
              b.vy = Math.abs(b.vy);
            }
            b.bounces += 1;
          }
        });

        // Bullet Hit Tank Check
        const tankList = Object.values(engine.tanks);
        for (let i = 0; i < tankList.length; i++) {
          const targetTank = tankList[i];
          if (!targetTank.alive) continue;
          if (b.ownerId === targetTank.id && b.bounces === 0) continue; // Skip own fresh shot

          if (Math.hypot(b.x - targetTank.x, b.y - targetTank.y) < targetTank.radius + 6) {
            b.bounces = 99; // Expire bullet immediately

            if (targetTank.shieldUntil > now) {
              sfx.hit();
              targetTank.shieldUntil = 0;
            } else {
              targetTank.hp -= 34;
              sfx.hit();

              // Targeted haptic vibration to target player's phone
              socket.emit('game:event', {
                type: 'TANK_HIT',
                targetPlayerId: targetTank.id,
                remainingHp: targetTank.hp,
              });

              if (targetTank.hp <= 0) {
                targetTank.alive = false;
                sfx.explode();

                setLeaderboard((prev) => ({
                  ...prev,
                  [b.ownerId]: {
                    ...prev[b.ownerId],
                    kills: (prev[b.ownerId]?.kills || 0) + 1,
                  },
                }));

                // Explosion particles
                for (let k = 0; k < 28; k++) {
                  engine.particles.push({
                    x: targetTank.x,
                    y: targetTank.y,
                    vx: (Math.random() - 0.5) * 8,
                    vy: (Math.random() - 0.5) * 8,
                    color: targetTank.color,
                    life: 1,
                  });
                }
              }
            }
            break; // Stop checking tanks once hit!
          }
        }

        // Draw Bullet
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = b.color;
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      engine.bullets = engine.bullets.filter((b) => b.bounces <= b.maxBounces);

      // 7. PARTICLES
      engine.particles.forEach((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= 0.035 * dt;

        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillRect(p.x, p.y, 5, 5);
        ctx.globalAlpha = 1;
      });
      engine.particles = engine.particles.filter((p) => p.life > 0);

      // 8. CHECK FOR ROUND END
      const remainingAlive = Object.values(engine.tanks).filter((t) => t.alive && t.connected);
      const totalTanks = Object.values(engine.tanks).length;

      if (totalTanks >= 2 && remainingAlive.length <= 1 && engine.roundActive) {
        engine.roundActive = false;
        const winner = remainingAlive[0] || null;

        if (winner) {
          setLeaderboard((prev) => ({
            ...prev,
            [winner.id]: {
              ...prev[winner.id],
              wins: (prev[winner.id]?.wins || 0) + 1,
            },
          }));
          if (onGameWin) {
            onGameWin({ winnerId: winner.id, winnerName: winner.name });
          }
          try {
            confetti({ particleCount: 150, spread: 90 });
          } catch (e) {}
        }

        clearTimeout(roundEndTimeoutRef.current);
        roundEndTimeoutRef.current = setTimeout(() => {
          setMatchWinner(winner);
        }, 1200);
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      clearInterval(powerupInterval);
      clearTimeout(roundEndTimeoutRef.current);
    };
  }, [round, socket]); // Notice: DOES NOT restart loop on players prop change!

  const handleNextRound = () => {
    setRound((r) => r + 1);
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    sfx.enabled = next;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 14 }}>
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button className="arcade-btn arcade-btn-secondary" onClick={onBackToLobby} style={{ padding: '8px 18px', fontSize: '0.95rem' }}>
          <ArrowLeft size={18} /> Back to Lobby
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div className="glass-panel" style={{ padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>ROUND:</span>
            <strong className="mono" style={{ fontSize: '1.1rem', color: 'var(--neon-cyan)' }}>
              #{round}
            </strong>
          </div>

          <button onClick={toggleSound} className="arcade-btn arcade-btn-secondary" style={{ padding: '8px 14px' }}>
            {soundOn ? <Volume2 size={18} color="var(--neon-green)" /> : <VolumeX size={18} color="var(--text-muted)" />}
          </button>
        </div>
      </div>

      {/* Main Arena Display */}
      <div
        className="glass-panel"
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 24,
          overflow: 'hidden',
          padding: 12,
          background: '#04060b',
          border: '1px solid rgba(0, 240, 255, 0.25)',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            maxWidth: '100%',
            maxHeight: '68vh',
            borderRadius: 16,
            boxShadow: '0 0 40px rgba(0, 240, 255, 0.15)',
            display: 'block',
          }}
        />

        {/* Round Winner Overlay */}
        {matchWinner && (
          <div
            className="glass-panel"
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              padding: '36px 48px',
              textAlign: 'center',
              borderRadius: 24,
              border: `2px solid ${matchWinner.color}`,
              boxShadow: `0 0 50px ${matchWinner.color}66`,
              animation: 'bounceSoft 0.8s ease-out',
              zIndex: 30,
            }}
          >
            <div style={{ fontSize: '4.5rem', marginBottom: 10 }}>{matchWinner.avatar}</div>
            <h2 style={{ fontSize: '2.5rem', fontWeight: 900, color: matchWinner.color, marginBottom: 8 }}>
              {matchWinner.name} WINS ROUND {round}!
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '1.1rem', marginBottom: 24 }}>
              Victory in the Neon Arena!
            </p>
            <button className="arcade-btn" onClick={handleNextRound} style={{ padding: '14px 32px' }}>
              <RotateCcw size={20} /> Next Round
            </button>
          </div>
        )}
      </div>

      {/* Live Tank Scoreboard */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(2, players.length)}, 1fr)`, gap: 14 }}>
        {players.map((p) => {
          const stats = leaderboard[p.id] || { kills: 0, wins: 0 };
          return (
            <div
              key={p.id}
              className="glass-panel"
              style={{
                padding: '12px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderLeft: `5px solid ${p.color}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: '1.6rem' }}>{p.avatar}</span>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.95rem', color: p.color }}>{p.name}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Player {p.playerIndex}</div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 16 }}>
                <div style={{ textAlign: 'right' }}>
                  <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 800 }}>
                    {stats.kills}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Kills</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--neon-yellow)' }}>
                    {stats.wins}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Wins</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
