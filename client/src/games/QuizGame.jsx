import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Trophy, Clock, CheckCircle2, XCircle, RotateCcw, Flame } from 'lucide-react';
import sfx from '../utils/sfx';

// Fun party trivia question bank
const TRIVIA_BANK = [
  {
    question: 'In the game "Minecraft", which mob explodes when it gets near you?',
    options: ['Enderman', 'Creeper', 'Skeleton', 'Zombie'],
    correct: 1, // B: Creeper
  },
  {
    question: 'What is the highest-grossing movie of all time worldwide?',
    options: ['Avengers: Endgame', 'Titanic', 'Avatar', 'Star Wars: The Force Awakens'],
    correct: 2, // C: Avatar
  },
  {
    question: 'What does "HTTP" stand for in web browsing?',
    options: [
      'High Tech Transfer Protocol',
      'HyperText Transfer Protocol',
      'Hybrid Text Test Protocol',
      'Hyper Transfer Telecom Program',
    ],
    correct: 1, // B: HyperText Transfer Protocol
  },
  {
    question: 'In the Super Mario series, what is Mario\'s twin brother\'s name?',
    options: ['Wario', 'Toad', 'Luigi', 'Waluigi'],
    correct: 2, // C: Luigi
  },
  {
    question: 'Which social media platform originally limited posts to 140 characters?',
    options: ['Instagram', 'Twitter (X)', 'Tumblr', 'Reddit'],
    correct: 1, // B: Twitter
  },
  {
    question: 'Which planet in our solar system has the most visible rings?',
    options: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'],
    correct: 1, // B: Saturn
  },
  {
    question: 'What is the name of Pikachu\'s evolved form in Pokemon?',
    options: ['Pichu', 'Raichu', 'Electabuzz', 'Zapdos'],
    correct: 1, // B: Raichu
  },
  {
    question: 'Who created the Linux operating system kernel?',
    options: ['Bill Gates', 'Linus Torvalds', 'Steve Jobs', 'Ken Thompson'],
    correct: 1, // B: Linus Torvalds
  },
  {
    question: 'In Grand Theft Auto V, which of these is NOT one of the 3 main playable protagonists?',
    options: ['Michael', 'Franklin', 'Trevor', 'Tommy'],
    correct: 3, // D: Tommy
  },
  {
    question: 'What year was the original Apple iPhone released?',
    options: ['2005', '2007', '2009', '2010'],
    correct: 1, // B: 2007
  },
];

const QUESTION_DURATION = 15; // seconds

export default function QuizGame({ players, socket, onBackToLobby, onGameWin }) {
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [matchQuestions, setMatchQuestions] = useState([]);
  const [phase, setPhase] = useState('QUESTION'); // 'QUESTION' | 'REVEAL' | 'MATCH_OVER'
  const [timeLeft, setTimeLeft] = useState(QUESTION_DURATION);
  const [playerAnswers, setPlayerAnswers] = useState({}); // { [playerId]: { optionIndex, timeTaken } }
  const [scores, setScores] = useState({}); // { [playerId]: points }
  const [streaks, setStreaks] = useState({}); // { [playerId]: streakCount }

  const questionStartTimeRef = useRef(Date.now());
  const timerRef = useRef(null);
  const initializedRef = useRef(false);
  const timeUpLockRef = useRef(false);

  // Initialize randomized questions once on mount
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const shuffled = [...TRIVIA_BANK].sort(() => 0.5 - Math.random()).slice(0, 5);
    setMatchQuestions(shuffled);

    const initScores = {};
    const initStreaks = {};
    players.forEach((p) => {
      initScores[p.id] = 0;
      initStreaks[p.id] = 0;
    });
    setScores(initScores);
    setStreaks(initStreaks);
    setCurrentQIndex(0);
    setPhase('QUESTION');
    setTimeLeft(QUESTION_DURATION);
    setPlayerAnswers({});
    questionStartTimeRef.current = Date.now();
    timeUpLockRef.current = false;

    // Broadcast first question to phone controllers
    socket.emit('game:event', {
      type: 'QUIZ_QUESTION_START',
      questionNumber: 1,
      totalQuestions: 5,
    });
  }, [socket]);

  // Preserve player scores without restarting quiz when players join/disconnect
  useEffect(() => {
    setScores((prev) => {
      const updated = { ...prev };
      players.forEach((p) => {
        if (updated[p.id] === undefined) updated[p.id] = 0;
      });
      return updated;
    });
    setStreaks((prev) => {
      const updated = { ...prev };
      players.forEach((p) => {
        if (updated[p.id] === undefined) updated[p.id] = 0;
      });
      return updated;
    });
  }, [players]);

  // Listen for controller answers
  useEffect(() => {
    const handleInput = (data) => {
      if (data.type === 'QUIZ_ANSWER') {
        const playerId = data.playerId;
        const optionIndex = data.optionIndex;

        setPlayerAnswers((prev) => {
          if (prev[playerId]) return prev; // already answered
          sfx.tap();
          const timeTaken = (Date.now() - questionStartTimeRef.current) / 1000;
          return {
            ...prev,
            [playerId]: { optionIndex, timeTaken },
          };
        });
      }
    };

    socket.on('controller:input', handleInput);
    return () => socket.off('controller:input', handleInput);
  }, [socket]);

  // Countdown timer for question phase
  useEffect(() => {
    if (phase !== 'QUESTION') return;

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          handleTimeUp();
          return 0;
        }
        if (prev <= 5) {
          sfx.tick();
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timerRef.current);
  }, [phase, currentQIndex, matchQuestions]);

  // Check if all connected players have answered
  useEffect(() => {
    if (phase !== 'QUESTION' || matchQuestions.length === 0) return;
    const activePlayers = players.filter((p) => p.connected !== false);
    const answeredCount = Object.keys(playerAnswers).length;
    if (answeredCount >= activePlayers.length && activePlayers.length > 0) {
      clearInterval(timerRef.current);
      handleTimeUp();
    }
  }, [playerAnswers, players, phase, matchQuestions]);

  const handleTimeUp = () => {
    if (timeUpLockRef.current) return;
    timeUpLockRef.current = true;
    setPhase('REVEAL');
    const currentQ = matchQuestions[currentQIndex];
    if (!currentQ) return;

    // Calculate score points with functional state updaters
    const results = {};

    setScores((prevScores) => {
      const newScores = { ...prevScores };
      setStreaks((prevStreaks) => {
        const newStreaks = { ...prevStreaks };

        players.forEach((p) => {
          const ans = playerAnswers[p.id];
          if (ans && ans.optionIndex === currentQ.correct) {
            // Fast answer = higher points: up to 1000 pts
            const speedBonus = Math.max(200, Math.round(1000 * ((QUESTION_DURATION - ans.timeTaken) / QUESTION_DURATION)));
            const streak = (newStreaks[p.id] || 0) + 1;
            newStreaks[p.id] = streak;
            const streakBonus = streak > 1 ? (streak - 1) * 100 : 0;
            const totalPoints = speedBonus + streakBonus;

            newScores[p.id] = (newScores[p.id] || 0) + totalPoints;
            results[p.id] = { correct: true, points: totalPoints, streak };
          } else {
            newStreaks[p.id] = 0;
            results[p.id] = { correct: false, points: 0, streak: 0 };
          }
        });

        return newStreaks;
      });

      return newScores;
    });

    // Broadcast results to phone controllers
    socket.emit('game:event', {
      type: 'QUIZ_REVEAL',
      correctIndex: currentQ.correct,
      results,
    });

    // Check if anyone got it right
    const anyCorrect = Object.values(results).some((r) => r.correct);
    if (anyCorrect) {
      sfx.correct();
    } else {
      sfx.wrong();
    }
  };

  const handleNextQuestion = () => {
    if (currentQIndex + 1 < matchQuestions.length) {
      timeUpLockRef.current = false;
      const nextIdx = currentQIndex + 1;
      setCurrentQIndex(nextIdx);
      setPhase('QUESTION');
      setTimeLeft(QUESTION_DURATION);
      setPlayerAnswers({});
      questionStartTimeRef.current = Date.now();

      socket.emit('game:event', {
        type: 'QUIZ_QUESTION_START',
        questionNumber: nextIdx + 1,
        totalQuestions: matchQuestions.length,
      });
    } else {
      // Match Over
      setPhase('MATCH_OVER');
      sfx.victory();
      try {
        confetti({ particleCount: 150, spread: 100 });
      } catch (e) {}

      // Award crown to top player
      const sorted = [...players].sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0));
      if (sorted.length > 0 && onGameWin) {
        onGameWin({ winnerId: sorted[0].id, winnerName: sorted[0].name });
      }

      socket.emit('game:event', {
        type: 'QUIZ_GAME_OVER',
      });
    }
  };

  const handleRestartMatch = () => {
    clearInterval(timerRef.current);
    timeUpLockRef.current = false;
    const shuffled = [...TRIVIA_BANK].sort(() => 0.5 - Math.random()).slice(0, 5);
    setMatchQuestions(shuffled);
    const initScores = {};
    const initStreaks = {};
    players.forEach((p) => {
      initScores[p.id] = 0;
      initStreaks[p.id] = 0;
    });
    setScores(initScores);
    setStreaks(initStreaks);
    setCurrentQIndex(0);
    setPhase('QUESTION');
    setTimeLeft(QUESTION_DURATION);
    setPlayerAnswers({});
    questionStartTimeRef.current = Date.now();

    socket.emit('game:event', {
      type: 'QUIZ_QUESTION_START',
      questionNumber: 1,
      totalQuestions: 5,
    });
  };

  const currentQ = matchQuestions[currentQIndex];
  const sortedPlayers = [...players].sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0));

  const OPTIONS_CONFIG = [
    { label: 'A', symbol: '▲', color: '#FF3366', bg: 'rgba(255, 51, 102, 0.15)', border: '#FF3366' },
    { label: 'B', symbol: '◆', color: '#00F0FF', bg: 'rgba(0, 240, 255, 0.15)', border: '#00F0FF' },
    { label: 'C', symbol: '●', color: '#FFE600', bg: 'rgba(255, 230, 0, 0.15)', border: '#FFE600' },
    { label: 'D', symbol: '■', color: '#00FF88', bg: 'rgba(0, 255, 136, 0.15)', border: '#00FF88' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 16 }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button className="arcade-btn arcade-btn-secondary" onClick={onBackToLobby} style={{ padding: '8px 18px', fontSize: '0.95rem' }}>
          <ArrowLeft size={18} /> Back to Lobby
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {phase !== 'MATCH_OVER' && (
            <div className="glass-panel" style={{ padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>QUESTION</span>
              <strong className="mono" style={{ fontSize: '1.1rem', color: 'var(--neon-cyan)' }}>
                {currentQIndex + 1} / {matchQuestions.length || 5}
              </strong>
            </div>
          )}

          {phase === 'QUESTION' && (
            <div
              className="glass-panel"
              style={{
                padding: '6px 18px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                border: timeLeft <= 5 ? '1px solid var(--neon-pink)' : '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <Clock size={18} color={timeLeft <= 5 ? 'var(--neon-pink)' : 'var(--neon-yellow)'} />
              <strong
                className="mono"
                style={{
                  fontSize: '1.2rem',
                  color: timeLeft <= 5 ? 'var(--neon-pink)' : '#fff',
                }}
              >
                {timeLeft}s
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* Main Arena View */}
      <div
        className="glass-panel"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          borderRadius: 24,
          padding: 32,
          overflow: 'hidden',
        }}
      >
        {/* Phase: QUESTION or REVEAL */}
        {phase !== 'MATCH_OVER' && currentQ && (
          <div style={{ width: '100%', maxWidth: 960, display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* Timer Progress Bar */}
            {phase === 'QUESTION' && (
              <div style={{ width: '100%', height: 8, background: 'rgba(255,255,255,0.08)', borderRadius: 10, overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${(timeLeft / QUESTION_DURATION) * 100}%`,
                    background: timeLeft <= 5 ? 'var(--neon-pink)' : 'linear-gradient(90deg, #00F0FF, #00FF88)',
                    transition: 'width 1s linear',
                  }}
                />
              </div>
            )}

            {/* Question Text Box */}
            <div
              className="glass-panel glow-cyan"
              style={{
                padding: '24px 32px',
                textAlign: 'center',
                borderRadius: 20,
                background: 'rgba(20, 24, 38, 0.9)',
                border: '1px solid rgba(0, 240, 255, 0.3)',
              }}
            >
              <h2 style={{ fontSize: '2rem', fontWeight: 900, lineHeight: 1.4 }}>
                {currentQ.question}
              </h2>

              {/* Answers locked indicator */}
              {phase === 'QUESTION' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14 }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    Locked in ({Object.keys(playerAnswers).length}/{players.length}):
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {players.map((p) => {
                      const answered = !!playerAnswers[p.id];
                      return (
                        <span
                          key={p.id}
                          title={`${p.name}: ${answered ? 'Locked in' : 'Thinking'}`}
                          style={{
                            fontSize: '1.2rem',
                            opacity: answered ? 1 : 0.3,
                            filter: answered ? 'drop-shadow(0 0 6px var(--neon-cyan))' : 'grayscale(1)',
                            transition: 'all 0.2s',
                          }}
                        >
                          {p.avatar}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 4 Choices Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {currentQ.options.map((optText, idx) => {
                const conf = OPTIONS_CONFIG[idx];
                const isCorrect = currentQ.correct === idx;
                const isReveal = phase === 'REVEAL';

                return (
                  <div
                    key={idx}
                    className="glass-panel"
                    style={{
                      padding: '18px 22px',
                      borderRadius: 18,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 16,
                      background: isReveal && isCorrect ? 'rgba(0, 255, 136, 0.25)' : conf.bg,
                      border: isReveal && isCorrect ? '3px solid var(--neon-green)' : `2px solid ${conf.border}`,
                      boxShadow: isReveal && isCorrect ? '0 0 30px rgba(0, 255, 136, 0.4)' : 'none',
                      opacity: isReveal && !isCorrect ? 0.4 : 1,
                      transform: isReveal && isCorrect ? 'scale(1.02)' : 'none',
                      transition: 'all 0.3s ease',
                    }}
                  >
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 14,
                        background: conf.color,
                        color: '#030816',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 900,
                        fontSize: '1.2rem',
                      }}
                    >
                      <span>{conf.symbol}</span>
                    </div>

                    <div style={{ flex: 1, fontSize: '1.25rem', fontWeight: 800 }}>
                      {optText}
                    </div>

                    {isReveal && (
                      <div>
                        {isCorrect ? (
                          <CheckCircle2 size={28} color="var(--neon-green)" />
                        ) : (
                          <XCircle size={24} color="var(--neon-pink)" />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Next Question Control in Reveal phase */}
            {phase === 'REVEAL' && (
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
                <button
                  className="arcade-btn"
                  onClick={handleNextQuestion}
                  style={{ padding: '14px 40px', fontSize: '1.2rem' }}
                >
                  {currentQIndex + 1 < matchQuestions.length ? 'Next Question →' : 'See Final Standings 🏆'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Phase: MATCH OVER PODIUM */}
        {phase === 'MATCH_OVER' && (
          <div style={{ textAlign: 'center', maxWidth: 650, width: '100%' }}>
            <Trophy size={72} color="var(--neon-yellow)" style={{ marginBottom: 12, filter: 'drop-shadow(0 0 35px var(--neon-yellow))' }} />
            <h1 style={{ fontSize: '3rem', fontWeight: 900, marginBottom: 8 }} className="text-gradient">
              QUIZ CHAMPION: {sortedPlayers[0]?.name}!
            </h1>
            <p style={{ color: 'var(--text-muted)', marginBottom: 28, fontSize: '1.1rem' }}>
              Final Quiz Battle Scores:
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 32 }}>
              {sortedPlayers.map((p, idx) => (
                <div
                  key={p.id}
                  className="glass-panel"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 24px',
                    border: idx === 0 ? '2px solid var(--neon-yellow)' : '1px solid rgba(255,255,255,0.1)',
                    background: idx === 0 ? 'rgba(255, 230, 0, 0.08)' : 'rgba(255,255,255,0.02)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <span style={{ fontSize: '1.6rem', fontWeight: 900, color: idx === 0 ? 'var(--neon-yellow)' : 'var(--text-muted)' }}>
                      #{idx + 1}
                    </span>
                    <span style={{ fontSize: '1.8rem' }}>{p.avatar}</span>
                    <span style={{ fontWeight: 800, color: p.color, fontSize: '1.2rem' }}>{p.name}</span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {streaks[p.id] > 1 && (
                      <span style={{ fontSize: '0.85rem', color: 'var(--neon-pink)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Flame size={16} /> {streaks[p.id]}x streak
                      </span>
                    )}
                    <span className="mono" style={{ fontSize: '1.4rem', fontWeight: 900, color: '#fff' }}>
                      {scores[p.id] || 0} pts
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <button className="arcade-btn" onClick={handleRestartMatch} style={{ padding: '14px 36px', fontSize: '1.1rem' }}>
              <RotateCcw size={20} /> Play Another Round
            </button>
          </div>
        )}
      </div>

      {/* Live Scores Bar */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(2, players.length)}, 1fr)`, gap: 14 }}>
        {players.map((p) => (
          <div
            key={p.id}
            className="glass-panel"
            style={{
              padding: '12px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderLeft: `5px solid ${p.color}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: '1.6rem' }}>{p.avatar}</span>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.95rem', color: p.color }}>{p.name}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Player {p.playerIndex}</div>
              </div>
            </div>
            <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 900 }}>
              {scores[p.id] || 0} <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>pts</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
