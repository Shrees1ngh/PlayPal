import React, { useState, useEffect, useRef, useCallback } from 'react';
import VirtualJoystick from '../VirtualJoystick';
import {
  Zap,
  Gauge,
  Maximize2,
  Minimize2,
  Compass,
  Sliders,
  Crosshair,
  Flame,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';

export default function NitroController({ socket, player }) {
  // Steering Mode: 'tilt' (gyroscope) or 'analog' (virtual thumbstick)
  const [steerMode, setSteerMode] = useState(() => {
    try {
      return localStorage.getItem('nitro_steer_mode') || 'tilt';
    } catch {
      return 'tilt';
    }
  });

  const [currentSteer, setCurrentSteer] = useState(0);
  const [currentTiltAngle, setCurrentTiltAngle] = useState(0);
  const [isNitroHeld, setIsNitroHeld] = useState(false);
  const [isDriveHeld, setIsDriveHeld] = useState(false);
  const [isBrakeHeld, setIsBrakeHeld] = useState(false);
  const [isDriftHeld, setIsDriftHeld] = useState(false);

  const [telemetry, setTelemetry] = useState({ speedKmh: 0, nitro: 100 });
  const [isFullscreen, setIsFullscreen] = useState(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [isPortrait, setIsPortrait] = useState(
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );

  const heldButtonsRef = useRef(new Set());
  const lastJoystickSent = useRef({ x: 0, y: 0, time: 0 });
  const calibrationOffsetRef = useRef(0);
  const rawAngleRef = useRef(0);
  const lastDriveTapTimeRef = useRef(0);

  const playerColor = player?.color || '#00F0FF';

  // Haptic feedback helper
  const vibrate = (pattern) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch {}
    }
  };

  // Button down handler
  const handleBtnDown = useCallback((btn) => {
    if (heldButtonsRef.current.has(btn)) return;
    heldButtonsRef.current.add(btn);

    if (btn === 'NITRO') {
      setIsNitroHeld(true);
      vibrate([40, 30, 70]);
    } else if (btn === 'ACCEL') {
      setIsDriveHeld(true);
      vibrate(15);
      // Double tap on DRIVE triggers Nitro boost
      const now = performance.now();
      if (now - lastDriveTapTimeRef.current < 280) {
        handleBtnDown('NITRO');
        setTimeout(() => handleBtnUp('NITRO'), 1500);
      }
      lastDriveTapTimeRef.current = now;
    } else if (btn === 'BRAKE') {
      setIsBrakeHeld(true);
      vibrate(25);
    } else if (btn === 'DRIFT') {
      setIsDriftHeld(true);
      vibrate([30, 20, 30]);
    }

    socket.emit('controller:input', { type: 'BTN_DOWN', btn });
  }, [socket]);

  // Button up handler
  const handleBtnUp = useCallback((btn) => {
    if (!heldButtonsRef.current.has(btn)) return;
    heldButtonsRef.current.delete(btn);

    if (btn === 'NITRO') {
      setIsNitroHeld(false);
    } else if (btn === 'ACCEL') {
      setIsDriveHeld(false);
    } else if (btn === 'BRAKE') {
      setIsBrakeHeld(false);
    } else if (btn === 'DRIFT') {
      setIsDriftHeld(false);
    }

    socket.emit('controller:input', { type: 'BTN_UP', btn });
  }, [socket]);

  // Reset all latched inputs
  const resetAllInputs = useCallback(() => {
    setIsNitroHeld(false);
    setIsDriveHeld(false);
    setIsBrakeHeld(false);
    setIsDriftHeld(false);

    ['ACCEL', 'BRAKE', 'NITRO', 'DRIFT', 'A', 'B'].forEach((btn) => {
      if (heldButtonsRef.current.has(btn)) {
        heldButtonsRef.current.delete(btn);
        socket.emit('controller:input', { type: 'BTN_UP', btn });
      }
    });

    const prev = lastJoystickSent.current;
    if (prev.x !== 0 || prev.y !== 0) {
      prev.x = 0;
      prev.y = 0;
      prev.time = performance.now();
      socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
    }

    if (steerMode === 'tilt') {
      socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
    }
  }, [socket, steerMode]);

  // Calibrate current orientation as center (0 degrees)
  const calibrateCenter = () => {
    calibrationOffsetRef.current = rawAngleRef.current;
    setCurrentTiltAngle(0);
    setCurrentSteer(0);
    vibrate(40);
    socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
  };

  // Toggle Steering Mode (with iOS permission request if switching to Tilt)
  const handleToggleSteerMode = async (mode) => {
    if (mode === 'tilt') {
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
      ) {
        try {
          const permission = await DeviceOrientationEvent.requestPermission();
          if (permission !== 'granted') {
            alert('Motion permission is required for tilt steering.');
            return;
          }
        } catch (e) {
          console.warn('Tilt permission request failed:', e);
        }
      }
      setSteerMode('tilt');
      try {
        localStorage.setItem('nitro_steer_mode', 'tilt');
      } catch {}
      setTimeout(calibrateCenter, 100);
    } else {
      setSteerMode('analog');
      try {
        localStorage.setItem('nitro_steer_mode', 'analog');
      } catch {}
      socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
    }
    vibrate(20);
  };

  // Fullscreen toggle helper
  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        } else if (document.documentElement.webkitRequestFullscreen) {
          await document.documentElement.webkitRequestFullscreen();
        }
        if (screen.orientation && typeof screen.orientation.lock === 'function') {
          await screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          await document.webkitExitFullscreen();
        }
      }
    } catch {}
  };

  // Orientation and Fullscreen tracking
  useEffect(() => {
    const handleCheck = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    handleCheck();
    window.addEventListener('resize', handleCheck);
    window.addEventListener('orientationchange', handleCheck);
    document.addEventListener('fullscreenchange', handleCheck);

    return () => {
      window.removeEventListener('resize', handleCheck);
      window.removeEventListener('orientationchange', handleCheck);
      document.removeEventListener('fullscreenchange', handleCheck);
    };
  }, []);

  // Telemetry listener and blur reset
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

    const handleVisibilityChange = () => {
      if (document.hidden) resetAllInputs();
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', resetAllInputs);
    window.addEventListener('pagehide', resetAllInputs);

    return () => {
      socket.off('game:event', handleGameEvent);
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', resetAllInputs);
      window.removeEventListener('pagehide', resetAllInputs);
      resetAllInputs();
    };
  }, [socket, resetAllInputs]);

  // Tilt Gyroscope Steering Handler
  useEffect(() => {
    if (steerMode !== 'tilt') return;

    let lastSend = 0;

    const handleDeviceOrientation = (e) => {
      let rawAngle = 0;
      const orient = window.screen?.orientation?.angle ?? (window.orientation || 0);

      if (orient === 90) {
        rawAngle = -(e.beta || 0);
      } else if (orient === -90 || orient === 270) {
        rawAngle = e.beta || 0;
      } else {
        // Fallback for 0 orientation or unhandled cases
        rawAngle = e.gamma || 0;
      }

      rawAngleRef.current = rawAngle;

      const offsetAngle = rawAngle - calibrationOffsetRef.current;
      const deadzone = 2.0; // 2 degree deadzone to prevent jitter
      const maxSteerAngle = 28.0; // 28 degrees full steering lock

      let steerValue = 0;
      if (Math.abs(offsetAngle) > deadzone) {
        const sign = Math.sign(offsetAngle);
        const effAngle = Math.min(maxSteerAngle, Math.max(-maxSteerAngle, offsetAngle));
        steerValue = sign * ((Math.abs(effAngle) - deadzone) / (maxSteerAngle - deadzone));
      }

      steerValue = Math.max(-1, Math.min(1, steerValue));

      setCurrentTiltAngle(Math.round(offsetAngle));
      setCurrentSteer(steerValue);

      const now = performance.now();
      if (now - lastSend >= 33) {
        lastSend = now;
        socket.emit('controller:input', { type: 'TILT_STEER', x: steerValue });
      }
    };

    window.addEventListener('deviceorientation', handleDeviceOrientation, true);

    return () => {
      window.removeEventListener('deviceorientation', handleDeviceOrientation, true);
      socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
      setCurrentSteer(0);
      setCurrentTiltAngle(0);
    };
  }, [steerMode, socket]);

  // Analog Joystick Move Handler
  const handleJoystickMove = ({ x, y }) => {
    const isZero = x === 0 && y === 0;
    const now = performance.now();
    const prev = lastJoystickSent.current;

    if (isZero) {
      if (prev.x !== 0 || prev.y !== 0) {
        prev.x = 0;
        prev.y = 0;
        prev.time = now;
        socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
      }
      return;
    }

    const timeElapsed = now - prev.time;
    const changed = Math.abs(x - prev.x) >= 0.02 || Math.abs(y - prev.y) >= 0.02;

    if (timeElapsed >= 33 && changed) {
      prev.x = x;
      prev.y = y;
      prev.time = now;
      socket.emit('controller:input', { type: 'JOYSTICK', x, y });
    }
  };

  const handleJoystickEnd = () => {
    const prev = lastJoystickSent.current;
    prev.x = 0;
    prev.y = 0;
    prev.time = performance.now();
    socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
  };

  // Rotation for the steering wheel graphic in tilt mode
  const wheelRotationDeg = Math.min(75, Math.max(-75, currentTiltAngle * 2.5));

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        justifyContent: 'space-between',
        padding: '6px 12px',
        boxSizing: 'border-box',
        touchAction: 'none',
        userSelect: 'none',
        position: 'relative',
        overflow: 'hidden',
        background: 'radial-gradient(ellipse at 50% 20%, #111827 0%, #07090e 100%)',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      {/* 1. Fullscreen Rotate Prompt if in Portrait (Vertical) */}
      {isPortrait && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(7, 9, 14, 0.98)',
            backdropFilter: 'blur(20px)',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '24px',
            touchAction: 'none',
          }}
        >
          <div
            style={{
              fontSize: '4.5rem',
              marginBottom: 16,
              animation: 'nitroRotatePhone 2s infinite ease-in-out',
            }}
          >
            📱🔄
          </div>
          <style>{`
            @keyframes nitroRotatePhone {
              0%, 100% { transform: rotate(0deg); }
              50% { transform: rotate(-90deg); }
            }
          `}</style>
          <h2
            style={{
              fontSize: '1.4rem',
              fontWeight: 900,
              color: '#00F0FF',
              marginBottom: 8,
              letterSpacing: 2,
              textTransform: 'uppercase',
            }}
          >
            Rotate Phone To Horizontal
          </h2>
          <p
            style={{
              color: 'var(--text-muted, #94a3b8)',
              fontSize: '0.9rem',
              maxWidth: 300,
              lineHeight: 1.5,
              marginBottom: 24,
            }}
          >
            Real console racing controls & tilt steering require horizontal landscape mode.
          </p>
          <button
            onClick={toggleFullscreen}
            className="arcade-btn arcade-btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 28px',
              fontSize: '1rem',
              fontWeight: 800,
              background: 'linear-gradient(135deg, #00F0FF, #0077FF)',
              color: '#000',
              borderRadius: 14,
              cursor: 'pointer',
              border: 'none',
              boxShadow: '0 0 25px rgba(0, 240, 255, 0.5)',
            }}
          >
            <Maximize2 size={18} /> Enter Landscape Fullscreen
          </button>
        </div>
      )}

      {/* 2. Top Header Bar: Player Badge, Steer Mode Switch, Telemetry, Fullscreen */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '4px 10px',
          background: 'rgba(255, 255, 255, 0.04)',
          borderRadius: 14,
          border: '1px solid rgba(255, 255, 255, 0.08)',
          marginBottom: 4,
          flexShrink: 0,
        }}
      >
        {/* Left: Player Identity */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              background: playerColor,
              boxShadow: `0 0 10px ${playerColor}`,
            }}
          />
          <span style={{ fontWeight: 800, fontSize: '0.82rem', color: '#fff' }}>
            {player?.name || 'Racer'}
          </span>
          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b' }}>
            (P{player?.playerIndex || 1})
          </span>
        </div>

        {/* Center: Steering Mode Toggle [ 🕹️ Analog | 🔄 Tilt ] */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            background: 'rgba(0, 0, 0, 0.45)',
            padding: '2px',
            borderRadius: 10,
            border: '1px solid rgba(255, 255, 255, 0.12)',
            gap: 2,
          }}
        >
          <button
            onClick={() => handleToggleSteerMode('tilt')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 9px',
              borderRadius: 8,
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
              background:
                steerMode === 'tilt'
                  ? 'linear-gradient(135deg, #00F0FF, #0088FF)'
                  : 'transparent',
              color: steerMode === 'tilt' ? '#000' : '#94a3b8',
              boxShadow: steerMode === 'tilt' ? '0 0 12px rgba(0, 240, 255, 0.4)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <Compass size={12} />
            <span>TILT STEER</span>
          </button>

          <button
            onClick={() => handleToggleSteerMode('analog')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 9px',
              borderRadius: 8,
              border: 'none',
              fontSize: '0.72rem',
              fontWeight: 800,
              cursor: 'pointer',
              background:
                steerMode === 'analog'
                  ? 'linear-gradient(135deg, #00FF88, #009944)'
                  : 'transparent',
              color: steerMode === 'analog' ? '#000' : '#94a3b8',
              boxShadow: steerMode === 'analog' ? '0 0 12px rgba(0, 255, 136, 0.4)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <Sliders size={12} />
            <span>ANALOG</span>
          </button>
        </div>

        {/* Right: Live Telemetry & Fullscreen */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              color: '#00F0FF',
              fontWeight: 800,
              fontSize: '0.82rem',
            }}
          >
            <Zap size={13} /> {telemetry.nitro}%
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 3,
              color: '#fff',
              fontWeight: 900,
              fontSize: '0.88rem',
            }}
          >
            <Gauge size={13} color="#00FF88" /> {telemetry.speedKmh}
            <span style={{ fontSize: '0.65rem', color: '#64748b' }}>KM/H</span>
          </div>

          <button
            onClick={toggleFullscreen}
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              border: 'none',
              borderRadius: 6,
              padding: '3px 6px',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              gap: 3,
              fontSize: '0.7rem',
              cursor: 'pointer',
            }}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
        </div>
      </div>

      {/* 3. Main Console Controls Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.05fr 1.35fr',
          gap: 12,
          flex: 1,
          alignItems: 'stretch',
          minHeight: 0,
        }}
      >
        {/* LEFT PANEL: Steering (Interactive F1 Wheel in Tilt Mode OR Joystick in Analog Mode) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(255, 255, 255, 0.02)',
            borderRadius: 18,
            border: '1px solid rgba(255, 255, 255, 0.05)',
            position: 'relative',
            padding: '6px',
            overflow: 'hidden',
          }}
        >
          {steerMode === 'tilt' ? (
            /* TILT MODE: Real-Time Rotating F1 Steering Wheel */
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
                height: '100%',
              }}
            >
              <div
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  letterSpacing: 1.5,
                  color: '#94a3b8',
                  marginBottom: 4,
                  textTransform: 'uppercase',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <span>Tilt Phone To Steer</span>
              </div>

              {/* F1 Steering Wheel SVG that rotates with phone tilt */}
              <div
                style={{
                  width: '138px',
                  height: '138px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: `rotate(${wheelRotationDeg}deg)`,
                  transition: 'transform 0.06s linear',
                  filter: `drop-shadow(0 0 15px ${
                    Math.abs(currentSteer) > 0.05 ? playerColor : 'rgba(0,0,0,0.5)'
                  })`,
                }}
              >
                <svg viewBox="0 0 200 200" width="100%" height="100%">
                  {/* Outer Wheel Rim */}
                  <circle
                    cx="100"
                    cy="100"
                    r="88"
                    fill="none"
                    stroke="#1e293b"
                    strokeWidth="20"
                    strokeLinecap="round"
                  />
                  {/* Carbon Texture Accent */}
                  <circle
                    cx="100"
                    cy="100"
                    r="88"
                    fill="none"
                    stroke={playerColor}
                    strokeWidth="3.5"
                    strokeDasharray="18 12"
                    opacity={0.8}
                  />
                  {/* Top Center Orientation Notch */}
                  <rect
                    x="94"
                    y="6"
                    width="12"
                    height="16"
                    rx="3"
                    fill={Math.abs(currentTiltAngle) < 3 ? '#00FF88' : '#FF0055'}
                  />
                  {/* Wheel Spokes */}
                  <path
                    d="M 20 100 L 75 100 M 125 100 L 180 100 M 100 125 L 100 178"
                    stroke="#334155"
                    strokeWidth="14"
                    strokeLinecap="round"
                  />
                  {/* Center Hub */}
                  <circle cx="100" cy="100" r="34" fill="#0f172a" stroke="#475569" strokeWidth="4" />
                  <circle
                    cx="100"
                    cy="100"
                    r="24"
                    fill={playerColor}
                    fillOpacity="0.25"
                    stroke={playerColor}
                    strokeWidth="2"
                  />
                  <text
                    x="100"
                    y="105"
                    textAnchor="middle"
                    fill="#fff"
                    fontSize="16"
                    fontWeight="900"
                    fontFamily="monospace"
                  >
                    F1
                  </text>
                </svg>
              </div>

              {/* Angle Readout & Calibrate Button */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 6,
                }}
              >
                <div
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 900,
                    fontFamily: 'monospace',
                    color:
                      Math.abs(currentTiltAngle) < 3
                        ? '#00FF88'
                        : currentTiltAngle < 0
                        ? '#00F0FF'
                        : '#FF3366',
                    background: 'rgba(0,0,0,0.5)',
                    padding: '2px 8px',
                    borderRadius: 6,
                    border: '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  {currentTiltAngle < -2
                    ? `◄ ${Math.abs(currentTiltAngle)}° LEFT`
                    : currentTiltAngle > 2
                    ? `RIGHT ${currentTiltAngle}° ►`
                    : '• CENTER 0° •'}
                </div>

                <button
                  onClick={calibrateCenter}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '4px 8px',
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    borderRadius: 6,
                    color: '#fff',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                  title="Calibrate Current Position as Center"
                >
                  <Crosshair size={12} color="#00F0FF" /> Calibrate
                </button>
              </div>
            </div>
          ) : (
            /* ANALOG MODE: Virtual Thumb Joystick */
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
                height: '100%',
              }}
            >
              <div
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  letterSpacing: 1.5,
                  color: '#94a3b8',
                  marginBottom: 6,
                  textTransform: 'uppercase',
                }}
              >
                Analog Steer
              </div>
              <VirtualJoystick
                onMove={handleJoystickMove}
                onEnd={handleJoystickEnd}
                size={142}
                color={playerColor}
              />
            </div>
          )}
        </div>

        {/* RIGHT PANEL: Ergonomic Driving Controls (Gas Pedal, Nitro Boost, Brake, Drift) */}
        <div
          style={{
            display: 'grid',
            gridTemplateRows: 'auto 1fr',
            gap: 8,
            height: '100%',
          }}
        >
          {/* Top Row: NITRO BOOST & DRIFT HANDBRAKE */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.4fr 1fr',
              gap: 8,
            }}
          >
            {/* NITRO BOOST: Auto-Applies 100% Throttle, No 3rd Finger Needed! */}
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                handleBtnDown('NITRO');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                e.currentTarget.releasePointerCapture?.(e.pointerId);
                handleBtnUp('NITRO');
              }}
              onPointerCancel={(e) => {
                e.preventDefault();
                handleBtnUp('NITRO');
              }}
              onPointerLeave={() => {
                handleBtnUp('NITRO');
              }}
              className="arcade-btn"
              style={{
                background: isNitroHeld
                  ? 'linear-gradient(135deg, #00F0FF, #D946EF)'
                  : 'linear-gradient(135deg, #00F0FF, #0066FF)',
                color: '#000',
                fontWeight: 900,
                fontSize: '0.98rem',
                letterSpacing: 1.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '10px 14px',
                borderRadius: 14,
                boxShadow: isNitroHeld
                  ? '0 0 35px rgba(0, 240, 255, 0.95), inset 0 0 10px #fff'
                  : '0 4px 18px rgba(0, 240, 255, 0.45)',
                transform: isNitroHeld ? 'scale(0.97)' : 'scale(1)',
                transition: 'transform 0.08s ease, box-shadow 0.08s ease',
                touchAction: 'none',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <Zap size={22} color="#000" fill="#000" />
              <span>NITRO BOOST</span>
            </button>

            {/* DRIFT HANDBRAKE BUTTON */}
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                handleBtnDown('DRIFT');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                e.currentTarget.releasePointerCapture?.(e.pointerId);
                handleBtnUp('DRIFT');
              }}
              onPointerCancel={(e) => {
                e.preventDefault();
                handleBtnUp('DRIFT');
              }}
              onPointerLeave={() => {
                handleBtnUp('DRIFT');
              }}
              className="arcade-btn"
              style={{
                background: isDriftHeld
                  ? 'linear-gradient(135deg, #FFB800, #FF3B00)'
                  : 'linear-gradient(135deg, #FF8800, #C2410C)',
                color: '#fff',
                fontWeight: 900,
                fontSize: '0.88rem',
                letterSpacing: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '10px 12px',
                borderRadius: 14,
                boxShadow: isDriftHeld
                  ? '0 0 25px rgba(255, 136, 0, 0.9)'
                  : '0 4px 15px rgba(255, 136, 0, 0.35)',
                transform: isDriftHeld ? 'scale(0.97)' : 'scale(1)',
                transition: 'transform 0.08s ease',
                touchAction: 'none',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <Flame size={18} fill="#fff" />
              <span>DRIFT</span>
            </button>
          </div>

          {/* Bottom Row: Realistic Dual Racing Pedals [ BRAKE / REV | DRIVE / ACCEL ] */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1.35fr',
              gap: 8,
              alignItems: 'stretch',
            }}
          >
            {/* BRAKE / REVERSE PEDAL (Red Aluminum Sport Pedal) */}
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                handleBtnDown('BRAKE');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                e.currentTarget.releasePointerCapture?.(e.pointerId);
                handleBtnUp('BRAKE');
              }}
              onPointerCancel={(e) => {
                e.preventDefault();
                handleBtnUp('BRAKE');
              }}
              onPointerLeave={() => {
                handleBtnUp('BRAKE');
              }}
              className="arcade-btn"
              style={{
                background: isBrakeHeld
                  ? 'linear-gradient(180deg, #FF1744 0%, #B71C1C 100%)'
                  : 'linear-gradient(180deg, #E11D48 0%, #881337 100%)',
                color: '#fff',
                fontWeight: 900,
                fontSize: '0.92rem',
                letterSpacing: 1.5,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                borderRadius: 16,
                boxShadow: isBrakeHeld
                  ? '0 0 25px rgba(255, 23, 68, 0.8), inset 0 2px 4px rgba(255,255,255,0.4)'
                  : '0 4px 15px rgba(225, 29, 72, 0.4)',
                transform: isBrakeHeld ? 'translateY(3px)' : 'translateY(0)',
                transition: 'transform 0.08s ease',
                touchAction: 'none',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                cursor: 'pointer',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              {/* Anti-slip pedal tread grooves */}
              <div
                style={{
                  position: 'absolute',
                  inset: '12px 16px',
                  borderTop: '2px solid rgba(255,255,255,0.2)',
                  borderBottom: '2px solid rgba(255,255,255,0.2)',
                  pointerEvents: 'none',
                }}
              />
              <ChevronDown size={22} />
              <span>BRAKE</span>
              <span style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.7)', fontWeight: 700 }}>
                REVERSE
              </span>
            </button>

            {/* DRIVE / ACCELERATOR PEDAL (Tall Ergonomic Green Throttle Pedal) */}
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                handleBtnDown('ACCEL');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                e.currentTarget.releasePointerCapture?.(e.pointerId);
                handleBtnUp('ACCEL');
              }}
              onPointerCancel={(e) => {
                e.preventDefault();
                handleBtnUp('ACCEL');
              }}
              onPointerLeave={() => {
                handleBtnUp('ACCEL');
              }}
              className="arcade-btn"
              style={{
                background: isDriveHeld
                  ? 'linear-gradient(180deg, #00FF88 0%, #00B359 100%)'
                  : 'linear-gradient(180deg, #10B981 0%, #047857 100%)',
                color: '#000',
                fontWeight: 950,
                fontSize: '1.25rem',
                letterSpacing: 2,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                borderRadius: 16,
                boxShadow: isDriveHeld
                  ? '0 0 35px rgba(0, 255, 136, 0.9), inset 0 2px 4px rgba(255,255,255,0.6)'
                  : '0 4px 20px rgba(16, 185, 129, 0.4)',
                transform: isDriveHeld ? 'translateY(4px)' : 'translateY(0)',
                transition: 'transform 0.08s ease',
                touchAction: 'none',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                cursor: 'pointer',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              {/* Anti-slip throttle pedal ribs */}
              <div
                style={{
                  position: 'absolute',
                  inset: '10px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  pointerEvents: 'none',
                }}
              >
                <div style={{ height: 2, background: 'rgba(0,0,0,0.15)', borderRadius: 1 }} />
                <div style={{ height: 2, background: 'rgba(0,0,0,0.15)', borderRadius: 1 }} />
                <div style={{ height: 2, background: 'rgba(0,0,0,0.15)', borderRadius: 1 }} />
              </div>

              <ChevronUp size={28} color="#000" />
              <span>DRIVE</span>
              <span style={{ fontSize: '0.62rem', color: 'rgba(0,0,0,0.65)', fontWeight: 800 }}>
                GAS • 2x TAP NITRO
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
