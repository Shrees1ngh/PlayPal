import React, { useState, useEffect, useRef } from 'react';
import { socket, measurePing } from '../socket';
import { getGameById } from '../games/registry';
import { Maximize2, Minimize2, Wifi } from 'lucide-react';

export default function ControllerScreen() {
  const [roomCode, setRoomCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [joined, setJoined] = useState(false);
  const [player, setPlayer] = useState(null);
  const [activeGame, setActiveGame] = useState('lobby');
  const [errorMsg, setErrorMsg] = useState('');
  const [ping, setPing] = useState(null);
  const [selectedAvatar, setSelectedAvatar] = useState('🚀');

  const getTabStorageKey = (targetRoom = roomCode) => {
    const params = new URLSearchParams(window.location.search);
    const pOverride = params.get('player');
    const cleanRoom = (targetRoom || params.get('room') || '').toUpperCase().trim();
    const roomPart = cleanRoom ? `_${cleanRoom}` : '';
    return pOverride ? `playpal_session${roomPart}_p${pOverride}` : `playpal_session${roomPart}`;
  };

  // Server-issued secure session token (tab & room isolated)
  const sessionTokenRef = useRef('');
  const playerRef = useRef(null);
  playerRef.current = player;

  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));

  const handleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        } else if (document.documentElement.webkitRequestFullscreen) {
          await document.documentElement.webkitRequestFullscreen();
        }
        if (screen.orientation && typeof screen.orientation.lock === 'function') {
          await screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          await document.webkitExitFullscreen();
        }
      }
    } catch (e) {}
  };

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
    };
  }, []);

  useEffect(() => {
    // Auto-fill room code & player name from URL query params
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('room');
    const initialCode = codeParam ? codeParam.toUpperCase().trim() : '';
    if (initialCode) {
      setRoomCode(initialCode);
      const initialKey = getTabStorageKey(initialCode);
      const isPlayerOverride = Boolean(params.get('player'));
      sessionTokenRef.current = sessionStorage.getItem(initialKey) || (isPlayerOverride ? localStorage.getItem(initialKey) : '') || '';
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
      const currentCode = (roomCode || new URLSearchParams(window.location.search).get('room') || '').trim().toUpperCase();
      const storageKey = getTabStorageKey(currentCode);
      const isPlayerOverride = Boolean(new URLSearchParams(window.location.search).get('player'));
      const savedToken = sessionStorage.getItem(storageKey) || (isPlayerOverride ? localStorage.getItem(storageKey) : '') || sessionTokenRef.current;

      if (savedToken && currentCode) {
        socket.emit('room:join', {
          roomCode: currentCode,
          sessionToken: savedToken,
        }, (res) => {
          if (res?.success) {
            setJoined(true);
            setPlayer(res.player);
            if (res.sessionToken) {
              sessionTokenRef.current = res.sessionToken;
              sessionStorage.setItem(storageKey, res.sessionToken);
              if (isPlayerOverride) localStorage.setItem(storageKey, res.sessionToken);
            }
            if (res.activeGame) setActiveGame(res.activeGame);
          }
        });
      }
    };
    if (socket.connected) {
      handleSocketReconnect();
    }
    socket.on('connect', handleSocketReconnect);

    // Listen to game switch from host
    socket.on('game:changed', ({ gameId }) => {
      setActiveGame(gameId);
      if (navigator.vibrate) navigator.vibrate(30);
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
      socket.off('room:kicked', handleKicked);
      clearInterval(pingTimer);
      if (wakeLock) wakeLock.release();
    };
  }, [roomCode]);

  const handleJoin = (e) => {
    e?.preventDefault();
    setErrorMsg('');

    const cleanCode = (roomCode || '').trim().toUpperCase();
    if (!cleanCode || cleanCode.length !== 4) {
      setErrorMsg('Please enter a valid 4-letter room code.');
      return;
    }

    const storageKey = getTabStorageKey(cleanCode);
    const isPlayerOverride = Boolean(new URLSearchParams(window.location.search).get('player'));
    const existingToken = sessionStorage.getItem(storageKey) || (isPlayerOverride ? localStorage.getItem(storageKey) : '') || sessionTokenRef.current;

    socket.emit('room:join', {
      roomCode: cleanCode,
      sessionToken: existingToken,
      name: playerName.trim() || undefined,
      avatar: selectedAvatar,
    }, (res) => {
      if (res.success) {
        setJoined(true);
        setPlayer(res.player);
        if (res.sessionToken) {
          sessionTokenRef.current = res.sessionToken;
          sessionStorage.setItem(storageKey, res.sessionToken);
          localStorage.setItem(storageKey, res.sessionToken);
        }
        if (res.activeGame) setActiveGame(res.activeGame);
        if (navigator.vibrate) navigator.vibrate(50);
      } else {
        setErrorMsg(res.error || 'Failed to join room.');
      }
    });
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
        padding: activeGame === 'nitro' ? 0 : '16px',
        backgroundColor: '#07090e',
        position: 'relative',
        height: '100dvh',
        overflow: 'hidden',
      }}
    >
      {/* Top Header Bar */}
      {activeGame !== 'nitro' && (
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
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </header>
      )}

      {/* Controller Middle Area (Pluggable from Game Registry) */}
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

      {activeGame !== 'lobby' && (() => {
        const game = getGameById(activeGame);
        if (!game || !game.ControllerComponent) {
          return (
            <div style={{ textAlign: 'center', margin: 'auto 0', color: 'var(--text-muted)' }}>
              Game in progress...
            </div>
          );
        }
        const ControllerComp = game.ControllerComponent;
        return <ControllerComp socket={socket} player={player} roomCode={roomCode} />;
      })()}

      {/* Footer Info */}
      {activeGame !== 'nitro' && (
        <footer style={{ textAlign: 'center', fontSize: '0.7rem', color: 'var(--text-muted)', paddingBottom: 6 }}>
          PlayPal Controller • Keep this tab active
        </footer>
      )}
    </div>
  );
}
