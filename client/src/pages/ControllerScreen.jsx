import React, { useState, useEffect, useRef } from 'react';
import { socket, measurePing } from '../socket';
import VirtualJoystick from '../components/VirtualJoystick';
import DrawController from '../components/controllers/DrawController';
import QuizController from '../components/controllers/QuizController';
import { Maximize2, Zap, Wifi, ShieldAlert, Sparkles, RefreshCw } from 'lucide-react';

export default function ControllerScreen() {
  const [roomCode, setRoomCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [joined, setJoined] = useState(false);
  const [player, setPlayer] = useState(null);
  const [activeGame, setActiveGame] = useState('lobby'); // 'lobby', 'playground', 'reaction'
  const [errorMsg, setErrorMsg] = useState('');
  const [ping, setPing] = useState(null);
  const [reactionState, setReactionState] = useState('WAITING'); // 'COUNTDOWN', 'WAITING', 'ACTIVE', 'RESULT'
  const [reactionMsg, setReactionMsg] = useState('Get Ready...');
  const [tankHp, setTankHp] = useState(100);
  const [tankPowerup, setTankPowerup] = useState(null);
  const [damageFlash, setDamageFlash] = useState(false);
  const [selectedAvatar, setSelectedAvatar] = useState('🚀');

  const getTabStorageKey = () => {
    const params = new URLSearchParams(window.location.search);
    const pOverride = params.get('player');
    return pOverride ? `playpal_session_token_p${pOverride}` : 'playpal_session_token';
  };

  // Server-issued secure session token (tab-isolated so multiple tabs can test as Player 1, Player 2)
  const sessionTokenRef = useRef(
    sessionStorage.getItem(getTabStorageKey()) || localStorage.getItem(getTabStorageKey()) || ''
  );
  const damageFlashTimeoutRef = useRef(null);
  const powerupTimeoutRef = useRef(null);
  const playerRef = useRef(null);
  playerRef.current = player;

  useEffect(() => {
    // Auto-fill room code & player name from URL query params
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('room');
    if (codeParam) {
      setRoomCode(codeParam.toUpperCase());
    }
    const playerParam = params.get('player');
    if (playerParam && !playerName) {
      setPlayerName(`Player ${playerParam}`);
    }

    // Try Screen Wake Lock API (keeps screen awake during gaming)
    let wakeLock = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch (err) {}
    };
    requestWakeLock();

    // Re-acquire wake lock on visibility change (mobile browsers drop wake lock when switching tabs)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Auto-rejoin on socket reconnection if already joined
    const handleSocketReconnect = () => {
      const savedToken = sessionTokenRef.current;
      const currentCode = roomCode || new URLSearchParams(window.location.search).get('room');
      if (savedToken && currentCode) {
        socket.emit('room:join', {
          roomCode: currentCode.trim().toUpperCase(),
          sessionToken: savedToken,
        }, (res) => {
          if (res?.success) {
            setJoined(true);
            setPlayer(res.player);
            if (res.activeGame) setActiveGame(res.activeGame);
          }
        });
      }
    };
    socket.on('connect', handleSocketReconnect);

    // Listen to game switch from host
    socket.on('game:changed', ({ gameId }) => {
      setActiveGame(gameId);
      if (navigator.vibrate) navigator.vibrate(30);
    });

    // Listen to game events
    socket.on('game:event', (event) => {
      if (event.type === 'COUNTDOWN') {
        setReactionState('COUNTDOWN');
        setReactionMsg(`Starting in ${event.count}...`);
      } else if (event.type === 'WAITING') {
        setReactionState('WAITING');
        setReactionMsg('WAIT FOR IT... DO NOT TAP!');
      } else if (event.type === 'ACTIVE') {
        setReactionState('ACTIVE');
        setReactionMsg('⚡ TAP NOW! ⚡');
        if (navigator.vibrate) navigator.vibrate([40, 30, 40]);
      } else if (event.type === 'ROUND_WINNER') {
        setReactionState('RESULT');
        setReactionMsg(`${event.winnerName} won (${event.reactionMs}ms)!`);
      } else if (event.type === 'FALSE_START') {
        setReactionState('RESULT');
        setReactionMsg('FALSE START! -100 pts');
        if (navigator.vibrate) navigator.vibrate(100);
      } else if (event.type === 'TANK_HIT') {
        // Targeted feedback: ONLY apply to this specific player!
        if (event.targetPlayerId && playerRef.current && event.targetPlayerId !== playerRef.current.id) {
          return;
        }
        setTankHp(Math.max(0, event.remainingHp));
        setDamageFlash(true);
        clearTimeout(damageFlashTimeoutRef.current);
        damageFlashTimeoutRef.current = setTimeout(() => setDamageFlash(false), 250);
        if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
      } else if (event.type === 'TANK_POWERUP') {
        // Targeted feedback: ONLY apply to this specific player!
        if (event.targetPlayerId && playerRef.current && event.targetPlayerId !== playerRef.current.id) {
          return;
        }
        setTankPowerup(event.powerup);
        clearTimeout(powerupTimeoutRef.current);
        powerupTimeoutRef.current = setTimeout(() => setTankPowerup(null), 8000);
        if (navigator.vibrate) navigator.vibrate([40, 20, 40]);
      }
    });

    // Listen for kick notification
    const handleKicked = ({ message }) => {
      setJoined(false);
      setErrorMsg(message || 'You were removed from the room.');
      const key = getTabStorageKey();
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
      sessionTokenRef.current = '';
    };
    socket.on('room:kicked', handleKicked);

    // Latency ticker
    const pingTimer = setInterval(() => {
      if (socket.connected) {
        measurePing((ms) => setPing(ms));
      }
    }, 3000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      socket.off('connect', handleSocketReconnect);
      socket.off('game:changed');
      socket.off('game:event');
      clearInterval(pingTimer);
      clearTimeout(damageFlashTimeoutRef.current);
      clearTimeout(powerupTimeoutRef.current);
      if (wakeLock) wakeLock.release();
    };
  }, [roomCode]);

  const handleJoin = (e) => {
    e?.preventDefault();
    setErrorMsg('');

    if (!roomCode || roomCode.trim().length !== 4) {
      setErrorMsg('Please enter a valid 4-letter room code.');
      return;
    }

    socket.emit('room:join', {
      roomCode: roomCode.trim().toUpperCase(),
      sessionToken: sessionTokenRef.current,
      name: playerName.trim() || undefined,
      avatar: selectedAvatar,
    }, (res) => {
      if (res.success) {
        setJoined(true);
        setPlayer(res.player);
        if (res.sessionToken) {
          sessionTokenRef.current = res.sessionToken;
          const key = getTabStorageKey();
          sessionStorage.setItem(key, res.sessionToken);
          localStorage.setItem(key, res.sessionToken);
        }
        if (res.activeGame) setActiveGame(res.activeGame);
        if (navigator.vibrate) navigator.vibrate(50);
      } else {
        setErrorMsg(res.error || 'Failed to join room.');
      }
    });
  };

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Controller Input Handlers
  const sendJoystickMove = ({ x, y }) => {
    socket.emit('controller:input', { type: 'JOYSTICK', x, y });
  };

  const sendButtonDown = (btn) => {
    if (navigator.vibrate) navigator.vibrate(15);
    socket.emit('controller:input', { type: 'BTN_DOWN', btn });
  };

  const sendButtonUp = (btn) => {
    socket.emit('controller:input', { type: 'BTN_UP', btn });
  };

  const sendReactionTap = () => {
    if (navigator.vibrate) navigator.vibrate(25);
    socket.emit('controller:input', { type: 'REACTION_TAP' });
  };

  // 1. Not joined yet: Room Join Form
  if (!joined) {
    return (
      <div className="controller-root" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div className="glass-panel" style={{ width: '100%', maxWidth: 380, padding: 28, textAlign: 'center' }}>
          <div style={{ fontSize: '3rem', marginBottom: 8 }}>🎮</div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 900, marginBottom: 4 }} className="text-gradient">
            Join PlayPal
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 24 }}>
            Enter the 4-letter code displayed on the laptop screen
          </p>

          <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left', marginBottom: 6, textTransform: 'uppercase' }}>
                Room Code
              </label>
              <input
                type="text"
                maxLength={4}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="e.g. ABCD"
                className="mono"
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  borderRadius: 14,
                  border: '2px solid rgba(0, 240, 255, 0.4)',
                  background: 'rgba(0,0,0,0.5)',
                  color: 'var(--neon-cyan)',
                  fontSize: '1.8rem',
                  fontWeight: 900,
                  textAlign: 'center',
                  letterSpacing: 6,
                  outline: 'none',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left', marginBottom: 6, textTransform: 'uppercase' }}>
                Your Name (Optional)
              </label>
              <input
                type="text"
                maxLength={12}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="e.g. Alex"
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: 14,
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  background: 'rgba(0,0,0,0.5)',
                  color: '#fff',
                  fontSize: '1rem',
                  outline: 'none',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left', marginBottom: 8, textTransform: 'uppercase' }}>
                Pick Avatar
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8, marginBottom: 8 }}>
                {['🚀', '⚡', '🦖', '👑', '🔮', '🐯', '🤖', '🍕', '🦊', '👾', '🎯', '💀'].map((av) => (
                  <button
                    type="button"
                    key={av}
                    onClick={() => setSelectedAvatar(av)}
                    style={{
                      fontSize: '1.5rem',
                      padding: '6px 4px',
                      borderRadius: 10,
                      background: selectedAvatar === av ? 'rgba(0, 240, 255, 0.25)' : 'rgba(255,255,255,0.05)',
                      border: selectedAvatar === av ? '2px solid var(--neon-cyan)' : '1px solid rgba(255,255,255,0.1)',
                      cursor: 'pointer',
                      transition: 'all 0.15s',
                      transform: selectedAvatar === av ? 'scale(1.1)' : 'scale(1)',
                    }}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            {errorMsg && (
              <div style={{ color: 'var(--neon-pink)', fontSize: '0.85rem', fontWeight: 600 }}>
                {errorMsg}
              </div>
            )}

            <button type="submit" className="arcade-btn" style={{ width: '100%', marginTop: 8 }}>
              Connect Controller
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 2. Joined: Active Gamepad Interface
  return (
    <div
      className="controller-root"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '16px',
        backgroundColor: '#07090e',
        position: 'relative',
      }}
    >
      {/* Top Header Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 14px',
          background: 'rgba(20, 24, 38, 0.7)',
          backdropFilter: 'blur(10px)',
          borderRadius: 16,
          border: '1px solid rgba(255,255,255,0.08)',
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background: player?.color || 'var(--neon-cyan)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.2rem',
            }}
          >
            {player?.avatar}
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.95rem', color: player?.color }}>
              {player?.name}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              Room {roomCode} • P{player?.playerIndex}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--neon-green)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <Wifi size={12} /> {ping ?? 5}ms
          </div>
          <button
            onClick={handleFullscreen}
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: 'none',
              borderRadius: 8,
              padding: 6,
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            <Maximize2 size={16} />
          </button>
        </div>
      </header>

      {/* Controller Middle Area (Varies by Active Game) */}

      {/* Mode A: LOBBY */}
      {activeGame === 'lobby' && (
        <div style={{ textAlign: 'center', margin: 'auto 0', padding: 20 }}>
          <div style={{ fontSize: '4.5rem', marginBottom: 12 }}>🎮</div>
          <h2 style={{ fontSize: '1.8rem', fontWeight: 900, color: player?.color, marginBottom: 8 }}>
            Controller Connected!
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1.5, maxWidth: 300, margin: '0 auto 20px' }}>
            Look at the laptop screen. The host is picking a game to start!
          </p>
          <div
            className="glass-panel animate-pulse-glow"
            style={{ display: 'inline-block', padding: '10px 24px', borderRadius: 20, color: 'var(--neon-cyan)', fontSize: '0.85rem' }}
          >
            Standing by in Lobby...
          </div>
        </div>
      )}

      {/* Mode: DRAW & GUESS */}
      {activeGame === 'draw' && (
        <DrawController socket={socket} player={player} />
      )}

      {/* Mode: QUIZ CLASH */}
      {activeGame === 'quiz' && (
        <QuizController socket={socket} player={player} />
      )}

      {/* Mode B: REACTION BLITZ CONTROLLER */}
      {activeGame === 'reaction' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24, padding: 10 }}>
          <div
            style={{
              fontWeight: 800,
              fontSize: '1.2rem',
              color:
                reactionState === 'ACTIVE'
                  ? 'var(--neon-green)'
                  : reactionState === 'WAITING'
                  ? 'var(--neon-pink)'
                  : 'var(--text-muted)',
              textAlign: 'center',
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            {reactionMsg}
          </div>

          {/* Giant Buzzer Tap Button */}
          <button
            onPointerDown={sendReactionTap}
            style={{
              width: 240,
              height: 240,
              borderRadius: '50%',
              border: 'none',
              outline: 'none',
              cursor: 'pointer',
              touchAction: 'none',
              userSelect: 'none',
              background:
                reactionState === 'ACTIVE'
                  ? 'radial-gradient(circle at 35% 35%, #00FF88, #008040)'
                  : reactionState === 'WAITING'
                  ? 'radial-gradient(circle at 35% 35%, #FF0055, #800020)'
                  : 'radial-gradient(circle at 35% 35%, #303650, #141724)',
              boxShadow:
                reactionState === 'ACTIVE'
                  ? '0 0 50px rgba(0, 255, 136, 0.7), inset 0 4px 8px rgba(255,255,255,0.6)'
                  : reactionState === 'WAITING'
                  ? '0 0 30px rgba(255, 0, 85, 0.5), inset 0 4px 8px rgba(255,255,255,0.3)'
                  : '0 10px 30px rgba(0,0,0,0.6), inset 0 2px 4px rgba(255,255,255,0.2)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'transform 0.08s, background 0.15s',
              transform: 'scale(1)',
            }}
          >
            <Zap size={64} color="#fff" style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))' }} />
            <span style={{ color: '#fff', fontWeight: 900, fontSize: '1.4rem', marginTop: 8, letterSpacing: 1 }}>
              {reactionState === 'ACTIVE' ? 'TAP!' : 'BUZZER'}
            </span>
          </button>
        </div>
      )}

      {/* Mode C: CONTROLS PLAYGROUND (Joystick on Left, Buttons on Right) */}
      {activeGame === 'playground' && (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '20px 10px',
            touchAction: 'none',
          }}
        >
          {/* Virtual Joystick */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <VirtualJoystick onMove={sendJoystickMove} color={player?.color || '#00F0FF'} size={150} />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>STEER</span>
          </div>

          {/* Action Buttons (A & B) */}
          <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
            {/* Button B */}
            <button
              onPointerDown={() => sendButtonDown('B')}
              onPointerUp={() => sendButtonUp('B')}
              onPointerCancel={() => sendButtonUp('B')}
              style={{
                width: 76,
                height: 76,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #FFB800, #FF6600)',
                border: '2px solid rgba(255,255,255,0.4)',
                boxShadow: '0 6px 20px rgba(255, 184, 0, 0.4)',
                color: '#fff',
                fontSize: '1.4rem',
                fontWeight: 900,
                cursor: 'pointer',
                touchAction: 'none',
                userSelect: 'none',
              }}
            >
              B
            </button>

            {/* Button A */}
            <button
              onPointerDown={() => sendButtonDown('A')}
              onPointerUp={() => sendButtonUp('A')}
              onPointerCancel={() => sendButtonUp('A')}
              style={{
                width: 86,
                height: 86,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #00F0FF, #0077FF)',
                border: '2px solid rgba(255,255,255,0.6)',
                boxShadow: '0 8px 25px rgba(0, 240, 255, 0.5)',
                color: '#030816',
                fontSize: '1.6rem',
                fontWeight: 900,
                cursor: 'pointer',
                touchAction: 'none',
                userSelect: 'none',
              }}
            >
              A
            </button>
          </div>
        </div>
      )}

      {/* Mode D: TANK ARENA CONTROLLER */}
      {activeGame === 'tank' && (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '10px 6px',
            touchAction: 'none',
            border: damageFlash ? '3px solid var(--neon-pink)' : 'none',
            borderRadius: 20,
            transition: 'border 0.1s',
          }}
        >
          {/* Tank Status Bar */}
          <div
            className="glass-panel"
            style={{
              padding: '6px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)' }}>ARMOR:</span>
              <div style={{ width: 100, height: 8, background: 'rgba(0,0,0,0.5)', borderRadius: 4, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${tankHp}%`,
                    height: '100%',
                    background: tankHp > 35 ? 'var(--neon-green)' : 'var(--neon-pink)',
                    transition: 'width 0.2s',
                  }}
                />
              </div>
              <span className="mono" style={{ fontSize: '0.8rem', fontWeight: 800, color: tankHp > 35 ? 'var(--neon-green)' : 'var(--neon-pink)' }}>
                {tankHp}%
              </span>
            </div>

            {tankPowerup ? (
              <span className="mono animate-pulse-glow" style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--neon-cyan)' }}>
                {tankPowerup === 'shield' && '🛡️ SHIELD'}
                {tankPowerup === 'speed' && '⚡ NITRO'}
                {tankPowerup === 'triple' && '💥 TRIPLE'}
                {tankPowerup === 'health' && '❤️ REPAIRED'}
              </span>
            ) : (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Bouncing Shells Armed</span>
            )}
          </div>

          {/* Controls: Joystick (Left) + Action Triggers (Right) */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px' }}>
            {/* Joystick (Steering) */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <VirtualJoystick onMove={sendJoystickMove} color={player?.color || '#00FF88'} size={145} />
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 800, letterSpacing: 1 }}>
                STEER & AIM
              </span>
            </div>

            {/* Fire and Boost Triggers */}
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              {/* Nitro Boost (B) */}
              <button
                onPointerDown={() => sendButtonDown('B')}
                onPointerUp={() => sendButtonUp('B')}
                onPointerCancel={() => sendButtonUp('B')}
                style={{
                  width: 76,
                  height: 76,
                  borderRadius: '50%',
                  background: 'radial-gradient(circle at 35% 35%, #FFE600, #996B00)',
                  border: '2px solid rgba(255, 230, 0, 0.8)',
                  boxShadow: '0 6px 20px rgba(255, 230, 0, 0.4)',
                  color: '#030816',
                  fontSize: '0.95rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  touchAction: 'none',
                  userSelect: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span>⚡</span>
                <span style={{ fontSize: '0.7rem' }}>NITRO</span>
              </button>

              {/* Cannon Fire (A) */}
              <button
                onPointerDown={() => sendButtonDown('A')}
                onPointerUp={() => sendButtonUp('A')}
                onPointerCancel={() => sendButtonUp('A')}
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: '50%',
                  background: 'radial-gradient(circle at 35% 35%, #00FF88, #008040)',
                  border: '3px solid rgba(255,255,255,0.7)',
                  boxShadow: '0 8px 30px rgba(0, 255, 136, 0.6)',
                  color: '#030816',
                  fontSize: '1.1rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  touchAction: 'none',
                  userSelect: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span style={{ fontSize: '1.4rem' }}>🎯</span>
                <span style={{ fontSize: '0.8rem', letterSpacing: 0.5 }}>FIRE</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer Info */}
      <footer style={{ textAlign: 'center', fontSize: '0.7rem', color: 'var(--text-muted)', paddingBottom: 6 }}>
        PlayPal Controller • Keep this tab active
      </footer>
    </div>
  );
}
