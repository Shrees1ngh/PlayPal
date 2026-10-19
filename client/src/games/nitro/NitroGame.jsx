import React, { useState, useEffect, useRef } from 'react';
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
    racePosition: 2,
    trackProgress: 0,
  });

  const primaryPlayer = players?.[0];
  const playerColor = primaryPlayer?.color || '#9a6bb2'; // Lavender/purple default matching screenshot

  // Keyboard R for quick reset
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code === 'KeyR' && engineRef.current) {
        engineRef.current.resetVehicle();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Initialize Three.js Engine once on mount (do not recreate on player color or roster change)
  useEffect(() => {
    if (!containerRef.current) return;

    // Safety timeout in case GLB load stalls
    const timeout = setTimeout(() => {
      setIsLoading(false);
    }, 4000);

    try {
      const engine = new NitroEngine({
        container: containerRef.current,
        playerColor: playerColor,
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
  }, []);

  // Dynamically update car color without rebuilding the 3D engine
  useEffect(() => {
    if (engineRef.current && playerColor) {
      engineRef.current.setPlayerColor(playerColor);
    }
  }, [playerColor]);

  // Phase 5: Synchronize connected players to multi-car grid
  useEffect(() => {
    if (engineRef.current && players) {
      engineRef.current.syncPlayers(players);
    }
  }, [players]);

  // Emit NITRO_TELEMETRY ~5 times/sec so each player's phone controller HUD reflects their speed & nitro
  useEffect(() => {
    if (!socket || !isOwner) return;

    const interval = setInterval(() => {
      if (!engineRef.current) return;
      const activePlayers = Array.isArray(players) && players.length > 0 ? players : (primaryPlayer ? [primaryPlayer] : []);
      activePlayers.forEach((p) => {
        if (!p?.id) return;
        const pTelem = engineRef.current.getPlayerTelemetry(p.id);
        socket.emit('game:event', {
          type: 'NITRO_TELEMETRY',
          speedKmh: pTelem.speedKmh,
          nitro: pTelem.nitro,
          targetPlayerId: p.id,
        });
      });
    }, 200);

    return () => clearInterval(interval);
  }, [socket, isOwner, players, primaryPlayer]);

  // Listen for mobile controller inputs and player disconnects via PlayPal socket
  useEffect(() => {
    if (!socket) return;

    const handleControllerInput = (data) => {
      if (engineRef.current) {
        engineRef.current.handleMobileInput(data);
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
    socket.on('room:players_updated', handlePlayersUpdated);

    return () => {
      socket.off('controller:input', handleControllerInput);
      socket.off('room:players_updated', handlePlayersUpdated);
    };
  }, [socket]);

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
  };

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        flex: 1,
        minHeight: '700px',
        background: '#150a0a',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* 3D WebGL Viewport Container */}
      <div
        ref={containerRef}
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
            background: '#1f0d0b',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10,
          }}
        >
          <div
            style={{
              width: 50,
              height: 50,
              border: '3px solid rgba(255, 120, 50, 0.2)',
              borderTop: '3px solid #ff7a30',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
              marginBottom: 20,
            }}
          />
          <h3 style={{ color: '#fff', fontSize: '1.2rem', fontWeight: 800, letterSpacing: 1.5 }}>
            INITIALIZING NITRO MAYHEM...
          </h3>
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
            background: 'rgba(25, 10, 10, 0.95)',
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

      {/* Modern Canyon Drift HUD */}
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
          viewMode={telemetry?.viewMode || 'shared'}
          players={players}
        />
      )}
    </div>
  );
}
