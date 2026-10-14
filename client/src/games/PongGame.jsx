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

  // Active Game State in Ref for 60 FPS Interpolation
  const engineRef = useRef({
    width: 1000,
    height: 600,
    paddleHeight: 110,
    paddleWidth: 16,
    p1: { y: 245, color: '#00F0FF', name: 'Player 1', avatar: '⚡' },
    p2: { y: 245, color: '#FF007F', name: 'Player 2', avatar: '🚀' },
    ball: {
      x: 500,
      y: 300,
      radius: 9,
      trail: [],
    },
    particles: [],
    lastFrameTime: performance.now(),
    target: null, // Holds latest authoritative server snapshot
  });

  // Assign Player Names and Colors to P1 & P2 dynamically (resolved by playerIndex with safe fallbacks)
  const p1Player = players.find(p => Number(p.playerIndex) === 1) || players[0] || { name: 'Player 1', avatar: '⚡', color: '#00F0FF', id: 'p1', playerIndex: 1 };
  const p2Player = players.find(p => Number(p.playerIndex) === 2) || (players.length > 1 ? players.find(p => p.id !== p1Player.id) : null) || { name: 'Player 2', avatar: '🚀', color: '#FF007F', id: 'p2', playerIndex: 2 };

  // Sync engine names and avatars when players roster changes
  useEffect(() => {
    if (engineRef.current) {
      if (p1Player?.name) engineRef.current.p1.name = p1Player.name;
      if (p1Player?.avatar) engineRef.current.p1.avatar = p1Player.avatar;
      if (p2Player?.name) engineRef.current.p2.name = p2Player.name;
      if (p2Player?.avatar) engineRef.current.p2.avatar = p2Player.avatar;
    }
  }, [p1Player, p2Player]);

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

  const lastSeqRef = useRef(0);

  // Authoritative Server Snapshot Listener
  useEffect(() => {
    const handleSync = (snapshot) => {
      if (!snapshot || typeof snapshot !== 'object') return;

      // Versioned snapshot sequence check: drop late or out-of-order packets
      if (typeof snapshot.seq === 'number') {
        if (snapshot.seq < lastSeqRef.current && (lastSeqRef.current - snapshot.seq < 10000)) {
          return;
        }
        lastSeqRef.current = snapshot.seq;
      }

      engineRef.current.target = snapshot;

      if (snapshot.scores) {
        setScores(snapshot.scores);
      }
      if (snapshot.state) {
        setGameState(snapshot.state);
      }
      if (typeof snapshot.countdown === 'number') {
        setCountdown(snapshot.countdown);
      }

      if (snapshot.winner) {
        const winnerObj = snapshot.winner === 'p1' ? p1Player : p2Player;
        setMatchWinner({
          id: winnerObj?.id,
          name: winnerObj?.name,
          side: snapshot.winner === 'p1' ? 'P1 (Left)' : 'P2 (Right)',
        });
      } else {
        setMatchWinner(null);
      }

      // Discrete Server Events (sfx, particles, and tournament victory)
      const ev = snapshot.event;
      if (ev) {
        if (ev.type === 'HIT_P1') {
          pongSfx.paddleHit();
          spawnSparks(40 + 16, ev.y, '#00F0FF');
        } else if (ev.type === 'HIT_P2') {
          pongSfx.paddleHit();
          spawnSparks(1000 - 40 - 16, ev.y, '#FF007F');
        } else if (ev.type === 'WALL_HIT') {
          pongSfx.wallHit();
          spawnSparks(ev.x, ev.y, '#00F0FF');
        } else if (ev.type === 'SCORE') {
          pongSfx.score();
        } else if (ev.type === 'MATCH_WIN') {
          try {
            confetti({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
          } catch (e) {}
          if (onGameWin) {
            const w = ev.winner === 'p1' ? p1Player : p2Player;
            if (w?.id) onGameWin({ winnerId: w.id, winnerName: w.name });
          }
        }
      }
    };

    socket.on('pong:sync', handleSync);
    return () => socket.off('pong:sync', handleSync);
  }, [socket, p1Player, p2Player, onGameWin]);

  // Keyboard Fallback Controls (Routes directly to server-authoritative simulation)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code === 'KeyW') {
        socket.emit('pong:input', { type: 'BTN_DOWN', btn: 'UP', playerIndex: 1 });
      } else if (e.code === 'KeyS') {
        socket.emit('pong:input', { type: 'BTN_DOWN', btn: 'DOWN', playerIndex: 1 });
      } else if (e.code === 'ArrowUp') {
        socket.emit('pong:input', { type: 'BTN_DOWN', btn: 'UP', playerIndex: 2 });
      } else if (e.code === 'ArrowDown') {
        socket.emit('pong:input', { type: 'BTN_DOWN', btn: 'DOWN', playerIndex: 2 });
      }
    };

    const handleKeyUp = (e) => {
      if (e.code === 'KeyW' || e.code === 'KeyS') {
        socket.emit('pong:input', { type: 'BTN_UP', btn: 'UP', playerIndex: 1 });
      } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        socket.emit('pong:input', { type: 'BTN_UP', btn: 'UP', playerIndex: 2 });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [socket]);

  // Main 60 FPS Canvas Interpolation & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const WIDTH = 1000;
    const HEIGHT = 600;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;

    let animId;
    engineRef.current.lastFrameTime = performance.now();

    const loop = (nowPerf) => {
      const dt = Math.min(2.0, (nowPerf - engineRef.current.lastFrameTime) / 16.67);
      engineRef.current.lastFrameTime = nowPerf;
      const engine = engineRef.current;

      // Smooth snapshot interpolation
      const target = engine.target;
      if (target) {
        engine.ball.x += (target.ball.x - engine.ball.x) * 0.45;
        engine.ball.y += (target.ball.y - engine.ball.y) * 0.45;
        engine.p1.y += (target.p1.y - engine.p1.y) * 0.45;
        engine.p2.y += (target.p2.y - engine.p2.y) * 0.45;

        // Ball Trail
        if (target.state === 'ACTIVE') {
          engine.ball.trail.push({ x: engine.ball.x, y: engine.ball.y, alpha: 0.6 });
          if (engine.ball.trail.length > 8) engine.ball.trail.shift();
        } else {
          engine.ball.trail = [];
        }
      }

      // 1. RENDER BACKGROUND & CYBER GRID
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

      // 2. RENDER BALL TRAIL & BALL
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

      // 3. RENDER PADDLES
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

      // 4. RENDER PARTICLES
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

  const handleRematch = () => {
    socket.emit('pong:action', { action: 'rematch' });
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
