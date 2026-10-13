import React, { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { socket, measurePing } from '../socket';
import { GAMES, getGameById } from '../games/registry';
import sfx from '../utils/sfx';
import { Users, Wifi, Play, Sparkles, Gamepad2, Zap, Copy, Check, ExternalLink, Crosshair, X, Volume2, VolumeX, Crown, RotateCcw } from 'lucide-react';

export default function HostScreen() {
  const [roomCode, setRoomCode] = useState('');
  const [lanIp, setLanIp] = useState('localhost');
  const [players, setPlayers] = useState([]);
  const [activeGame, setActiveGame] = useState('lobby'); // 'lobby' | 'playground' | 'reaction'
  const [hostPing, setHostPing] = useState(null);
  const [copied, setCopied] = useState(false);
  const [serverStatus, setServerStatus] = useState('connecting');
  const [isMuted, setIsMuted] = useState(() => sfx.isMuted());
  const [partyScores, setPartyScores] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('playpal_party_scores') || '{}');
    } catch (e) {
      return {};
    }
  });

  const prevPlayerCountRef = useRef(0);

  // Discover server and create or reclaim room
  useEffect(() => {
    // 1. Fetch server config for detected LAN IP (falls back gracefully)
    const serverUrl = import.meta.env.VITE_SOCKET_URL || `http://${window.location.hostname}:3001`;
    fetch(`${serverUrl}/api/config`)
      .then((res) => res.json())
      .then((data) => {
        if (data.lanIp) setLanIp(data.lanIp);
      })
      .catch(() => {});

    // 2. Create or reclaim existing room on socket
    const setupRoom = () => {
      const savedToken = sessionStorage.getItem('playpal_host_token');
      const savedRoom = sessionStorage.getItem('playpal_host_room');

      socket.emit('room:create', { hostToken: savedToken, roomCode: savedRoom }, (res) => {
        if (res?.success) {
          sessionStorage.setItem('playpal_host_token', res.hostToken);
          sessionStorage.setItem('playpal_host_room', res.roomCode);
          setRoomCode(res.roomCode);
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

    // 4. Ping ticker
    const pingInterval = setInterval(() => {
      if (socket.connected) {
        measurePing((latency) => setHostPing(latency));
      }
    }, 4000);

    return () => {
      socket.off('connect', setupRoom);
      socket.off('room:players_updated');
      clearInterval(pingInterval);
    };
  }, []);

  // Compute join URL for QR code & mobile browsers:
  // Works both in local development (LAN IP) and in production (HTTPS domain)
  const isLocalhost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const clientOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const joinBase = isLocalhost && lanIp !== 'localhost'
    ? `http://${lanIp}:${window.location.port || 5173}`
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

  const handleBackToLobby = () => {
    setActiveGame('lobby');
    socket.emit('room:set_game', { gameId: 'lobby' });
  };

  const handleToggleMute = () => {
    const nextMuted = sfx.toggleMute();
    setIsMuted(nextMuted);
  };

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
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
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
        </div>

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
        {activeGame !== 'lobby' && (() => {
          const game = getGameById(activeGame);
          if (!game) return null;
          const Component = game.HostComponent;
          return <Component players={players} socket={socket} onBackToLobby={handleBackToLobby} onGameWin={handleGameWin} />;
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
                  {players.length === 0 && (
                    <span className="mono animate-pulse-glow" style={{ fontSize: '0.85rem', color: 'var(--neon-yellow)' }}>
                      Waiting for phones to connect...
                    </span>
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                  <Sparkles size={22} color="var(--neon-cyan)" />
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Select Game or Mode</h3>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, flex: 1 }}>
                  {GAMES.map((game) => {
                    const connectedCount = players.filter((p) => p.connected).length;
                    const canLaunch = connectedCount >= game.minPlayers;

                    return (
                      <div
                        key={game.id}
                        className="glass-panel"
                        style={{
                          padding: 24,
                          borderRadius: 18,
                          border: `1px solid ${game.borderColor}`,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          position: 'relative',
                          overflow: 'hidden',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                            <span style={{ fontSize: '2.5rem' }}>{game.icon}</span>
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
                          <h4 style={{ fontSize: '1.35rem', fontWeight: 800, marginBottom: 6 }}>{game.title}</h4>
                          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.5 }}>
                            {game.description}
                          </p>
                        </div>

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
                          <Play size={18} /> {canLaunch ? `Launch ${game.title}` : `Need ${game.minPlayers}+ Players to Launch`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
