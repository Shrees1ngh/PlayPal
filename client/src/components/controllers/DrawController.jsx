import React, { useState, useRef, useEffect } from 'react';
import { Send, Eraser, Trash2, CheckCircle, Sparkles, Paintbrush } from 'lucide-react';

const COLORS = ['#00F0FF', '#FF007F', '#FFE600', '#00FF88', '#FFFFFF', '#080a14'];
const SIZES = [4, 8, 16];

export default function DrawController({ socket, player }) {
  const [role, setRole] = useState('guesser'); // 'drawer' | 'guesser'
  const [secretWord, setSecretWord] = useState('');
  const [drawerName, setDrawerName] = useState('');
  const [drawerColor, setDrawerColor] = useState('#00F0FF');
  const [hint, setHint] = useState('');
  const [guessInput, setGuessInput] = useState('');
  const [guessedCorrectly, setGuessedCorrectly] = useState(false);
  const [selectedColor, setSelectedColor] = useState('#00F0FF');
  const [brushSize, setBrushSize] = useState(8);

  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });

  // Listen to role & round assignments from host
  useEffect(() => {
    const handleGameEvent = (event) => {
      if (event.type === 'DRAW_ROLE') {
        setGuessedCorrectly(false);
        setGuessInput('');
        if (event.role === 'drawer') {
          setRole('drawer');
          setSecretWord(event.word);
          if (navigator.vibrate) navigator.vibrate([40, 20, 40]);
        } else {
          setRole('guesser');
          setDrawerName(event.drawerName || 'Player');
          setDrawerColor(event.drawerColor || '#00F0FF');
          setHint(event.hint || '');
        }
      } else if (event.type === 'DRAW_HINT') {
        setHint(event.hint);
      } else if (event.type === 'GUESS_CORRECT') {
        setGuessedCorrectly(true);
        if (navigator.vibrate) navigator.vibrate([60, 30, 60]);
      } else if (event.type === 'ROUND_ENDED') {
        setGuessedCorrectly(false);
      }
    };

    socket.on('game:event', handleGameEvent);
    return () => socket.off('game:event', handleGameEvent);
  }, [socket]);

  // Touch drawing logic on phone canvas
  const handlePointerDown = (e) => {
    if (role !== 'drawer') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;

    isDrawingRef.current = true;
    lastPointRef.current = { x, y };

    // Draw initial dot
    drawLocalLine(x, y, x, y, selectedColor, brushSize);
    socket.emit('controller:input', {
      type: 'DRAW_STROKE',
      stroke: { x0: x, y0: y, x1: x, y1: y, color: selectedColor, size: brushSize },
    });
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || role !== 'drawer') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    const p0 = lastPointRef.current;
    const dist = Math.hypot(x - p0.x, y - p0.y);
    if (dist < 0.002) return;

    drawLocalLine(p0.x, p0.y, x, y, selectedColor, brushSize);

    socket.emit('controller:input', {
      type: 'DRAW_STROKE',
      stroke: { x0: p0.x, y0: p0.y, x1: x, y1: y, color: selectedColor, size: brushSize },
    });

    lastPointRef.current = { x, y };
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const drawLocalLine = (x0, y0, x1, y1, color, size) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0 * w, y0 * h);
    ctx.lineTo(x1 * w, y1 * h);
    ctx.stroke();
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#080a14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    socket.emit('controller:input', { type: 'DRAW_CLEAR' });
    if (navigator.vibrate) navigator.vibrate(20);
  };

  const submitGuess = (e) => {
    e?.preventDefault();
    if (!guessInput.trim() || guessedCorrectly) return;

    socket.emit('controller:input', {
      type: 'DRAW_GUESS',
      guess: guessInput.trim(),
    });

    setGuessInput('');
    if (navigator.vibrate) navigator.vibrate(15);
  };

  // --- 1. DRAWER CONTROLLER LAYOUT ---
  if (role === 'drawer') {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, touchAction: 'none' }}>
        {/* Word Banner */}
        <div
          className="glass-panel"
          style={{
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            border: '1px solid var(--neon-cyan)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Paintbrush size={16} color="var(--neon-cyan)" />
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>DRAW THIS:</span>
          </div>
          <strong className="mono" style={{ fontSize: '1.25rem', color: 'var(--neon-yellow)', letterSpacing: 2 }}>
            {secretWord}
          </strong>
        </div>

        {/* Touch Drawing Canvas */}
        <div
          style={{
            flex: 1,
            position: 'relative',
            borderRadius: 16,
            overflow: 'hidden',
            border: '2px solid rgba(255,255,255,0.15)',
            background: '#080a14',
            touchAction: 'none',
          }}
        >
          <canvas
            ref={canvasRef}
            width={480}
            height={480}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              width: '100%',
              height: '100%',
              touchAction: 'none',
              cursor: 'crosshair',
              display: 'block',
            }}
          />
        </div>

        {/* Tools Palette Toolbar */}
        <div className="glass-panel" style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Colors */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setSelectedColor(c)}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: c,
                  border: selectedColor === c ? '3px solid #fff' : '1px solid rgba(255,255,255,0.3)',
                  boxShadow: selectedColor === c ? `0 0 10px ${c}` : 'none',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>

          {/* Brush Sizes */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {SIZES.map((s) => (
              <button
                key={s}
                onClick={() => setBrushSize(s)}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: brushSize === s ? 'var(--neon-cyan)' : 'rgba(255,255,255,0.1)',
                  color: brushSize === s ? '#030816' : '#fff',
                  border: 'none',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {s === 4 ? 'S' : s === 8 ? 'M' : 'L'}
              </button>
            ))}

            <button
              onClick={handleClearCanvas}
              style={{
                background: 'rgba(255, 0, 85, 0.15)',
                color: 'var(--neon-pink)',
                border: '1px solid var(--neon-pink)',
                borderRadius: 8,
                padding: '5px 8px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- 2. GUESSER CONTROLLER LAYOUT ---
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20, padding: 12 }}>
      {/* Guesser Status Header */}
      <div className="glass-panel" style={{ padding: 20, textAlign: 'center' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: 8 }}>👀</div>
        <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: 4 }}>
          <strong style={{ color: drawerColor }}>{drawerName}</strong> is drawing...
        </div>
        <div className="mono" style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--neon-yellow)', letterSpacing: 4, margin: '8px 0' }}>
          {hint || '_ _ _ _'}
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          Watch the laptop screen and type your guess below!
        </div>
      </div>

      {/* Correct Guess Celebration Banner */}
      {guessedCorrectly ? (
        <div
          className="glass-panel"
          style={{
            padding: 24,
            textAlign: 'center',
            border: '2px solid var(--neon-green)',
            background: 'rgba(0, 255, 136, 0.12)',
          }}
        >
          <CheckCircle size={44} color="var(--neon-green)" style={{ margin: '0 auto 8px' }} />
          <h3 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--neon-green)', marginBottom: 4 }}>
            YOU GUESSED IT! 🎉
          </h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Points awarded! Waiting for other players or next round...
          </p>
        </div>
      ) : (
        /* Guess Form */
        <form onSubmit={submitGuess} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            type="text"
            value={guessInput}
            onChange={(e) => setGuessInput(e.target.value)}
            placeholder="Type your guess here..."
            autoFocus
            style={{
              width: '100%',
              padding: '16px 18px',
              borderRadius: 16,
              background: 'rgba(0,0,0,0.5)',
              border: '2px solid rgba(0, 240, 255, 0.4)',
              color: '#fff',
              fontSize: '1.25rem',
              fontWeight: 700,
              outline: 'none',
              textAlign: 'center',
              textTransform: 'uppercase',
            }}
          />

          <button
            type="submit"
            className="arcade-btn"
            style={{ width: '100%', padding: '16px', fontSize: '1.15rem' }}
          >
            <Send size={20} /> Submit Guess
          </button>
        </form>
      )}
    </div>
  );
}
