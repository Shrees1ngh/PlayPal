import React, { useState, useEffect } from 'react';
import { Zap } from 'lucide-react';

export default function ReactionController({ socket, player }) {
  const [reactionState, setReactionState] = useState('WAITING'); // 'COUNTDOWN', 'WAITING', 'ACTIVE', 'RESULT'
  const [reactionMsg, setReactionMsg] = useState('Get Ready...');

  useEffect(() => {
    const handleGameEvent = (event) => {
      if (event.type === 'COUNTDOWN') {
        setReactionState('COUNTDOWN');
        setReactionMsg(`Starting in ${event.count}...`);
      } else if (event.type === 'WAITING') {
        setReactionState('WAITING');
        setReactionMsg('WAIT FOR IT... DO NOT TAP!');
      } else if (event.type === 'ACTIVE') {
        setReactionState('ACTIVE');
        setReactionMsg('⚡ TAP NOW! ⚡');
        if (navigator.vibrate) navigator.vibrate([40, 30, 40]);
      } else if (event.type === 'ROUND_WINNER') {
        setReactionState('RESULT');
        setReactionMsg(`${event.winnerName} won (${event.reactionMs}ms)!`);
      } else if (event.type === 'FALSE_START') {
        setReactionState('RESULT');
        setReactionMsg('FALSE START! -100 pts');
        if (navigator.vibrate) navigator.vibrate(100);
      }
    };

    socket.on('game:event', handleGameEvent);
    return () => socket.off('game:event', handleGameEvent);
  }, [socket]);

  const sendReactionTap = () => {
    if (navigator.vibrate) navigator.vibrate(25);
    socket.emit('controller:input', { type: 'REACTION_TAP' });
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24, padding: 10 }}>
      <div
        style={{
          fontWeight: 800,
          fontSize: '1.2rem',
          color:
            reactionState === 'ACTIVE'
              ? 'var(--neon-green)'
              : reactionState === 'WAITING'
              ? 'var(--neon-pink)'
              : 'var(--text-muted)',
          textAlign: 'center',
          textTransform: 'uppercase',
          letterSpacing: 1,
        }}
      >
        {reactionMsg}
      </div>

      {/* Giant Buzzer Tap Button */}
      <button
        onPointerDown={sendReactionTap}
        style={{
          width: 240,
          height: 240,
          borderRadius: '50%',
          border: 'none',
          outline: 'none',
          cursor: 'pointer',
          touchAction: 'none',
          userSelect: 'none',
          background:
            reactionState === 'ACTIVE'
              ? 'radial-gradient(circle at 35% 35%, #00FF88, #008040)'
              : reactionState === 'WAITING'
              ? 'radial-gradient(circle at 35% 35%, #FF0055, #800020)'
              : 'radial-gradient(circle at 35% 35%, #303650, #141724)',
          boxShadow:
            reactionState === 'ACTIVE'
              ? '0 0 50px rgba(0, 255, 136, 0.7), inset 0 4px 8px rgba(255,255,255,0.6)'
              : reactionState === 'WAITING'
              ? '0 0 30px rgba(255, 0, 85, 0.5), inset 0 4px 8px rgba(255,255,255,0.3)'
              : '0 10px 30px rgba(0,0,0,0.6), inset 0 2px 4px rgba(255,255,255,0.2)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'transform 0.08s, background 0.15s',
          transform: 'scale(1)',
        }}
      >
        <Zap size={64} color="#fff" style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))' }} />
        <span style={{ color: '#fff', fontWeight: 900, fontSize: '1.4rem', marginTop: 8, letterSpacing: 1 }}>
          {reactionState === 'ACTIVE' ? 'TAP!' : 'BUZZER'}
        </span>
      </button>
    </div>
  );
}
