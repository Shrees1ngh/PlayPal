import React, { useEffect } from 'react';
import VirtualJoystick from '../VirtualJoystick';

export default function PlaygroundController({ socket, player }) {
  useEffect(() => {
    return () => {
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
  );
}
