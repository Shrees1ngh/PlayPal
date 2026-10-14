import React, { useState, useEffect, useRef } from 'react';
import VirtualJoystick from '../VirtualJoystick';

export default function TankController({ socket, player }) {
  const [tankHp, setTankHp] = useState(100);
  const [tankPowerup, setTankPowerup] = useState(null);
  const [damageFlash, setDamageFlash] = useState(false);

  const damageFlashTimeoutRef = useRef(null);
  const powerupTimeoutRef = useRef(null);
  const playerRef = useRef(player);
  playerRef.current = player;

  useEffect(() => {
    const handleGameEvent = (event) => {
      if (event.type === 'TANK_HIT') {
        // Targeted feedback: ONLY apply to this specific player
        if (event.targetPlayerId && playerRef.current && event.targetPlayerId !== playerRef.current.id) {
          return;
        }
        setTankHp(Math.max(0, event.remainingHp));
        setDamageFlash(true);
        clearTimeout(damageFlashTimeoutRef.current);
        damageFlashTimeoutRef.current = setTimeout(() => setDamageFlash(false), 250);
        if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
      } else if (event.type === 'TANK_POWERUP') {
        // Targeted feedback: ONLY apply to this specific player
        if (event.targetPlayerId && playerRef.current && event.targetPlayerId !== playerRef.current.id) {
          return;
        }
        setTankPowerup(event.powerup);
        clearTimeout(powerupTimeoutRef.current);
        powerupTimeoutRef.current = setTimeout(() => setTankPowerup(null), 8000);
        if (navigator.vibrate) navigator.vibrate([40, 20, 40]);
      }
    };

    socket.on('game:event', handleGameEvent);
    return () => {
      socket.off('game:event', handleGameEvent);
      clearTimeout(damageFlashTimeoutRef.current);
      clearTimeout(powerupTimeoutRef.current);
      socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
      socket.emit('controller:input', { type: 'BTN_UP', btn: 'A' });
      socket.emit('controller:input', { type: 'BTN_UP', btn: 'B' });
    };
  }, [socket]);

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

  return (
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
  );
}
