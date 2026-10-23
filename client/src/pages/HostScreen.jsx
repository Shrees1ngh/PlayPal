import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { socket, measurePing } from '../socket';
import { GAMES, getGameById } from '../games/registry';
import sfx from '../utils/sfx';
import { Users, Wifi, Play, Sparkles, Gamepad2, Zap, Copy, Check, ExternalLink, Crosshair, X, Volume2, VolumeX, Crown, RotateCcw, Maximize2, Minimize2, Info, HelpCircle, FastForward, Monitor } from 'lucide-react';

export default function HostScreen() {
  const [roomCode, setRoomCode] = useState('');
  const [lanIp, setLanIp] = useState('localhost');
  const [players, setPlayers] = useState([]);
  const [activeGame, setActiveGame] = useState('lobby'); // 'lobby' | 'playground' | 'reaction'
  const [hostPing, setHostPing] = useState(null);
  const [copied, setCopied] = useState(false);
  const [serverStatus, setServerStatus] = useState('connecting');
  const [errorMessage, setErrorMessage] = useState('');
  const [isOwner, setIsOwner] = useState(true);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinInputCode, setJoinInputCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [isMuted, setIsMuted] = useState(() => sfx.isMuted());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedGameForInfo, setSelectedGameForInfo] = useState(null);
  const [partyScores, setPartyScores] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('playpal_party_scores') || '{}');
    } catch (e) {
      return {};
    }
  });

  const [highlightedGameId, setHighlightedGameId] = useState('pong');
  const [highlightedByPlayer, setHighlightedByPlayer] = useState(null);
  const [reactions, setReactions] = useState([]);
  const [activeHonk, setActiveHonk] = useState(null);

  const prevPlayerCountRef = useRef(0);

  // Discover server and create or reclaim room
  useEffect(() => {
    // 1. Fetch server config for detected LAN IP (preserves local dev, avoids mixed-content on HTTPS)
    const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const isLocalhostEnv = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const rawServerUrl = import.meta.env.VITE_SOCKET_URL
      ? import.meta.env.VITE_SOCKET_URL
      : (!isHttps && isLocalhostEnv ? `http://${window.location.hostname}:3001` : '');
    const serverUrl = rawServerUrl.replace(/\/+$/, '');

    fetch(`${serverUrl}/api/config`)
      .then((res) => res.json())
      .then((data) => {
        if (data.lanIp) setLanIp(data.lanIp);
      })
      .catch(() => {});

    // 2. Create or reclaim existing room on socket, or join as secondary display
    const setupRoom = () => {
      const urlParams = new URLSearchParams(window.location.search);
      const requestedRoom = (urlParams.get('room') || urlParams.get('roomCode') || '').toUpperCase().trim();
      const savedToken = sessionStorage.getItem('playpal_host_token');
      const savedRoom = sessionStorage.getItem('playpal_host_room');

      // If URL explicitly requests a specific room code that differs from our saved host room:
      if (requestedRoom && requestedRoom !== savedRoom) {
        socket.emit('room:join_display', { roomCode: requestedRoom }, (res) => {
          if (res?.success) {
            setRoomCode(res.roomCode);
            setIsOwner(false);
            if (res.lanIp) setLanIp(res.lanIp);
            if (res.players) {
              setPlayers(res.players);
              prevPlayerCountRef.current = res.players.length;
            }
            if (res.activeGame) setActiveGame(res.activeGame);
            setServerStatus('connected');
          } else {
            setServerStatus('error');
            setErrorMessage(res?.error || 'Room not found.');
          }
        });
        return;
      }

      // Otherwise create or reclaim room as owner
      socket.emit('room:create', { hostToken: savedToken, roomCode: savedRoom }, (res) => {
        if (res?.success) {
          sessionStorage.setItem('playpal_host_token', res.hostToken);
          sessionStorage.setItem('playpal_host_room', res.roomCode);
          setRoomCode(res.roomCode);
          setIsOwner(res.isOwner !== false);
          if (res.lanIp) setLanIp(res.lanIp);
          if (res.players) {
            setPlayers(res.players);
            prevPlayerCountRef.current = res.players.length;
          }
          if (res.activeGame) setActiveGame(res.activeGame);
          setServerStatus('connected');
        }
      });
    };

    if (socket.connected) {
      setupRoom();
    } else {
      socket.on('connect', setupRoom);
    }

    // 3. Listen to player roster changes & play join chime
    socket.on('room:players_updated', ({ players: updatedPlayers }) => {
      if (updatedPlayers.length > prevPlayerCountRef.current) {
        sfx.playerJoin();
      }
      prevPlayerCountRef.current = updatedPlayers.length;
      setPlayers(updatedPlayers);
    });

    // 4. Synchronize game switches across all displays and controllers
    socket.on('game:changed', ({ gameId }) => {
      setActiveGame(gameId);
    });

    // 5. AirConsole-style TV navigation from phone master remote
    const handleMenuNav = ({ action, gameId, byPlayer }) => {
      if (action === 'HIGHLIGHT') {
        setHighlightedGameId(gameId);
        if (byPlayer) setHighlightedByPlayer(byPlayer);
        sfx.menuTick();
        const cardElem = document.getElementById(`game-card-${gameId}`);
        if (cardElem) {
          cardElem.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
      }
    };
    socket.on('room:menu_navigated', handleMenuNav);

    // 6. Interactive Couch Party Reactions
    const handleReaction = (reaction) => {
      sfx.reactionPop();
      setReactions((prev) => [...prev.slice(-15), reaction]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
      }, 3500);
    };
    socket.on('party:reaction', handleReaction);

    // 7. Waiting Friends Honk / Horn
    const handleHonk = (honkData) => {
      sfx.honk();
      setActiveHonk(honkData);
      setTimeout(() => {
        setActiveHonk((curr) => (curr?.id === honkData.id ? null : curr));
      }, 2500);
    };
    socket.on('party:honk', handleHonk);

    // 8. Ping ticker
    const pingInterval = setInterval(() => {
      if (socket.connected) {
        measurePing((latency) => setHostPing(latency));
      }
    }, 4000);

    return () => {
      socket.off('connect', setupRoom);
      socket.off('room:players_updated');
      socket.off('game:changed');
      socket.off('room:menu_navigated', handleMenuNav);
      socket.off('party:reaction', handleReaction);
      socket.off('party:honk', handleHonk);
      clearInterval(pingInterval);
    };
  }, []);

  // Compute join URL for QR code & mobile browsers:
  // Works both in local development (LAN IP) and in production (HTTPS domain)
  const isLocalhost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const clientOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const joinProto = typeof window !== 'undefined' ? window.location.protocol : 'http:';
  const joinPort = typeof window !== 'undefined' ? window.location.port : '5173';
  const joinBase = isLocalhost && lanIp !== 'localhost'
    ? `${joinProto}//${lanIp}:${joinPort || 5173}`
    : clientOrigin;
  const joinUrl = `${joinBase}/controller?room=${roomCode}`;

  const copyJoinUrl = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(joinUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (e) {}
  };

  const handleLaunchGame = (gameId) => {
    sfx.gameStart();
    setActiveGame(gameId);
    socket.emit('room:set_game', { gameId });
  };

  const handleQuickPlay = () => {
    const connectedCount = players.filter((p) => p.connected).length;
    // Find first playable game (excluding test playground)
    const playable = GAMES.find((g) => connectedCount >= g.minPlayers && g.id !== 'playground');
    if (playable) {
      handleLaunchGame(playable.id);
    } else {
      // Default to Nitro Mayhem 3D Canyon Drift racer
      handleLaunchGame('nitro');
    }
  };

  const handleBackToLobby = () => {
    setActiveGame('lobby');
    socket.emit('room:set_game', { gameId: 'lobby' });
  };

  const handleToggleMute = () => {
    const nextMuted = sfx.toggleMute();
    setIsMuted(nextMuted);
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleGameWin = ({ winnerId, winnerName }) => {
    if (!winnerId) return;
    setPartyScores((prev) => {
      const updated = { ...prev };
      const current = updated[winnerId] || { name: winnerName, crowns: 0 };
      updated[winnerId] = {
        name: winnerName || current.name,
        crowns: current.crowns + 1,
      };
      try {
        sessionStorage.setItem('playpal_party_scores', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  };

  const handleResetPartyScores = () => {
    setPartyScores({});
    try {
      sessionStorage.removeItem('playpal_party_scores');
    } catch (e) {}
  };

  return (
    <div style={{ maxWidth: 1300, margin: '0 auto', padding: '24px 32px', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Top Navbar */}
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <a
          href="/"
          title="Back to PlayPal Home"
          style={{ display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none', color: 'inherit' }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              background: 'linear-gradient(135deg, #00F0FF, #FF007F)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 20px rgba(0, 240, 255, 0.4)',
            }}
          >
            <Gamepad2 size={26} color="#030816" />
          </div>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 900, letterSpacing: -0.5 }}>
              Play<span style={{ color: 'var(--neon-cyan)' }}>Pal</span>
            </h1>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Party Gaming Screen • Real-Time Mobile Controllers</p>
          </div>
        </a>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {/* Sound Mute Toggle */}
          <button
            onClick={handleToggleMute}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 12px' }}
            title={isMuted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {isMuted ? <VolumeX size={18} color="var(--text-muted)" /> : <Volume2 size={18} color="var(--neon-green)" />}
          </button>

          {/* Fullscreen Toggle */}
          <button
            onClick={handleToggleFullscreen}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 12px' }}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen (TV/Display Mode)'}
          >
            {isFullscreen ? <Minimize2 size={18} color="var(--neon-cyan)" /> : <Maximize2 size={18} color="var(--neon-cyan)" />}
          </button>

          <div className="glass-panel" style={{ padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: serverStatus === 'connected' ? 'var(--neon-green)' : 'var(--neon-yellow)',
                boxShadow: serverStatus === 'connected' ? '0 0 10px var(--neon-green)' : 'none',
              }}
            />
            <span className="mono" style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              {serverStatus === 'connected' ? `Ping: ${hostPing ?? 1}ms` : 'Connecting...'}
            </span>
          </div>

          {/* Secondary Display Indicator or Switcher */}
          {!isOwner ? (
            <div
              className="glass-panel"
              style={{
                padding: '6px 14px',
                background: 'rgba(0, 240, 255, 0.12)',
                border: '1px solid var(--neon-cyan)',
                color: 'var(--neon-cyan)',
                fontSize: '0.82rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Monitor size={15} /> SYNCED SECONDARY DISPLAY
            </div>
          ) : null}

          <button
            onClick={() => {
              setJoinInputCode('');
              setJoinError('');
              setShowJoinModal(true);
            }}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 14px', fontSize: '0.85rem' }}
            title="Join an existing room as a synchronized secondary display"
          >
            <Monitor size={16} /> {isOwner ? 'Connect Secondary Screen' : 'Switch Room'}
          </button>

          <a
            href={`/controller?room=${roomCode}&player=${players.length + 1}`}
            target="_blank"
            rel="noreferrer"
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 16px', fontSize: '0.85rem' }}
          >
            <ExternalLink size={16} /> Open Test Controller
          </a>
        </div>
      </header>

      {/* Main Content View */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {serverStatus === 'error' && (
          <div
            className="glass-panel glow-pink"
            style={{
              padding: '24px 32px',
              borderRadius: 20,
              maxWidth: 500,
              margin: '60px auto',
              textAlign: 'center',
              border: '2px solid var(--neon-pink)',
            }}
          >
            <h3 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--neon-pink)', marginBottom: 12 }}>
              Connection Error
            </h3>
            <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
              {errorMessage || 'Failed to connect to room. Please check the room code and try again.'}
            </p>
            <button
              className="arcade-btn"
              onClick={() => {
                window.location.href = '/host';
              }}
            >
              Create New Room
            </button>
          </div>
        )}

        {serverStatus !== 'error' && activeGame !== 'lobby' && (() => {
          const game = getGameById(activeGame);
          if (!game) return null;
          const Component = game.HostComponent;
          return (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative' }}>
              {!isOwner && activeGame !== 'pong' && activeGame !== 'nitro' && (
                <div
                  style={{
                    background: 'rgba(255, 180, 0, 0.12)',
                    borderBottom: '1px solid rgba(255, 180, 0, 0.4)',
                    color: 'var(--neon-yellow)',
                    padding: '8px 16px',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    textAlign: 'center',
                    letterSpacing: 0.5,
                  }}
                >
                  ⚡ Multi-screen synchronized state is active for Pong Arena and Nitro Racing. {game.name} is currently running primarily on the main host screen.
                </div>
              )}
              <Component players={players} socket={socket} onBackToLobby={handleBackToLobby} onGameWin={handleGameWin} isOwner={isOwner} />
            </div>
          );
        })()}

        {activeGame === 'lobby' && (
          <div style={{ display: 'grid', gridTemplateColumns: '420px 1fr', gap: 32, flex: 1, alignItems: 'stretch' }}>
            {/* Left Card: Room Code & QR Scanner */}
            <div className="glass-panel" style={{ padding: 32, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--neon-cyan)', fontSize: '0.85rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 8 }}>
                  <Wifi size={14} /> Scan with Mobile Phone
                </div>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: 16 }}>
                  Join Game Room
                </h2>

                {/* Big 4-Letter Room Code */}
                <div
                  className="mono glow-cyan"
                  style={{
                    background: 'rgba(0, 240, 255, 0.08)',
                    border: '2px solid var(--neon-cyan)',
                    borderRadius: 16,
                    padding: '12px 28px',
                    fontSize: '3.2rem',
                    fontWeight: 900,
                    letterSpacing: 8,
                    color: 'var(--neon-cyan)',
                    marginBottom: 24,
                    display: 'inline-block',
                  }}
                >
                  {roomCode || '....'}
                </div>

                {/* QR Code Container */}
                <div
                  style={{
                    background: '#fff',
                    padding: 16,
                    borderRadius: 20,
                    boxShadow: '0 10px 30px rgba(0,0,0,0.6)',
                    display: 'inline-block',
                    marginBottom: 20,
                  }}
                >
                  {roomCode ? (
                    <QRCodeSVG
                      value={joinUrl}
                      size={210}
                      level="M"
                      includeMargin={false}
                    />
                  ) : (
                    <div style={{ width: 210, height: 210, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
                      Generating...
                    </div>
                  )}
                </div>

                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                  Or type URL into mobile browser:
                </div>

                <div
                  className="mono"
                  style={{
                    background: 'rgba(0,0,0,0.4)',
                    padding: '8px 14px',
                    borderRadius: 10,
                    fontSize: '0.8rem',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    wordBreak: 'break-all',
                  }}
                >
                  <span>{joinUrl}</span>
                  <button onClick={copyJoinUrl} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--neon-cyan)', padding: 4 }}>
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                </div>
              </div>

              <div style={{ marginTop: 20, fontSize: '0.8rem', color: 'var(--text-muted)', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 16, width: '100%' }}>
                💡 Tip: Ensure phone & laptop are on the same Wi-Fi network!
              </div>
            </div>

            {/* Right Card: Connected Players & Game Catalogue */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {/* Connected Players Section */}
              <div className="glass-panel" style={{ padding: 28 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Users size={22} color="var(--neon-green)" />
                    <h3 style={{ fontSize: '1.3rem', fontWeight: 800 }}>
                      Connected Players ({players.length})
                    </h3>
                  </div>
                  {players.length === 0 ? (
                    <span className="mono animate-pulse-glow" style={{ fontSize: '0.85rem', color: 'var(--neon-yellow)' }}>
                      Waiting for phones to connect...
                    </span>
                  ) : (
                    (() => {
                      const leader = players.find((p) => p.isLeader || p.playerIndex === 1) || players[0];
                      return leader ? (
                        <div
                          style={{
                            fontSize: '0.8rem',
                            background: 'rgba(255, 215, 0, 0.12)',
                            border: '1px solid rgba(255, 215, 0, 0.4)',
                            color: '#FFD700',
                            padding: '4px 12px',
                            borderRadius: 20,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <span>👑</span>
                          <span><strong>{leader.name}</strong> controls TV Remote</span>
                        </div>
                      ) : null;
                    })()
                  )}
                </div>

                {players.length === 0 ? (
                  <div
                    style={{
                      border: '2px dashed rgba(255,255,255,0.1)',
                      borderRadius: 16,
                      padding: 40,
                      textAlign: 'center',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>📱</div>
                    <p style={{ fontSize: '1.05rem', fontWeight: 600, color: '#fff', marginBottom: 6 }}>
                      No controllers connected yet
                    </p>
                    <p style={{ fontSize: '0.9rem' }}>
                      Scan the QR code on the left with any phone camera to jump right in.
                    </p>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 16 }}>
                    {players.map((p) => {
                      const playerCrowns = partyScores[p.id]?.crowns || 0;
                      return (
                        <div
                          key={p.id}
                          className="glass-panel"
                          style={{
                            padding: 16,
                            borderRadius: 16,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 14,
                            borderLeft: `5px solid ${p.color}`,
                            background: p.bg || 'rgba(255,255,255,0.03)',
                          }}
                        >
                          <div
                            style={{
                              width: 48,
                              height: 48,
                              borderRadius: 14,
                              background: `${p.color}33`,
                              border: `2px solid ${p.color}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '1.6rem',
                            }}
                          >
                            {p.avatar}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontWeight: 800, fontSize: '1.05rem', color: p.color, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {p.name}
                              </span>
                              {(p.isLeader || (p.playerIndex === 1 && !players.some((x) => x.isLeader && x.id !== p.id))) && (
                                <span
                                  style={{
                                    fontSize: '0.65rem',
                                    background: 'rgba(255, 215, 0, 0.18)',
                                    border: '1px solid rgba(255, 215, 0, 0.5)',
                                    color: '#FFD700',
                                    padding: '2px 6px',
                                    borderRadius: 6,
                                    fontWeight: 900,
                                    letterSpacing: 0.5,
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  👑 VIP REMOTE
                                </span>
                              )}
                              {playerCrowns > 0 && (
                                <span
                                  title={`${playerCrowns} Tournament Crowns`}
                                  style={{
                                    fontSize: '0.72rem',
                                    background: 'rgba(255, 230, 0, 0.15)',
                                    border: '1px solid rgba(255, 230, 0, 0.4)',
                                    color: 'var(--neon-yellow)',
                                    padding: '1px 6px',
                                    borderRadius: 8,
                                    fontWeight: 900,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 2,
                                  }}
                                >
                                  👑 {playerCrowns}
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                              <span
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: '50%',
                                  background: p.connected ? 'var(--neon-green)' : '#ff4d4f',
                                }}
                              />
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                Player {p.playerIndex} • {p.connected ? 'Ready' : 'Disconnected'}
                              </span>
                            </div>
                          </div>

                          {isOwner && (
                            <button
                              onClick={() => socket.emit('room:kick_player', { targetPlayerId: p.id })}
                              title={`Remove ${p.name}`}
                              style={{
                                background: 'rgba(255, 0, 85, 0.08)',
                                border: '1px solid rgba(255, 0, 85, 0.2)',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: '4px 6px',
                                borderRadius: 8,
                                display: 'flex',
                                alignItems: 'center',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--neon-pink)')}
                              onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Party Tournament Standings Banner (if any player has crowns) */}
              {Object.values(partyScores).some((s) => s.crowns > 0) && (
                <div
                  className="glass-panel"
                  style={{
                    padding: '12px 20px',
                    borderRadius: 16,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'linear-gradient(90deg, rgba(255, 230, 0, 0.1), rgba(0, 240, 255, 0.05))',
                    border: '1px solid rgba(255, 230, 0, 0.35)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Crown size={22} color="var(--neon-yellow)" />
                    <div>
                      <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#fff' }}>
                        Party Tournament Standings
                      </span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginLeft: 8 }}>
                        Crowns won across game rounds
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {players
                        .filter((p) => (partyScores[p.id]?.crowns || 0) > 0)
                        .sort((a, b) => (partyScores[b.id]?.crowns || 0) - (partyScores[a.id]?.crowns || 0))
                        .map((p) => (
                          <span
                            key={p.id}
                            className="mono"
                            style={{
                              fontSize: '0.85rem',
                              fontWeight: 800,
                              color: p.color,
                              background: 'rgba(0,0,0,0.4)',
                              padding: '4px 10px',
                              borderRadius: 8,
                              border: '1px solid rgba(255,255,255,0.08)',
                            }}
                          >
                            {p.avatar} {p.name}: 👑{partyScores[p.id]?.crowns}
                          </span>
                        ))}
                    </div>
                    <button
                      onClick={handleResetPartyScores}
                      title="Reset Tournament Crowns"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        padding: 4,
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <RotateCcw size={14} />
                    </button>
                  </div>
                </div>
              )}

              {/* Game Catalogue Section */}
              <div className="glass-panel" style={{ padding: 28, flex: 1, display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Sparkles size={22} color="var(--neon-cyan)" />
                    <h3 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Game Library ({GAMES.length})</h3>
                  </div>

                  <button
                    onClick={handleQuickPlay}
                    className="arcade-btn"
                    style={{
                      padding: '8px 18px',
                      fontSize: '0.85rem',
                      background: 'linear-gradient(135deg, #00FF88, #00B359)',
                      color: '#030816',
                    }}
                  >
                    <FastForward size={16} /> Quick Play
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, flex: 1 }}>
                  {GAMES.map((game) => {
                    const connectedCount = players.filter((p) => p.connected).length;
                    const canLaunch = connectedCount >= game.minPlayers || (game.id === 'nitro' && isOwner);
                    const isHighlighted = game.id === highlightedGameId;

                    return (
                      <div
                        key={game.id}
                        id={`game-card-${game.id}`}
                        className="glass-panel"
                        style={{
                          padding: 24,
                          borderRadius: 18,
                          border: isHighlighted
                            ? `2px solid ${highlightedByPlayer?.color || 'var(--neon-cyan)'}`
                            : `1px solid ${game.borderColor}`,
                          boxShadow: isHighlighted
                            ? `0 0 28px ${highlightedByPlayer?.color ? highlightedByPlayer.color + '55' : 'rgba(0, 240, 255, 0.4)'}`
                            : 'none',
                          transform: isHighlighted ? 'scale(1.02)' : 'scale(1)',
                          transition: 'all 0.25s ease',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          position: 'relative',
                          overflow: 'hidden',
                        }}
                      >
                        <div>
                          {isHighlighted && (
                            <div
                              style={{
                                marginBottom: 12,
                                padding: '5px 12px',
                                borderRadius: 8,
                                background: highlightedByPlayer?.color ? `${highlightedByPlayer.color}22` : 'rgba(0, 240, 255, 0.15)',
                                border: `1px solid ${highlightedByPlayer?.color || 'var(--neon-cyan)'}`,
                                color: highlightedByPlayer?.color || 'var(--neon-cyan)',
                                fontSize: '0.78rem',
                                fontWeight: 800,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <span>👑</span>
                              <span>{highlightedByPlayer ? `${highlightedByPlayer.name} selected on phone remote` : 'Selected on Phone Remote'}</span>
                            </div>
                          )}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                            <span style={{ fontSize: '2.5rem' }}>{game.icon}</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <button
                                onClick={() => setSelectedGameForInfo(game)}
                                title="View Game Instructions"
                                style={{
                                  background: 'rgba(255, 255, 255, 0.08)',
                                  border: 'none',
                                  borderRadius: 8,
                                  color: 'var(--text-muted)',
                                  cursor: 'pointer',
                                  padding: '4px 6px',
                                  display: 'flex',
                                  alignItems: 'center',
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.color = '#fff')}
                                onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
                              >
                                <Info size={16} />
                              </button>
                              <span
                                className="mono"
                                style={{
                                  background: 'rgba(255, 255, 255, 0.08)',
                                  color: game.color,
                                  padding: '4px 10px',
                                  borderRadius: 8,
                                  fontSize: '0.75rem',
                                  fontWeight: 800,
                                }}
                              >
                                {game.badge}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
                            <h4 style={{ fontSize: '1.35rem', fontWeight: 800 }}>{game.title}</h4>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                              👥 {game.minPlayers === game.maxPlayers ? `${game.minPlayers}P` : `${game.minPlayers}-${game.maxPlayers}P`}
                            </span>
                          </div>
                          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.5 }}>
                            {game.description}
                          </p>

                          {game.id === 'nitro' && connectedCount > 4 && (
                            <div
                              style={{
                                marginTop: 12,
                                padding: '8px 12px',
                                borderRadius: 10,
                                background: 'rgba(255, 170, 0, 0.12)',
                                border: '1px solid rgba(255, 170, 0, 0.35)',
                                color: '#ffaa00',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              <Info size={15} style={{ flexShrink: 0 }} />
                              <span>Max 4 racers in Nitro Mayhem. Additional players will spectate.</span>
                            </div>
                          )}
                        </div>

                        {isOwner ? (
                          <button
                            className={game.buttonClass}
                            style={{
                              marginTop: 20,
                              width: '100%',
                              opacity: canLaunch ? 1 : 0.6,
                              cursor: canLaunch ? 'pointer' : 'not-allowed',
                              ...game.buttonStyle,
                            }}
                            onClick={() => handleLaunchGame(game.id)}
                            disabled={!canLaunch}
                          >
                            <Play size={18} /> {canLaunch ? (connectedCount === 0 && game.id === 'nitro' ? 'Test Drive 3D Prototype' : `Launch ${game.title}`) : `Need ${game.minPlayers}+ Players (${connectedCount}/${game.minPlayers})`}
                          </button>
                        ) : (
                          <button
                            className={game.buttonClass}
                            style={{
                              marginTop: 20,
                              width: '100%',
                              opacity: 0.65,
                              cursor: 'default',
                              ...game.buttonStyle,
                            }}
                            disabled={true}
                          >
                            Waiting for Room Owner to Launch
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Game Instructions Modal */}
        {selectedGameForInfo && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(3, 8, 22, 0.85)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 100,
              padding: 24,
            }}
            onClick={() => setSelectedGameForInfo(null)}
          >
            <div
              className="glass-panel"
              style={{
                maxWidth: 520,
                width: '100%',
                padding: 32,
                borderRadius: 24,
                border: `2px solid ${selectedGameForInfo.color}`,
                boxShadow: `0 20px 60px rgba(0,0,0,0.8), 0 0 40px ${selectedGameForInfo.color}33`,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: '2.5rem' }}>{selectedGameForInfo.icon}</span>
                  <div>
                    <h3 style={{ fontSize: '1.6rem', fontWeight: 900 }}>{selectedGameForInfo.title}</h3>
                    <span className="mono" style={{ fontSize: '0.8rem', color: selectedGameForInfo.color, fontWeight: 700 }}>
                      {selectedGameForInfo.badge} • {selectedGameForInfo.minPlayers}-{selectedGameForInfo.maxPlayers} PLAYERS
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedGameForInfo(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: 6,
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <p style={{ color: '#fff', fontSize: '1rem', lineHeight: 1.5, marginBottom: 20 }}>
                {selectedGameForInfo.description}
              </p>

              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--neon-cyan)', marginBottom: 12 }}>
                How to Play:
              </h4>
              <ul style={{ paddingLeft: 20, color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.8, marginBottom: 28 }}>
                {(selectedGameForInfo.instructions || []).map((step, idx) => (
                  <li key={idx} style={{ marginBottom: 4 }}>
                    {step}
                  </li>
                ))}
              </ul>

              <div style={{ display: 'flex', gap: 12 }}>
                <button
                  className="arcade-btn"
                  style={{ flex: 1, ...selectedGameForInfo.buttonStyle }}
                  onClick={() => {
                    handleLaunchGame(selectedGameForInfo.id);
                    setSelectedGameForInfo(null);
                  }}
                  disabled={players.filter((p) => p.connected).length < selectedGameForInfo.minPlayers}
                >
                  <Play size={18} /> Launch Now
                </button>
                <button
                  className="arcade-btn arcade-btn-secondary"
                  onClick={() => setSelectedGameForInfo(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Join as Secondary Display Modal */}
        {showJoinModal && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(3, 8, 22, 0.85)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 100,
              padding: 24,
            }}
            onClick={() => setShowJoinModal(false)}
          >
            <div
              className="glass-panel"
              style={{
                maxWidth: 440,
                width: '100%',
                padding: 32,
                borderRadius: 24,
                border: '2px solid var(--neon-cyan)',
                boxShadow: '0 20px 60px rgba(0,0,0,0.8), 0 0 40px rgba(0,240,255,0.2)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <h3 style={{ fontSize: '1.4rem', fontWeight: 900 }}>Join Room Display</h3>
                <button
                  onClick={() => setShowJoinModal(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
                >
                  <X size={20} />
                </button>
              </div>

              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: 20 }}>
                Enter the 4-letter room code shown on the primary laptop to connect this screen as a synchronized secondary display.
              </p>

              {joinError && (
                <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(255, 0, 85, 0.15)', border: '1px solid var(--neon-pink)', color: 'var(--neon-pink)', fontSize: '0.85rem', marginBottom: 16 }}>
                  {joinError}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = joinInputCode.toUpperCase().trim();
                  if (!clean) return;
                  setJoinError('');
                  socket.emit('room:join_display', { roomCode: clean }, (res) => {
                    if (res?.success) {
                      setRoomCode(res.roomCode);
                      setIsOwner(false);
                      if (res.players) setPlayers(res.players);
                      if (res.activeGame) setActiveGame(res.activeGame);
                      setShowJoinModal(false);
                      window.history.pushState({}, '', `/host?room=${res.roomCode}`);
                    } else {
                      setJoinError(res?.error || 'Room not found.');
                    }
                  });
                }}
              >
                <input
                  type="text"
                  maxLength={6}
                  placeholder="e.g. ABCD"
                  value={joinInputCode}
                  onChange={(e) => setJoinInputCode(e.target.value.toUpperCase())}
                  className="mono"
                  style={{
                    width: '100%',
                    padding: '12px 16px',
                    fontSize: '1.6rem',
                    textAlign: 'center',
                    fontWeight: 900,
                    letterSpacing: 4,
                    borderRadius: 12,
                    background: 'rgba(0, 0, 0, 0.4)',
                    border: '2px solid var(--neon-cyan)',
                    color: '#fff',
                    marginBottom: 20,
                  }}
                  autoFocus
                />

                <div style={{ display: 'flex', gap: 12 }}>
                  <button type="submit" className="arcade-btn" style={{ flex: 1 }}>
                    <Monitor size={18} /> Connect Display
                  </button>
                  <button
                    type="button"
                    className="arcade-btn arcade-btn-secondary"
                    onClick={() => setShowJoinModal(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* Couch Reactions Float Animation Overlay */}
      {reactions.length > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            left: 0,
            right: 0,
            height: '70vh',
            pointerEvents: 'none',
            zIndex: 9999,
            overflow: 'hidden',
          }}
        >
          {reactions.map((r) => (
            <div
              key={r.id}
              className="party-reaction-bubble"
              style={{
                position: 'absolute',
                bottom: 0,
                left: `${r.x}%`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span style={{ fontSize: '3.2rem', filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.6))' }}>
                {r.emoji}
              </span>
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  color: r.player?.color || '#fff',
                  background: 'rgba(5, 10, 25, 0.85)',
                  padding: '2px 8px',
                  borderRadius: 10,
                  border: `1px solid ${r.player?.color || 'rgba(255,255,255,0.2)'}`,
                  whiteSpace: 'nowrap',
                }}
              >
                {r.player?.name}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Active Honk Overlay Notification */}
      {activeHonk && (
        <div
          style={{
            position: 'fixed',
            top: 28,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'linear-gradient(135deg, rgba(255, 170, 0, 0.95), rgba(255, 51, 102, 0.95))',
            color: '#fff',
            padding: '12px 28px',
            borderRadius: 30,
            boxShadow: '0 12px 40px rgba(255, 170, 0, 0.6)',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            zIndex: 10000,
            animation: 'pulseGlow 0.4s infinite ease-in-out',
            border: '2px solid #fff',
          }}
        >
          <span style={{ fontSize: '2rem' }}>📢</span>
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.2rem', letterSpacing: 0.5 }}>
              HONK HONK!
            </div>
            <div style={{ fontSize: '0.82rem', opacity: 0.95 }}>
              <strong>{activeHonk.player?.name}</strong> is waiting for you to pick a game!
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
