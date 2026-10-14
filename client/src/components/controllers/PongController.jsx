import React, { useState, useEffect, useRef } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';

export default function PongController({ socket, player }) {
  const [paddleY, setPaddleY] = useState(0.5); // 0.0 (top) to 1.0 (bottom)
  const [gameScore, setGameScore] = useState({ p1: 0, p2: 0 });
  const [statusMsg, setStatusMsg] = useState('Swipe slider or hold buttons to move');
  
  const paddleYRef = useRef(0.5);
  const trackRef = useRef(null);
  const isDraggingRef = useRef(false);
  const touchIdRef = useRef(null);
  const buttonIntervalRef = useRef(null);

  // Determine player side based on playerIndex: P1 = Left, P2 = Right, others = Spectator
  const isPlayer1 = Number(player?.playerIndex) === 1;
  const isPlayer2 = Number(player?.playerIndex) === 2;
  const sideName = isPlayer1 ? 'LEFT PADDLE (P1)' : isPlayer2 ? 'RIGHT PADDLE (P2)' : `SPECTATOR (P${player?.playerIndex || 3})`;
  const themeColor = isPlayer1 ? 'var(--neon-cyan)' : isPlayer2 ? 'var(--neon-pink)' : '#ffffff';

  useEffect(() => {
    const handleGameEvent = (event) => {
      if (event.type === 'PONG_SCORE') {
        setGameScore({ p1: event.score1, p2: event.score2 });
        if (navigator.vibrate) navigator.vibrate(40);
      } else if (event.type === 'PONG_HIT' && event.targetPlayerId === player?.id) {
        if (navigator.vibrate) navigator.vibrate(20);
      } else if (event.type === 'COUNTDOWN') {
        setStatusMsg(`Starting in ${event.count}...`);
      } else if (event.type === 'PONG_ACTIVE') {
        setStatusMsg('Match Active! Defend your goal!');
      } else if (event.type === 'PONG_WINNER') {
        setStatusMsg(`${event.winnerName} Wins the Match!`);
        if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
      }
    };

    socket.on('game:event', handleGameEvent);
    return () => socket.off('game:event', handleGameEvent);
  }, [socket, player]);

  const sendPaddleMove = (newY) => {
    const clamped = Math.max(0, Math.min(1, newY));
    paddleYRef.current = clamped;
    setPaddleY(clamped);
    socket.emit('controller:input', {
      type: 'PADDLE_MOVE',
      y: Number(clamped.toFixed(3)),
    });
  };

  const updateFromPointer = (e) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.height <= 0) return;
    const offsetY = e.clientY - rect.top;
    const norm = offsetY / rect.height;
    sendPaddleMove(norm);
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    isDraggingRef.current = true;
    touchIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch (err) {}
    updateFromPointer(e);
    if (navigator.vibrate) navigator.vibrate(10);
  };

  const handlePointerMove = (e) => {
    if (!isDraggingRef.current) return;
    if (touchIdRef.current !== null && e.pointerId !== touchIdRef.current) return;
    e.preventDefault();
    updateFromPointer(e);
  };

  const handlePointerUp = (e) => {
    if (touchIdRef.current !== null && e.pointerId !== touchIdRef.current) return;
    isDraggingRef.current = false;
    touchIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch (err) {}
  };

  // Continuous and responsive arcade button press handlers
  const startButtonPress = (direction) => {
    // direction: -1 for UP, 1 for DOWN
    const delta = direction * 0.12;
    const btnName = direction === -1 ? 'UP' : 'DOWN';

    if (navigator.vibrate) navigator.vibrate(15);

    // 1. Immediate step
    sendPaddleMove(paddleYRef.current + delta);
    socket.emit('controller:input', { type: 'BTN_DOWN', btn: btnName });

    // 2. Continuous smooth glide on hold
    stopButtonPress(btnName, false);
    buttonIntervalRef.current = setInterval(() => {
      sendPaddleMove(paddleYRef.current + direction * 0.045);
    }, 40);
  };

  const stopButtonPress = (btnName, emitRelease = true) => {
    if (buttonIntervalRef.current) {
      clearInterval(buttonIntervalRef.current);
      buttonIntervalRef.current = null;
    }
    if (emitRelease) {
      socket.emit('controller:input', { type: 'BTN_UP', btn: btnName });
    }
  };

  // Keyboard controls for laptop/browser testing
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        sendPaddleMove(paddleYRef.current - 0.1);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        sendPaddleMove(paddleYRef.current + 0.1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (buttonIntervalRef.current) {
        clearInterval(buttonIntervalRef.current);
        buttonIntervalRef.current = null;
      }
      socket.emit('controller:input', { type: 'BTN_UP', btn: 'UP' });
      socket.emit('controller:input', { type: 'BTN_UP', btn: 'DOWN' });
    };
  }, [socket]);

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '12px 10px',
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {/* Top Match HUD */}
      <div
        className="glass-panel"
        style={{
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderLeft: `4px solid ${themeColor}`,
        }}
      >
        <div>
          <div style={{ fontSize: '0.82rem', fontWeight: 900, color: themeColor, letterSpacing: 1 }}>
            {sideName}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {statusMsg}
          </div>
        </div>

        <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 900, color: '#fff', display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ color: 'var(--neon-cyan)' }}>{gameScore.p1}</span>
          <span style={{ color: 'var(--text-muted)' }}>:</span>
          <span style={{ color: 'var(--neon-pink)' }}>{gameScore.p2}</span>
        </div>
      </div>

      {/* Main Touch Slider Stage */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 20,
          padding: '14px 0',
        }}
      >
        {/* Step Buttons (Left Side on Phones) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, zIndex: 10 }}>
          <button
            type="button"
            onPointerDown={() => startButtonPress(-1)}
            onPointerUp={() => stopButtonPress('UP')}
            onPointerCancel={() => stopButtonPress('UP')}
            onPointerLeave={() => stopButtonPress('UP')}
            className="arcade-btn arcade-btn-secondary"
            style={{
              width: 76,
              height: 76,
              borderRadius: 22,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 0,
              touchAction: 'none',
            }}
          >
            <ArrowUp size={34} color={themeColor} />
          </button>
          <button
            type="button"
            onPointerDown={() => startButtonPress(1)}
            onPointerUp={() => stopButtonPress('DOWN')}
            onPointerCancel={() => stopButtonPress('DOWN')}
            onPointerLeave={() => stopButtonPress('DOWN')}
            className="arcade-btn arcade-btn-secondary"
            style={{
              width: 76,
              height: 76,
              borderRadius: 22,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 0,
              touchAction: 'none',
            }}
          >
            <ArrowDown size={34} color={themeColor} />
          </button>
        </div>

        {/* Vertical Touch Slider Track */}
        <div
          ref={trackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            flex: 1,
            maxWidth: 220,
            height: '100%',
            maxHeight: 420,
            borderRadius: 32,
            background: 'rgba(255, 255, 255, 0.05)',
            border: `2px solid ${themeColor}`,
            boxShadow: `0 0 30px ${themeColor}33`,
            position: 'relative',
            cursor: 'pointer',
            overflow: 'hidden',
            touchAction: 'none',
          }}
        >
          {/* Subtle Track Center Line */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: '50%',
              width: 2,
              transform: 'translateX(-50%)',
              background: 'rgba(255, 255, 255, 0.12)',
              pointerEvents: 'none',
            }}
          />

          {/* Paddle Slider Handle */}
          <div
            style={{
              position: 'absolute',
              top: `${paddleY * 100}%`,
              left: 10,
              right: 10,
              height: 58,
              transform: 'translateY(-50%)',
              borderRadius: 18,
              background: `linear-gradient(135deg, ${themeColor}, #050a18)`,
              border: '2px solid #fff',
              boxShadow: `0 4px 20px ${themeColor}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: 900,
              fontSize: '0.85rem',
              letterSpacing: 1,
              pointerEvents: 'none',
            }}
          >
            PADDLE
          </div>
        </div>
      </div>

      {/* Footer Helper */}
      <div style={{ textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
        Slide your finger anywhere on the track or hold arrows to position your paddle!
      </div>
    </div>
  );
}
