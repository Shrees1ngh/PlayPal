import React, { useState, useEffect, useRef, useMemo } from 'react';
import { NitroEngine } from './engine/NitroEngine';
import NitroHUD from './ui/NitroHUD';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default function NitroGame({
  players = [],
  socket,
  onBackToLobby,
  isOwner = true,
}) {
  const containerRef = useRef(null);
  const engineRef = useRef(null);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);
  const [isPaused, setIsPaused] = useState(false);
  const [telemetry, setTelemetry] = useState({
    speedKmh: 0,
    nitro: 100,
    isNitroActive: false,
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    isReversing: false,
    isDrifting: false,
    driftScore: 0,
    driftMultiplier: 1.0,
    driftComboActive: false,
    racePosition: 1,
    trackProgress: 0,
    viewMode: 'dedicated',
    cameraMode: 'chase',
    focusVehicleIndex: isOwner ? 0 : 1,
    focusedPlayer: null,
  });

  // Only connected players participate in racing (max 4 cars on track)
  const connectedPlayers = useMemo(() => {
    if (!Array.isArray(players)) return [];
    return players
      .filter((p) => p && p.connected !== false)
      .slice(0, 4);
  }, [players]);

  const primaryPlayer = connectedPlayers[0] || (players?.[0]?.connected !== false ? players?.[0] : null);
  const playerColor = useMemo(() => {
    if (primaryPlayer?.color) {
      try {
        localStorage.setItem('playpal_nitro_player_color', primaryPlayer.color);
      } catch {}
      return primaryPlayer.color;
    }
    try {
      const saved = localStorage.getItem('playpal_nitro_player_color');
      if (saved) return saved;
    } catch {}
    return '#FF0055';
  }, [primaryPlayer?.color]);

  // Keyboard controls for development / desktop host
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code === 'KeyR' && engineRef.current) {
        // Simulation control: only host/owner can reset vehicle
        if (!isOwner) return;
        engineRef.current.resetVehicle();
      } else if (e.code === 'KeyC' && engineRef.current) {
        // Local view control: quick cycle camera allowed on all displays
        const currentMode = engineRef.current.cameraMode;
        const nextMode = currentMode === 'chase' ? 'hood' : currentMode === 'hood' ? 'bumper' : 'chase';
        engineRef.current.setCameraMode(nextMode);
      } else if (e.code === 'KeyV' && engineRef.current) {
        // Cycle view mode: Dedicated (My Car) -> Shared (Party) -> Split Screen
        const modes = ['dedicated', 'shared', 'split'];
        const cur = engineRef.current.viewMode;
        const next = modes[(modes.indexOf(cur) + 1) % modes.length];
        engineRef.current.setViewMode(next);
      } else if (e.code === 'Tab' && engineRef.current) {
        // Cycle focused vehicle on this display
        e.preventDefault();
        const cur = engineRef.current.focusVehicleIndex ?? 0;
        const total = engineRef.current.vehicles.length || 1;
        engineRef.current.setFocusVehicle((cur + 1) % total);
      } else if (e.code >= 'Digit1' && e.code <= 'Digit4' && engineRef.current) {
        // Direct jump to Player 1, 2, 3, 4 car focus
        const targetIdx = parseInt(e.key, 10) - 1;
        engineRef.current.setFocusVehicle(targetIdx);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOwner]);

  // Initialize Three.js Engine once on mount
  useEffect(() => {
    if (!containerRef.current) return;

    const timeout = setTimeout(() => {
      setIsLoading(false);
    }, 4000);

    try {
      const engine = new NitroEngine({
        container: containerRef.current,
        playerColor: playerColor,
        isOwner: isOwner,
        onLoaded: () => {
          clearTimeout(timeout);
          setIsLoading(false);
        },
        onTelemetryUpdate: (data) => {
          setTelemetry(data);
        },
        onPauseToggle: () => {
          setIsPaused((prev) => {
            const next = !prev;
            if (engineRef.current) engineRef.current.setPaused(next);
            return next;
          });
        },
        onError: (errText) => {
          clearTimeout(timeout);
          setErrorMessage(errText);
          setIsLoading(false);
        },
      });

      engineRef.current = engine;
    } catch (err) {
      clearTimeout(timeout);
      console.error('[NitroGame] Engine startup failed:', err);
      setErrorMessage(err?.message || 'Failed to initialize 3D WebGL engine.');
      setIsLoading(false);
    }

    return () => {
      clearTimeout(timeout);
      if (engineRef.current) {
        engineRef.current.dispose();
        engineRef.current = null;
      }
    };
  }, [isOwner]);

  // Dynamically update car color without rebuilding the 3D engine
  useEffect(() => {
    if (engineRef.current && playerColor) {
      engineRef.current.setPlayerColor(playerColor);
    }
  }, [playerColor]);

  // Synchronize connected players to multi-car grid (max 4 cars)
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.syncPlayers(connectedPlayers);
    }
  }, [connectedPlayers]);

  // Emit NITRO_TELEMETRY ~5 times/sec so each player's phone controller HUD reflects their speed & nitro
  useEffect(() => {
    if (!socket || !isOwner) return;

    const interval = setInterval(() => {
      if (!engineRef.current) return;
      const activePlayers = connectedPlayers.length > 0 ? connectedPlayers : (primaryPlayer ? [primaryPlayer] : []);
      activePlayers.forEach((p) => {
        if (!p?.id) return;
        const pTelem = engineRef.current.getPlayerTelemetry(p.id);
        if (!pTelem) return;
        socket.emit('game:event', {
          type: 'NITRO_TELEMETRY',
          speedKmh: pTelem.speedKmh ?? 0,
          nitro: pTelem.nitro ?? 100,
          targetPlayerId: p.id,
        });
      });
    }, 200);

    return () => clearInterval(interval);
  }, [socket, isOwner, connectedPlayers, primaryPlayer]);

  // Mode B: Online Multiplayer Authoritative State Synchronization
  // Authoritative host broadcasts timestamped race snapshots at 20 Hz
  useEffect(() => {
    if (!socket || !isOwner) return;

    const snapshotInterval = setInterval(() => {
      if (!engineRef.current) return;
      const snapshot = engineRef.current.getAuthoritativeSnapshot();
      socket.emit('game:event', {
        type: 'NITRO_SNAPSHOT',
        ...snapshot,
      });
    }, 50);

    return () => clearInterval(snapshotInterval);
  }, [socket, isOwner]);

  // Listen for socket inputs, snapshot events, and player disconnects via PlayPal socket
  useEffect(() => {
    if (!socket) return;

    const handleControllerInput = (data) => {
      if (engineRef.current) {
        engineRef.current.handleMobileInput(data);
      }
    };

    const handleGameEvent = (data) => {
      if (!data) return;
      // Remote online displays apply authoritative snapshot from host
      if (data.type === 'NITRO_SNAPSHOT' && !isOwner) {
        if (engineRef.current) {
          engineRef.current.applyRemoteSnapshot(data);
        }
      } else if (data.type === 'NITRO_RESTART' && !isOwner) {
        if (engineRef.current) {
          engineRef.current.restartRace();
        }
      }
    };

    const handlePlayersUpdated = (data) => {
      if (data?.event === 'leave' || data?.targetPlayer?.connected === false) {
        if (engineRef.current?.resetMobileInputs) {
          engineRef.current.resetMobileInputs(data.targetPlayer?.id);
        }
      }
    };

    socket.on('controller:input', handleControllerInput);
    socket.on('game:event', handleGameEvent);
    socket.on('room:players_updated', handlePlayersUpdated);

    return () => {
      socket.off('controller:input', handleControllerInput);
      socket.off('game:event', handleGameEvent);
      socket.off('room:players_updated', handlePlayersUpdated);
    };
  }, [socket, isOwner]);

  const handleTogglePause = () => {
    setIsPaused((prev) => {
      const next = !prev;
      if (engineRef.current) engineRef.current.setPaused(next);
      return next;
    });
  };

  const handleResetVehicle = () => {
    if (engineRef.current) {
      engineRef.current.resetVehicle();
    }
  };

  const handleRestartRace = () => {
    if (engineRef.current) {
      engineRef.current.restartRace();
    }
    if (socket && isOwner) {
      socket.emit('game:event', { type: 'NITRO_RESTART' });
    }
  };

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        flex: 1,
        minHeight: '700px',
        background: '#0d131f',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* 3D WebGL Viewport Container */}
      <div
        ref={containerRef}
        onClick={() => engineRef.current?.engineAudio?.unlock()}
        style={{
          width: '100%',
          height: '100%',
          position: 'absolute',
          top: 0,
          left: 0,
        }}
      />

      {/* Loading State Overlay */}
      {isLoading && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: '#0a0e17',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10,
          }}
        >
          <div
            style={{
              width: 54,
              height: 54,
              border: '3px solid rgba(0, 240, 255, 0.2)',
              borderTop: '3px solid #00f0ff',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
              marginBottom: 20,
            }}
          />
          <h3 style={{ color: '#fff', fontSize: '1.25rem', fontWeight: 900, letterSpacing: 2 }}>
            STARTING NITRO MAYHEM
          </h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 8 }}>
            Loading high-fidelity sports car physics & canyon track...
          </p>
          <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
        </div>
      )}

      {/* Error State Overlay */}
      {errorMessage && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(10, 14, 24, 0.95)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 20,
            padding: 24,
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: 480,
              padding: '32px 40px',
              textAlign: 'center',
              border: '2px solid #FF3366',
              boxShadow: '0 8px 32px rgba(255, 51, 102, 0.3)',
            }}
          >
            <AlertTriangle size={48} color="#FF3366" style={{ margin: '0 auto 16px' }} />
            <h3 style={{ color: '#FF3366', fontSize: '1.4rem', fontWeight: 800, marginBottom: 12 }}>
              3D Rendering Failed
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 24, lineHeight: 1.5 }}>
              {errorMessage}
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button
                onClick={() => window.location.reload()}
                className="arcade-btn arcade-btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <RotateCcw size={16} /> Reload Game
              </button>
              {onBackToLobby && (
                <button onClick={onBackToLobby} className="arcade-btn arcade-btn-secondary">
                  Back to Lobby
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modern Forza-style Racing HUD */}
      {!isLoading && !errorMessage && (
        <NitroHUD
          telemetry={telemetry}
          isPaused={isPaused}
          onTogglePause={handleTogglePause}
          onResetVehicle={handleResetVehicle}
          onRestartRace={handleRestartRace}
          onExitToLobby={onBackToLobby}
          playerColor={playerColor}
          onChangeViewMode={(mode) => engineRef.current?.setViewMode(mode)}
          onChangeCameraMode={(cam) => engineRef.current?.setCameraMode(cam)}
          onSelectFocusPlayer={(idx) => engineRef.current?.setFocusVehicle(idx)}
          viewMode={telemetry?.viewMode || 'dedicated'}
          cameraMode={telemetry?.cameraMode || 'chase'}
          players={players}
          isOwner={isOwner}
        />
      )}
    </div>
  );
}
