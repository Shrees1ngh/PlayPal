import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Volume2, VolumeX, RotateCcw, Trophy, Sparkles, Keyboard } from 'lucide-react';

// Web Audio API Sound Synthesizer for Pong
class PongAudio {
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
  paddleHit() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(480, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(720, this.ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.08);
    } catch (e) {}
  }
  wallHit() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(160, this.ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.18, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.06);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.06);
    } catch (e) {}
  }
  score() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      [330, 440, 554, 659].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.25, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.08 + 0.12);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.12);
      });
    } catch (e) {}
  }
}

const pongSfx = new PongAudio();
const WINNING_SCORE = 5;

export default function PongGame({ players, socket, onBackToLobby, onGameWin }) {
  const canvasRef = useRef(null);
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [matchWinner, setMatchWinner] = useState(null);
  const [countdown, setCountdown] = useState(3);
  const [gameState, setGameState] = useState('COUNTDOWN'); // 'COUNTDOWN', 'ACTIVE', 'MATCH_OVER'
  const [soundOn, setSoundOn] = useState(true);

  const playersRef = useRef(players);
  playersRef.current = players;

  // Active Game State in Ref for 60 FPS Physics (does not reset on re-renders)
  const engineRef = useRef({
    width: 1000,
    height: 600,
    paddleHeight: 110,
    paddleWidth: 16,
    p1: { y: 245, vy: 0, targetY: 245, color: '#00F0FF', name: 'Player 1', avatar: '⚡' },
    p2: { y: 245, vy: 0, targetY: 245, color: '#FF007F', name: 'Player 2', avatar: '🚀' },
    p1BtnDir: 0, // -1: up, 1: down, 0: idle
    p2BtnDir: 0, // -1: up, 1: down, 0: idle
    ball: {
      x: 500,
      y: 300,
      vx: 6.5,
      vy: 2.5,
      radius: 9,
      speed: 6.5,
      trail: [],
    },
    particles: [],
    lastFrameTime: performance.now(),
    keysDown: {},
    active: false,
    score: { p1: 0, p2: 0 },
  });

  // Assign Player Names and Colors to P1 & P2 dynamically (resolved by playerIndex with safe fallbacks)
  const p1Player = players.find(p => Number(p.playerIndex) === 1) || players[0] || { name: 'Player 1', avatar: '⚡', color: '#00F0FF', id: 'p1', playerIndex: 1 };
  const p2Player = players.find(p => Number(p.playerIndex) === 2) || (players.length > 1 ? players.find(p => p.id !== p1Player.id) : null) || { name: 'Player 2', avatar: '🚀', color: '#FF007F', id: 'p2', playerIndex: 2 };

  // Sync engine names and colors when players roster changes
  useEffect(() => {
    if (engineRef.current) {
      if (p1Player?.name) engineRef.current.p1.name = p1Player.name;
      if (p1Player?.avatar) engineRef.current.p1.avatar = p1Player.avatar;
      if (p2Player?.name) engineRef.current.p2.name = p2Player.name;
      if (p2Player?.avatar) engineRef.current.p2.avatar = p2Player.avatar;
    }
  }, [p1Player, p2Player]);

  // Controller Input Listener (Supports PADDLE_MOVE, JOYSTICK, and BTN_DOWN/BTN_UP)
  useEffect(() => {
    const handleInput = (data) => {
      const { playerId, playerIndex, type } = data;
      const engine = engineRef.current;
      const maxPaddleY = engine.height - engine.paddleHeight;

      // Deterministically resolve paddle by verified playerIndex first
      const pIdx = Number(playerIndex);
      let targetPaddle = null;
      let targetPlayerNum = null;

      if (pIdx === 1) {
        targetPaddle = engine.p1;
        targetPlayerNum = 1;
      } else if (pIdx === 2) {
        targetPaddle = engine.p2;
        targetPlayerNum = 2;
      } else if (playerId) {
        // Fallback: match by playerId in players roster
        const found = playersRef.current?.find((p) => p.id === playerId);
        if (Number(found?.playerIndex) === 1) {
          targetPaddle = engine.p1;
          targetPlayerNum = 1;
        } else if (Number(found?.playerIndex) === 2) {
          targetPaddle = engine.p2;
          targetPlayerNum = 2;
        } else {
          // Fallback by roster position
          const listIdx = playersRef.current?.findIndex((p) => p.id === playerId);
          if (listIdx === 0) {
            targetPaddle = engine.p1;
            targetPlayerNum = 1;
          } else if (listIdx === 1) {
            targetPaddle = engine.p2;
            targetPlayerNum = 2;
          }
        }
      }

      if (!targetPaddle) return;

      if (type === 'PADDLE_MOVE') {
        // Direct normalized Y (0.0 = top, 1.0 = bottom)
        const normY = Number(data.y);
        if (!isNaN(normY)) {
          targetPaddle.targetY = Math.max(10, Math.min(maxPaddleY - 10, normY * maxPaddleY));
        }
      } else if (type === 'JOYSTICK') {
        // Vertical joystick deflection (-1.0 to 1.0)
        const dy = Number(data.y);
        if (!isNaN(dy) && Math.abs(dy) > 0.06) {
          targetPaddle.targetY = Math.max(10, Math.min(maxPaddleY - 10, targetPaddle.targetY + dy * 18));
        }
      } else if (type === 'BTN_DOWN') {
        const btn = String(data.btn || '').toUpperCase();
        const dir = btn === 'UP' ? -1 : btn === 'DOWN' ? 1 : 0;
        if (targetPlayerNum === 1) engine.p1BtnDir = dir;
        else if (targetPlayerNum === 2) engine.p2BtnDir = dir;

        // Immediate responsive step on initial touch
        if (dir !== 0) {
          targetPaddle.targetY = Math.max(10, Math.min(maxPaddleY - 10, targetPaddle.targetY + dir * 36));
        }
      } else if (type === 'BTN_UP') {
        const btn = String(data.btn || '').toUpperCase();
        if (targetPlayerNum === 1 && (btn === 'UP' || btn === 'DOWN')) {
          engine.p1BtnDir = 0;
        } else if (targetPlayerNum === 2 && (btn === 'UP' || btn === 'DOWN')) {
          engine.p2BtnDir = 0;
        }
      }
    };

    socket.on('controller:input', handleInput);
    return () => socket.off('controller:input', handleInput);
  }, [socket]);

  // Keyboard Fallback Controls for Host Screen
  useEffect(() => {
    const handleKeyDown = (e) => {
      engineRef.current.keysDown[e.code] = true;
    };
    const handleKeyUp = (e) => {
      engineRef.current.keysDown[e.code] = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Serve Ball Routine
  const serveBall = (direction = 1) => {
    const engine = engineRef.current;
    const initialSpeed = 6.5;
    const randomAngle = (Math.random() * 0.8 - 0.4); // slight vertical angle

    engine.ball.x = engine.width / 2;
    engine.ball.y = engine.height / 2;
    engine.ball.speed = initialSpeed;
    engine.ball.vx = direction * initialSpeed * Math.cos(randomAngle);
    engine.ball.vy = initialSpeed * Math.sin(randomAngle);
    engine.ball.trail = [];
  };

  // Start / Restart Countdown
  const startCountdown = () => {
    setGameState('COUNTDOWN');
    setCountdown(3);
    engineRef.current.active = false;
    socket.emit('game:event', { type: 'COUNTDOWN', count: 3 });

    let count = 3;
    const timer = setInterval(() => {
      count -= 1;
      setCountdown(count);
      socket.emit('game:event', { type: 'COUNTDOWN', count });

      if (count <= 0) {
        clearInterval(timer);
        engineRef.current.active = true;
        setGameState('ACTIVE');
        socket.emit('game:event', { type: 'PONG_ACTIVE' });
      }
    }, 1000);
  };

  // Main 60 FPS Canvas Physics Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const WIDTH = 1000;
    const HEIGHT = 600;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;

    serveBall(Math.random() < 0.5 ? 1 : -1);
    startCountdown();

    let animId;
    engineRef.current.lastFrameTime = performance.now();

    const loop = (nowPerf) => {
      const dt = Math.min(2.0, (nowPerf - engineRef.current.lastFrameTime) / 16.67);
      engineRef.current.lastFrameTime = nowPerf;
      const engine = engineRef.current;
      const keys = engine.keysDown;
      const maxPaddleY = HEIGHT - engine.paddleHeight;

      // 1. UPDATE PADDLES (Keyboard Fallback + Controller Buttons + Smooth Lerp)
      const keySpeed = 10 * dt;
      if (keys['KeyW'] || engine.p1BtnDir === -1) engine.p1.targetY = Math.max(10, engine.p1.targetY - keySpeed * 1.5);
      if (keys['KeyS'] || engine.p1BtnDir === 1) engine.p1.targetY = Math.min(maxPaddleY - 10, engine.p1.targetY + keySpeed * 1.5);
      if (keys['ArrowUp'] || engine.p2BtnDir === -1) engine.p2.targetY = Math.max(10, engine.p2.targetY - keySpeed * 1.5);
      if (keys['ArrowDown'] || engine.p2BtnDir === 1) engine.p2.targetY = Math.min(maxPaddleY - 10, engine.p2.targetY + keySpeed * 1.5);

      // Fast, responsive interpolation to target position (0.35 gives tight, snappy arcade feel)
      engine.p1.y += (engine.p1.targetY - engine.p1.y) * 0.35 * dt;
      engine.p2.y += (engine.p2.targetY - engine.p2.y) * 0.35 * dt;

      // 2. UPDATE BALL (if match is actively running)
      if (engine.active) {
        const ball = engine.ball;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;

        // Ball Trail
        ball.trail.push({ x: ball.x, y: ball.y, alpha: 0.6 });
        if (ball.trail.length > 8) ball.trail.shift();

        // Top & Bottom Arena Wall Bounces
        if (ball.y <= ball.radius + 6) {
          ball.y = ball.radius + 7;
          ball.vy = Math.abs(ball.vy);
          pongSfx.wallHit();
          spawnSparks(ball.x, ball.y, '#00F0FF');
        } else if (ball.y >= HEIGHT - ball.radius - 6) {
          ball.y = HEIGHT - ball.radius - 7;
          ball.vy = -Math.abs(ball.vy);
          pongSfx.wallHit();
          spawnSparks(ball.x, ball.y, '#FF007F');
        }

        // PADDLE 1 (Left) Collision Check
        const p1Left = 40;
        const p1Right = p1Left + engine.paddleWidth;
        const p1Top = engine.p1.y;
        const p1Bottom = p1Top + engine.paddleHeight;

        if (
          ball.vx < 0 &&
          ball.x - ball.radius <= p1Right &&
          ball.x + ball.radius >= p1Left &&
          ball.y >= p1Top - 6 &&
          ball.y <= p1Bottom + 6
        ) {
          ball.x = p1Right + ball.radius;
          // Dynamic reflection angle (-60° to +60°) based on where ball hits paddle
          const hitOffset = (ball.y - (p1Top + engine.paddleHeight / 2)) / (engine.paddleHeight / 2);
          const maxAngle = (Math.PI / 3); // 60 degrees
          const bounceAngle = hitOffset * maxAngle;

          ball.speed = Math.min(15, ball.speed + 0.45); // Progressive rally acceleration!
          ball.vx = Math.abs(ball.speed * Math.cos(bounceAngle));
          ball.vy = ball.speed * Math.sin(bounceAngle);

          pongSfx.paddleHit();
          spawnSparks(p1Right, ball.y, '#00F0FF');
          socket.emit('game:event', {
            type: 'PONG_HIT',
            targetPlayerId: p1Player.id,
          });
        }

        // PADDLE 2 (Right) Collision Check
        const p2Right = WIDTH - 40;
        const p2Left = p2Right - engine.paddleWidth;
        const p2Top = engine.p2.y;
        const p2Bottom = p2Top + engine.paddleHeight;

        if (
          ball.vx > 0 &&
          ball.x + ball.radius >= p2Left &&
          ball.x - ball.radius <= p2Right &&
          ball.y >= p2Top - 6 &&
          ball.y <= p2Bottom + 6
        ) {
          ball.x = p2Left - ball.radius;
          const hitOffset = (ball.y - (p2Top + engine.paddleHeight / 2)) / (engine.paddleHeight / 2);
          const maxAngle = (Math.PI / 3);
          const bounceAngle = hitOffset * maxAngle;

          ball.speed = Math.min(15, ball.speed + 0.45);
          ball.vx = -Math.abs(ball.speed * Math.cos(bounceAngle));
          ball.vy = ball.speed * Math.sin(bounceAngle);

          pongSfx.paddleHit();
          spawnSparks(p2Left, ball.y, '#FF007F');
          socket.emit('game:event', {
            type: 'PONG_HIT',
            targetPlayerId: p2Player.id,
          });
        }

        // GOAL SCORED: Left goal (P2 scores) or Right goal (P1 scores)
        if (ball.x < -10) {
          // P2 scores!
          handleScore('p2');
        } else if (ball.x > WIDTH + 10) {
          // P1 scores!
          handleScore('p1');
        }
      }

      // 3. RENDER BACKGROUND & CYBER GRID
      ctx.fillStyle = '#080a14';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Arena Glow Borders
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.2)';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, WIDTH - 8, HEIGHT - 8);

      // Center Court Dashed Net
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 14]);
      ctx.beginPath();
      ctx.moveTo(WIDTH / 2, 8);
      ctx.lineTo(WIDTH / 2, HEIGHT - 8);
      ctx.stroke();
      ctx.setLineDash([]);

      // Center Court Ring
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(WIDTH / 2, HEIGHT / 2, 70, 0, Math.PI * 2);
      ctx.stroke();

      // 4. RENDER BALL TRAIL & BALL
      const ball = engine.ball;
      ball.trail.forEach((t) => {
        ctx.beginPath();
        ctx.arc(t.x, t.y, ball.radius * 0.75, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0, 240, 255, ${t.alpha * 0.4})`;
        ctx.fill();
        t.alpha -= 0.04;
      });

      // Neon Ball
      ctx.save();
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#00F0FF';
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.restore();

      // 5. RENDER PADDLES
      // Left Paddle (P1)
      ctx.save();
      ctx.fillStyle = '#00F0FF';
      ctx.shadowColor = '#00F0FF';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(40, engine.p1.y, engine.paddleWidth, engine.paddleHeight, 8);
      ctx.fill();

      // Right Paddle (P2)
      ctx.fillStyle = '#FF007F';
      ctx.shadowColor = '#FF007F';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(WIDTH - 40 - engine.paddleWidth, engine.p2.y, engine.paddleWidth, engine.paddleHeight, 8);
      ctx.fill();
      ctx.restore();

      // 6. RENDER PARTICLES
      engine.particles.forEach((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= 0.04 * dt;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillRect(p.x, p.y, 4, 4);
        ctx.globalAlpha = 1;
      });
      engine.particles = engine.particles.filter((p) => p.life > 0);

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, []);

  const spawnSparks = (x, y, color) => {
    const engine = engineRef.current;
    for (let i = 0; i < 14; i++) {
      engine.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8,
        color,
        life: 1,
      });
    }
  };

  const handleScore = (scorer) => {
    const engine = engineRef.current;
    engine.active = false;
    pongSfx.score();

    const newScore = {
      p1: scorer === 'p1' ? engine.score.p1 + 1 : engine.score.p1,
      p2: scorer === 'p2' ? engine.score.p2 + 1 : engine.score.p2,
    };
    engine.score = newScore;
    setScores(newScore);

    socket.emit('game:event', {
      type: 'PONG_SCORE',
      score1: newScore.p1,
      score2: newScore.p2,
      scorer,
    });

    // Check Match Win Condition
    if (newScore.p1 >= WINNING_SCORE || newScore.p2 >= WINNING_SCORE) {
      const winner = newScore.p1 >= WINNING_SCORE
        ? { id: p1Player.id, name: p1Player.name, side: 'P1 (Left)' }
        : { id: p2Player.id, name: p2Player.name, side: 'P2 (Right)' };

      setMatchWinner(winner);
      setGameState('MATCH_OVER');

      try {
        confetti({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
      } catch (e) {}

      if (onGameWin && winner.id) {
        onGameWin({ winnerId: winner.id, winnerName: winner.name });
      }

      socket.emit('game:event', {
        type: 'PONG_WINNER',
        winnerId: winner.id,
        winnerName: winner.name,
      });
    } else {
      // Serve next point after brief delay
      serveBall(scorer === 'p1' ? -1 : 1);
      setTimeout(() => {
        engine.active = true;
      }, 700);
    }
  };

  const handleRematch = () => {
    const engine = engineRef.current;
    engine.score = { p1: 0, p2: 0 };
    setScores({ p1: 0, p2: 0 });
    setMatchWinner(null);
    serveBall(1);
    startCountdown();
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    pongSfx.enabled = next;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 14 }}>
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button className="arcade-btn arcade-btn-secondary" onClick={onBackToLobby} style={{ padding: '8px 18px', fontSize: '0.95rem' }}>
          <ArrowLeft size={18} /> Back to Lobby
        </button>

        {/* Live Big Scoreboard Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          {/* Player 1 Badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: '1.4rem' }}>{p1Player.avatar}</span>
            <span style={{ fontWeight: 800, color: 'var(--neon-cyan)', fontSize: '1.05rem' }}>
              {p1Player.name}
            </span>
            <span className="mono" style={{ fontSize: '2.4rem', fontWeight: 900, color: 'var(--neon-cyan)', marginLeft: 8 }}>
              {scores.p1}
            </span>
          </div>

          <span className="mono" style={{ fontSize: '1.5rem', color: 'var(--text-muted)' }}>vs</span>

          {/* Player 2 Badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="mono" style={{ fontSize: '2.4rem', fontWeight: 900, color: 'var(--neon-pink)', marginRight: 8 }}>
              {scores.p2}
            </span>
            <span style={{ fontWeight: 800, color: 'var(--neon-pink)', fontSize: '1.05rem' }}>
              {p2Player.name}
            </span>
            <span style={{ fontSize: '1.4rem' }}>{p2Player.avatar}</span>
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            onClick={toggleSound}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 12px' }}
            title={soundOn ? 'Mute SFX' : 'Enable SFX'}
          >
            {soundOn ? <Volume2 size={18} color="var(--neon-green)" /> : <VolumeX size={18} color="var(--text-muted)" />}
          </button>
          <button
            onClick={handleRematch}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 14px', fontSize: '0.85rem' }}
          >
            <RotateCcw size={16} /> Reset Match
          </button>
        </div>
      </div>

      {/* Main Canvas Stage */}
      <div
        className="glass-panel"
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          borderRadius: 24,
          overflow: 'hidden',
          padding: 8,
          background: '#04060d',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            width: '100%',
            height: '100%',
            maxHeight: '74vh',
            objectFit: 'contain',
            borderRadius: 16,
            boxShadow: '0 10px 40px rgba(0, 240, 255, 0.15)',
          }}
        />

        {/* Countdown Overlay */}
        {gameState === 'COUNTDOWN' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(4, 6, 13, 0.75)',
              backdropFilter: 'blur(4px)',
            }}
          >
            <div className="mono glow-cyan" style={{ fontSize: '6rem', fontWeight: 900, color: 'var(--neon-cyan)' }}>
              {countdown > 0 ? countdown : 'GO!'}
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: '1.1rem', marginTop: 8 }}>
              First to {WINNING_SCORE} Points Wins!
            </div>
          </div>
        )}

        {/* Match Winner Modal Overlay */}
        {matchWinner && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(4, 6, 13, 0.85)',
              backdropFilter: 'blur(8px)',
              zIndex: 30,
            }}
          >
            <div
              className="glass-panel glow-cyan"
              style={{
                padding: '36px 48px',
                textAlign: 'center',
                maxWidth: 460,
                border: '2px solid var(--neon-cyan)',
              }}
            >
              <Trophy size={64} color="var(--neon-yellow)" style={{ marginBottom: 16 }} />
              <h2 style={{ fontSize: '2.2rem', fontWeight: 900, marginBottom: 8 }} className="text-gradient">
                {matchWinner.name} Wins!
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem', marginBottom: 24 }}>
                {matchWinner.side} claimed victory ({scores.p1} - {scores.p2})
              </p>
              <div style={{ display: 'flex', gap: 16, justifyContent: 'center' }}>
                <button className="arcade-btn" onClick={handleRematch}>
                  <RotateCcw size={18} /> Play Rematch
                </button>
                <button className="arcade-btn arcade-btn-secondary" onClick={onBackToLobby}>
                  Return to Lobby
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Keyboard Controls Fallback Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 18px',
          borderRadius: 12,
          background: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.06)',
          fontSize: '0.8rem',
          color: 'var(--text-muted)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Keyboard size={16} color="var(--neon-cyan)" />
          <span>Host Keyboard Fallback:</span>
          <strong style={{ color: 'var(--neon-cyan)' }}>W / S</strong> (Player 1 Left) • <strong style={{ color: 'var(--neon-pink)' }}>▲ / ▼ Arrows</strong> (Player 2 Right)
        </div>
        <div>
          Target: First to <strong style={{ color: '#fff' }}>{WINNING_SCORE}</strong>
        </div>
      </div>
    </div>
  );
}
