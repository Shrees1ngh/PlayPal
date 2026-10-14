import React, { useState, useEffect } from 'react';
import VirtualJoystick from '../VirtualJoystick';
import { Zap, Gauge, ChevronUp, ChevronDown } from 'lucide-react';

export default function NitroController({ socket, player }) {
  const [isNitroHeld, setIsNitroHeld] = useState(false);
  const [telemetry, setTelemetry] = useState({ speedKmh: 0, nitro: 100 });

  useEffect(() => {
    const handleGameEvent = (event) => {
      if (event.type === 'NITRO_TELEMETRY') {
        setTelemetry({
          speedKmh: event.speedKmh ?? 0,
          nitro: event.nitro ?? 100,
        });
      }
    };

    socket.on('game:event', handleGameEvent);
    return () => {
      socket.off('game:event', handleGameEvent);
      socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
      socket.emit('controller:input', { type: 'BTN_UP', btn: 'ACCEL' });
      socket.emit('controller:input', { type: 'BTN_UP', btn: 'BRAKE' });
      socket.emit('controller:input', { type: 'BTN_UP', btn: 'NITRO' });
    };
  }, [socket]);

  const handleJoystickMove = ({ x, y }) => {
    socket.emit('controller:input', { type: 'JOYSTICK', x, y });
  };

  const handleJoystickEnd = () => {
    socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
  };

  const handleBtnDown = (btn) => {
    if (btn === 'NITRO') {
      setIsNitroHeld(true);
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    }
    socket.emit('controller:input', { type: 'BTN_DOWN', btn });
  };

  const handleBtnUp = (btn) => {
    if (btn === 'NITRO') {
      setIsNitroHeld(false);
    }
    socket.emit('controller:input', { type: 'BTN_UP', btn });
  };

  const playerColor = player?.color || '#00F0FF';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        justifyContent: 'space-between',
        padding: '16px',
        boxSizing: 'border-box',
        touchAction: 'none',
        userSelect: 'none',
      }}
    >
      {/* Top Controller Status Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '10px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderLeft: `4px solid ${playerColor}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 800, fontSize: '1rem', color: '#fff' }}>
            {player?.name || 'Racer'}
          </span>
          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            (P{player?.playerIndex || 1})
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#00F0FF', fontWeight: 700, fontSize: '0.85rem' }}>
            <Zap size={14} /> {telemetry.nitro}%
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#fff', fontWeight: 800, fontSize: '0.85rem' }}>
            <Gauge size={14} /> {telemetry.speedKmh} KM/H
          </div>
        </div>
      </div>

      {/* Main Controls Area */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, alignItems: 'center', flex: 1, my: 12 }}>
        {/* Left: Steering Joystick */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 12, letterSpacing: 1 }}>
            ANALOG STEERING
          </div>
          <VirtualJoystick onMove={handleJoystickMove} onEnd={handleJoystickEnd} />
        </div>

        {/* Right: Pedals & Nitro */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%', justifyContent: 'center' }}>
          {/* Accelerator Pedal */}
          <button
            onTouchStart={() => handleBtnDown('ACCEL')}
            onTouchEnd={() => handleBtnUp('ACCEL')}
            onMouseDown={() => handleBtnDown('ACCEL')}
            onMouseUp={() => handleBtnUp('ACCEL')}
            className="arcade-btn"
            style={{
              flex: 1,
              maxHeight: 90,
              background: 'linear-gradient(135deg, #00FF88, #009944)',
              color: '#000',
              fontWeight: 900,
              fontSize: '1.2rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              borderRadius: 16,
              boxShadow: '0 6px 20px rgba(0, 255, 136, 0.35)',
            }}
          >
            <ChevronUp size={24} /> DRIVE
          </button>

          {/* Brake / Reverse Pedal */}
          <button
            onTouchStart={() => handleBtnDown('BRAKE')}
            onTouchEnd={() => handleBtnUp('BRAKE')}
            onMouseDown={() => handleBtnDown('BRAKE')}
            onMouseUp={() => handleBtnUp('BRAKE')}
            className="arcade-btn"
            style={{
              flex: 1,
              maxHeight: 70,
              background: 'linear-gradient(135deg, #FF3366, #990022)',
              color: '#fff',
              fontWeight: 800,
              fontSize: '1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              borderRadius: 14,
            }}
          >
            <ChevronDown size={20} /> BRAKE / REV
          </button>
        </div>
      </div>

      {/* Bottom Nitro Button */}
      <button
        onTouchStart={() => handleBtnDown('NITRO')}
        onTouchEnd={() => handleBtnUp('NITRO')}
        onMouseDown={() => handleBtnDown('NITRO')}
        onMouseUp={() => handleBtnUp('NITRO')}
        className="arcade-btn"
        style={{
          width: '100%',
          padding: '18px',
          borderRadius: 20,
          background: isNitroHeld
            ? 'linear-gradient(135deg, #00F0FF, #FF00FF)'
            : 'linear-gradient(135deg, #00F0FF, #0055FF)',
          color: '#030816',
          fontSize: '1.3rem',
          fontWeight: 900,
          letterSpacing: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          boxShadow: isNitroHeld
            ? '0 0 35px rgba(0, 240, 255, 0.8)'
            : '0 8px 25px rgba(0, 240, 255, 0.4)',
          transform: isNitroHeld ? 'scale(0.97)' : 'scale(1)',
          transition: 'transform 0.1s ease',
        }}
      >
        <Zap size={26} /> {isNitroHeld ? 'BOOST ACTIVE!' : 'HOLD FOR NITRO'}
      </button>
    </div>
  );
}
