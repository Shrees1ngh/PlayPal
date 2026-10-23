import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { socket, measurePing } from '../socket';
import { GAMES, getGameById } from '../games/registry';
import {
  Maximize2,
  Minimize2,
  Wifi,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  CornerDownLeft,
  Play,
  FastForward,
  Home,
  Crown,
  Sparkles,
  X,
  RotateCcw,
  UserPlus,
  User,
  HelpCircle,
  LogOut,
  Edit3,
  Copy,
  Check,
  Search,
  Heart,
  Grid,
  Megaphone,
} from 'lucide-react';

export default function ControllerScreen() {
  const [roomCode, setRoomCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [joined, setJoined] = useState(false);
  const [player, setPlayer] = useState(null);
  const [activeGame, setActiveGame] = useState('lobby');
  const [errorMsg, setErrorMsg] = useState('');
  const [ping, setPing] = useState(null);
  const [selectedAvatar, setSelectedAvatar] = useState('🚀');
  const [selectedGameIdx, setSelectedGameIdx] = useState(0);
  const [playersInRoom, setPlayersInRoom] = useState([]);

  // AirConsole UI States
  const [showMenuModal, setShowMenuModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAddPlayersModal, setShowAddPlayersModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showTooltip, setShowTooltip] = useState(true);
  const [lobbyMode, setLobbyMode] = useState('waiting'); // 'waiting' (Screenshot 3) | 'dpad' (Screenshot 4)
  const [editNameInput, setEditNameInput] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [honkActive, setHonkActive] = useState(false);

  const getTabStorageKey = (targetRoom = roomCode) => {
    const params = new URLSearchParams(window.location.search);
    const pOverride = params.get('player');
    const cleanRoom = (targetRoom || params.get('room') || '').toUpperCase().trim();
    const roomPart = cleanRoom ? `_${cleanRoom}` : '';
    return pOverride ? `playpal_session${roomPart}_p${pOverride}` : `playpal_session${roomPart}`;
  };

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
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('room');
    const initialCode = codeParam ? codeParam.toUpperCase().trim() : '';
    if (initialCode) {
      setRoomCode(initialCode);
      const initialKey = getTabStorageKey(initialCode);
      const isPlayerOverride = Boolean(params.get('player'));
      sessionTokenRef.current =
        sessionStorage.getItem(initialKey) || (isPlayerOverride ? localStorage.getItem(initialKey) : '') || '';
    }
    const playerParam = params.get('player');
    if (playerParam && !playerName) {
      setPlayerName(`Player ${playerParam}`);
    }

    let wakeLock = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch (err) {}
    };
    requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleSocketReconnect = () => {
      const currentCode = (roomCode || new URLSearchParams(window.location.search).get('room') || '')
        .trim()
        .toUpperCase();
      const storageKey = getTabStorageKey(currentCode);
      const isPlayerOverride = Boolean(new URLSearchParams(window.location.search).get('player'));
      const savedToken =
        sessionStorage.getItem(storageKey) ||
        (isPlayerOverride ? localStorage.getItem(storageKey) : '') ||
        sessionTokenRef.current;

      if (savedToken && currentCode) {
        socket.emit(
          'room:join',
          {
            roomCode: currentCode,
            sessionToken: savedToken,
          },
          (res) => {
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
          }
        );
      }
    };
    if (socket.connected) {
      handleSocketReconnect();
    }
    socket.on('connect', handleSocketReconnect);

    socket.on('game:changed', ({ gameId }) => {
      setActiveGame(gameId);
      if (navigator.vibrate) navigator.vibrate(30);
    });

    socket.on('room:kicked', ({ message }) => {
      setJoined(false);
      setErrorMsg(message || 'You were removed from the room.');
      const key = getTabStorageKey();
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
      sessionTokenRef.current = '';
    });

    const handlePlayersUpdated = ({ players: updatedList }) => {
      if (Array.isArray(updatedList)) {
        setPlayersInRoom(updatedList);
        const me = updatedList.find(
          (p) => p.id === sessionTokenRef.current || (playerRef.current && p.id === playerRef.current.id)
        );
        if (me) {
          setPlayer(me);
        }
      }
    };
    socket.on('room:players_updated', handlePlayersUpdated);

    const handleMenuNavigated = ({ action, gameId }) => {
      if (action === 'HIGHLIGHT' && gameId) {
        const foundIdx = GAMES.findIndex((g) => g.id === gameId);
        if (foundIdx !== -1) {
          setSelectedGameIdx(foundIdx);
        }
      }
    };
    socket.on('room:menu_navigated', handleMenuNavigated);

    const pingTimer = setInterval(() => {
      if (socket.connected) {
        measurePing((ms) => setPing(ms));
      }
    }, 3000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      socket.off('connect', handleSocketReconnect);
      socket.off('game:changed');
      socket.off('room:kicked');
      socket.off('room:players_updated', handlePlayersUpdated);
      socket.off('room:menu_navigated', handleMenuNavigated);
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
    const existingToken =
      sessionStorage.getItem(storageKey) ||
      (isPlayerOverride ? localStorage.getItem(storageKey) : '') ||
      sessionTokenRef.current;

    socket.emit(
      'room:join',
      {
        roomCode: cleanCode,
        sessionToken: existingToken,
        name: playerName.trim() || undefined,
        avatar: selectedAvatar,
      },
      (res) => {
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
      }
    );
  };

  const isLeader = Boolean(
    player?.isLeader ||
    (player?.playerIndex === 1 && !playersInRoom.some((x) => x.isLeader && x.id !== player?.id))
  );

  const roomLeader = playersInRoom.find((p) => p.isLeader || p.playerIndex === 1);
  const leaderName = roomLeader?.name || 'Host';

  const handleHonk = () => {
    if (navigator.vibrate) {
      try {
        navigator.vibrate([40, 30, 40]);
      } catch (e) {}
    }
    setHonkActive(true);
    setTimeout(() => setHonkActive(false), 250);
    socket.emit('party:honk');
  };

  const currentGame = GAMES[selectedGameIdx] || GAMES[0];
  const connectedPlayerCount = Math.max(1, playersInRoom.filter((p) => p.connected).length);
  const isPlayable = connectedPlayerCount >= currentGame.minPlayers || currentGame.id === 'nitro';

  const handleSelectGame = (idx) => {
    setSelectedGameIdx(idx);
    const targetGame = GAMES[idx];
    if (targetGame) {
      socket.emit('room:navigate_menu', { action: 'HIGHLIGHT', gameId: targetGame.id });
      if (navigator.vibrate) navigator.vibrate(20);
    }
  };

  const handlePrevGame = () => {
    const nextIdx = (selectedGameIdx - 1 + GAMES.length) % GAMES.length;
    handleSelectGame(nextIdx);
  };

  const handleNextGame = () => {
    const nextIdx = (selectedGameIdx + 1) % GAMES.length;
    handleSelectGame(nextIdx);
  };

  const handleLaunchGame = () => {
    if (!isPlayable) return;
    if (navigator.vibrate) navigator.vibrate([40, 30, 80]);
    socket.emit('room:navigate_menu', { action: 'LAUNCH', gameId: currentGame.id });
  };

  const handleQuickPlay = () => {
    const playable =
      GAMES.find((g) => connectedPlayerCount >= g.minPlayers && g.id !== 'playground') || currentGame;
    if (navigator.vibrate) navigator.vibrate([40, 30, 80]);
    socket.emit('room:navigate_menu', { action: 'LAUNCH', gameId: playable.id });
  };

  const handleSendReaction = (emoji) => {
    if (navigator.vibrate) navigator.vibrate(15);
    socket.emit('party:reaction', { emoji });
  };

  const handleReturnToLobby = () => {
    setShowMenuModal(false);
    if (navigator.vibrate) navigator.vibrate(30);
    socket.emit('room:navigate_menu', { action: 'RETURN_TO_LOBBY' });
  };

  const handleLeaveSession = () => {
    if (window.confirm('Leave this gaming session?')) {
      const storageKey = getTabStorageKey();
      sessionStorage.removeItem(storageKey);
      localStorage.removeItem(storageKey);
      sessionTokenRef.current = '';
      setJoined(false);
      setShowMenuModal(false);
      window.location.reload();
    }
  };

  const handleSaveProfile = (e) => {
    e?.preventDefault();
    if (!editNameInput.trim()) return;
    socket.emit(
      'player:update_profile',
      { name: editNameInput.trim(), avatar: selectedAvatar },
      (res) => {
        if (res?.success) {
          setPlayer(res.player);
          setShowProfileModal(false);
          if (navigator.vibrate) navigator.vibrate(20);
        }
      }
    );
  };

  const playerInitial = (player?.name || 'Player').charAt(0).toUpperCase();
  const playerThemeColor = player?.color || '#00FF88';

  // 1. Initial Room Join Form
  if (!joined) {
    return (
      <div
        className="controller-root airconsole-shell"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      >
        <div className="glass-panel" style={{ width: '100%', maxWidth: 380, padding: 28, textAlign: 'center' }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #00FF88, #00F0FF)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 14px',
              boxShadow: '0 8px 24px rgba(0, 255, 136, 0.4)',
            }}
          >
            <span style={{ fontSize: '1.8rem' }}>🎮</span>
          </div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 900, marginBottom: 4 }} className="text-gradient">
            PlayPal Console
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 24 }}>
            Enter the 4-letter room code on the TV screen
          </p>

          <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textAlign: 'left',
                  marginBottom: 6,
                  textTransform: 'uppercase',
                }}
              >
                Room Code
              </label>
              <input
                type="text"
                maxLength={4}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="ABCD"
                className="mono"
                style={{
                  width: '100%',
                  padding: '14px 16px',
                  borderRadius: 14,
                  border: '2px solid rgba(0, 255, 136, 0.4)',
                  background: 'rgba(0,0,0,0.6)',
                  color: 'var(--neon-green)',
                  fontSize: '1.8rem',
                  fontWeight: 900,
                  textAlign: 'center',
                  letterSpacing: 6,
                  outline: 'none',
                }}
              />
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textAlign: 'left',
                  marginBottom: 6,
                  textTransform: 'uppercase',
                }}
              >
                Your Nickname
              </label>
              <input
                type="text"
                maxLength={12}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="e.g. Shree"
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
              <label
                style={{
                  display: 'block',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textAlign: 'left',
                  marginBottom: 8,
                  textTransform: 'uppercase',
                }}
              >
                Pick Avatar
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
                {['🚀', '⚡', '🦖', '👑', '🔮', '🐯', '🤖', '🍕', '🦊', '👾', '🎯', '💀'].map((av) => (
                  <button
                    type="button"
                    key={av}
                    onClick={() => setSelectedAvatar(av)}
                    style={{
                      fontSize: '1.5rem',
                      padding: '6px 4px',
                      borderRadius: 10,
                      background: selectedAvatar === av ? 'rgba(0, 255, 136, 0.25)' : 'rgba(255,255,255,0.05)',
                      border: selectedAvatar === av ? '2px solid var(--neon-green)' : '1px solid rgba(255,255,255,0.1)',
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

            <button
              type="submit"
              className="arcade-btn"
              style={{
                width: '100%',
                marginTop: 8,
                background: 'linear-gradient(135deg, #00FF88, #00B359)',
                color: '#030816',
                fontWeight: 900,
              }}
            >
              Connect Controller
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 2. Connected Controller Interface (AirConsole Theme)
  return (
    <div className="airconsole-shell" style={{ position: 'relative' }}>
      {/* AirConsole Top Bar with Centered Menu Pill */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 18px',
          zIndex: 30,
          position: 'relative',
        }}
      >
        {/* Left: Room Badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            className="mono"
            style={{
              fontSize: '0.75rem',
              fontWeight: 800,
              color: 'var(--text-muted)',
              background: '#222530',
              padding: '4px 8px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            {roomCode}
          </span>
        </div>

        {/* Center: AirConsole Style Pill Button */}
        <div style={{ position: 'relative' }}>
          <button
            onClick={() => {
              setShowTooltip(false);
              setShowMenuModal(true);
              if (navigator.vibrate) navigator.vibrate(20);
            }}
            className="airconsole-top-pill"
            title="Open Console Menu"
          >
            <div
              style={{
                width: 14,
                height: 14,
                borderRadius: '50%',
                background: '#00FF88',
                boxShadow: '0 0 10px #00FF88',
              }}
            />
          </button>

          {/* Initial Speech Bubble Tooltip (Screenshot 1) */}
          {showTooltip && (
            <div
              onClick={() => setShowTooltip(false)}
              className="airconsole-tooltip"
              style={{
                position: 'absolute',
                top: '50px',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 40,
                cursor: 'pointer',
              }}
            >
              Open the menu to change games, add players, and more.
            </div>
          )}
        </div>

        {/* Right: Ping & Fullscreen */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            className="mono"
            style={{ fontSize: '0.75rem', color: '#00FF88', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            <Wifi size={12} /> {ping ?? 5}ms
          </div>
          <button
            onClick={handleFullscreen}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#8b9bb4',
              cursor: 'pointer',
              padding: 4,
            }}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </header>

      {/* Main Controller Content Area */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {activeGame === 'lobby' ? (
          !isLeader ? (
            /* AIRCONSOLE FRIEND'S WAITING CONTROLLER (Matching Friend Display Screenshot) */
            <div className="friend-waiting-view">
              {/* Profile Section: Avatar Circle with initial + Nickname with edit pencil */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  flex: 1,
                }}
              >
                <div
                  onClick={() => {
                    setEditNameInput(player?.name || '');
                    setShowProfileModal(true);
                  }}
                  style={{
                    width: 140,
                    height: 140,
                    borderRadius: '50%',
                    background: playerThemeColor,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '4.5rem',
                    fontWeight: 900,
                    color: '#fff',
                    boxShadow: `0 12px 35px ${playerThemeColor}55`,
                    cursor: 'pointer',
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    transition: 'transform 0.15s ease',
                  }}
                >
                  {playerInitial}
                </div>

                {/* Nickname with Edit Pencil */}
                <button
                  onClick={() => {
                    setEditNameInput(player?.name || '');
                    setShowProfileModal(true);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#fff',
                    fontSize: '1.25rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 12px',
                    borderRadius: 12,
                    userSelect: 'none',
                  }}
                >
                  <Edit3 size={18} color="rgba(255,255,255,0.7)" />
                  <span>{player?.name || 'Player'}</span>
                </button>
              </div>

              {/* Action Buttons: Help (?) and Leave (->]) */}
              <div
                className="friend-waiting-quick-actions"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 24,
                  margin: '12px 0',
                  zIndex: 10,
                }}
              >
                <button
                  onClick={() => setShowHelpModal(true)}
                  className="friend-waiting-circle-btn"
                  title="Help & How to Play"
                >
                  <HelpCircle size={22} />
                </button>
                <button
                  onClick={handleLeaveSession}
                  className="friend-waiting-circle-btn"
                  title="Leave Session"
                >
                  <LogOut size={22} />
                </button>
              </div>

              {/* Waiting & Interactive Honk Section */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 16,
                  flex: 1,
                  textAlign: 'center',
                }}
              >
                {/* Status Text: Waiting for [Host] to select a game */}
                <div
                  style={{
                    fontSize: '1.15rem',
                    fontWeight: 700,
                    color: '#e2e8f0',
                    letterSpacing: 0.2,
                    maxWidth: 290,
                    lineHeight: 1.4,
                  }}
                >
                  Waiting for <span style={{ color: '#00FF88', fontWeight: 900 }}>{leaderName}</span> to select a game
                </div>

                {/* Big Circular Honk / Buzzer Button */}
                <button
                  onClick={handleHonk}
                  className="honk-btn"
                  title="Tap to Honk on TV!"
                  style={{
                    width: 140,
                    height: 140,
                    borderRadius: '50%',
                    background: honkActive ? '#ffaa00' : '#2b2e3a',
                    border: honkActive ? '3px solid #ffe066' : '3px solid rgba(255,255,255,0.12)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    boxShadow: honkActive
                      ? '0 0 45px rgba(255, 170, 0, 0.85)'
                      : '0 12px 30px rgba(0,0,0,0.6), inset 0 2px 4px rgba(255,255,255,0.1)',
                    transition: 'all 0.12s ease',
                    transform: honkActive ? 'scale(0.92) rotate(-4deg)' : 'scale(1)',
                  }}
                >
                  <Megaphone
                    size={62}
                    color="#ffffff"
                    strokeWidth={2.4}
                    style={{
                      transform: 'rotate(-10deg)',
                      filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.4))',
                    }}
                  />
                </button>

                {/* Subtitle */}
                <div
                  style={{
                    fontSize: '0.9rem',
                    color: 'rgba(255,255,255,0.6)',
                    fontWeight: 500,
                  }}
                >
                  You can always honk if you are bored
                </div>

                {/* Interactive Couch Reactions Bar */}
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  {['🔥', '🚀', '🎉', '❤️', '👏', '⚡', '💩'].map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => handleSendReaction(emoji)}
                      className="remote-btn"
                      style={{ fontSize: '1.4rem', padding: '5px 8px', borderRadius: 10 }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : lobbyMode === 'waiting' ? (
            /* STAGE 1: AirConsole Lobby / Waiting Room View (Leader) */
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '24px 20px',
                textAlign: 'center',
              }}
            >
              <div style={{ margin: 'auto 0', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                {/* Large AirConsole Avatar Circle (Screenshot 3) */}
                <div
                  onClick={() => {
                    setEditNameInput(player?.name || '');
                    setShowProfileModal(true);
                  }}
                  style={{
                    width: 140,
                    height: 140,
                    borderRadius: '50%',
                    background: playerThemeColor,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '4.5rem',
                    fontWeight: 900,
                    color: '#fff',
                    boxShadow: `0 16px 40px ${playerThemeColor}44`,
                    cursor: 'pointer',
                    position: 'relative',
                    marginBottom: 18,
                  }}
                >
                  {playerInitial}
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 4,
                      right: 4,
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      background: '#1a1c23',
                      border: '2px solid rgba(255,255,255,0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Edit3 size={15} color="#fff" />
                  </div>
                </div>

                {/* Player Name */}
                <h2
                  onClick={() => {
                    setEditNameInput(player?.name || '');
                    setShowProfileModal(true);
                  }}
                  style={{
                    fontSize: '1.75rem',
                    fontWeight: 900,
                    color: '#fff',
                    marginBottom: 10,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  {player?.name}
                  <Edit3 size={18} color="var(--text-muted)" />
                </h2>

                <p style={{ color: '#94a3b8', fontSize: '1rem', marginBottom: 20 }}>
                  Wait for more players to join
                </p>

                {/* Connected players counter pill */}
                <div
                  style={{
                    background: '#242734',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 20,
                    padding: '6px 16px',
                    fontSize: '0.85rem',
                    color: '#00FF88',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#00FF88' }} />
                  {connectedPlayerCount} Player{connectedPlayerCount > 1 ? 's' : ''} in Room
                </div>
              </div>

              {/* Bottom Section: Start / D-Pad Remote for Leader */}
              <div style={{ width: '100%', maxWidth: 360, marginTop: 'auto', paddingBottom: 16 }}>
                <div style={{ fontSize: '0.95rem', color: '#94a3b8', marginBottom: 12 }}>
                  Has everyone joined?
                </div>
                <button
                  onClick={() => {
                    setLobbyMode('dpad');
                    if (navigator.vibrate) navigator.vibrate(30);
                  }}
                  className="arcade-btn"
                  style={{
                    width: '100%',
                    padding: '16px 24px',
                    borderRadius: 30,
                    background: '#00FF88',
                    color: '#030816',
                    fontSize: '1.15rem',
                    fontWeight: 900,
                    boxShadow: '0 8px 30px rgba(0, 255, 136, 0.4)',
                    border: 'none',
                  }}
                >
                  Yes, Navigate TV
                </button>
              </div>
            </div>
          ) : (
            /* STAGE 2: AirConsole TV D-Pad Remote View (Screenshot 4) */
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '12px 16px',
                textAlign: 'center',
              }}
            >
              {/* Profile Bar with Initial */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  marginTop: 4,
                  marginBottom: 10,
                }}
              >
                <div
                  onClick={() => {
                    setEditNameInput(player?.name || '');
                    setShowProfileModal(true);
                  }}
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    background: playerThemeColor,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.6rem',
                    fontWeight: 900,
                    color: '#fff',
                    cursor: 'pointer',
                    boxShadow: `0 4px 15px ${playerThemeColor}33`,
                  }}
                >
                  {playerInitial}
                </div>
                <div style={{ textAlign: 'left' }}>
                  <div
                    onClick={() => {
                      setEditNameInput(player?.name || '');
                      setShowProfileModal(true);
                    }}
                    style={{
                      fontSize: '1.1rem',
                      fontWeight: 800,
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <span>{player?.name}</span>
                    <Edit3 size={14} color="var(--text-muted)" />
                  </div>
                  <div style={{ fontSize: '0.75rem', color: isLeader ? '#FFD700' : 'var(--text-muted)' }}>
                    {isLeader ? '👑 TV Remote Leader' : `Player ${player?.playerIndex}`}
                  </div>
                </div>
              </div>

              {/* 5 Quick Action Buttons (Screenshot 4) */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  gap: 14,
                  margin: '4px 0 16px',
                }}
              >
                <button
                  onClick={() => setLobbyMode('waiting')}
                  className="airconsole-top-pill"
                  title="Waiting Room"
                  style={{ width: 44, height: 44, borderRadius: '50%' }}
                >
                  <Home size={18} color="#94a3b8" />
                </button>
                <button
                  onClick={handleQuickPlay}
                  className="airconsole-top-pill"
                  title="Quick Play"
                  style={{ width: 44, height: 44, borderRadius: '50%' }}
                >
                  <FastForward size={18} color="#00FF88" />
                </button>
                <button
                  onClick={() => setShowAddPlayersModal(true)}
                  className="airconsole-top-pill"
                  title="Add Players"
                  style={{ width: 44, height: 44, borderRadius: '50%' }}
                >
                  <UserPlus size={18} color="#00F0FF" />
                </button>
                <button
                  onClick={() => handleSendReaction('🔥')}
                  className="airconsole-top-pill"
                  title="Send Flame"
                  style={{ width: 44, height: 44, borderRadius: '50%', fontSize: '1.2rem' }}
                >
                  🔥
                </button>
                <button
                  onClick={() => handleSendReaction('🎉')}
                  className="airconsole-top-pill"
                  title="Send Party"
                  style={{ width: 44, height: 44, borderRadius: '50%', fontSize: '1.2rem' }}
                >
                  🎉
                </button>
              </div>

              {/* Highlighted Game Preview Pill */}
              <div
                style={{
                  background: '#232633',
                  border: `1px solid ${currentGame.borderColor || 'rgba(255,255,255,0.1)'}`,
                  borderRadius: 16,
                  padding: '8px 16px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  margin: '0 auto 12px',
                  maxWidth: 320,
                }}
              >
                <span style={{ fontSize: '1.4rem' }}>{currentGame.icon}</span>
                <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#fff' }}>
                  {currentGame.title}
                </span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    color: isPlayable ? '#00FF88' : '#ffaa00',
                    fontWeight: 700,
                  }}
                >
                  {isPlayable ? 'Ready' : `Need ${currentGame.minPlayers}P`}
                </span>
              </div>

              {/* AirConsole 5-Way Circular D-Pad Wheel (Screenshot 4) */}
              <div className="air-dpad-wheel">
                {/* Up */}
                <button
                  onClick={handlePrevGame}
                  className="air-dpad-btn up"
                  title="Up / Previous"
                >
                  <ChevronUp size={28} />
                </button>

                {/* Down */}
                <button
                  onClick={handleNextGame}
                  className="air-dpad-btn down"
                  title="Down / Next"
                >
                  <ChevronDown size={28} />
                </button>

                {/* Left */}
                <button
                  onClick={handlePrevGame}
                  className="air-dpad-btn left"
                  title="Previous Game"
                >
                  <ChevronLeft size={30} />
                </button>

                {/* Right */}
                <button
                  onClick={handleNextGame}
                  className="air-dpad-btn right"
                  title="Next Game"
                >
                  <ChevronRight size={30} />
                </button>

                {/* Center Enter Button */}
                <button
                  onClick={handleLaunchGame}
                  className="air-dpad-center"
                  title="Launch Game on TV"
                >
                  <CornerDownLeft size={32} />
                </button>
              </div>

              {/* Tip below D-Pad */}
              <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem', marginTop: 14 }}>
                ◀ / ▶ Navigate Games • ↵ Press Center to Launch on TV
              </div>
            </div>
          )
        ) : (
          /* STAGE 3: In-Game Custom Gamepads (Tank, Nitro, Pong, Quiz, Draw) */
          (() => {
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
          })()
        )}
      </main>

      {/* AirConsole 6-Tile Menu Modal (Screenshot 2) */}
      {showMenuModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(20, 22, 28, 0.96)',
            backdropFilter: 'blur(12px)',
            zIndex: 100,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '24px 20px',
          }}
        >
          {/* Header with Close ✕ */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
            <button
              onClick={() => setShowMenuModal(false)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#fff',
                cursor: 'pointer',
                padding: 8,
              }}
            >
              <X size={32} />
            </button>
          </div>

          {/* 6 Square Tiles Grid (Screenshot 2) */}
          <div className="airconsole-menu-grid">
            {/* Tile 1: Change Game */}
            <button
              onClick={handleReturnToLobby}
              className="airconsole-tile"
            >
              <RotateCcw size={32} />
              <span className="airconsole-tile-title">Change game</span>
            </button>

            {/* Tile 2: Add Players */}
            <button
              onClick={() => {
                setShowMenuModal(false);
                setShowAddPlayersModal(true);
              }}
              className="airconsole-tile"
            >
              <UserPlus size={32} />
              <span className="airconsole-tile-title">Add players</span>
            </button>

            {/* Tile 3: Profile */}
            <button
              onClick={() => {
                setShowMenuModal(false);
                setEditNameInput(player?.name || '');
                setShowProfileModal(true);
              }}
              className="airconsole-tile"
            >
              <User size={32} />
              <span className="airconsole-tile-title">Profile</span>
            </button>

            {/* Tile 4: Get Help */}
            <button
              onClick={() => {
                setShowMenuModal(false);
                setShowHelpModal(true);
              }}
              className="airconsole-tile"
            >
              <HelpCircle size={32} />
              <span className="airconsole-tile-title">Get Help</span>
            </button>

            {/* Tile 5: Leave Session */}
            <button
              onClick={handleLeaveSession}
              className="airconsole-tile"
              style={{ color: 'var(--neon-pink)' }}
            >
              <LogOut size={32} />
              <span className="airconsole-tile-title" style={{ color: 'var(--neon-pink)' }}>
                Leave session
              </span>
            </button>

            {/* Tile 6: Fullscreen / Haptics */}
            <button
              onClick={() => {
                handleFullscreen();
                if (navigator.vibrate) navigator.vibrate([20, 30, 40]);
              }}
              className="airconsole-tile"
            >
              <Maximize2 size={32} />
              <span className="airconsole-tile-title">Fullscreen</span>
            </button>
          </div>

          <div style={{ textAlign: 'center', fontSize: '0.75rem', color: '#64748b' }}>
            PlayPal Console • AirConsole Experience
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {showProfileModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 110,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => setShowProfileModal(false)}
        >
          <div
            className="glass-panel"
            style={{ width: '100%', maxWidth: 360, padding: 24, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Edit Profile</h3>
              <button
                onClick={() => setShowProfileModal(false)}
                style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', textAlign: 'left', marginBottom: 6 }}>
                  Nickname
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={editNameInput}
                  onChange={(e) => setEditNameInput(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: '#1a1c24',
                    border: '1px solid rgba(255,255,255,0.15)',
                    color: '#fff',
                    fontSize: '1rem',
                  }}
                  autoFocus
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: '#94a3b8', textAlign: 'left', marginBottom: 6 }}>
                  Pick Avatar
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
                  {['🚀', '⚡', '🦖', '👑', '🔮', '🐯', '🤖', '🍕', '🦊', '👾', '🎯', '💀'].map((av) => (
                    <button
                      type="button"
                      key={av}
                      onClick={() => setSelectedAvatar(av)}
                      style={{
                        fontSize: '1.4rem',
                        padding: '6px 2px',
                        borderRadius: 8,
                        background: selectedAvatar === av ? 'rgba(0, 255, 136, 0.25)' : 'rgba(255,255,255,0.05)',
                        border: selectedAvatar === av ? '2px solid #00FF88' : '1px solid rgba(255,255,255,0.08)',
                        cursor: 'pointer',
                      }}
                    >
                      {av}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="arcade-btn"
                style={{
                  width: '100%',
                  marginTop: 10,
                  background: '#00FF88',
                  color: '#030816',
                  fontWeight: 800,
                }}
              >
                Save Profile
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Players / QR Code Modal */}
      {showAddPlayersModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 110,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => setShowAddPlayersModal(false)}
        >
          <div
            className="glass-panel"
            style={{ width: '100%', maxWidth: 360, padding: 24, textAlign: 'center' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Add Friends</h3>
              <button
                onClick={() => setShowAddPlayersModal(false)}
                style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginBottom: 14 }}>
              Scan QR code to join Room <strong>{roomCode}</strong>
            </p>

            <div
              style={{
                background: '#fff',
                padding: 14,
                borderRadius: 16,
                display: 'inline-block',
                marginBottom: 16,
              }}
            >
              <QRCodeSVG
                value={`${window.location.origin}/controller?room=${roomCode}`}
                size={180}
                level="M"
              />
            </div>

            <button
              onClick={async () => {
                try {
                  const url = `${window.location.origin}/controller?room=${roomCode}`;
                  await navigator.clipboard.writeText(url);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                } catch (e) {}
              }}
              className="remote-btn"
              style={{
                width: '100%',
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                fontSize: '0.85rem',
              }}
            >
              {copiedLink ? <Check size={16} color="#00FF88" /> : <Copy size={16} />}
              {copiedLink ? 'Link Copied!' : 'Copy Controller Link'}
            </button>
          </div>
        </div>
      )}

      {/* Help Modal */}
      {showHelpModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 110,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => setShowHelpModal(false)}
        >
          <div
            className="glass-panel"
            style={{ width: '100%', maxWidth: 360, padding: 24, textAlign: 'left' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>PlayPal Help</h3>
              <button
                onClick={() => setShowHelpModal(false)}
                style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ fontSize: '0.85rem', color: '#94a3b8', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <strong style={{ color: '#fff' }}>📱 Controller Morphing:</strong> The controller automatically transforms into a steering wheel, tank joystick, pong slider, or quiz buzzer depending on the game on the TV!
              </div>
              <div>
                <strong style={{ color: '#fff' }}>👑 TV Remote:</strong> Player 1 controls the TV carousel with the 5-way D-Pad wheel. Press Left/Right to browse and Center Enter to launch!
              </div>
              <div>
                <strong style={{ color: '#fff' }}>⚡ Latency:</strong> Current connection ping is {ping ?? 5}ms.
              </div>
            </div>

            <button
              onClick={() => setShowHelpModal(false)}
              className="arcade-btn"
              style={{ width: '100%', marginTop: 18, background: '#252834', color: '#fff' }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
