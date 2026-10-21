import React, { useState, useEffect, useRef, useCallback } from 'react';
import VirtualJoystick from '../VirtualJoystick';
import {
  Zap,
  RotateCcw,
  Compass,
  Crosshair,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  Flame,
  Gauge,
  Activity,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';

export default function NitroController({ socket, player }) {
  // Steer control mode: 'stick' (DualSense thumbstick), 'buttons' (◄ / ► paddles), or 'tilt' (gyroscope)
  // Steer control mode: default 'tilt' (gyroscope), or 'stick' / 'buttons'
  const [steerMode, setSteerMode] = useState(() => {
    try {
      return localStorage.getItem('nitro_steer_mode') || 'tilt';
    } catch {
      return 'tilt';
    }
  });

  const [currentSteer, setCurrentSteer] = useState(0);
  const [currentTiltAngle, setCurrentTiltAngle] = useState(0);
  const [tiltActive, setTiltActive] = useState(false);
  const [tiltError, setTiltError] = useState(null);
  const [isSecureContext, setIsSecureContext] = useState(
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true
  );
  const [permissionState, setPermissionState] = useState(() => {
    if (typeof window === 'undefined') return 'granted';
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      return 'needs_permission';
    }
    return 'granted';
  });

  const [isDriveHeld, setIsDriveHeld] = useState(false);
  const [isBrakeHeld, setIsBrakeHeld] = useState(false);
  const [isNitroHeld, setIsNitroHeld] = useState(false);
  const [isDriftHeld, setIsDriftHeld] = useState(false);
  const [steerLeftHeld, setSteerLeftHeld] = useState(false);
  const [steerRightHeld, setSteerRightHeld] = useState(false);

  const [telemetry, setTelemetry] = useState({ speedKmh: 0, nitro: 100 });
  const [isPortrait, setIsPortrait] = useState(
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );

  const heldButtonsRef = useRef(new Set());
  const lastJoystickSent = useRef({ x: 0, y: 0, time: 0 });
  const lastSendRef = useRef(0);
  const calibrationOffsetRef = useRef(0); // 0 by default: horizontal level is 0° center!
  const rawAngleRef = useRef(0);
  const smoothedAngleRef = useRef(0);
  const lastSensorEventTimeRef = useRef(0);
  const isTouchSteeringRef = useRef(false);

  const playerColor = player?.color || '#00F0FF';

  // Request Landscape mode lock
  const lockLandscape = useCallback(async () => {
    try {
      if (typeof window !== 'undefined' && window.screen?.orientation?.lock) {
        await window.screen.orientation.lock('landscape').catch(() => {});
      }
    } catch {}
  }, []);

  // Haptic feedback
  const vibrate = (pattern) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch {}
    }
  };

  // Button down
  const handleBtnDown = useCallback((btn) => {
    if (heldButtonsRef.current.has(btn)) return;
    heldButtonsRef.current.add(btn);

    if (btn === 'ACCEL') {
      setIsDriveHeld(true);
      vibrate(18);
    } else if (btn === 'BRAKE') {
      setIsBrakeHeld(true);
      vibrate(25);
    } else if (btn === 'NITRO') {
      setIsNitroHeld(true);
      vibrate([40, 20, 60]);
    } else if (btn === 'DRIFT') {
      setIsDriftHeld(true);
      vibrate([25, 15, 25]);
    }

    socket.emit('controller:input', { type: 'BTN_DOWN', btn });
  }, [socket]);

  // Button up
  const handleBtnUp = useCallback((btn) => {
    if (!heldButtonsRef.current.has(btn)) return;
    heldButtonsRef.current.delete(btn);

    if (btn === 'ACCEL') {
      setIsDriveHeld(false);
    } else if (btn === 'BRAKE') {
      setIsBrakeHeld(false);
    } else if (btn === 'NITRO') {
      setIsNitroHeld(false);
    } else if (btn === 'DRIFT') {
      setIsDriftHeld(false);
    }

    socket.emit('controller:input', { type: 'BTN_UP', btn });
  }, [socket]);

  // Paddle Steer handlers (zero-lag left/right buttons)
  const handleSteerPaddle = useCallback((dir, isDown) => {
    if (dir === 'left') setSteerLeftHeld(isDown);
    if (dir === 'right') setSteerRightHeld(isDown);

    let steerVal = 0;
    if (dir === 'left') {
      steerVal = isDown ? -1.0 : (steerRightHeld ? 1.0 : 0);
    } else if (dir === 'right') {
      steerVal = isDown ? 1.0 : (steerLeftHeld ? -1.0 : 0);
    }

    setCurrentSteer(steerVal);
    vibrate(12);
    socket.emit('controller:input', { type: 'TILT_STEER', x: steerVal });
  }, [socket, steerLeftHeld, steerRightHeld]);

  // Reset inputs
  const resetAllInputs = useCallback(() => {
    setIsDriveHeld(false);
    setIsBrakeHeld(false);
    setIsNitroHeld(false);
    setIsDriftHeld(false);
    setSteerLeftHeld(false);
    setSteerRightHeld(false);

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
    socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
    setCurrentSteer(0);
    setCurrentTiltAngle(0);
  }, [socket]);

  // Request motion/orientation permissions on iOS (must be called from user gesture)
  const requestMotionPermissions = async () => {
    let granted = false;
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      try {
        const resOri = await DeviceOrientationEvent.requestPermission();
        if (resOri === 'granted') {
          granted = true;
          setPermissionState('granted');
        } else {
          setPermissionState('denied');
        }
      } catch (err) {
        console.warn('iOS orientation permission error:', err);
      }
    } else {
      granted = true;
      setPermissionState('granted');
    }

    if (
      typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function'
    ) {
      try {
        const resMot = await DeviceMotionEvent.requestPermission();
        if (resMot === 'granted') granted = true;
      } catch (err) {}
    }
    return granted;
  };

  // Calibration for Tilt mode (sets resting phone to true 0° horizontal center)
  const calibrateCenter = async () => {
    await requestMotionPermissions();
    calibrationOffsetRef.current = 0; // True horizontal level is 0° center
    smoothedAngleRef.current = 0;
    setCurrentTiltAngle(0);
    setCurrentSteer(0);
    vibrate(35);
    socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
  };

  // Toggle Steering Mode
  const handleSelectSteerMode = async (mode) => {
    if (mode === 'tilt') {
      await requestMotionPermissions();
      setSteerMode('tilt');
      setTiltError(null);
      calibrationOffsetRef.current = 0;
      smoothedAngleRef.current = 0;
      try {
        localStorage.setItem('nitro_steer_mode', 'tilt');
      } catch {}
    } else {
      setSteerMode(mode);
      setTiltError(null);
      try {
        localStorage.setItem('nitro_steer_mode', mode);
      } catch {}
      socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
      socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
      setCurrentSteer(0);
    }
    vibrate(20);
  };

  // Auto-lock landscape and request permissions on first user gesture
  useEffect(() => {
    lockLandscape();
    const handleGesture = () => {
      lockLandscape();
      requestMotionPermissions();
    };
    window.addEventListener('click', handleGesture, { once: true });
    window.addEventListener('touchstart', handleGesture, { once: true });
    return () => {
      window.removeEventListener('click', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
    };
  }, [lockLandscape]);

  // Telemetry listener
  useEffect(() => {
    const handleGameEvent = (event) => {
      if (event.type === 'NITRO_TELEMETRY') {
        if (event.targetPlayerId && event.targetPlayerId !== player?.id) {
          return;
        }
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
  }, [socket, player?.id, resetAllInputs]);

  // Window resize & orientation tracking
  useEffect(() => {
    const handleCheck = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
      if (typeof window !== 'undefined') {
        setIsSecureContext(Boolean(window.isSecureContext));
      }
    };
    handleCheck();
    window.addEventListener('resize', handleCheck);
    window.addEventListener('orientationchange', handleCheck);
    return () => {
      window.removeEventListener('resize', handleCheck);
      window.removeEventListener('orientationchange', handleCheck);
    };
  }, []);

  // Helper to apply steering from angle in degrees (Horizontal level = 0° center)
  const applyTiltDegrees = useCallback((rawDeg) => {
    rawAngleRef.current = rawDeg;
    // Horizontal level is 0° center
    const offsetAngle = rawDeg - calibrationOffsetRef.current;

    // Responsive low-pass smoothing to eliminate sensor noise & jitter
    smoothedAngleRef.current += (offsetAngle - smoothedAngleRef.current) * 0.42;
    const effAngle = smoothedAngleRef.current;

    const deadzone = 1.0;
    const maxSteer = 22.0;

    let steer = 0;
    if (Math.abs(effAngle) > deadzone) {
      const sign = Math.sign(effAngle);
      const eff = Math.min(maxSteer, Math.max(-maxSteer, Math.abs(effAngle)));
      steer = sign * ((eff - deadzone) / (maxSteer - deadzone));
    }
    // Enforce range [-1.0, 1.0]
    steer = Math.max(-1, Math.min(1, steer));

    setCurrentTiltAngle(Math.round(effAngle));
    setCurrentSteer(Number(steer.toFixed(2)));

    const now = performance.now();
    if (now - lastSendRef.current >= 33) {
      lastSendRef.current = now;
      socket.emit('controller:input', { type: 'TILT_STEER', x: steer });
    }
  }, [socket]);

  // Dual Motion & Orientation Sensor Listeners (Active when steerMode === 'tilt')
  useEffect(() => {
    if (steerMode !== 'tilt') {
      setTiltActive(false);
      return;
    }

    const handleDeviceOrientation = (e) => {
      if (isTouchSteeringRef.current) return;

      const orient = window.screen?.orientation?.angle ?? (window.orientation || 0);
      const isLandscape =
        Math.abs(orient) === 90 ||
        orient === 270 ||
        (typeof window !== 'undefined' && window.innerWidth > window.innerHeight);

      let tiltDeg = null;

      if (typeof e.gamma === 'number' && e.gamma !== null && typeof e.beta === 'number' && e.beta !== null) {
        if (isLandscape) {
          // In landscape (horizontal):
          // Tilting right (right hand dips down) produces positive degrees -> steers right
          // Tilting left (left hand dips down) produces negative degrees -> steers left
          if (orient === 90 || orient === -270) {
            tiltDeg = e.beta;
          } else if (orient === 270 || orient === -90) {
            tiltDeg = -e.beta;
          } else {
            tiltDeg = e.beta;
          }
        } else {
          // In portrait: tilting right dips right edge down (+gamma) -> steers right
          tiltDeg = e.gamma;
        }
      }

      if (tiltDeg !== null && !isNaN(tiltDeg)) {
        lastSensorEventTimeRef.current = performance.now();
        setTiltActive(true);
        applyTiltDegrees(tiltDeg);
      }
    };

    const handleDeviceMotion = (e) => {
      if (isTouchSteeringRef.current) return;
      // If deviceorientation already updated within last 200ms, skip duplicate
      if (performance.now() - lastSensorEventTimeRef.current < 200) return;

      const acc = e.accelerationIncludingGravity;
      if (!acc || (acc.x === null && acc.y === null)) return;

      const orient = window.screen?.orientation?.angle ?? (window.orientation || 0);
      const isLandscape =
        Math.abs(orient) === 90 ||
        orient === 270 ||
        (typeof window !== 'undefined' && window.innerWidth > window.innerHeight);

      let gVal = 0;
      if (isLandscape) {
        // Line between two hands in landscape is phone's Y axis
        // Inverting so tilting left -> turns left, tilting right -> turns right
        gVal = orient === 270 || orient === -90 ? (acc.y ?? 0) : -(acc.y ?? 0);
      } else {
        // Line between two hands in portrait is phone's X axis
        gVal = -(acc.x ?? 0);
      }

      const ratio = Math.max(-1, Math.min(1, gVal / 9.8));
      const rawDeg = (Math.asin(ratio) * 180) / Math.PI;

      if (!isNaN(rawDeg)) {
        lastSensorEventTimeRef.current = performance.now();
        setTiltActive(true);
        applyTiltDegrees(rawDeg);
      }
    };

    window.addEventListener('deviceorientation', handleDeviceOrientation, true);
    window.addEventListener('devicemotion', handleDeviceMotion, true);

    return () => {
      window.removeEventListener('deviceorientation', handleDeviceOrientation, true);
      window.removeEventListener('devicemotion', handleDeviceMotion, true);
      socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
      setCurrentSteer(0);
      setCurrentTiltAngle(0);
    };
  }, [steerMode, socket, applyTiltDegrees]);

  // Interactive Touch/Drag Steering Wheel Handlers for Tilt Mode
  const handleWheelPointerDown = (e) => {
    isTouchSteeringRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const clientX = e.clientX ?? (e.touches && e.touches[0] ? e.touches[0].clientX : centerX);
    const radius = rect.width / 2;
    const diff = clientX - centerX;
    const steer = Math.max(-1, Math.min(1, diff / (radius * 0.85)));
    setCurrentSteer(Number(steer.toFixed(2)));
    setCurrentTiltAngle(Math.round(steer * 24));
    vibrate(12);
    socket.emit('controller:input', { type: 'TILT_STEER', x: steer });
  };

  const handleWheelPointerMove = (e) => {
    if (!isTouchSteeringRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const clientX = e.clientX ?? (e.touches && e.touches[0] ? e.touches[0].clientX : centerX);
    const radius = rect.width / 2;
    const diff = clientX - centerX;
    const steer = Math.max(-1, Math.min(1, diff / (radius * 0.85)));
    setCurrentSteer(Number(steer.toFixed(2)));
    setCurrentTiltAngle(Math.round(steer * 24));
    const now = performance.now();
    if (now - lastSendRef.current >= 33) {
      lastSendRef.current = now;
      socket.emit('controller:input', { type: 'TILT_STEER', x: steer });
    }
  };

  const handleWheelPointerUp = (e) => {
    if (!isTouchSteeringRef.current) return;
    isTouchSteeringRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    setCurrentSteer(0);
    setCurrentTiltAngle(0);
    socket.emit('controller:input', { type: 'TILT_STEER', x: 0 });
  };

  // Analog Joystick Move Handler
  const handleJoystickMove = ({ x, y }) => {
    setCurrentSteer(x);
    const now = performance.now();
    const prev = lastJoystickSent.current;
    if (x === 0 && y === 0) {
      if (prev.x !== 0 || prev.y !== 0) {
        prev.x = 0;
        prev.y = 0;
        prev.time = now;
        socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
      }
      return;
    }

    if (now - prev.time >= 33) {
      prev.x = x;
      prev.y = y;
      prev.time = now;
      socket.emit('controller:input', { type: 'JOYSTICK', x, y });
    }
  };

  const handleJoystickEnd = () => {
    setCurrentSteer(0);
    const prev = lastJoystickSent.current;
    prev.x = 0;
    prev.y = 0;
    prev.time = performance.now();
    socket.emit('controller:input', { type: 'JOYSTICK', x: 0, y: 0 });
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        justifyContent: 'space-between',
        padding: '10px 18px',
        boxSizing: 'border-box',
        touchAction: 'none',
        userSelect: 'none',
        position: 'relative',
        overflow: 'hidden',
        background: 'linear-gradient(180deg, #0e121a 0%, #05070a 100%)',
        color: '#fff',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {/* Top Section: DualSense Lightbar & Center Touchpad Display */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: '100%',
          position: 'relative',
        }}
      >
        {/* DualSense Signature Glowing Lightbar */}
        <div
          style={{
            width: '65%',
            height: 4,
            borderRadius: '0 0 6px 6px',
            background: playerColor,
            boxShadow: `0 0 16px ${playerColor}, 0 0 30px ${playerColor}88`,
            marginBottom: 8,
            transition: 'box-shadow 0.2s ease',
          }}
        />

        {/* Top Header Bar: Player Tag, Center Telemetry, and Mode Switcher */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%',
            padding: '4px 8px',
          }}
        >
          {/* Player Pill */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: `${playerColor}22`,
                border: `2px solid ${playerColor}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.2rem',
                boxShadow: `0 0 14px ${playerColor}44`,
              }}
            >
              {player?.avatar || '🏎️'}
            </div>
            <div>
              <div style={{ fontWeight: 900, fontSize: '0.9rem', color: playerColor, lineHeight: 1 }}>
                {player?.name || 'Player 1'}
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2 }}>
                P{player?.playerIndex || 1} • DUALSENSE
              </div>
            </div>
          </div>

          {/* Center Digital Speed & Nitro Cluster */}
          <div
            style={{
              background: 'rgba(18, 24, 38, 0.9)',
              border: `1px solid rgba(255, 255, 255, 0.12)`,
              borderRadius: 14,
              padding: '6px 18px',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.6)',
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <span style={{ fontSize: '1.6rem', fontWeight: 900, lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: isNitroHeld ? playerColor : '#fff' }}>
                {telemetry.speedKmh}
              </span>
              <span style={{ fontSize: '0.65rem', fontWeight: 800, color: 'var(--text-muted)', marginLeft: 4 }}>
                KM/H
              </span>
            </div>

            <div style={{ width: 1, height: 26, background: 'rgba(255, 255, 255, 0.12)' }} />

            <div style={{ width: 75 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem', fontWeight: 800, color: 'var(--neon-cyan)', marginBottom: 2 }}>
                <span>NITRO</span>
                <span>{telemetry.nitro}%</span>
              </div>
              <div style={{ width: '100%', height: 5, background: 'rgba(255, 255, 255, 0.1)', borderRadius: 3, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${telemetry.nitro}%`,
                    height: '100%',
                    background: telemetry.nitro < 25 ? '#ff4444' : 'linear-gradient(90deg, #00F0FF, #0077ff)',
                    boxShadow: isNitroHeld ? '0 0 10px #00F0FF' : 'none',
                    transition: 'width 0.1s linear',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Steer Mode Switcher: STICK / PADDLES / TILT */}
          <div style={{ display: 'flex', background: 'rgba(255, 255, 255, 0.08)', borderRadius: 10, padding: 3, gap: 2 }}>
            <button
              onClick={() => handleSelectSteerMode('stick')}
              style={{
                background: steerMode === 'stick' ? playerColor : 'transparent',
                color: steerMode === 'stick' ? '#000' : 'var(--text-muted)',
                border: 'none',
                borderRadius: 7,
                padding: '6px 10px',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              STICK
            </button>
            <button
              onClick={() => handleSelectSteerMode('buttons')}
              style={{
                background: steerMode === 'buttons' ? playerColor : 'transparent',
                color: steerMode === 'buttons' ? '#000' : 'var(--text-muted)',
                border: 'none',
                borderRadius: 7,
                padding: '6px 10px',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              ◄ ►
            </button>
            <button
              onClick={() => handleSelectSteerMode('tilt')}
              style={{
                background: steerMode === 'tilt' ? playerColor : 'transparent',
                color: steerMode === 'tilt' ? '#000' : 'var(--text-muted)',
                border: 'none',
                borderRadius: 7,
                padding: '6px 10px',
                fontSize: '0.72rem',
                fontWeight: 900,
                cursor: 'pointer',
              }}
            >
              TILT
            </button>
          </div>
        </div>
      </div>

      {/* Main Console Driving Deck */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.1fr 1.35fr',
          gap: 24,
          flex: 1,
          alignItems: 'center',
          paddingTop: 10,
          paddingBottom: 6,
        }}
      >
        {/* LEFT ZONE: Steering (Thumbstick, D-Pad Paddles, or Tilt Arc) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
          }}
        >
          {steerMode === 'stick' && (
            /* PS5 Analog Thumbstick */
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <VirtualJoystick
                onMove={handleJoystickMove}
                onEnd={handleJoystickEnd}
                size={180}
                color={playerColor}
              />
              <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', marginTop: 6, letterSpacing: 1 }}>
                STEERING THUMBSTICK
              </span>
            </div>
          )}

          {steerMode === 'buttons' && (
            /* Left / Right Steering Paddles (Zero-lag, 100% reliable) */
            <div style={{ display: 'flex', gap: 14, width: '100%', maxWidth: 280, height: 130 }}>
              {/* STEER LEFT */}
              <button
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleSteerPaddle('left', true);
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  handleSteerPaddle('left', false);
                }}
                onPointerCancel={(e) => {
                  e.preventDefault();
                  handleSteerPaddle('left', false);
                }}
                style={{
                  flex: 1,
                  borderRadius: 20,
                  border: steerLeftHeld ? `3px solid ${playerColor}` : '2px solid rgba(255, 255, 255, 0.2)',
                  background: steerLeftHeld ? `${playerColor}44` : 'rgba(255, 255, 255, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxShadow: steerLeftHeld ? `0 0 25px ${playerColor}` : 'inset 0 2px 8px rgba(0,0,0,0.5)',
                  transition: 'all 0.08s ease',
                }}
              >
                <ChevronLeft size={44} color={steerLeftHeld ? playerColor : '#fff'} />
                <span style={{ fontWeight: 900, fontSize: '0.8rem', color: steerLeftHeld ? playerColor : '#fff' }}>
                  LEFT
                </span>
              </button>

              {/* STEER RIGHT */}
              <button
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleSteerPaddle('right', true);
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  handleSteerPaddle('right', false);
                }}
                onPointerCancel={(e) => {
                  e.preventDefault();
                  handleSteerPaddle('right', false);
                }}
                style={{
                  flex: 1,
                  borderRadius: 20,
                  border: steerRightHeld ? `3px solid ${playerColor}` : '2px solid rgba(255, 255, 255, 0.2)',
                  background: steerRightHeld ? `${playerColor}44` : 'rgba(255, 255, 255, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxShadow: steerRightHeld ? `0 0 25px ${playerColor}` : 'inset 0 2px 8px rgba(0,0,0,0.5)',
                  transition: 'all 0.08s ease',
                }}
              >
                <ChevronRight size={44} color={steerRightHeld ? playerColor : '#fff'} />
                <span style={{ fontWeight: 900, fontSize: '0.8rem', color: steerRightHeld ? playerColor : '#fff' }}>
                  RIGHT
                </span>
              </button>
            </div>
          )}

          {steerMode === 'tilt' && (
            /* Interactive Tilt & Touch Steering Wheel */
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', userSelect: 'none' }}>
              {/* HTTPS Insecure Context Warning (Chrome/Safari block gyro over plain HTTP) */}
              {!isSecureContext && (
                <div
                  style={{
                    marginBottom: 8,
                    padding: '6px 12px',
                    borderRadius: 10,
                    background: 'rgba(245, 158, 11, 0.18)',
                    border: '1px solid #f59e0b',
                    color: '#f59e0b',
                    fontSize: '0.68rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    textAlign: 'left',
                    maxWidth: 240,
                    boxShadow: '0 2px 10px rgba(245, 158, 11, 0.3)',
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 800 }}>HTTPS Required for Phone Gyro</div>
                    <button
                      onClick={() => {
                        window.location.href = window.location.href.replace('http:', 'https:');
                      }}
                      style={{
                        marginTop: 4,
                        background: '#f59e0b',
                        color: '#000',
                        border: 'none',
                        borderRadius: 6,
                        padding: '3px 8px',
                        fontSize: '0.65rem',
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      Tap to Switch to HTTPS
                    </button>
                  </div>
                </div>
              )}

              {/* iOS Sensor Permission Request Button */}
              {permissionState === 'needs_permission' && !tiltActive && (
                <button
                  onClick={requestMotionPermissions}
                  style={{
                    marginBottom: 8,
                    background: 'linear-gradient(90deg, #00F0FF, #0077ff)',
                    color: '#000',
                    border: 'none',
                    borderRadius: 10,
                    padding: '6px 12px',
                    fontSize: '0.72rem',
                    fontWeight: 900,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    boxShadow: '0 0 15px rgba(0, 240, 255, 0.5)',
                  }}
                >
                  <Zap size={14} /> Enable Phone Gyroscope (iOS)
                </button>
              )}

              <div
                onPointerDown={handleWheelPointerDown}
                onPointerMove={handleWheelPointerMove}
                onPointerUp={handleWheelPointerUp}
                onPointerCancel={handleWheelPointerUp}
                style={{
                  width: 160,
                  height: 160,
                  borderRadius: '50%',
                  border: `4px solid rgba(255, 255, 255, 0.22)`,
                  borderTop: `6px solid ${playerColor}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: `rotate(${Math.min(75, Math.max(-75, currentSteer * 55))}deg)`,
                  transition: 'transform 0.04s ease-out',
                  boxShadow: Math.abs(currentSteer) > 0.1
                    ? `0 0 35px ${playerColor}66, inset 0 0 25px rgba(0,0,0,0.8)`
                    : `0 0 20px rgba(0,0,0,0.6), inset 0 0 25px rgba(0,0,0,0.8)`,
                  background: 'radial-gradient(circle, rgba(30,36,50,0.9) 0%, rgba(10,14,22,0.95) 100%)',
                  cursor: 'grab',
                  touchAction: 'none',
                  position: 'relative',
                }}
              >
                {/* 12 o'clock Center Alignment Pip */}
                <div
                  style={{
                    position: 'absolute',
                    top: 2,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: 6,
                    height: 14,
                    borderRadius: 3,
                    background: playerColor,
                    boxShadow: `0 0 10px ${playerColor}`,
                  }}
                />

                {/* 3-Spoke Wheel Structure */}
                <div style={{ position: 'absolute', width: '84%', height: 4, background: 'rgba(255, 255, 255, 0.25)', borderRadius: 2 }} />
                <div style={{ position: 'absolute', height: '42%', width: 4, bottom: 12, background: 'rgba(255, 255, 255, 0.25)', borderRadius: 2 }} />

                {/* Center Hub */}
                <div
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: '50%',
                    background: 'rgba(15, 20, 32, 0.95)',
                    border: `2px solid ${playerColor}88`,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 2,
                    boxShadow: '0 4px 15px rgba(0,0,0,0.7)',
                  }}
                >
                  <Compass size={22} color={playerColor} />
                  <span style={{ fontSize: '0.65rem', fontWeight: 900, color: '#fff', fontVariantNumeric: 'tabular-nums', marginTop: 1 }}>
                    {Math.round(currentSteer * 100)}%
                  </span>
                </div>
              </div>

              {/* Status & Calibration Bar */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      color: tiltActive ? 'var(--neon-green)' : 'var(--neon-cyan)',
                      letterSpacing: 0.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {tiltActive ? `🟢 GYRO: ${currentTiltAngle}°` : '🔵 TILT PHONE OR DRAG WHEEL'}
                  </span>
                  <button
                    onClick={calibrateCenter}
                    title="Tap to reset to 0° horizontal level center"
                    style={{
                      background: `${playerColor}22`,
                      border: `1px solid ${playerColor}`,
                      color: playerColor,
                      borderRadius: 6,
                      padding: '4px 10px',
                      fontSize: '0.68rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      letterSpacing: 0.5,
                      boxShadow: `0 0 10px ${playerColor}33`,
                    }}
                  >
                    🎯 RESET 0°
                  </button>
                </div>
                <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>
                  Phone horizontal (level) = 0° • Tilt left/right to steer
                </span>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT ZONE: PS5-style Triggers & Action Buttons */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1.3fr',
            gap: 14,
            height: '100%',
            alignItems: 'stretch',
          }}
        >
          {/* Action Column: DRIFT (Square/Circle) & NITRO BOOST (Triangle) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* DRIFT / HANDBRAKE */}
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                handleBtnDown('DRIFT');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                handleBtnUp('DRIFT');
              }}
              onPointerCancel={(e) => {
                e.preventDefault();
                handleBtnUp('DRIFT');
              }}
              style={{
                flex: 1,
                borderRadius: 18,
                border: isDriftHeld ? '2px solid #ff7a22' : '1px solid rgba(255, 122, 34, 0.4)',
                background: isDriftHeld
                  ? 'linear-gradient(135deg, rgba(255, 122, 34, 0.7), rgba(255, 60, 0, 0.8))'
                  : 'rgba(255, 122, 34, 0.16)',
                color: '#fff',
                fontSize: '0.9rem',
                fontWeight: 900,
                letterSpacing: 1.5,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                boxShadow: isDriftHeld ? '0 0 25px rgba(255, 122, 34, 0.7)' : 'none',
                transition: 'all 0.08s ease',
              }}
            >
              DRIFT
            </button>

            {/* NITRO BOOST (Triangle △) */}
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                handleBtnDown('NITRO');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                handleBtnUp('NITRO');
              }}
              onPointerCancel={(e) => {
                e.preventDefault();
                handleBtnUp('NITRO');
              }}
              style={{
                flex: 1.4,
                borderRadius: 20,
                border: isNitroHeld ? '2px solid #00F0FF' : '1px solid rgba(0, 240, 255, 0.45)',
                background: isNitroHeld
                  ? 'linear-gradient(135deg, #00F0FF, #0077ff)'
                  : 'rgba(0, 240, 255, 0.18)',
                color: isNitroHeld ? '#000' : '#fff',
                fontSize: '1.15rem',
                fontWeight: 900,
                letterSpacing: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                cursor: 'pointer',
                boxShadow: isNitroHeld ? '0 0 35px #00F0FF' : 'none',
                transition: 'all 0.08s ease',
              }}
            >
              <Zap size={22} /> BOOST
            </button>
          </div>

          {/* Trigger Column: L2 BRAKE / REVERSE & R2 GAS (PS5 Adaptive Triggers) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* L2 BRAKE / REVERSE */}
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                handleBtnDown('BRAKE');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                handleBtnUp('BRAKE');
              }}
              onPointerCancel={(e) => {
                e.preventDefault();
                handleBtnUp('BRAKE');
              }}
              style={{
                flex: 1,
                borderRadius: 18,
                border: isBrakeHeld ? '2px solid #ff3366' : '1px solid rgba(255, 51, 102, 0.4)',
                background: isBrakeHeld
                  ? 'linear-gradient(135deg, #ff3366, #cc0033)'
                  : 'rgba(255, 51, 102, 0.18)',
                color: '#fff',
                fontSize: '0.95rem',
                fontWeight: 900,
                letterSpacing: 1.5,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: isBrakeHeld ? '0 0 28px rgba(255, 51, 102, 0.7)' : 'none',
                transition: 'all 0.08s ease',
              }}
            >
              <span>BRAKE</span>
              <span style={{ fontSize: '0.62rem', opacity: 0.7, fontWeight: 700 }}>REVERSE</span>
            </button>

            {/* R2 GAS PEDAL (DualSense Trigger) */}
            <button
              onPointerDown={(e) => {
                e.preventDefault();
                handleBtnDown('ACCEL');
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                handleBtnUp('ACCEL');
              }}
              onPointerCancel={(e) => {
                e.preventDefault();
                handleBtnUp('ACCEL');
              }}
              style={{
                flex: 1.8,
                borderRadius: 22,
                border: isDriveHeld ? '3px solid #00ff88' : '2px solid rgba(0, 255, 136, 0.4)',
                background: isDriveHeld
                  ? 'linear-gradient(135deg, #00ff88, #00aa55)'
                  : 'linear-gradient(135deg, rgba(0, 255, 136, 0.22), rgba(0, 180, 100, 0.12))',
                color: isDriveHeld ? '#000' : '#fff',
                fontSize: '1.35rem',
                fontWeight: 900,
                letterSpacing: 2,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                boxShadow: isDriveHeld ? '0 0 40px rgba(0, 255, 136, 0.7)' : 'none',
                transition: 'all 0.08s ease',
              }}
            >
              GAS (R2)
            </button>
          </div>
        </div>
      </div>

      {/* Landscape Fullscreen Modal Prompt */}
      {isPortrait && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(5, 7, 12, 0.95)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center',
            zIndex: 100,
          }}
        >
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 24,
              background: `${playerColor}22`,
              border: `2px solid ${playerColor}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
              boxShadow: `0 0 30px ${playerColor}44`,
            }}
          >
            <RotateCcw size={36} color={playerColor} />
          </div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: '#fff', marginBottom: 8 }}>
            Rotate Phone to Horizontal
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', maxWidth: 280, marginBottom: 24 }}>
            Phone ko horizontal (landscape) pakdein jaise steering wheel pakadte hain.
          </p>
          <button
            onClick={async () => {
              try {
                if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
                  await document.documentElement.requestFullscreen().catch(() => {});
                }
                if (screen.orientation && screen.orientation.lock) {
                  await screen.orientation.lock('landscape').catch(() => {});
                }
              } catch {}
              requestMotionPermissions();
            }}
            style={{
              background: `linear-gradient(135deg, ${playerColor}, #0077ff)`,
              color: '#000',
              border: 'none',
              borderRadius: 14,
              padding: '12px 24px',
              fontSize: '0.9rem',
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: `0 0 25px ${playerColor}66`,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Smartphone size={18} /> Tap for Fullscreen Landscape 🔄
          </button>
        </div>
      )}

      {/* Spectator Overlay when Room is full for Nitro (Max 4 racers) */}
      {player?.playerIndex > 4 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(5, 7, 12, 0.96)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center',
            zIndex: 120,
          }}
        >
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 24,
              background: 'rgba(255, 170, 0, 0.15)',
              border: '2px solid #ffaa00',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
              boxShadow: '0 0 30px rgba(255, 170, 0, 0.35)',
            }}
          >
            <AlertCircle size={36} color="#ffaa00" />
          </div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 900, color: '#fff', marginBottom: 8 }}>
            Room full for this game, spectating
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', maxWidth: 300, lineHeight: 1.5 }}>
            Nitro Mayhem supports up to 4 racing cars. You are currently in spectator mode (Player {player.playerIndex}).
          </p>
        </div>
      )}
    </div>
  );
}
