import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Sparkles, Activity, Zap } from 'lucide-react';

export default function PlaygroundGame({ players, socket, onBackToLobby }) {
  const containerRef = useRef(null);
  const [positions, setPositions] = useState({});
  const [stats, setStats] = useState({ inputsReceived: 0, lastEvent: 'Waiting for inputs...' });
  const [ripples, setRipples] = useState([]);

  // Initialize or update player positions, pruning removed players
  useEffect(() => {
    setPositions((prev) => {
      const activeIds = new Set(players.map((p) => p.id));
      const next = {};
      
      // Preserve existing active players
      Object.keys(prev).forEach((id) => {
        if (activeIds.has(id)) {
          next[id] = prev[id];
        }
      });

      // Add newly joined players
      players.forEach((p, idx) => {
        if (!next[p.id]) {
          next[p.id] = {
            x: 200 + (idx % 3) * 180,
            y: 200 + Math.floor(idx / 3) * 150,
            vx: 0,
            vy: 0,
            scale: 1,
            rotation: 0,
            lastAction: 'Idle',
          };
        }
      });

      return next;
    });
  }, [players]);

  // Handle incoming inputs from controllers
  useEffect(() => {
    const handleInput = (data) => {
      const { playerId, playerIndex, type } = data;

      setStats((prev) => ({
        inputsReceived: prev.inputsReceived + 1,
        lastEvent: `P${playerIndex} [${type}] @ ${new Date().toLocaleTimeString()}`,
      }));

      setPositions((prev) => {
        const player = prev[playerId] || { x: 300, y: 300, vx: 0, vy: 0, scale: 1, rotation: 0 };
        const updated = { ...player };

        if (type === 'JOYSTICK') {
          // data.x, data.y normalized from -1 to 1
          const speed = 12;
          const bounds = containerRef.current?.getBoundingClientRect() || { width: 900, height: 500 };
          
          updated.x = Math.max(50, Math.min(bounds.width - 50, updated.x + data.x * speed));
          updated.y = Math.max(50, Math.min(bounds.height - 50, updated.y + data.y * speed));
          updated.lastAction = `Move (${data.x}, ${data.y})`;
        } else if (type === 'BTN_DOWN') {
          if (data.btn === 'A') {
            updated.scale = 1.35;
            updated.lastAction = 'Tap A!';
            // Add ripple effect
            setRipples((r) => [
              ...r.slice(-8),
              { id: Math.random(), x: updated.x, y: updated.y, color: players.find(p => p.id === playerId)?.color || '#00F0FF' }
            ]);
          } else if (data.btn === 'B') {
            updated.rotation = (updated.rotation || 0) + 90;
            updated.lastAction = 'Turbo Spin!';
          }
        } else if (type === 'BTN_UP') {
          updated.scale = 1;
        }

        return { ...prev, [playerId]: updated };
      });
    };

    socket.on('controller:input', handleInput);
    return () => socket.off('controller:input', handleInput);
  }, [socket, players]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 16 }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button className="arcade-btn arcade-btn-secondary" onClick={onBackToLobby} style={{ padding: '8px 18px', fontSize: '0.95rem' }}>
          <ArrowLeft size={18} /> Back to Lobby
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <div className="glass-panel" style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Activity size={18} color="var(--neon-green)" />
            <span className="mono" style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Events: <strong style={{ color: '#fff' }}>{stats.inputsReceived}</strong>
            </span>
          </div>
          <div className="glass-panel" style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Zap size={18} color="var(--neon-yellow)" />
            <span className="mono" style={{ fontSize: '0.85rem', color: 'var(--neon-yellow)' }}>
              {stats.lastEvent}
            </span>
          </div>
        </div>
      </div>

      {/* Main Interactive Stage */}
      <div
        ref={containerRef}
        className="glass-panel"
        style={{
          flex: 1,
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 24,
          border: '1px solid rgba(0, 240, 255, 0.2)',
          background: 'radial-gradient(ellipse at center, rgba(16, 22, 40, 0.85) 0%, rgba(8, 10, 18, 0.98) 100%)',
          minHeight: 460,
        }}
      >
        {/* Background Grid Accent */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: 'linear-gradient(rgba(0, 240, 255, 0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 240, 255, 0.04) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
            pointerEvents: 'none',
          }}
        />

        {/* Floating Instruction Banner */}
        <div
          style={{
            position: 'absolute',
            top: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(0,0,0,0.6)',
            padding: '8px 24px',
            borderRadius: 30,
            border: '1px solid rgba(255,255,255,0.1)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            zIndex: 10,
          }}
        >
          <Sparkles size={18} color="var(--neon-cyan)" />
          <span style={{ fontSize: '0.95rem', fontWeight: 600 }}>
            Move phone joystick to glide • Tap [A] to pulse • Tap [B] to spin!
          </span>
        </div>

        {/* Ripples */}
        {ripples.map((rip) => (
          <div
            key={rip.id}
            style={{
              position: 'absolute',
              left: rip.x - 40,
              top: rip.y - 40,
              width: 80,
              height: 80,
              borderRadius: '50%',
              border: `3px solid ${rip.color}`,
              boxShadow: `0 0 20px ${rip.color}`,
              animation: 'pulseGlow 0.6s ease-out forwards',
              pointerEvents: 'none',
            }}
          />
        ))}

        {/* Player Objects */}
        {players.map((player) => {
          const pos = positions[player.id] || { x: 250, y: 250, scale: 1, rotation: 0, lastAction: 'Idle' };
          return (
            <div
              key={player.id}
              style={{
                position: 'absolute',
                left: pos.x - 36,
                top: pos.y - 36,
                width: 72,
                height: 72,
                borderRadius: 20,
                background: player.color,
                boxShadow: `0 0 30px ${player.color}aa, inset 0 2px 4px rgba(255,255,255,0.5)`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                transform: `scale(${pos.scale}) rotate(${pos.rotation}deg)`,
                transition: 'transform 0.12s ease-out',
                zIndex: 5,
              }}
            >
              <span style={{ fontSize: '1.8rem', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.4))' }}>
                {player.avatar}
              </span>
              <div
                style={{
                  position: 'absolute',
                  top: -28,
                  background: 'rgba(0,0,0,0.85)',
                  color: player.color,
                  border: `1px solid ${player.color}`,
                  padding: '2px 10px',
                  borderRadius: 12,
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  boxShadow: '0 4px 10px rgba(0,0,0,0.5)',
                }}
              >
                P{player.playerIndex}: {player.name}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
