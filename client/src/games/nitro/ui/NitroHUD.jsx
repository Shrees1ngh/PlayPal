import React, { useState } from 'react';
import { Play, RotateCcw, LogOut, Gauge, Zap, Activity, Info } from 'lucide-react';

export default function NitroHUD({
  telemetry,
  isPaused,
  onTogglePause,
  onResetVehicle,
  onExitToLobby,
  playerColor = '#00F0FF',
}) {
  const [showDiag, setShowDiag] = useState(false);

  const speed = telemetry?.speedKmh || 0;
  const nitro = telemetry?.nitro ?? 100;
  const isNitroActive = telemetry?.isNitroActive || false;
  const fps = telemetry?.fps || 60;
  const drawCalls = telemetry?.drawCalls || 0;
  const triangles = telemetry?.triangles || 0;
  const isReversing = telemetry?.isReversing || false;

  // Speedometer fill percentage (max 200 km/h)
  const speedPercent = Math.min(100, Math.round((speed / 180) * 100));

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '24px 32px',
        boxSizing: 'border-box',
        fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Top Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        {/* Title & Mode */}
        <div className="glass-panel" style={{ padding: '8px 18px', pointerEvents: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: playerColor,
                boxShadow: `0 0 10px ${playerColor}`,
              }}
            />
            <span style={{ fontWeight: 800, fontSize: '0.95rem', letterSpacing: 1.5, color: '#fff' }}>
              NITRO MAYHEM
            </span>
            <span
              style={{
                background: 'rgba(0, 240, 255, 0.15)',
                color: '#00F0FF',
                padding: '2px 8px',
                borderRadius: 4,
                fontSize: '0.7rem',
                fontWeight: 700,
              }}
            >
              PHASE 1 PROTO
            </span>
          </div>
        </div>

        {/* Top Right Controls & Diagnostics */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, pointerEvents: 'auto' }}>
          <button
            onClick={() => setShowDiag((prev) => !prev)}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 14px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: 6 }}
            title="Toggle Performance Diagnostics"
          >
            <Activity size={14} color="#00F0FF" /> {showDiag ? 'Hide Stats' : 'FPS: ' + fps}
          </button>

          <button
            onClick={onTogglePause}
            className="arcade-btn arcade-btn-secondary"
            style={{ padding: '8px 16px', fontSize: '0.82rem', fontWeight: 700 }}
          >
            {isPaused ? 'Resume' : 'Pause (ESC)'}
          </button>
        </div>
      </div>

      {/* Diagnostics Panel (Collapsible) */}
      {showDiag && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            top: 76,
            right: 32,
            padding: '12px 18px',
            fontSize: '0.78rem',
            color: '#a0aec0',
            fontFamily: 'monospace',
            pointerEvents: 'auto',
            border: '1px solid rgba(0, 240, 255, 0.3)',
          }}
        >
          <div style={{ color: '#00F0FF', fontWeight: 700, marginBottom: 4 }}>ENGINE DIAGNOSTICS</div>
          <div>FPS: <span style={{ color: fps >= 55 ? '#00FF88' : '#FFCC00' }}>{fps}</span></div>
          <div>Draw Calls: <span style={{ color: '#fff' }}>{drawCalls}</span></div>
          <div>Triangles: <span style={{ color: '#fff' }}>{triangles.toLocaleString()}</span></div>
          <div>Physics: <span style={{ color: '#00FF88' }}>Arcade Raycast/Box</span></div>
        </div>
      )}

      {/* Bottom HUD: Speedometer & Nitro Gauges */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        {/* Left: Keyboard Controls Hint */}
        <div
          className="glass-panel"
          style={{
            padding: '12px 20px',
            fontSize: '0.8rem',
            color: 'var(--text-muted)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxWidth: 320,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#fff', fontWeight: 600 }}>
            <Info size={14} color="#00F0FF" /> DRIVING CONTROLS
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Drive / Steer:</span>
            <span style={{ color: '#fff', fontWeight: 700 }}>W A S D / ↑ ← ↓ →</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Nitro Surge:</span>
            <span style={{ color: '#00F0FF', fontWeight: 700 }}>SPACE / SHIFT</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Reset Car:</span>
            <span style={{ color: 'var(--neon-yellow)', fontWeight: 700 }}>R (or Pause Menu)</span>
          </div>
        </div>

        {/* Center/Right: Speedometer & Nitro Gauge */}
        <div
          className="glass-panel"
          style={{
            padding: '18px 28px',
            display: 'flex',
            alignItems: 'center',
            gap: 32,
            border: isNitroActive ? '2px solid #00F0FF' : '1px solid rgba(255, 255, 255, 0.12)',
            boxShadow: isNitroActive ? '0 0 35px rgba(0, 240, 255, 0.45)' : 'none',
            transition: 'all 0.15s ease',
          }}
        >
          {/* Speedometer Digital Readout */}
          <div style={{ textAlign: 'right' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span
                style={{
                  fontSize: '3.6rem',
                  fontWeight: 900,
                  color: isNitroActive ? '#00F0FF' : '#ffffff',
                  lineHeight: 1,
                  fontVariantNumeric: 'tabular-nums',
                  textShadow: isNitroActive ? '0 0 20px #00F0FF' : '0 2px 10px rgba(0,0,0,0.5)',
                }}
              >
                {speed}
              </span>
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                KM/H
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: 4,
                  background: isReversing ? '#FF3366' : '#00FF88',
                  color: '#000',
                }}
              >
                {isReversing ? 'REVERSE' : speed > 0 ? 'DRIVE' : 'NEUTRAL'}
              </span>
              <div
                style={{
                  width: 100,
                  height: 6,
                  background: 'rgba(255,255,255,0.1)',
                  borderRadius: 3,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${speedPercent}%`,
                    height: '100%',
                    background: isNitroActive
                      ? 'linear-gradient(90deg, #00F0FF, #FFFFFF)'
                      : 'linear-gradient(90deg, #00FF88, #00F0FF)',
                    transition: 'width 0.05s linear',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Nitro Vertical/Bar Gauge */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 150 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', fontWeight: 800, color: '#00F0FF' }}>
                <Zap size={14} /> NITRO
              </span>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#fff' }}>
                {nitro}%
              </span>
            </div>

            <div
              style={{
                width: '100%',
                height: 14,
                background: 'rgba(0, 0, 0, 0.45)',
                borderRadius: 4,
                padding: 2,
                border: '1px solid rgba(0, 240, 255, 0.3)',
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  width: `${nitro}%`,
                  height: '100%',
                  borderRadius: 2,
                  background: isNitroActive
                    ? 'linear-gradient(90deg, #00F0FF, #FF00FF)'
                    : 'linear-gradient(90deg, #0077FF, #00F0FF)',
                  boxShadow: isNitroActive ? '0 0 14px #00F0FF' : 'none',
                  transition: 'width 0.1s linear',
                }}
              />
            </div>

            <div style={{ fontSize: '0.68rem', color: isNitroActive ? '#00F0FF' : 'var(--text-muted)', fontWeight: 700, letterSpacing: 0.5 }}>
              {isNitroActive ? 'BOOST ENGAGED' : nitro < 100 ? 'RECHARGING...' : 'FULL CHARGE'}
            </div>
          </div>
        </div>
      </div>

      {/* Pause Modal Overlay */}
      {isPaused && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(5, 8, 16, 0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
          }}
        >
          <div
            className="glass-panel"
            style={{
              padding: '36px 44px',
              borderRadius: 24,
              textAlign: 'center',
              maxWidth: 420,
              width: '90%',
              border: '2px solid rgba(0, 240, 255, 0.4)',
              boxShadow: '0 10px 40px rgba(0, 240, 255, 0.25)',
            }}
          >
            <h2 style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fff', marginBottom: 8, letterSpacing: 1.5 }}>
              GAME PAUSED
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 28 }}>
              Nitro Mayhem 3D Combat Prototype
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <button
                onClick={onTogglePause}
                className="arcade-btn"
                style={{
                  width: '100%',
                  padding: '14px',
                  fontSize: '1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <Play size={18} /> Resume Driving
              </button>

              <button
                onClick={() => {
                  onResetVehicle();
                  onTogglePause();
                }}
                className="arcade-btn arcade-btn-secondary"
                style={{
                  width: '100%',
                  padding: '12px',
                  fontSize: '0.92rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <RotateCcw size={16} /> Reset Vehicle Position
              </button>

              <button
                onClick={onExitToLobby}
                className="arcade-btn arcade-btn-secondary"
                style={{
                  width: '100%',
                  padding: '12px',
                  fontSize: '0.92rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  color: '#FF3366',
                  borderColor: 'rgba(255, 51, 102, 0.4)',
                }}
              >
                <LogOut size={16} /> Exit to Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
