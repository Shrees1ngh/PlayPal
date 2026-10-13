import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Trophy, Zap, AlertTriangle, Play, RotateCcw } from 'lucide-react';
import sfx from '../utils/sfx';

export default function ReactionGame({ players, socket, onBackToLobby, onGameWin }) {
  const [gameState, setGameState] = useState('IDLE'); // IDLE, COUNTDOWN, WAITING, ACTIVE, ROUND_RESULT, MATCH_OVER
  const [countdown, setCountdown] = useState(3);
  const [round, setRound] = useState(1);
  const maxRounds = 5;
  const [scores, setScores] = useState({});
  const [roundResult, setRoundResult] = useState(null);

  // Synchronous State & Timers in Refs (Avoids Race Conditions)
  const gameStateRef = useRef('IDLE');
  const roundLockedRef = useRef(false); // Mutex lock for single winner per round
  const signalStartTimeRef = useRef(0);
  const waitingTimeoutRef = useRef(null);
  const countdownIntervalRef = useRef(null);
  const nextRoundTimeoutRef = useRef(null);
  const playersRef = useRef(players);
  playersRef.current = players;
  const scoresRef = useRef(scores);
  scoresRef.current = scores;
  const roundRef = useRef(round);
  roundRef.current = round;

  // Sync ref with React state
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  // Safe Score Initialization: NEVER wipe existing player scores when a player joins/leaves!
  useEffect(() => {
    setScores((prev) => {
      const updated = { ...prev };
      players.forEach((p) => {
        if (updated[p.id] === undefined) {
          updated[p.id] = 0;
        }
      });
      return updated;
    });
  }, [players]);

  // Clear all pending timers on unmount
  useEffect(() => {
    return () => {
      clearTimeout(waitingTimeoutRef.current);
      clearInterval(countdownIntervalRef.current);
      clearTimeout(nextRoundTimeoutRef.current);
    };
  }, []);

  // Controller Input Listener with Immediate Single-Winner Mutex Lock
  useEffect(() => {
    const handleInput = (data) => {
      const { playerId, playerIndex, type } = data;
      if (type !== 'BTN_DOWN' && type !== 'REACTION_TAP') return;

      const currentState = gameStateRef.current;
      const player = playersRef.current.find((p) => p.id === playerId);
      const playerName = player ? player.name : `Player ${playerIndex}`;

      if (currentState === 'WAITING') {
        // FALSE START - Lock round immediately so only one penalty or first trigger applies
        if (roundLockedRef.current) return;
        roundLockedRef.current = true;

        clearTimeout(waitingTimeoutRef.current);
        sfx.wrong();

        setScores((prev) => ({
          ...prev,
          [playerId]: Math.max(0, (prev[playerId] || 0) - 100),
        }));

        setRoundResult({
          type: 'FALSE_START',
          player,
          message: `${playerName} tapped too early! (-100 pts)`,
        });

        socket.emit('game:event', {
          type: 'FALSE_START',
          violatorId: playerId,
          message: `${playerName} jumped the gun! (-100 pts)`,
        });

        setGameState('ROUND_RESULT');
        scheduleNextRound();

      } else if (currentState === 'ACTIVE') {
        // VALID TAP - Immediate single winner lock
        if (roundLockedRef.current) return;
        roundLockedRef.current = true;

        const reactionMs = Math.max(10, Date.now() - signalStartTimeRef.current);
        const speedBonus = Math.max(0, Math.floor(1000 - reactionMs));
        const totalPoints = 500 + speedBonus;
        sfx.correct();

        setScores((prev) => ({
          ...prev,
          [playerId]: (prev[playerId] || 0) + totalPoints,
        }));

        setRoundResult({
          type: 'WINNER',
          player,
          reactionMs,
          pointsAwarded: totalPoints,
          message: `${playerName} wins Round in ${reactionMs}ms!`,
        });

        socket.emit('game:event', {
          type: 'ROUND_WINNER',
          winnerId: playerId,
          winnerName: playerName,
          reactionMs,
        });

        try {
          confetti({
            particleCount: 120,
            spread: 80,
            origin: { y: 0.6 },
          });
        } catch (e) {}

        setGameState('ROUND_RESULT');
        scheduleNextRound();
      }
    };

    socket.on('controller:input', handleInput);
    return () => socket.off('controller:input', handleInput);
  }, [socket]);

  const scheduleNextRound = () => {
    clearTimeout(nextRoundTimeoutRef.current);
    nextRoundTimeoutRef.current = setTimeout(() => {
      const currentR = roundRef.current;
      if (currentR < maxRounds) {
        setRound(currentR + 1);
        startRound();
      } else {
        setGameState('MATCH_OVER');
        sfx.victory();
        try {
          confetti({ particleCount: 200, spread: 120 });
        } catch (e) {}

        const currentPlayers = playersRef.current;
        const currentScores = scoresRef.current;
        const sorted = [...currentPlayers].sort((a, b) => (currentScores[b.id] || 0) - (currentScores[a.id] || 0));
        if (sorted.length > 0 && onGameWin) {
          onGameWin({ winnerId: sorted[0].id, winnerName: sorted[0].name });
        }
      }
    }, 3200);
  };

  const startRound = () => {
    clearTimeout(waitingTimeoutRef.current);
    clearInterval(countdownIntervalRef.current);
    clearTimeout(nextRoundTimeoutRef.current);

    roundLockedRef.current = false;
    setRoundResult(null);
    setGameState('COUNTDOWN');
    setCountdown(3);

    socket.emit('game:event', { type: 'COUNTDOWN', count: 3 });

    let current = 3;
    countdownIntervalRef.current = setInterval(() => {
      current -= 1;
      setCountdown(current);
      socket.emit('game:event', { type: 'COUNTDOWN', count: current });

      if (current <= 0) {
        clearInterval(countdownIntervalRef.current);
        beginWaitingPhase();
      }
    }, 1000);
  };

  const beginWaitingPhase = () => {
    roundLockedRef.current = false;
    setGameState('WAITING');
    socket.emit('game:event', { type: 'WAITING' });

    // Random interval between 1.5s and 4.2s
    const randomDelay = Math.floor(Math.random() * 2700) + 1500;
    clearTimeout(waitingTimeoutRef.current);
    waitingTimeoutRef.current = setTimeout(() => {
      triggerActiveSignal();
    }, randomDelay);
  };

  const triggerActiveSignal = () => {
    signalStartTimeRef.current = Date.now();
    roundLockedRef.current = false;
    setGameState('ACTIVE');
    socket.emit('game:event', { type: 'ACTIVE', startTime: signalStartTimeRef.current });
  };

  const resetMatch = () => {
    clearTimeout(waitingTimeoutRef.current);
    clearInterval(countdownIntervalRef.current);
    clearTimeout(nextRoundTimeoutRef.current);

    setRound(1);
    setRoundResult(null);
    const initialScores = {};
    playersRef.current.forEach((p) => (initialScores[p.id] = 0));
    setScores(initialScores);
    startRound();
  };

  const handleBackToLobby = () => {
    clearTimeout(waitingTimeoutRef.current);
    clearInterval(countdownIntervalRef.current);
    clearTimeout(nextRoundTimeoutRef.current);
    onBackToLobby();
  };

  // Sorted leaderboard
  const leaderboard = [...players].sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 16 }}>
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button className="arcade-btn arcade-btn-secondary" onClick={handleBackToLobby} style={{ padding: '8px 18px', fontSize: '0.95rem' }}>
          <ArrowLeft size={18} /> Back to Lobby
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div className="glass-panel" style={{ padding: '8px 20px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>ROUND:</span>
            <strong className="mono" style={{ fontSize: '1.2rem', color: 'var(--neon-cyan)' }}>
              {round} / {maxRounds}
            </strong>
          </div>
        </div>
      </div>

      {/* Main Arena */}
      <div
        className="glass-panel"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 24,
          padding: 32,
          transition: 'background-color 0.15s, border-color 0.15s',
          backgroundColor:
            gameState === 'ACTIVE'
              ? 'rgba(0, 255, 136, 0.15)'
              : gameState === 'WAITING'
              ? 'rgba(255, 0, 85, 0.12)'
              : 'rgba(20, 24, 38, 0.85)',
          border:
            gameState === 'ACTIVE'
              ? '2px solid var(--neon-green)'
              : gameState === 'WAITING'
              ? '2px solid var(--neon-pink)'
              : '1px solid rgba(255, 255, 255, 0.1)',
        }}
      >
        {gameState === 'IDLE' && (
          <div style={{ textAlign: 'center', maxWidth: 500 }}>
            <div style={{ fontSize: '4.5rem', marginBottom: 12 }}>⚡</div>
            <h1 style={{ fontSize: '3rem', fontWeight: 900, marginBottom: 12 }} className="text-gradient">
              REACTION BLITZ
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '1.15rem', marginBottom: 28, lineHeight: 1.6 }}>
              Wait for the screen to turn <strong style={{ color: 'var(--neon-green)' }}>GREEN</strong> and smash your phone button instantly! Tapping too early incurs a false start penalty!
            </p>
            <button className="arcade-btn" onClick={startRound} style={{ padding: '16px 40px', fontSize: '1.3rem' }}>
              <Play size={22} /> Start 5-Round Match
            </button>
          </div>
        )}

        {gameState === 'COUNTDOWN' && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '1.4rem', color: 'var(--text-muted)', marginBottom: 16 }}>GET READY...</div>
            <div
              className="mono animate-pulse-glow"
              style={{
                fontSize: '8rem',
                fontWeight: 900,
                color: 'var(--neon-cyan)',
                textShadow: '0 0 40px rgba(0, 240, 255, 0.8)',
              }}
            >
              {countdown}
            </div>
          </div>
        )}

        {gameState === 'WAITING' && (
          <div style={{ textAlign: 'center' }}>
            <AlertTriangle size={64} color="var(--neon-pink)" className="animate-pulse-glow" style={{ marginBottom: 16 }} />
            <h2 style={{ fontSize: '3.5rem', fontWeight: 900, color: 'var(--neon-pink)', textShadow: '0 0 30px var(--neon-pink)' }}>
              WAIT FOR IT...
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '1.2rem', marginTop: 12 }}>
              Do NOT tap yet! False start = -100 pts!
            </p>
          </div>
        )}

        {gameState === 'ACTIVE' && (
          <div style={{ textAlign: 'center' }} className="animate-pulse-glow">
            <Zap size={80} color="var(--neon-green)" style={{ filter: 'drop-shadow(0 0 30px var(--neon-green))' }} />
            <h1
              style={{
                fontSize: '6rem',
                fontWeight: 900,
                color: 'var(--neon-green)',
                textShadow: '0 0 50px rgba(0, 255, 136, 0.9)',
                letterSpacing: 2,
              }}
            >
              TAP NOW!
            </h1>
          </div>
        )}

        {gameState === 'ROUND_RESULT' && roundResult && (
          <div style={{ textAlign: 'center', animation: 'bounceSoft 1s' }}>
            {roundResult.type === 'WINNER' ? (
              <>
                <div style={{ fontSize: '4.5rem', marginBottom: 10 }}>{roundResult.player?.avatar || '🏆'}</div>
                <h2 style={{ fontSize: '2.8rem', fontWeight: 900, color: roundResult.player?.color || '#fff' }}>
                  {roundResult.player?.name} WINS ROUND {round}!
                </h2>
                <div
                  className="mono glass-panel"
                  style={{
                    display: 'inline-block',
                    padding: '12px 28px',
                    margin: '18px 0',
                    fontSize: '2rem',
                    color: 'var(--neon-cyan)',
                    border: '1px solid var(--neon-cyan)',
                  }}
                >
                  ⚡ {roundResult.reactionMs} ms (+{roundResult.pointsAwarded} pts)
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: '4.5rem', marginBottom: 10 }}>⚠️</div>
                <h2 style={{ fontSize: '2.8rem', fontWeight: 900, color: 'var(--neon-pink)' }}>
                  FALSE START!
                </h2>
                <p style={{ fontSize: '1.3rem', color: 'var(--text-muted)', marginTop: 8 }}>
                  {roundResult.message}
                </p>
              </>
            )}
            <div style={{ color: 'var(--text-muted)', fontSize: '1rem', marginTop: 12 }}>
              Next round starting in a moment...
            </div>
          </div>
        )}

        {gameState === 'MATCH_OVER' && (
          <div style={{ textAlign: 'center', maxWidth: 600 }}>
            <Trophy size={72} color="var(--neon-yellow)" style={{ marginBottom: 12, filter: 'drop-shadow(0 0 30px var(--neon-yellow))' }} />
            <h1 style={{ fontSize: '3rem', fontWeight: 900, marginBottom: 8 }} className="text-gradient">
              MATCH CHAMPION: {leaderboard[0]?.name}!
            </h1>
            <p style={{ color: 'var(--text-muted)', marginBottom: 24, fontSize: '1.1rem' }}>
              Final Results after {maxRounds} lightning rounds:
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 28 }}>
              {leaderboard.map((p, idx) => (
                <div
                  key={p.id}
                  className="glass-panel"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 24px',
                    border: idx === 0 ? '2px solid var(--neon-yellow)' : '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <span style={{ fontSize: '1.5rem', fontWeight: 900, color: idx === 0 ? 'var(--neon-yellow)' : 'var(--text-muted)' }}>
                      #{idx + 1}
                    </span>
                    <span style={{ fontSize: '1.6rem' }}>{p.avatar}</span>
                    <span style={{ fontWeight: 700, color: p.color, fontSize: '1.1rem' }}>{p.name}</span>
                  </div>
                  <span className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>
                    {scores[p.id] || 0} pts
                  </span>
                </div>
              ))}
            </div>

            <button className="arcade-btn" onClick={resetMatch} style={{ padding: '14px 32px' }}>
              <RotateCcw size={20} /> Play Again
            </button>
          </div>
        )}
      </div>

      {/* Real-Time Live Scoreboard Footer */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(2, players.length)}, 1fr)`, gap: 14 }}>
        {players.map((p) => (
          <div
            key={p.id}
            className="glass-panel"
            style={{
              padding: '14px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderLeft: `5px solid ${p.color}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: '1.6rem' }}>{p.avatar}</span>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1rem', color: p.color }}>{p.name}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>P{p.playerIndex}</div>
              </div>
            </div>
            <div className="mono" style={{ fontSize: '1.4rem', fontWeight: 800 }}>
              {scores[p.id] || 0} <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>pts</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
