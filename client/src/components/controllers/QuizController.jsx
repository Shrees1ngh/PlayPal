import React, { useState, useEffect } from 'react';

export default function QuizController({ socket, player }) {
  const [selectedOption, setSelectedOption] = useState(null);
  const [locked, setLocked] = useState(false);
  const [roundStatus, setRoundStatus] = useState('ANSWERING'); // 'ANSWERING' | 'LOCKED' | 'REVEALED' | 'WAITING'
  const [resultFeedback, setResultFeedback] = useState(null); // { correct: boolean, points: number, correctIndex: number }

  useEffect(() => {
    // Listen for question start or reveal from host
    const handleGameEvent = (event) => {
      if (event.type === 'QUIZ_QUESTION_START') {
        setSelectedOption(null);
        setLocked(false);
        setRoundStatus('ANSWERING');
        setResultFeedback(null);
      } else if (event.type === 'QUIZ_REVEAL') {
        setRoundStatus('REVEALED');
        if (event.results && event.results[player?.id]) {
          setResultFeedback(event.results[player?.id]);
          if (navigator.vibrate) {
            navigator.vibrate(event.results[player?.id].correct ? [80, 50, 80] : [150]);
          }
        } else {
          setResultFeedback({ correct: false, points: 0, correctIndex: event.correctIndex });
        }
      } else if (event.type === 'QUIZ_GAME_OVER') {
        setRoundStatus('WAITING');
      }
    };

    socket.on('game:event', handleGameEvent);
    return () => socket.off('game:event', handleGameEvent);
  }, [socket, player]);

  const handleSelect = (index) => {
    if (locked || roundStatus !== 'ANSWERING') return;

    setSelectedOption(index);
    setLocked(true);
    setRoundStatus('LOCKED');

    if (navigator.vibrate) navigator.vibrate(50);

    // Emit answer to server/host
    socket.emit('controller:input', {
      type: 'QUIZ_ANSWER',
      optionIndex: index,
      timestamp: performance.now(),
    });
  };

  const OPTIONS = [
    { label: 'A', symbol: '▲', color: '#FF3366', bg: 'rgba(255, 51, 102, 0.25)', border: '#FF3366' },
    { label: 'B', symbol: '◆', color: '#00F0FF', bg: 'rgba(0, 240, 255, 0.25)', border: '#00F0FF' },
    { label: 'C', symbol: '●', color: '#FFE600', bg: 'rgba(255, 230, 0, 0.25)', border: '#FFE600' },
    { label: 'D', symbol: '■', color: '#00FF88', bg: 'rgba(0, 255, 136, 0.25)', border: '#00FF88' },
  ];

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        padding: 12,
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {/* Status Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '10px 16px',
          textAlign: 'center',
          borderRadius: 14,
          marginBottom: 12,
        }}
      >
        {roundStatus === 'ANSWERING' && (
          <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#fff' }}>
            Tap your answer below! 👇
          </span>
        )}
        {roundStatus === 'LOCKED' && (
          <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--neon-cyan)' }}>
            🔒 Answer Locked In! Look at laptop screen
          </span>
        )}
        {roundStatus === 'REVEALED' && resultFeedback && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            {resultFeedback.correct ? (
              <span style={{ fontWeight: 900, color: 'var(--neon-green)', fontSize: '1.05rem' }}>
                🎉 CORRECT! +{resultFeedback.points} PTS
              </span>
            ) : (
              <span style={{ fontWeight: 900, color: 'var(--neon-pink)', fontSize: '1.05rem' }}>
                ❌ WRONG! +0 PTS
              </span>
            )}
          </div>
        )}
        {roundStatus === 'WAITING' && (
          <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Match Ended. Check laptop screen for the champion! 🏆
          </span>
        )}
      </div>

      {/* 4 Colored Buttons Grid (2x2) */}
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gridTemplateRows: '1fr 1fr',
          gap: 12,
        }}
      >
        {OPTIONS.map((opt, idx) => {
          const isSelected = selectedOption === idx;
          const isCorrect = roundStatus === 'REVEALED' && resultFeedback?.correctIndex === idx;
          const isWrongSelection = roundStatus === 'REVEALED' && isSelected && !resultFeedback?.correct;

          return (
            <button
              key={opt.label}
              onPointerDown={() => handleSelect(idx)}
              disabled={locked || roundStatus !== 'ANSWERING'}
              style={{
                borderRadius: 20,
                border: isSelected ? `4px solid #fff` : `3px solid ${opt.border}`,
                background: isSelected
                  ? opt.color
                  : roundStatus === 'REVEALED' && isCorrect
                  ? 'rgba(0, 255, 136, 0.4)'
                  : opt.bg,
                color: isSelected ? '#030816' : '#fff',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                cursor: locked ? 'default' : 'pointer',
                boxShadow: isSelected ? `0 0 30px ${opt.color}` : 'none',
                opacity: locked && !isSelected ? 0.45 : 1,
                transform: isSelected ? 'scale(0.96)' : 'scale(1)',
                transition: 'all 0.15s ease',
                touchAction: 'manipulation',
              }}
            >
              <span style={{ fontSize: '2.8rem', lineHeight: 1 }}>{opt.symbol}</span>
              <span style={{ fontSize: '1.4rem', fontWeight: 900, letterSpacing: 1 }}>
                {opt.label}
              </span>
              {isSelected && (
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    background: '#000',
                    color: '#fff',
                    padding: '2px 8px',
                    borderRadius: 10,
                  }}
                >
                  YOUR PICK
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
