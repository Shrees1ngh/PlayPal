import React, { useRef, useState, useEffect } from 'react';

export default function VirtualJoystick({ onMove, color = '#00F0FF', size = 160 }) {
  const containerRef = useRef(null);
  const [active, setActive] = useState(false);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const touchIdRef = useRef(null);
  const knobSize = size * 0.42;
  const maxRadius = (size - knobSize) / 2;

  const resetJoystick = () => {
    setActive(false);
    touchIdRef.current = null;
    setKnobPos({ x: 0, y: 0 });
    onMove?.({ x: 0, y: 0 });
  };

  useEffect(() => {
    return () => {
      onMove?.({ x: 0, y: 0 });
    };
  }, []);

  const handlePointerDown = (e) => {
    e.preventDefault();
    if (active) return;
    setActive(true);
    touchIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updatePosition(e.clientX, e.clientY);
    if (navigator.vibrate) navigator.vibrate(10);
  };

  const updatePosition = (clientX, clientY) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const distance = Math.hypot(dx, dy);

    // Deadzone
    if (distance < 7) {
      setKnobPos({ x: 0, y: 0 });
      onMove?.({ x: 0, y: 0 });
      return;
    }

    let clampedX = dx;
    let clampedY = dy;

    if (distance > maxRadius) {
      const angle = Math.atan2(dy, dx);
      clampedX = Math.cos(angle) * maxRadius;
      clampedY = Math.sin(angle) * maxRadius;
    }

    setKnobPos({ x: clampedX, y: clampedY });

    // Normalized coordinates (-1 to 1)
    const normX = Number((clampedX / maxRadius).toFixed(2));
    const normY = Number((clampedY / maxRadius).toFixed(2));

    onMove?.({ x: normX, y: normY });
  };

  const handlePointerMove = (e) => {
    if (!active || e.pointerId !== touchIdRef.current) return;
    e.preventDefault();
    updatePosition(e.clientX, e.clientY);
  };

  const handlePointerUp = (e) => {
    if (e.pointerId !== touchIdRef.current) return;
    resetJoystick();
    if (navigator.vibrate) navigator.vibrate(5);
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(255,255,255,0.06) 0%, rgba(0,0,0,0.5) 100%)',
        border: `2px solid ${active ? color : 'rgba(255,255,255,0.2)'}`,
        boxShadow: active ? `0 0 25px ${color}66` : 'inset 0 0 15px rgba(0,0,0,0.6)',
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        touchAction: 'none',
        userSelect: 'none',
        cursor: 'pointer',
        transition: 'border-color 0.2s, box-shadow 0.2s',
      }}
    >
      {/* Center crosshair */}
      <div
        style={{
          position: 'absolute',
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: 'rgba(255,255,255,0.2)',
        }}
      />

      {/* The movable joystick nipple */}
      <div
        style={{
          width: size * 0.42,
          height: size * 0.42,
          borderRadius: '50%',
          background: `radial-gradient(circle at 35% 35%, ${color}, #080a14)`,
          border: '2px solid rgba(255,255,255,0.6)',
          boxShadow: `0 4px 15px rgba(0,0,0,0.8), 0 0 15px ${color}`,
          transform: `translate(${knobPos.x}px, ${knobPos.y}px)`,
          transition: active ? 'none' : 'transform 0.15s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}
