import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Trophy, Clock, Sparkles, RotateCcw, Volume2, VolumeX, MessageSquare } from 'lucide-react';

const WORD_BANK = [
  'PIZZA', 'ROCKET', 'GUITAR', 'PENGUIN', 'AIRPLANE', 'VOLCANO', 'BURGER',
  'ELEPHANT', 'CASTLE', 'SUNGLASSES', 'ROBOT', 'PIRATE', 'DINOSAUR', 'SKATEBOARD',
  'CAMPFIRE', 'POPCORN', 'GHOST', 'UNICORN', 'HELICOPTER', 'RAINBOW'
];

export default function DrawGame({ players, socket, onBackToLobby, onGameWin }) {
  const canvasRef = useRef(null);
  const [gameState, setGameState] = useState('IDLE'); // IDLE, DRAWING, ROUND_RESULT, MATCH_OVER
  const [round, setRound] = useState(1);
  const [drawerIndex, setDrawerIndex] = useState(0);
  const [currentWord, setCurrentWord] = useState('');
  const [revealedHint, setRevealedHint] = useState('');
  const [timeLeft, setTimeLeft] = useState(60);
  const [guesses, setGuesses] = useState([]);
  const [scores, setScores] = useState({});
  const [roundWinners, setRoundWinners] = useState([]); // players who guessed right this round
  const [soundOn, setSoundOn] = useState(true);

  const roundTimerRef = useRef(null);
  const hintTimerRef = useRef(null);
  const roundEndingRef = useRef(false);
  const roundTransitionTimeoutRef = useRef(null);
  const stateRef = useRef({ gameState: 'IDLE', currentWord: '', drawerId: null });
  const timeLeftRef = useRef(timeLeft);
  timeLeftRef.current = timeLeft;
  const playersRef = useRef(players);
  playersRef.current = players;

  // Initialize and preserve scores
  useEffect(() => {
    setScores((prev) => {
      const updated = { ...prev };
      players.forEach((p) => {
        if (updated[p.id] === undefined) updated[p.id] = 0;
      });
      return updated;
    });
  }, [players]);

  // Keep stateRef updated for socket callbacks
  useEffect(() => {
    const activeDrawer = players[drawerIndex % players.length] || players[0];
    stateRef.current = {
      gameState,
      currentWord,
      drawerId: activeDrawer?.id,
      roundWinners,
    };
  }, [gameState, currentWord, drawerIndex, players, roundWinners]);

  // Handle incoming controller drawing & guessing events
  useEffect(() => {
    const handleInput = (data) => {
      const { playerId, playerIndex, type } = data;
      const { gameState: state, currentWord: word, drawerId, roundWinners: winners } = stateRef.current;

      const player = playersRef.current.find((p) => p.id === playerId);
      const playerName = player ? player.name : `Player ${playerIndex}`;

      if (type === 'DRAW_STROKE' && state === 'DRAWING' && playerId === drawerId) {
        // Draw stroke on host canvas
        drawStrokeOnCanvas(data.stroke);
      } else if (type === 'DRAW_CLEAR' && state === 'DRAWING' && playerId === drawerId) {
        clearHostCanvas();
      } else if (type === 'DRAW_GUESS' && state === 'DRAWING' && playerId !== drawerId) {
        const cleanGuess = (data.guess || '').trim().toUpperCase();
        if (!cleanGuess) return;

        // Check if player already guessed it right this round
        if (winners.some((w) => w.id === playerId)) return;

        const isCorrect = cleanGuess === word;

        setGuesses((prev) => [
          ...prev.slice(-12),
          {
            id: Math.random(),
            player,
            name: playerName,
            guess: cleanGuess,
            correct: isCorrect,
          },
        ]);

        if (isCorrect) {
          // Award points: faster guess = more points
          const pointsEarned = 200 + Math.max(50, timeLeftRef.current * 8);

          setScores((prev) => ({
            ...prev,
            [playerId]: (prev[playerId] || 0) + pointsEarned,
            [drawerId]: (prev[drawerId] || 0) + 100, // Drawer gets 100 bonus pts per right guess!
          }));

          setRoundWinners((prev) => [...prev, player]);

          // Tell the guesser they got it right!
          socket.emit('game:event', {
            type: 'GUESS_CORRECT',
            targetPlayerId: playerId,
            points: pointsEarned,
          });

          try {
            confetti({ particleCount: 70, spread: 60 });
          } catch (e) {}

          // Check if all guessers have guessed
          const guessersCount = Math.max(1, players.length - 1);
          if (winners.length + 1 >= guessersCount) {
            endRound('All players guessed the word!');
          }
        }
      }
    };

    socket.on('controller:input', handleInput);
    return () => socket.off('controller:input', handleInput);
  }, [socket]);

  // Canvas drawing replay helper
  const drawStrokeOnCanvas = (stroke) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const w = canvas.width;
    const h = canvas.height;

    ctx.strokeStyle = stroke.color || '#00F0FF';
    ctx.lineWidth = stroke.size || 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = stroke.color || '#00F0FF';
    ctx.shadowBlur = 4;

    ctx.beginPath();
    ctx.moveTo(stroke.x0 * w, stroke.y0 * h);
    ctx.lineTo(stroke.x1 * w, stroke.y1 * h);
    ctx.stroke();
    ctx.shadowBlur = 0;
  };

  const clearHostCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#080a14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  // Start new round
  const startNewRound = () => {
    roundEndingRef.current = false;
    clearTimeout(roundTransitionTimeoutRef.current);
    clearHostCanvas();
    setGuesses([]);
    setRoundWinners([]);
    setTimeLeft(60);

    const activeDrawer = players[drawerIndex % players.length] || players[0];
    const pickedWord = WORD_BANK[Math.floor(Math.random() * WORD_BANK.length)];
    setCurrentWord(pickedWord);

    // Initial masked hint: e.g. "_ _ _ _ _"
    const initialMask = pickedWord.split('').map(() => '_').join(' ');
    setRevealedHint(initialMask);

    setGameState('DRAWING');

    // Send role info to controllers:
    // 1. Drawer gets the secret word!
    socket.emit('game:event', {
      type: 'DRAW_ROLE',
      targetPlayerId: activeDrawer.id,
      role: 'drawer',
      word: pickedWord,
    });

    // 2. Guessers get the word length & drawer info
    players.forEach((p) => {
      if (p.id !== activeDrawer.id) {
        socket.emit('game:event', {
          type: 'DRAW_ROLE',
          targetPlayerId: p.id,
          role: 'guesser',
          drawerName: activeDrawer.name,
          drawerColor: activeDrawer.color,
          wordLength: pickedWord.length,
          hint: initialMask,
        });
      }
    });

    // Start 60s countdown timer
    clearInterval(roundTimerRef.current);
    roundTimerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(roundTimerRef.current);
          endRound("Time's up!");
          return 0;
        }

        // Periodic hint letter reveal at 40s and 20s
        if (prev === 40 || prev === 20) {
          revealRandomLetter(pickedWord);
        }

        return prev - 1;
      });
    }, 1000);
  };

  const revealRandomLetter = (word) => {
    setRevealedHint((currentMask) => {
      const letters = word.split('');
      const maskArray = currentMask.split(' ');
      const hiddenIndices = [];
      maskArray.forEach((char, idx) => {
        if (char === '_') hiddenIndices.push(idx);
      });

      if (hiddenIndices.length > 1) {
        const revealIdx = hiddenIndices[Math.floor(Math.random() * hiddenIndices.length)];
        maskArray[revealIdx] = letters[revealIdx];
        const newMask = maskArray.join(' ');

        // Broadcast updated hint to guessers
        socket.emit('game:event', {
          type: 'DRAW_HINT',
          hint: newMask,
        });

        return newMask;
      }
      return currentMask;
    });
  };

  const endRound = (reason) => {
    if (roundEndingRef.current) return;
    roundEndingRef.current = true;

    clearInterval(roundTimerRef.current);
    setGameState('ROUND_RESULT');

    socket.emit('game:event', {
      type: 'ROUND_ENDED',
      word: currentWord,
      reason,
    });

    clearTimeout(roundTransitionTimeoutRef.current);
    roundTransitionTimeoutRef.current = setTimeout(() => {
      roundEndingRef.current = false;
      if (round < players.length * 2) {
        setRound((r) => r + 1);
        setDrawerIndex((d) => d + 1);
        startNewRound();
      } else {
        setGameState('MATCH_OVER');
        const sorted = [...players].sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0));
        if (sorted.length > 0 && onGameWin) {
          onGameWin({ winnerId: sorted[0].id, winnerName: sorted[0].name });
        }
        try {
          confetti({ particleCount: 200, spread: 100 });
        } catch (e) {}
      }
    }, 4500);
  };

  const resetMatch = () => {
    roundEndingRef.current = false;
    clearTimeout(roundTransitionTimeoutRef.current);
    clearInterval(roundTimerRef.current);
    clearInterval(hintTimerRef.current);
    setRound(1);
    setDrawerIndex(0);
    const initialScores = {};
    players.forEach((p) => (initialScores[p.id] = 0));
    setScores(initialScores);
    startNewRound();
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearInterval(roundTimerRef.current);
      clearInterval(hintTimerRef.current);
      clearTimeout(roundTransitionTimeoutRef.current);
    };
  }, []);

  const activeDrawer = players[drawerIndex % players.length] || players[0];
  const leaderboard = [...players].sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 14 }}>
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button className="arcade-btn arcade-btn-secondary" onClick={onBackToLobby} style={{ padding: '8px 18px', fontSize: '0.95rem' }}>
          <ArrowLeft size={18} /> Back to Lobby
        </button>

        {gameState === 'DRAWING' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            {/* Secret Word Blanks / Hints */}
            <div className="glass-panel" style={{ padding: '8px 24px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>WORD:</span>
              <strong className="mono" style={{ fontSize: '1.6rem', letterSpacing: 6, color: 'var(--neon-yellow)' }}>
                {revealedHint}
              </strong>
            </div>

            {/* Timer */}
            <div className="glass-panel" style={{ padding: '8px 18px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Clock size={18} color={timeLeft <= 15 ? 'var(--neon-pink)' : 'var(--neon-cyan)'} />
              <strong className="mono" style={{ fontSize: '1.2rem', color: timeLeft <= 15 ? 'var(--neon-pink)' : '#fff' }}>
                {timeLeft}s
              </strong>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="glass-panel" style={{ padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>DRAWER:</span>
            <span style={{ fontWeight: 800, color: activeDrawer?.color || '#fff' }}>
              {activeDrawer?.avatar} {activeDrawer?.name}
            </span>
          </div>
        </div>
      </div>

      {/* Main Game Stage */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 18, flex: 1, minHeight: 480 }}>
        {/* Drawing Canvas Area */}
        <div
          className="glass-panel"
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 24,
            overflow: 'hidden',
            padding: 12,
            background: '#04060b',
            border: '1px solid rgba(0, 240, 255, 0.25)',
          }}
        >
          <canvas
            ref={canvasRef}
            width={860}
            height={540}
            style={{
              width: '100%',
              height: '100%',
              maxHeight: '66vh',
              borderRadius: 16,
              background: '#080a14',
              boxShadow: '0 0 35px rgba(0,0,0,0.8)',
              display: 'block',
            }}
          />

          {gameState === 'IDLE' && (
            <div style={{ position: 'absolute', textAlign: 'center', maxWidth: 440, padding: 24 }}>
              <div style={{ fontSize: '4.5rem', marginBottom: 12 }}>🎨</div>
              <h2 style={{ fontSize: '2.5rem', fontWeight: 900, marginBottom: 8 }} className="text-gradient">
                Draw & Guess
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '1rem', lineHeight: 1.5, marginBottom: 24 }}>
                One player secretly draws on their phone screen while everyone else races to guess the word in real-time chat!
              </p>
              <button className="arcade-btn" onClick={startNewRound} style={{ padding: '14px 32px', fontSize: '1.15rem' }}>
                <Sparkles size={18} /> Start Pictionary Match
              </button>
            </div>
          )}

          {gameState === 'ROUND_RESULT' && (
            <div
              className="glass-panel"
              style={{
                position: 'absolute',
                padding: '32px 48px',
                textAlign: 'center',
                borderRadius: 24,
                border: '2px solid var(--neon-cyan)',
                boxShadow: '0 0 45px rgba(0, 240, 255, 0.4)',
                animation: 'bounceSoft 0.6s ease-out',
                zIndex: 20,
              }}
            >
              <div style={{ fontSize: '3rem', marginBottom: 8 }}>🎉</div>
              <h3 style={{ fontSize: '1.4rem', color: 'var(--text-muted)', marginBottom: 4 }}>THE WORD WAS:</h3>
              <h2 className="mono" style={{ fontSize: '3.2rem', fontWeight: 900, color: 'var(--neon-yellow)', letterSpacing: 4, marginBottom: 12 }}>
                {currentWord}
              </h2>
              <div style={{ color: 'var(--text-muted)', fontSize: '1rem' }}>
                Next drawer preparing...
              </div>
            </div>
          )}

          {gameState === 'MATCH_OVER' && (
            <div
              className="glass-panel"
              style={{
                position: 'absolute',
                padding: '36px 48px',
                textAlign: 'center',
                borderRadius: 24,
                border: '2px solid var(--neon-yellow)',
                boxShadow: '0 0 50px rgba(255, 230, 0, 0.35)',
                zIndex: 20,
              }}
            >
              <Trophy size={64} color="var(--neon-yellow)" style={{ marginBottom: 12 }} />
              <h2 style={{ fontSize: '2.4rem', fontWeight: 900, marginBottom: 6 }} className="text-gradient">
                Pictionary Champion: {leaderboard[0]?.name}!
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem', marginBottom: 24 }}>
                Match finished! Final scores:
              </p>
              <button className="arcade-btn" onClick={resetMatch} style={{ padding: '12px 28px' }}>
                <RotateCcw size={18} /> Play Again
              </button>
            </div>
          )}
        </div>

        {/* Live Guess Stream & Scoreboard */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Real-time Guess Feed */}
          <div className="glass-panel" style={{ flex: 1, padding: 18, display: 'flex', flexDirection: 'column', minHeight: 280 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <MessageSquare size={18} color="var(--neon-cyan)" />
              <h3 style={{ fontSize: '1rem', fontWeight: 800 }}>Live Guesses</h3>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {guesses.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', margin: 'auto 0' }}>
                  Guesses will appear here in real-time...
                </div>
              ) : (
                guesses.map((g) => (
                  <div
                    key={g.id}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 12,
                      background: g.correct ? 'rgba(0, 255, 136, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                      border: g.correct ? '1px solid var(--neon-green)' : '1px solid rgba(255,255,255,0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.85rem',
                    }}
                  >
                    <div>
                      <strong style={{ color: g.player?.color || '#fff' }}>{g.name}:</strong>{' '}
                      <span style={{ color: g.correct ? 'var(--neon-green)' : '#f0f4ff', fontWeight: g.correct ? 800 : 400 }}>
                        {g.correct ? 'GUESSED THE WORD! 🎉' : g.guess}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Running Leaderboard */}
          <div className="glass-panel" style={{ padding: 16 }}>
            <h4 style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: 10, textTransform: 'uppercase' }}>
              Leaderboard
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {players.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '0.9rem',
                    padding: '4px 8px',
                    borderRadius: 8,
                    background: p.id === activeDrawer?.id ? 'rgba(0, 240, 255, 0.08)' : 'transparent',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>{p.avatar}</span>
                    <span style={{ fontWeight: 700, color: p.color }}>{p.name}</span>
                    {p.id === activeDrawer?.id && (
                      <span style={{ fontSize: '0.65rem', background: 'var(--neon-cyan)', color: '#030816', padding: '1px 6px', borderRadius: 4, fontWeight: 800 }}>
                        DRAWING
                      </span>
                    )}
                  </div>
                  <strong className="mono" style={{ color: '#fff' }}>
                    {scores[p.id] || 0} pts
                  </strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
