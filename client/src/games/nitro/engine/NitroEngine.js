import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CanyonTrack } from './CanyonTrack';
import { ParticleSystem } from './ParticleSystem';
import { SkidmarkSystem } from './SkidmarkSystem';
import { Vehicle } from './Vehicle';
import { RivalVehicle } from './RivalVehicle';
import { FollowCamera } from './FollowCamera';
import { InputController } from './InputController';
import { EngineAudio } from './EngineAudio';
import { DriftSmokeFX } from './DriftSmokeFX';

// Shared View Pack & Rubber-Banding Constants
export const MAX_PACK_GAP = 45.0; // Max allowed distance between leader and lagging cars (meters)
export const CATCHUP_BOOST_GAP = 30.0; // Gap threshold to trigger +10% soft speed boost (meters)
export const RESPAWN_GAP_THRESHOLD = MAX_PACK_GAP + 15.0; // 60.0m - gap threshold for auto-respawn timer
export const RESPAWN_DELAY_SEC = 2.0; // Duration excessive gap must persist before respawning (seconds)
export const RESPAWN_BEHIND_LEADER_METERS = 12.0; // Target distance behind leader on track center (meters)
export const RESPAWN_INVULNERABLE_SEC = 1.5; // Duration of ghost flicker post-respawn (seconds)

// Reusable math objects for frustum culling and off-screen indicators
const _frustum = new THREE.Frustum();
const _projScreenMatrix = new THREE.Matrix4();
const _camForward = new THREE.Vector3();
const _tempVec = new THREE.Vector3();

/**
 * Creates an arcade-style floating marker (Forza / Circuit Superstars style)
 * Features a glowing downward chevron arrow (▼) and compact pill badge.
 */
function createArcadePlayerMarker(name, avatar, color = '#38bdf8', playerNum = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 192, 96);

  // Downward Chevron Pointer (▼)
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(96 - 12, 60);
  ctx.lineTo(96 + 12, 60);
  ctx.lineTo(96, 78);
  ctx.closePath();
  ctx.fill();

  ctx.shadowBlur = 0;

  // Compact Pill Badge [ P1 • Avatar ]
  ctx.fillStyle = 'rgba(10, 14, 24, 0.85)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const pillW = 130;
  const pillH = 38;
  const pillX = (192 - pillW) / 2;
  const pillY = 16;
  if (ctx.roundRect) {
    ctx.roundRect(pillX, pillY, pillW, pillH, 10);
  } else {
    ctx.rect(pillX, pillY, pillW, pillH);
  }
  ctx.fill();
  ctx.stroke();

  // Label text: P1 / P2 and mini avatar
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 17px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = `${avatar || '🏎️'} P${playerNum}`;
  ctx.fillText(label, 96, pillY + pillH / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.4, 0.7, 1);
  sprite.position.set(0, 2.5, 0); // floats safely above car roof
  sprite.renderOrder = 200;
  return sprite;
}

/**
 * NitroEngine — Master 3D Canyon Racing Engine
 * Orchestrates WebGLRenderer, Canyon Highway Environment, Vehicle Physics,
 * Particle Systems, AI Rival Racer, 1-4 Player Viewports, and Online Snapshots.
 */
export class NitroEngine {
  constructor({
    container,
    onTelemetryUpdate,
    onPauseToggle,
    onError,
    onLoaded,
    playerColor = '#FF0055',
    isOwner = true,
  }) {
    this.container = container;
    this.onTelemetryUpdate = onTelemetryUpdate;
    this.onPauseToggle = onPauseToggle;
    this.onError = onError;
    this.onLoaded = onLoaded;
    this.playerColor = playerColor;
    this.isOwner = isOwner;

    this.isRunning = false;
    this.isPaused = false;
    this.animationFrameId = null;

    // Diagnostics / Telemetry
    this.lastTime = performance.now();
    this.frameCount = 0;
    this.fps = 60;
    this.lastFpsUpdate = performance.now();
    this.lastTelemetryUpdate = 0;
    this.telemetryIntervalMs = 66; // 15 Hz throttle

    // Fixed timestep physics accumulator (1/120s)
    this.accumulator = 0;
    this.FIXED_DT = 1 / 120;

    // Adaptive Quality Tracking
    this.lowFpsDuration = 0;
    this.highFpsDuration = 0;
    this.currentQualityTier = 'high';
    this.renderTarget = null;

    // Camera Mode: 'chase' (Default), 'hood', 'bumper'
    this.cameraMode = 'chase';

    // View Mode for Party Multiplayer: 'dedicated' (My Car Fullscreen) | 'shared' | 'split' | 'vertical' | 'horizontal'
    this.viewMode = 'dedicated';
    this.focusVehicleIndex = this.isOwner ? 0 : 1;
    this.isMultiplayer = false;

    // Remote snapshot interpolation buffer (for non-owner / online client mode)
    this.remoteSnapshot = null;
    this.snapshotBuffer = [];
    this.lastSnapshotTime = 0;

    // Race State Machine
    this.TOTAL_LAPS = 3;
    this.raceState = 'COUNTDOWN'; // 'COUNTDOWN' | 'RACING' | 'FINISHED'
    this.countdownTimer = 3.5;
    this.raceTimer = 0;
    this.currentLap = 1;
    this.currentLapTime = 0;
    this.bestLapTime = null;

    // Race Results & Multi-finisher Tracking
    this.results = [];
    this.firstFinisherTime = null;
    this.FIRST_FINISHER_TIMEOUT = 20.0;

    this.init();
  }

  init() {
    try {
      // 1. Verify WebGL support
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) {
        throw new Error('WebGL is not supported or hardware acceleration is disabled in this browser.');
      }

      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;

      // 2. Initialize Three.js Scene with Daytime Sky Dome & Atmospheric Fog
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0xcce6fd);
      this.scene.fog = new THREE.Fog(0xcce6fd, 140, 720);

      // 3. Perspective Cameras for up to 4 players
      this.cameras = [];
      this.followCameras = [];
      for (let i = 0; i < 4; i++) {
        const cam = new THREE.PerspectiveCamera(64, width / height, 0.2, 850);
        this.cameras.push(cam);
        this.followCameras.push(new FollowCamera(cam, this.cameraMode));
      }
      this.camera = this.cameras[0];
      this.camera1 = this.cameras[0];
      this.camera2 = this.cameras[1];
      this.followCamera = this.followCameras[0];
      this.followCamera1 = this.followCameras[0];
      this.followCamera2 = this.followCameras[1];

      // 4. WebGLRenderer with Antialiasing, PCF Soft Shadows, and ACES Filmic Tone Mapping
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 0.90;

      this.renderer.domElement.style.width = '100%';
      this.renderer.domElement.style.height = '100%';
      this.renderer.domElement.style.display = 'block';

      this.container.appendChild(this.renderer.domElement);

      // 4.1 Environment Map with RoomEnvironment + PMREMGenerator
      const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      pmremGenerator.compileEquirectangularShader();
      const roomEnv = new RoomEnvironment();
      this.environmentTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
      this.scene.environment = this.environmentTexture;
      this.scene.environmentIntensity = 0.45;
      roomEnv.dispose();
      pmremGenerator.dispose();

      // 4.2 EffectComposer with multisampled HalfFloat render target, Bloom, and OutputPass
      const pixelRatio = this.renderer.getPixelRatio();
      this.renderTarget = new THREE.WebGLRenderTarget(
        width * pixelRatio,
        height * pixelRatio,
        {
          type: THREE.HalfFloatType,
          samples: 4,
        }
      );
      this.composer = new EffectComposer(this.renderer, this.renderTarget);
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(width, height);

      const renderPass = new RenderPass(this.scene, this.camera1);
      this.composer.addPass(renderPass);

      // Calibrated Bloom: Only high-energy nitro flame/sparks trigger bloom, no car body blowout
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.08,
        0.25,
        1.45
      );
      this.composer.addPass(bloomPass);

      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);

      // 5. Initialize Subsystems
      this.particleSystem = new ParticleSystem(this.scene);
      this.skidmarkSystem = new SkidmarkSystem(this.scene);
      this.driftSmoke = new DriftSmokeFX(this.scene);
      this.engineAudio = new EngineAudio();
      this.track = new CanyonTrack(this.scene);

      // Initialize Player Vehicle with onLoaded callback
      this.vehicle = new Vehicle(
        this.scene,
        this.playerColor,
        this.particleSystem,
        this.skidmarkSystem,
        this.onLoaded
      );

      this.vehicles = [
        {
          id: 'default',
          index: 0,
          playerIndex: 1,
          name: 'Player 1',
          avatar: '🚀',
          color: this.playerColor,
          vehicle: this.vehicle,
          nameTag: null,
          cumulativeProgress: 0,
          checkpoints: [false, false, false],
          lap: 1,
          currentLapTime: 0,
          bestLapTime: null,
          prevT: 0,
          racePosition: 1,
        },
      ];

      // Initialize AI Rival for Solo Racing Mode
      this.rival = new RivalVehicle(
        this.scene,
        this.track,
        this.particleSystem,
        this.skidmarkSystem
      );
      this.rivalNameTag = createArcadePlayerMarker('Rival AI', '⚡', '#f5b820', 2);
      if (this.rivalNameTag) {
        this.rival.model.root.add(this.rivalNameTag);
      }

      this.inputController = new InputController(this.isOwner ? this.onPauseToggle : null);

      // Position vehicles at start of canyon track on staggered grid
      this.resetVehicle(true);

      // 6. Bind Resize & Context Loss Listeners
      this.handleResize = this.handleResize.bind(this);
      this.handleContextLost = this.handleContextLost.bind(this);
      window.addEventListener('resize', this.handleResize);
      this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

      // 7. Start Engine Loop
      this.isRunning = true;
      this.lastTime = performance.now();
      this.loop = this.loop.bind(this);
      this.animationFrameId = requestAnimationFrame(this.loop);
    } catch (err) {
      console.error('[NitroEngine] Initialization failed:', err);
      if (typeof this.onError === 'function') {
        this.onError(err.message || 'Failed to initialize 3D WebGL engine.');
      }
    }
  }

  handleContextLost(e) {
    e.preventDefault();
    console.warn('[NitroEngine] WebGL context lost.');
    this.stop();
    if (typeof this.onError === 'function') {
      this.onError('WebGL context was lost. Please reload the game.');
    }
  }

  handleResize() {
    if (!this.container || !this.renderer) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;

    this.cameras.forEach((cam) => {
      cam.aspect = width / height;
      cam.updateProjectionMatrix();
    });

    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
  }

  setCameraMode(mode) {
    if (mode === 'chase' || mode === 'hood' || mode === 'bumper') {
      this.cameraMode = mode;
      this.followCameras.forEach((fc) => fc.setMode(mode));
    }
  }

  setViewMode(mode) {
    if (mode === 'vertical' || mode === 'horizontal' || mode === 'shared' || mode === 'split' || mode === 'dedicated') {
      this.viewMode = mode;
      this.handleResize();
    }
  }

  setFocusVehicle(indexOrId) {
    if (typeof indexOrId === 'number') {
      const maxIdx = Math.max(0, this.vehicles.length - 1);
      this.focusVehicleIndex = Math.max(0, Math.min(maxIdx, indexOrId));
    } else if (typeof indexOrId === 'string') {
      const idx = this.vehicles.findIndex((v) => v.id === indexOrId || String(v.playerIndex) === indexOrId);
      if (idx !== -1) {
        this.focusVehicleIndex = idx;
      }
    }
  }

  handleMobileInput(event) {
    if (this.inputController) {
      this.inputController.handleSocketInput(event);
    }
  }

  resetMobileInputs(playerId = null) {
    if (this.inputController) {
      this.inputController.resetMobileInputs(playerId);
    }
  }

  setPaused(paused) {
    this.isPaused = Boolean(paused);
    if (this.engineAudio) {
      this.engineAudio.setPaused(this.isPaused);
    }
  }

  setPlayerColor(color) {
    this.playerColor = color;
    if (this.vehicle && typeof this.vehicle.setColor === 'function') {
      this.vehicle.setColor(color);
    }
    if (this.vehicles && this.vehicles[0]) {
      this.vehicles[0].color = color;
    }
  }

  // Dynamic Player Roster Synchronization (up to 4 player cars)
  syncPlayers(players = []) {
    const list =
      Array.isArray(players) && players.length > 0
        ? players.slice(0, 4)
        : [{ id: 'default', playerIndex: 1, color: this.playerColor, name: 'P1', avatar: '🚀' }];

    this.isMultiplayer = list.length >= 2;

    if (this.isMultiplayer) {
      // In multiplayer (2+ human players), clean up solo AI rival
      if (this.rival) {
        if (this.rivalNameTag) {
          if (this.rival.model?.root) this.rival.model.root.remove(this.rivalNameTag);
          if (this.rivalNameTag.material) {
            if (this.rivalNameTag.material.map) this.rivalNameTag.material.map.dispose();
            this.rivalNameTag.material.dispose();
          }
          this.rivalNameTag = null;
        }
        this.rival.dispose();
        this.rival = null;
      }
    } else {
      // In solo mode, ensure AI rival is present
      if (!this.rival && this.track && this.scene) {
        this.rival = new RivalVehicle(
          this.scene,
          this.track,
          this.particleSystem,
          this.skidmarkSystem
        );
        this.rivalNameTag = createArcadePlayerMarker('Rival AI', '⚡', '#f5b820', 2);
        if (this.rivalNameTag) {
          this.rival.model.root.add(this.rivalNameTag);
        }
      }
    }

    // Map initial 'default' placeholder car to the first player's id
    if (this.vehicles.length === 1 && this.vehicles[0].id === 'default' && list.length > 0) {
      this.vehicles[0].id = list[0].id;
    }

    const newIds = new Set(list.map((p) => p.id));
    const gridSlots = [
      [-2.2, 0.0],
      [2.2, -3.5],
      [-2.2, -7.0],
      [2.2, -10.5],
    ];

    // 1. Dispose cars for players who have disconnected or left
    const remainingVehicles = [];
    for (const entry of this.vehicles) {
      if (newIds.has(entry.id)) {
        remainingVehicles.push(entry);
      } else {
        if (entry.nameTag) {
          if (entry.vehicle?.model?.root) {
            entry.vehicle.model.root.remove(entry.nameTag);
          }
          if (entry.nameTag.material) {
            if (entry.nameTag.material.map) entry.nameTag.material.map.dispose();
            entry.nameTag.material.dispose();
          }
          entry.nameTag = null;
          entry.nameTagMeta = null;
        }
        if (entry.vehicle && entry.vehicle !== this.vehicle) {
          entry.vehicle.dispose();
        }
      }
    }

    const existingMap = new Map();
    remainingVehicles.forEach((v) => existingMap.set(v.id, v));

    // Canonical PlayPal player color palette matching server PLAYER_CONFIGS
    const NITRO_ROSTER_PALETTE = ['#FF0055', '#00F0FF', '#00FF66', '#FFE600', '#B5179E', '#FF7700'];

    // 2. Build updated vehicles list in the exact order of 'list'
    const updatedVehicles = [];
    list.forEach((p, idx) => {
      const pColor = p.color || (idx === 0 ? this.playerColor : NITRO_ROSTER_PALETTE[idx % NITRO_ROSTER_PALETTE.length]);
      const pIndex = p.playerIndex || (idx + 1);
      const pName = p.name || `Player ${idx + 1}`;
      const pAvatar = p.avatar || '🏎️';

      let entry = existingMap.get(p.id);

      if (entry) {
        // Retain existing car and race state (position, lap, checkpoints, progress)
        entry.index = idx;
        entry.playerIndex = pIndex;
        entry.name = pName;
        entry.avatar = pAvatar;
        if (p.color && p.color !== entry.color) {
          entry.color = p.color;
          entry.vehicle.setColor(p.color);
        }
      } else {
        // Naye id ke liye nayi car create karo
        let v;
        if (idx === 0 && this.vehicle && !remainingVehicles.some((rv) => rv.vehicle === this.vehicle)) {
          v = this.vehicle;
          v.setColor(pColor);
        } else {
          v = new Vehicle(
            this.scene,
            pColor,
            this.particleSystem,
            this.skidmarkSystem
          );
        }

        // Bug C fix: Spawn position (start grid slot ya mid-race join pe leader ke thoda peeche)
        if (this.track && this.track.curve) {
          if (this.raceState === 'RACING' && updatedVehicles.length > 0) {
            const refVehicle = updatedVehicles[0].vehicle;
            const refInfo = this.track.getTrackTelemetry(refVehicle.position, refVehicle.trackCache);
            if (refInfo && refInfo.trackPoint) {
              const spawnT = (refInfo.t - 0.02 + 1) % 1;
              const pt = this.track.curve.getPointAt(spawnT);
              const tang = this.track.curve.getTangentAt(spawnT).normalize();
              const head = Math.atan2(tang.x, tang.z);
              v.reset(pt.x, pt.z, head, pt.y + 0.1);
              if (this.track.resetTelemetryCache) {
                this.track.resetTelemetryCache(spawnT, v.trackCache);
              }
            } else {
              const startPt = this.track.curve.getPointAt(0);
              const tangent = this.track.curve.getTangentAt(0).normalize();
              const heading = Math.atan2(tangent.x, tangent.z);
              const up = new THREE.Vector3(0, 1, 0);
              const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();
              const slot = gridSlots[idx % gridSlots.length];
              const spawnPos = startPt.clone().addScaledVector(binormal, slot[0]).addScaledVector(tangent, slot[1]);
              v.reset(spawnPos.x, spawnPos.z, heading, spawnPos.y);
              if (this.track.resetTelemetryCache) {
                this.track.resetTelemetryCache(0, v.trackCache);
              }
            }
          } else {
            const startPt = this.track.curve.getPointAt(0);
            const tangent = this.track.curve.getTangentAt(0).normalize();
            const heading = Math.atan2(tangent.x, tangent.z);
            const up = new THREE.Vector3(0, 1, 0);
            const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();
            const slot = gridSlots[idx % gridSlots.length];
            const spawnPos = startPt.clone().addScaledVector(binormal, slot[0]).addScaledVector(tangent, slot[1]);
            v.reset(spawnPos.x, spawnPos.z, heading, spawnPos.y);
            if (this.track.resetTelemetryCache) {
              this.track.resetTelemetryCache(0, v.trackCache);
            }
          }
        }

        const trackLen = this.track?.trackLength || (this.track?.curve ? this.track.curve.getLength() : 1000);
        entry = {
          id: p.id,
          index: idx,
          playerIndex: pIndex,
          name: pName,
          avatar: pAvatar,
          color: pColor,
          vehicle: v,
          nameTag: null,
          nameTagMeta: null,
          cumulativeProgress: idx === 0 ? 0 : -(idx * 3.5) / trackLen,
          hasCrossedStartLine: idx === 0,
          checkpoints: [false, false, false],
          lap: 1,
          currentLapTime: 0,
          bestLapTime: null,
          prevT: null,
          racePosition: idx + 1,
          finished: false,
          finishTime: null,
        };
      }

      // Bug D fix: Name tag sirf tab rebuild karo jab name/avatar/color/playerIndex badle
      const shouldHaveTag = list.length > 1;
      if (shouldHaveTag) {
        const meta = entry.nameTagMeta;
        const tagChanged =
          !entry.nameTag ||
          !meta ||
          meta.name !== entry.name ||
          meta.avatar !== entry.avatar ||
          meta.color !== entry.color ||
          meta.playerIndex !== entry.playerIndex;

        if (tagChanged) {
          if (entry.nameTag) {
            if (entry.vehicle?.model?.root) entry.vehicle.model.root.remove(entry.nameTag);
            if (entry.nameTag.material) {
              if (entry.nameTag.material.map) entry.nameTag.material.map.dispose();
              entry.nameTag.material.dispose();
            }
          }
          entry.nameTag = createArcadePlayerMarker(entry.name, entry.avatar, entry.color, entry.playerIndex);
          entry.nameTagMeta = {
            name: entry.name,
            avatar: entry.avatar,
            color: entry.color,
            playerIndex: entry.playerIndex,
          };
          if (entry.vehicle?.model?.root) {
            entry.vehicle.model.root.add(entry.nameTag);
          }
        }
      } else if (entry.nameTag) {
        if (entry.vehicle?.model?.root) entry.vehicle.model.root.remove(entry.nameTag);
        if (entry.nameTag.material) {
          if (entry.nameTag.material.map) entry.nameTag.material.map.dispose();
          entry.nameTag.material.dispose();
        }
        entry.nameTag = null;
        entry.nameTagMeta = null;
      }

      updatedVehicles.push(entry);
    });

    this.vehicles = updatedVehicles;

    // Default focus: secondary display automatically locks onto Car 2 (P2)
    if (!this.isOwner && this.focusVehicleIndex === 0 && this.vehicles.length >= 2) {
      this.focusVehicleIndex = 1;
    }
    this.focusVehicleIndex = Math.max(0, Math.min(this.vehicles.length - 1, this.focusVehicleIndex));

    if (this.raceState === 'COUNTDOWN') {
      this.resetVehicle(true);
    }
  }

  getPlayerTelemetry(playerId) {
    if (!this.vehicles || !playerId) return null;
    const entry = this.vehicles.find((v) => v.id === playerId);
    if (!entry || !entry.vehicle) return null;
    return {
      speedKmh: entry.vehicle.getSpeedKmh(),
      nitro: Math.round(entry.vehicle.nitro),
    };
  }

  // Authoritative Race Snapshot for Online Multiplayer Broadcast (Mode B)
  getAuthoritativeSnapshot() {
    return {
      timestamp: Date.now(),
      raceState: this.raceState,
      countdownTimer: this.countdownTimer,
      raceTimer: this.raceTimer,
      vehicles: this.vehicles.map((e) => {
        const driftInfo = e.vehicle && typeof e.vehicle.getDriftTelemetry === 'function'
          ? e.vehicle.getDriftTelemetry()
          : { driftScore: 0 };
        return {
          id: e.id,
          playerIndex: e.playerIndex,
          color: e.color || this.playerColor,
          x: e.vehicle.position.x,
          y: e.vehicle.position.y,
          z: e.vehicle.position.z,
          heading: e.vehicle.heading,
          speed: e.vehicle.speed,
          steeringAngle: e.vehicle.steeringAngle,
          lateralVelocity: e.vehicle.lateralVelocity,
          nitro: e.vehicle.nitro,
          isNitroActive: Boolean(e.vehicle.isNitroActive),
          isDrifting: Boolean(e.vehicle.isDrifting),
          driftScore: driftInfo.driftScore || 0,
          bestLap: e.bestLapTime || null,
          finished: Boolean(e.finished),
          lap: e.lap,
          cumulativeProgress: e.cumulativeProgress,
          racePosition: e.racePosition,
        };
      }),
      rival: this.rival
        ? {
            x: this.rival.position.x,
            y: this.rival.position.y,
            z: this.rival.position.z,
            heading: this.rival.heading,
            speed: this.rival.speed,
            isDrifting: this.rival.isDrifting,
            lap: this.rival.lap,
            cumulativeProgress: this.rival.cumulativeProgress,
          }
        : null,
      results: this.results,
    };
  }

  // Applies remote snapshot on non-owner displays and online clients
  applyRemoteSnapshot(snapshot) {
    if (!snapshot) return;
    const now = performance.now();
    this.snapshotBuffer.push({ snapshot, arrivalTime: now });
    while (this.snapshotBuffer.length > 3) {
      this.snapshotBuffer.shift();
    }
    this.remoteSnapshot = snapshot;
    this.lastSnapshotTime = now;

    if (snapshot.raceState) this.raceState = snapshot.raceState;
    if (snapshot.countdownTimer !== undefined) this.countdownTimer = snapshot.countdownTimer;
    if (snapshot.raceTimer !== undefined) this.raceTimer = snapshot.raceTimer;
    if (snapshot.results) this.results = snapshot.results;
  }

  _resolveCarCollision(v1, v2) {
    if (!v1 || !v2 || v1 === v2) return;
    if (v1.invulnerableTimer > 0 || v2.invulnerableTimer > 0) return;
    const carDist = v1.position.distanceTo(v2.position);
    const minDist = 2.65;
    if (carDist < minDist && carDist > 0.001) {
      const overlap = minDist - carDist;
      const pushDirX = (v1.position.x - v2.position.x) / carDist;
      const pushDirZ = (v1.position.z - v2.position.z) / carDist;

      v1.position.x += pushDirX * overlap * 0.55;
      v1.position.z += pushDirZ * overlap * 0.55;
      v2.position.x -= pushDirX * overlap * 0.55;
      v2.position.z -= pushDirZ * overlap * 0.55;

      v1.speed = Math.max(0, v1.speed - 3.5 * this.FIXED_DT);
      v2.speed = Math.max(0, v2.speed - 3.5 * this.FIXED_DT);

      v1.lateralVelocity += pushDirX * 3.0;
      if (typeof v2.lateralVelocity === 'number') {
        v2.lateralVelocity -= pushDirX * 3.0;
      }
    }
  }

  _respawnBehindLeader(entry, leader, trackLen) {
    if (!this.track || !this.track.curve || !leader || !entry) return;

    const distBack = RESPAWN_BEHIND_LEADER_METERS;
    const tOffset = distBack / Math.max(1, trackLen);

    const targetProgress = Math.max(0, leader.cumulativeProgress - tOffset);
    let targetT = targetProgress % 1.0;
    if (targetT < 0) targetT += 1.0;

    const trackPoint = this.track.curve.getPointAt(targetT);
    const tangent = this.track.curve.getTangentAt(targetT).normalize();
    const heading = Math.atan2(tangent.x, tangent.z);

    const respawnY = trackPoint.y + 0.1;
    entry.vehicle.reset(trackPoint.x, trackPoint.z, heading, respawnY);

    const leaderSpeed = Math.max(0, leader.vehicle.speed || 0);
    const respawnSpeed = leaderSpeed * 0.60;
    entry.vehicle.speed = respawnSpeed;
    entry.vehicle.velocity.set(Math.sin(heading) * respawnSpeed, 0, Math.cos(heading) * respawnSpeed);

    entry.cumulativeProgress = targetProgress;
    entry.lap = Math.floor(targetProgress) + 1;
    entry.prevT = targetT;
    if (entry.vehicle.trackCache) {
      entry.vehicle.trackCache.hasCachedT = true;
      entry.vehicle.trackCache.cachedT = targetT;
    }

    entry.invulnerableTimer = RESPAWN_INVULNERABLE_SEC;
    entry.vehicle.invulnerableTimer = RESPAWN_INVULNERABLE_SEC;
    entry.behindThresholdTimer = 0;
    entry.vehicle.catchupMultiplier = 1.0;
  }

  _recordCarFinish(entry) {
    if (entry.finished) return;
    entry.finished = true;
    entry.finishTime = this.raceTimer;

    const driftInfo = entry.vehicle ? entry.vehicle.getDriftTelemetry() : { driftScore: 0 };
    const pos = this.results.length + 1;

    this.results.push({
      id: entry.id,
      name: entry.name,
      color: entry.color,
      avatar: entry.avatar,
      playerIndex: entry.playerIndex,
      position: pos,
      finishTime: entry.finishTime,
      bestLap: entry.bestLapTime,
      driftScore: driftInfo.driftScore || 0,
    });

    if (this.firstFinisherTime === null) {
      this.firstFinisherTime = this.raceTimer;
    }

    this._checkAllFinished();
  }

  _checkAllFinished() {
    const connectedCars = this.vehicles;
    const allCarsFinished = connectedCars.length > 0 && connectedCars.every((e) => e.finished);
    const timeoutElapsed =
      this.firstFinisherTime !== null &&
      this.raceTimer - this.firstFinisherTime >= this.FIRST_FINISHER_TIMEOUT;

    if (allCarsFinished || timeoutElapsed) {
      if (this.raceState !== 'FINISHED') {
        this.raceState = 'FINISHED';

        // Record any unfinished cars as DNF in results table
        const remaining = connectedCars
          .filter((e) => !e.finished)
          .sort((a, b) => b.cumulativeProgress - a.cumulativeProgress);

        remaining.forEach((entry) => {
          entry.finished = true;
          const driftInfo = entry.vehicle ? entry.vehicle.getDriftTelemetry() : { driftScore: 0 };
          this.results.push({
            id: entry.id,
            name: entry.name,
            color: entry.color,
            avatar: entry.avatar,
            playerIndex: entry.playerIndex,
            position: this.results.length + 1,
            finishTime: null, // Timed out / DNF
            bestLap: entry.bestLapTime,
            driftScore: driftInfo.driftScore || 0,
          });
        });
      }
    }
  }

  resetVehicle(toStart = false) {
    if (!this.vehicle || !this.track || !this.track.curve) return;

    if (toStart) {
      const startPt = this.track.curve.getPointAt(0);
      const tangent = this.track.curve.getTangentAt(0).normalize();
      const heading = Math.atan2(tangent.x, tangent.z);
      const up = new THREE.Vector3(0, 1, 0);
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

      // Staggered starting grid
      const gridSlots = [
        [-2.2, 0.0],
        [2.2, -3.5],
        [-2.2, -7.0],
        [2.2, -10.5],
      ];

      if (this.vehicles && this.vehicles.length > 0) {
        const trackLen = this.track.trackLength || (this.track.curve ? this.track.curve.getLength() : 1000);
        this.vehicles.forEach((entry, idx) => {
          const slot = gridSlots[idx % gridSlots.length];
          const spawnPos = startPt
            .clone()
            .addScaledVector(binormal, slot[0])
            .addScaledVector(tangent, slot[1]);

          entry.vehicle.reset(spawnPos.x, spawnPos.z, heading, spawnPos.y);
          entry.hasCrossedStartLine = idx === 0;
          entry.cumulativeProgress = idx === 0 ? 0 : -(idx * 3.5) / trackLen;
          entry.checkpoints = [false, false, false];
          entry.lap = 1;
          entry.currentLapTime = 0;
          entry.prevT = null;
          entry.racePosition = idx + 1;
          entry.behindThresholdTimer = 0;
          entry.invulnerableTimer = 0;
          entry.finished = false;
          entry.finishTime = null;
          if (entry.vehicle) {
            entry.vehicle.invulnerableTimer = 0;
            entry.vehicle.catchupMultiplier = 1.0;
            if (entry.vehicle.model && entry.vehicle.model.root) {
              entry.vehicle.model.root.visible = true;
            }
          }
        });
      }

      if (this.rival) {
        const rivalSlot = gridSlots[1];
        const rivalSpawnPos = startPt
          .clone()
          .addScaledVector(binormal, rivalSlot[0])
          .addScaledVector(tangent, rivalSlot[1]);
        this.rival.reset(0.005);
        this.rival.position.copy(rivalSpawnPos);
        this.rival.heading = heading;
        this.rival.updateTransform(0);
        this.rival.finished = false;
        this.rival.finishTime = null;
      }

      if (this.inputController) {
        this.inputController.resetMobileInputs();
      }

      this.followCameras.forEach((fc) => fc.reset());
    } else {
      // Place primary car at the nearest road point
      const tInfo = this.track.getTrackTelemetry(this.vehicle.position, this.vehicle.trackCache);
      if (tInfo && tInfo.trackPoint && tInfo.tangent) {
        const tangentHeading = Math.atan2(tInfo.tangent.x, tInfo.tangent.z);
        this.vehicle.reset(
          tInfo.trackPoint.x,
          tInfo.trackPoint.z,
          tangentHeading,
          tInfo.trackPoint.y + 0.1
        );
        this.vehicle.invulnerableTimer = 0;
        this.vehicle.catchupMultiplier = 1.0;
        if (this.vehicle.model && this.vehicle.model.root) {
          this.vehicle.model.root.visible = true;
        }
        this.followCameras.forEach((fc) => fc.reset());
      }
    }
    this._sharedCamPos = null;
    this._sharedCamTarget = null;
  }

  restartRace() {
    this.raceState = 'COUNTDOWN';
    this.countdownTimer = 3.5;
    this.raceTimer = 0;
    this.currentLap = 1;
    this.currentLapTime = 0;
    this.bestLapTime = null;
    this.results = [];
    this.firstFinisherTime = null;
    this.snapshotBuffer = [];
    this.remoteSnapshot = null;
    if (this.inputController) {
      this.inputController.resetMobileInputs();
    }
    if (this.driftSmoke) {
      this.driftSmoke.clear();
    }
    if (this.engineAudio) {
      this.engineAudio.setRaceActive(false);
    }
    if (this.rival) {
      this.rival.reset(0.005);
      this.rival.finished = false;
      this.rival.finishTime = null;
    }
    this.resetVehicle(true);
  }

  updateSharedCamera(dt) {
    if (!this.vehicles || this.vehicles.length === 0 || !this.camera1) return;

    const validEntries = this.vehicles.filter((e) => Boolean(e.vehicle));
    if (validEntries.length === 0) return;

    if (validEntries.length === 1) {
      if (this.followCameras[0]) {
        this.followCameras[0].update(validEntries[0].vehicle, dt);
      }
      return;
    }

    // 1) Camera heading: leader (highest cumulativeProgress) track tangent, not car heading average
    let leaderEntry = validEntries[0];
    for (let i = 1; i < validEntries.length; i++) {
      if (validEntries[i].cumulativeProgress > leaderEntry.cumulativeProgress) {
        leaderEntry = validEntries[i];
      }
    }

    let packHeading = leaderEntry.vehicle.heading;
    if (this.track && this.track.curve) {
      const leaderTelem = this.track.getTrackTelemetry(leaderEntry.vehicle.position, leaderEntry.vehicle.trackCache);
      if (leaderTelem && leaderTelem.tangent) {
        const tangentHeading = Math.atan2(leaderTelem.tangent.x, leaderTelem.tangent.z);
        if (!isNaN(tangentHeading)) {
          packHeading = tangentHeading;
        }
      }
    }
    if (isNaN(packHeading)) {
      packHeading = leaderEntry.vehicle.heading || 0;
    }

    const forwardX = Math.sin(packHeading);
    const forwardZ = Math.cos(packHeading);

    // Centroid & bounding box of all active racing cars
    const center = new THREE.Vector3();
    let minX = Infinity, maxX = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;

    validEntries.forEach((e) => {
      const v = e.vehicle;
      center.add(v.position);
      minX = Math.min(minX, v.position.x);
      maxX = Math.max(maxX, v.position.x);
      minZ = Math.min(minZ, v.position.z);
      maxZ = Math.max(maxZ, v.position.z);
    });

    center.divideScalar(validEntries.length);

    const dx = maxX - minX;
    const dz = maxZ - minZ;
    const spread = Math.sqrt(dx * dx + dz * dz);

    // 3) Dynamic zoom-out / height clamped to MAX_PACK_GAP spread
    const minCamDist = 9.5;
    const maxCamDist = 12.0 + MAX_PACK_GAP * 0.90; // ~52.5m
    const minCamHeight = 4.2;
    const maxCamHeight = 5.0 + MAX_PACK_GAP * 0.46; // ~25.7m

    const targetDist = THREE.MathUtils.clamp(9.5 + spread * 0.88, minCamDist, maxCamDist);
    const targetHeight = THREE.MathUtils.clamp(4.2 + spread * 0.44, minCamHeight, maxCamHeight);

    const desiredPos = new THREE.Vector3(
      center.x - forwardX * targetDist,
      center.y + targetHeight,
      center.z - forwardZ * targetDist
    );

    const lookTarget = new THREE.Vector3(
      center.x + forwardX * 3.8,
      center.y + 0.85,
      center.z + forwardZ * 3.8
    );

    if (!this._sharedCamPos) {
      this._sharedCamPos = desiredPos.clone();
      this._sharedCamTarget = lookTarget.clone();
    } else {
      const smoothRate = Math.min(1.0, 6.0 * dt);
      this._sharedCamPos.lerp(desiredPos, smoothRate);
      this._sharedCamTarget.lerp(lookTarget, smoothRate);
    }

    this.camera1.position.copy(this._sharedCamPos);
    this.camera1.up.set(0, 1, 0);
    this.camera1.lookAt(this._sharedCamTarget);
  }

  loop(currentTime) {
    if (!this.isRunning) return;

    this.animationFrameId = requestAnimationFrame(this.loop);

    // Delta Time Calculation
    const rawDt = (currentTime - this.lastTime) / 1000;
    this.lastTime = currentTime;
    const dt = Math.min(0.1, Math.max(0.0001, rawDt));

    // Performance FPS Counter & Adaptive Quality
    this.frameCount++;
    if (currentTime - this.lastFpsUpdate >= 500) {
      this.fps = Math.round((this.frameCount * 1000) / (currentTime - this.lastFpsUpdate));
      this.frameCount = 0;
      this.lastFpsUpdate = currentTime;

      if (this.fps < 45) {
        this.lowFpsDuration += 0.5;
        this.highFpsDuration = 0;
        if (this.lowFpsDuration >= 2.0 && this.currentQualityTier === 'high') {
          this.currentQualityTier = 'low';
          this.lowFpsDuration = 0;
          this.renderer.setPixelRatio(1.0);
          if (this.composer) {
            this.composer.setPixelRatio(1.0);
            const w = this.container.clientWidth || window.innerWidth;
            const h = this.container.clientHeight || window.innerHeight;
            this.composer.setSize(w, h);
          }
          if (this.renderTarget) {
            this.renderTarget.samples = 1;
          }
        }
      } else if (this.fps >= 55) {
        this.highFpsDuration += 0.5;
        this.lowFpsDuration = 0;
        if (this.highFpsDuration >= 3.0 && this.currentQualityTier === 'low') {
          this.currentQualityTier = 'high';
          this.highFpsDuration = 0;
          const pr = Math.min(2.0, window.devicePixelRatio || 1.0);
          this.renderer.setPixelRatio(pr);
          if (this.composer) {
            this.composer.setPixelRatio(pr);
            const w = this.container.clientWidth || window.innerWidth;
            const h = this.container.clientHeight || window.innerHeight;
            this.composer.setSize(w, h);
          }
          if (this.renderTarget) {
            this.renderTarget.samples = 4;
          }
        }
      }
    }

    // Race State & Simulation Updates
    if (!this.isPaused) {
      if (this.isOwner) {
        // Authoritative simulation host
        if (this.raceState === 'COUNTDOWN') {
          this.countdownTimer -= dt;
          if (this.countdownTimer <= 0.5) {
            this.raceState = 'RACING';
          }
        } else if (this.raceState === 'RACING') {
          if (this.countdownTimer > -2.0) {
            this.countdownTimer -= dt;
          }
          this.raceTimer += dt;
          this.currentLapTime += dt;
        } else if (this.raceState === 'FINISHED') {
          if (this.vehicle && this.vehicle.speed > 0) {
            this.vehicle.speed = Math.max(0, this.vehicle.speed - 12.0 * dt);
          }
        }

        const isInputLocked = this.raceState === 'COUNTDOWN' || this.raceState === 'FINISHED';
        this.accumulator = Math.min(this.accumulator + dt, 0.1);

        while (this.accumulator >= this.FIXED_DT) {
          const isSolo = this.vehicles.length === 1;
          for (let i = 0; i < this.vehicles.length; i++) {
            const entry = this.vehicles[i];
            if (this.raceState === 'COUNTDOWN') {
              entry.vehicle.speed = 0;
              entry.vehicle.currentThrottle = 0;
              entry.vehicle.lateralVelocity = 0;
              entry.vehicle.isDrifting = false;
            }

            const rawInput = this.inputController.getInput(entry.id, entry.playerIndex, isSolo && entry.index === 0);
            let input = isInputLocked
              ? { throttle: 0, brake: 0, steer: rawInput.steer, nitro: false, drift: false }
              : rawInput;

            // 2) Finish handling: finished car coasts/brakes gently to a stop while others race
            if (entry.finished) {
              input = { throttle: 0, brake: 0.65, steer: 0, nitro: false, drift: false };
              entry.vehicle.speed = Math.max(0, entry.vehicle.speed - 12.0 * this.FIXED_DT);
              entry.vehicle.currentThrottle = 0;
              entry.vehicle.isDrifting = false;
              entry.vehicle.isNitroActive = false;
            }

            entry.vehicle.update(this.FIXED_DT, input, this.track);

            if (this.driftSmoke && (entry.vehicle.isDrifting || (input && input.brake > 0.5 && Math.abs(entry.vehicle.speed) > 8.0))) {
              const rearL = new THREE.Vector3(-0.94, 0.05, -1.35)
                .applyAxisAngle(new THREE.Vector3(0, 1, 0), entry.vehicle.heading)
                .add(entry.vehicle.position);
              const rearR = new THREE.Vector3(0.94, 0.05, -1.35)
                .applyAxisAngle(new THREE.Vector3(0, 1, 0), entry.vehicle.heading)
                .add(entry.vehicle.position);
              const driftIntensity = entry.vehicle.isDrifting
                ? Math.min(1.0, Math.max(0.3, Math.abs(entry.vehicle.lateralVelocity || 0) / 6.0))
                : 0.45;
              this.driftSmoke.emit(rearL, driftIntensity, entry.vehicle.speed);
              this.driftSmoke.emit(rearR, driftIntensity, entry.vehicle.speed);
            }

            if (this.track && this.track.curve) {
              const pInfo = this.track.getTrackTelemetry(entry.vehicle.position, entry.vehicle.trackCache);
              if (pInfo) {
                if (pInfo.t >= 0.20 && pInfo.t < 0.40) entry.checkpoints[0] = true;
                if (pInfo.t >= 0.45 && pInfo.t < 0.65) entry.checkpoints[1] = true;
                if (pInfo.t >= 0.70 && pInfo.t < 0.90) entry.checkpoints[2] = true;

                // 1) Start ranking fix: detect start line crossing on lap 1
                if (!entry.hasCrossedStartLine) {
                  if (entry.prevT !== null && entry.prevT > 0.85 && pInfo.t < 0.15) {
                    entry.hasCrossedStartLine = true;
                  }
                }

                if (entry.prevT !== null && entry.prevT > 0.85 && pInfo.t < 0.15) {
                  if (entry.checkpoints[0] && entry.checkpoints[1] && entry.checkpoints[2]) {
                    if (entry.bestLapTime === null || entry.currentLapTime < entry.bestLapTime) {
                      entry.bestLapTime = entry.currentLapTime;
                    }
                    entry.currentLapTime = 0;
                    entry.lap++;
                    entry.checkpoints = [false, false, false];

                    // Per-car finish check
                    if (entry.lap > this.TOTAL_LAPS && !entry.finished) {
                      this._recordCarFinish(entry);
                    }
                  }
                }
                entry.prevT = pInfo.t;

                // 1) Signed progress on lap 1 when car has not crossed start line
                let effectiveT = pInfo.t;
                if (entry.lap === 1 && !entry.hasCrossedStartLine && pInfo.t > 0.80) {
                  effectiveT = pInfo.t - 1.0;
                }
                entry.cumulativeProgress = (Math.max(1, entry.lap) - 1) + effectiveT;
              }
            }
          }

          if (!this.isMultiplayer && this.rival) {
            if (this.raceState === 'COUNTDOWN') {
              this.rival.speed = 0;
            } else if (this.raceState === 'RACING') {
              const playerProgress = this.vehicles[0]?.cumulativeProgress || 0;
              if (this.rival.finished) {
                this.rival.speed = Math.max(0, this.rival.speed - 12.0 * this.FIXED_DT);
                this.rival.updateTransform(this.FIXED_DT);
              } else {
                this.rival.update(this.FIXED_DT, playerProgress);

                if (this.rival.lap > this.TOTAL_LAPS && !this.rival.finished) {
                  this.rival.finished = true;
                  this.rival.finishTime = this.raceTimer;
                  this.results.push({
                    id: 'rival_ai',
                    name: 'Rival AI',
                    color: '#f5b820',
                    avatar: '⚡',
                    playerIndex: 2,
                    position: this.results.length + 1,
                    finishTime: this.rival.finishTime,
                    bestLap: null,
                    driftScore: 0,
                  });
                  if (this.firstFinisherTime === null) {
                    this.firstFinisherTime = this.raceTimer;
                  }
                  this._checkAllFinished();
                }
              }
            } else if (this.raceState === 'FINISHED') {
              this.rival.speed = Math.max(0, this.rival.speed - 12.0 * this.FIXED_DT);
            }

            if (this.vehicles[0]?.vehicle) {
              this._resolveCarCollision(this.vehicles[0].vehicle, this.rival);
            }
          }

          // Check first-finisher 20s timeout in RACING state
          if (this.raceState === 'RACING' && this.firstFinisherTime !== null) {
            this._checkAllFinished();
          }

          // 1) Relative rankings: COUNTDOWN strictly uses grid order; RACING uses progress/finish times
          if (this.raceState === 'COUNTDOWN') {
            const sorted = [...this.vehicles].sort((a, b) => a.playerIndex - b.playerIndex);
            sorted.forEach((e, rIdx) => {
              e.racePosition = rIdx + 1;
            });
            if (!this.isMultiplayer && this.rival && this.vehicles[0]) {
              this.vehicles[0].racePosition = 1;
            }
          } else {
            if (!this.isMultiplayer && this.rival && this.vehicles[0]) {
              const pProg = this.vehicles[0].cumulativeProgress;
              const rProg = this.rival.cumulativeProgress;
              this.vehicles[0].racePosition = pProg >= rProg ? 1 : 2;
            } else {
              const sorted = [...this.vehicles].sort((a, b) => {
                if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
                if (a.finished) return -1;
                if (b.finished) return 1;
                return b.cumulativeProgress - a.cumulativeProgress;
              });
              sorted.forEach((e, rIdx) => {
                e.racePosition = rIdx + 1;
              });
            }
          }

          // Pack rubber-banding & auto-catchup (party multiplayer)
          if (this.vehicles.length >= 2 && this.track && this.track.curve && this.raceState === 'RACING') {
            const trackLen = this.track.trackLength || (this.track.curve ? this.track.curve.getLength() : 1000);

            let leader = this.vehicles[0];
            for (let i = 1; i < this.vehicles.length; i++) {
              if (this.vehicles[i].cumulativeProgress > leader.cumulativeProgress) {
                leader = this.vehicles[i];
              }
            }

            for (let i = 0; i < this.vehicles.length; i++) {
              const entry = this.vehicles[i];
              if (entry === leader) {
                entry.vehicle.catchupMultiplier = 1.0;
                entry.behindThresholdTimer = 0;
                continue;
              }

              const progressDiff = leader.cumulativeProgress - entry.cumulativeProgress;
              const trackGap = Math.max(0, progressDiff * trackLen);

              // 2a) Soft catch-up boost: speed cap +10% when gap > 30m
              if (trackGap > CATCHUP_BOOST_GAP) {
                entry.vehicle.catchupMultiplier = 1.10;
              } else {
                entry.vehicle.catchupMultiplier = 1.0;
              }

              // 2b) Auto-respawn: if gap > MAX_PACK_GAP + 15m (60m) for >= 2.0s
              if (trackGap > RESPAWN_GAP_THRESHOLD) {
                entry.behindThresholdTimer = (entry.behindThresholdTimer || 0) + this.FIXED_DT;
                if (entry.behindThresholdTimer >= RESPAWN_DELAY_SEC) {
                  entry.behindThresholdTimer = 0;
                  this._respawnBehindLeader(entry, leader, trackLen);
                }
              } else {
                entry.behindThresholdTimer = 0;
              }
            }
          }

          // Player vs Player collision resolution
          for (let i = 0; i < this.vehicles.length; i++) {
            const v1 = this.vehicles[i].vehicle;
            for (let j = i + 1; j < this.vehicles.length; j++) {
              this._resolveCarCollision(v1, this.vehicles[j].vehicle);
            }
          }

          this.particleSystem.update(this.FIXED_DT);
          this.skidmarkSystem.update(this.FIXED_DT);
          if (this.driftSmoke) {
            this.driftSmoke.update(this.FIXED_DT);
          }
          this.accumulator -= this.FIXED_DT;
        }
      } else {
        // Non-owner / Online Participant: Smoothly interpolate buffered authoritative snapshots
        if (this.snapshotBuffer && this.snapshotBuffer.length > 0) {
          // Render at ~100ms in the past of relative arrival times (handles clock skew across devices)
          const renderTime = performance.now() - 100;
          let prev = this.snapshotBuffer[0];
          let next = this.snapshotBuffer[this.snapshotBuffer.length - 1];
          let alpha = 1.0;

          if (this.snapshotBuffer.length === 1) {
            prev = this.snapshotBuffer[0];
            next = this.snapshotBuffer[0];
            alpha = 1.0;
          } else {
            let foundBracket = false;
            for (let i = 0; i < this.snapshotBuffer.length - 1; i++) {
              const b0 = this.snapshotBuffer[i];
              const b1 = this.snapshotBuffer[i + 1];
              if (renderTime >= b0.arrivalTime && renderTime <= b1.arrivalTime) {
                prev = b0;
                next = b1;
                const span = b1.arrivalTime - b0.arrivalTime;
                alpha = span > 0 ? (renderTime - b0.arrivalTime) / span : 1.0;
                foundBracket = true;
                break;
              }
            }

            if (!foundBracket) {
              if (renderTime < this.snapshotBuffer[0].arrivalTime) {
                // Older than oldest buffer item: clamp to oldest
                prev = this.snapshotBuffer[0];
                next = this.snapshotBuffer[0];
                alpha = 0.0;
              } else {
                // Newer than latest buffer item: clamp extrapolation strictly to latest
                prev = this.snapshotBuffer[this.snapshotBuffer.length - 1];
                next = prev;
                alpha = 1.0;
              }
            }
          }

          // Extrapolation clamp: clamp alpha between 0.0 and 1.0
          alpha = Math.max(0.0, Math.min(1.0, alpha));

          const sA = prev.snapshot;
          const sB = next.snapshot;

          if (sB && sB.vehicles) {
            sB.vehicles.forEach((rvNext) => {
              const localEntry = this.vehicles.find((e) => e.id === rvNext.id || e.playerIndex === rvNext.playerIndex);
              if (!localEntry || !localEntry.vehicle) return;

              const rvPrev = (sA && sA.vehicles)
                ? sA.vehicles.find((e) => e.id === rvNext.id || e.playerIndex === rvNext.playerIndex) || rvNext
                : rvNext;

              // Synchronize car color across remote displays
              if (rvNext.color && localEntry.color !== rvNext.color) {
                localEntry.color = rvNext.color;
                if (localEntry.vehicle && typeof localEntry.vehicle.setColor === 'function') {
                  localEntry.vehicle.setColor(rvNext.color);
                }
              }

              // 1. Position interpolation
              const interpX = rvPrev.x + (rvNext.x - rvPrev.x) * alpha;
              const interpY = rvPrev.y + (rvNext.y - rvPrev.y) * alpha;
              const interpZ = rvPrev.z + (rvNext.z - rvPrev.z) * alpha;
              localEntry.vehicle.position.set(interpX, interpY, interpZ);

              // 2. Heading interpolation (shortest angular path)
              const diffHeading = Math.atan2(Math.sin(rvNext.heading - rvPrev.heading), Math.cos(rvNext.heading - rvPrev.heading));
              localEntry.vehicle.heading = rvPrev.heading + diffHeading * alpha;

              // 3. Speed, steering, and lateral velocity interpolation
              localEntry.vehicle.speed = rvPrev.speed + (rvNext.speed - rvPrev.speed) * alpha;
              localEntry.vehicle.steeringAngle = rvPrev.steeringAngle + (rvNext.steeringAngle - rvPrev.steeringAngle) * alpha;
              localEntry.vehicle.lateralVelocity = (rvPrev.lateralVelocity || 0) + ((rvNext.lateralVelocity || 0) - (rvPrev.lateralVelocity || 0)) * alpha;

              // 4. Dynamic & status telemetry from authoritative snapshot
              localEntry.vehicle.isNitroActive = Boolean(rvNext.isNitroActive);
              localEntry.vehicle.isDrifting = Boolean(rvNext.isDrifting);
              localEntry.vehicle.nitro = rvNext.nitro ?? 100;
              localEntry.vehicle.driftScore = rvNext.driftScore || 0;
              localEntry.bestLapTime = rvNext.bestLap || null;
              localEntry.finished = Boolean(rvNext.finished);
              localEntry.lap = rvNext.lap ?? localEntry.lap;
              localEntry.cumulativeProgress = rvNext.cumulativeProgress ?? localEntry.cumulativeProgress;
              localEntry.racePosition = rvNext.racePosition ?? localEntry.racePosition;

              // 5. Transform 3D Model
              if (localEntry.vehicle.model && localEntry.vehicle.model.root) {
                localEntry.vehicle.model.root.position.copy(localEntry.vehicle.position);
                localEntry.vehicle.model.root.rotation.y = localEntry.vehicle.heading;
                if (localEntry.vehicle.model.frontLeftPivot && localEntry.vehicle.model.frontRightPivot) {
                  localEntry.vehicle.model.frontLeftPivot.rotation.y = localEntry.vehicle.steeringAngle;
                  localEntry.vehicle.model.frontRightPivot.rotation.y = localEntry.vehicle.steeringAngle;
                }

                // 6. Wheel spin from speed (v = omega * r, r = 0.38)
                const wheelRotDelta = (localEntry.vehicle.speed * dt) / 0.38;
                if (localEntry.vehicle.model.frontLeftWheel) {
                  localEntry.vehicle.model.frontLeftWheel.rotation.x += wheelRotDelta;
                  localEntry.vehicle.model.frontRightWheel.rotation.x += wheelRotDelta;
                  localEntry.vehicle.model.rearLeftWheel.rotation.x += wheelRotDelta;
                  localEntry.vehicle.model.rearRightWheel.rotation.x += wheelRotDelta;
                }

                // 7. Visual Nitro Flames
                const showFlames = localEntry.vehicle.isNitroActive;
                if (localEntry.vehicle.model.flameL && localEntry.vehicle.model.flameR) {
                  localEntry.vehicle.model.flameL.visible = showFlames;
                  localEntry.vehicle.model.flameR.visible = showFlames;
                  if (showFlames) {
                    const flicker = 0.85 + Math.random() * 0.35;
                    localEntry.vehicle.model.flameL.scale.set(flicker, flicker, flicker * (1.1 + Math.random() * 0.4));
                    localEntry.vehicle.model.flameR.scale.copy(localEntry.vehicle.model.flameL.scale);
                    if (localEntry.vehicle.model.nitroFlameMaterial) {
                      localEntry.vehicle.model.nitroFlameMaterial.opacity = 0.95;
                    }
                  }
                }

                // 8. Visual Tire Smoke & Skidmarks during drift
                if (localEntry.vehicle.isDrifting) {
                  const rearL = new THREE.Vector3(-0.94, 0.05, -1.35)
                    .applyAxisAngle(new THREE.Vector3(0, 1, 0), localEntry.vehicle.heading)
                    .add(localEntry.vehicle.position);
                  const rearR = new THREE.Vector3(0.94, 0.05, -1.35)
                    .applyAxisAngle(new THREE.Vector3(0, 1, 0), localEntry.vehicle.heading)
                    .add(localEntry.vehicle.position);

                  if (this.driftSmoke) {
                    const driftIntensity = Math.min(1.0, Math.max(0.3, Math.abs(localEntry.vehicle.lateralVelocity || 0) / 6.0));
                    this.driftSmoke.emit(rearL, driftIntensity, localEntry.vehicle.speed);
                    this.driftSmoke.emit(rearR, driftIntensity, localEntry.vehicle.speed);
                  }

                  if (this.particleSystem && Math.random() < 0.4) {
                    this.particleSystem.emitSmoke(rearL.x, rearL.y, rearL.z, null, 0.5);
                    this.particleSystem.emitSmoke(rearR.x, rearR.y, rearR.z, null, 0.5);
                  }

                  if (this.skidmarkSystem) {
                    this.skidmarkSystem.addSkidmark(rearL, rearR, localEntry.vehicle.heading, 0.8);
                  }
                }
              }
            });

            // Interpolate rival if present
            if (sB.rival && this.rival) {
              const rNext = sB.rival;
              const rPrev = (sA && sA.rival) ? sA.rival : rNext;
              const rInterpX = rPrev.x + (rNext.x - rPrev.x) * alpha;
              const rInterpY = rPrev.y + (rNext.y - rPrev.y) * alpha;
              const rInterpZ = rPrev.z + (rNext.z - rPrev.z) * alpha;
              this.rival.position.set(rInterpX, rInterpY, rInterpZ);
              const diffRival = Math.atan2(Math.sin(rNext.heading - rPrev.heading), Math.cos(rNext.heading - rPrev.heading));
              this.rival.heading = rPrev.heading + diffRival * alpha;
              this.rival.speed = rPrev.speed + (rNext.speed - rPrev.speed) * alpha;
              this.rival.lap = rNext.lap;
              this.rival.cumulativeProgress = rNext.cumulativeProgress;
              this.rival.updateTransform(dt);
            }
          }
        }
        this.particleSystem.update(dt);
        this.skidmarkSystem.update(dt);
        if (this.driftSmoke) {
          this.driftSmoke.update(dt);
        }
      }

      // Invulnerable ghost flicker visual handling
      for (let i = 0; i < this.vehicles.length; i++) {
        const entry = this.vehicles[i];
        if (entry.invulnerableTimer > 0) {
          entry.invulnerableTimer = Math.max(0, entry.invulnerableTimer - dt);
          if (entry.vehicle) {
            entry.vehicle.invulnerableTimer = entry.invulnerableTimer;
            if (entry.vehicle.model && entry.vehicle.model.root) {
              const isFlickerOn = Math.floor(entry.invulnerableTimer * 12) % 2 === 0;
              entry.vehicle.model.root.visible = entry.invulnerableTimer <= 0 || isFlickerOn;
            }
          }
        } else if (entry.vehicle && entry.vehicle.model && entry.vehicle.model.root && !entry.vehicle.model.root.visible) {
          entry.vehicle.model.root.visible = true;
        }
      }

      // Camera Updates
      if (this.viewMode === 'shared' && this.vehicles.length >= 2) {
        this.updateSharedCamera(dt);
      } else {
        for (let i = 0; i < this.vehicles.length; i++) {
          if (this.followCameras[i]) {
            this.followCameras[i].update(this.vehicles[i].vehicle, dt);
          }
        }
      }

      // Shadow frustum tracking
      let leaderEntry = this.vehicles[0];
      for (let i = 1; i < this.vehicles.length; i++) {
        if (this.vehicles[i].cumulativeProgress > leaderEntry.cumulativeProgress) {
          leaderEntry = this.vehicles[i];
        }
      }
      if (this.track && typeof this.track.updateShadows === 'function') {
        this.track.updateShadows(leaderEntry.vehicle.position);
      }
    }

    // Procedural Web Audio Update (Synthesizes RPM, exhaust transients, tire slip & wind for focused car)
    if (this.engineAudio) {
      const isRaceActive = this.raceState === 'RACING';
      this.engineAudio.setRaceActive(isRaceActive);
      this.engineAudio.setPaused(this.isPaused);

      const focusIdx = Math.max(0, Math.min(this.vehicles.length - 1, this.focusVehicleIndex ?? 0));
      const focusedEntry = this.vehicles[focusIdx] || this.vehicles[0];
      if (focusedEntry && focusedEntry.vehicle) {
        const v = focusedEntry.vehicle;
        this.engineAudio.update({
          speedMps: v.speed || 0,
          throttle: v.currentThrottle || 0,
          isDrifting: Boolean(v.isDrifting),
          lateralSpeed: v.lateralVelocity || 0,
          isNitroActive: Boolean(v.isNitroActive),
        }, dt);
      }
    }

    // Render 3D Frame: Dynamic Multi-Viewport Architecture for 1, 2, 3, or 4 Players
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const numPlayers = Math.min(4, this.vehicles.length);

    const isSplitScreen =
      this.isMultiplayer &&
      numPlayers >= 2 &&
      (this.viewMode === 'split' || this.viewMode === 'vertical' || this.viewMode === 'horizontal');

    if (isSplitScreen) {
      this.renderer.setScissorTest(true);

      if (numPlayers === 2) {
        if (this.viewMode === 'horizontal') {
          // Horizontal Split: Top (P1) and Bottom (P2)
          const halfH = Math.floor(height / 2);

          // Bottom Viewport (P2)
          this.renderer.setViewport(0, 0, width, halfH);
          this.renderer.setScissor(0, 0, width, halfH);
          const cam2 = this.cameras[1];
          cam2.aspect = width / halfH;
          cam2.updateProjectionMatrix();
          this.renderer.render(this.scene, cam2);

          // Top Viewport (P1)
          this.renderer.setViewport(0, halfH, width, height - halfH);
          this.renderer.setScissor(0, halfH, width, height - halfH);
          const cam1 = this.cameras[0];
          cam1.aspect = width / (height - halfH);
          cam1.updateProjectionMatrix();
          this.renderer.render(this.scene, cam1);
        } else {
          // Vertical Split: Left (P1) and Right (P2)
          const halfW = Math.floor(width / 2);

          // Left Viewport (P1)
          this.renderer.setViewport(0, 0, halfW, height);
          this.renderer.setScissor(0, 0, halfW, height);
          const cam1 = this.cameras[0];
          cam1.aspect = halfW / height;
          cam1.updateProjectionMatrix();
          this.renderer.render(this.scene, cam1);

          // Right Viewport (P2)
          this.renderer.setViewport(halfW, 0, width - halfW, height);
          this.renderer.setScissor(halfW, 0, width - halfW, height);
          const cam2 = this.cameras[1];
          cam2.aspect = (width - halfW) / height;
          cam2.updateProjectionMatrix();
          this.renderer.render(this.scene, cam2);
        }
      } else if (numPlayers === 3) {
        // 3-Player Dynamic Layout: Top Full Width (P1), Bottom-Left (P2), Bottom-Right (P3)
        const halfH = Math.floor(height / 2);
        const halfW = Math.floor(width / 2);

        // Bottom Left (P2)
        this.renderer.setViewport(0, 0, halfW, halfH);
        this.renderer.setScissor(0, 0, halfW, halfH);
        const cam2 = this.cameras[1];
        cam2.aspect = halfW / halfH;
        cam2.updateProjectionMatrix();
        this.renderer.render(this.scene, cam2);

        // Bottom Right (P3)
        this.renderer.setViewport(halfW, 0, width - halfW, halfH);
        this.renderer.setScissor(halfW, 0, width - halfW, halfH);
        const cam3 = this.cameras[2];
        cam3.aspect = (width - halfW) / halfH;
        cam3.updateProjectionMatrix();
        this.renderer.render(this.scene, cam3);

        // Top Full Width (P1)
        this.renderer.setViewport(0, halfH, width, height - halfH);
        this.renderer.setScissor(0, halfH, width, height - halfH);
        const cam1 = this.cameras[0];
        cam1.aspect = width / (height - halfH);
        cam1.updateProjectionMatrix();
        this.renderer.render(this.scene, cam1);
      } else if (numPlayers === 4) {
        // 4-Player 2x2 Grid Layout: Top-Left (P1), Top-Right (P2), Bottom-Left (P3), Bottom-Right (P4)
        const halfW = Math.floor(width / 2);
        const halfH = Math.floor(height / 2);

        // Bottom-Left (P3)
        this.renderer.setViewport(0, 0, halfW, halfH);
        this.renderer.setScissor(0, 0, halfW, halfH);
        const cam3 = this.cameras[2];
        cam3.aspect = halfW / halfH;
        cam3.updateProjectionMatrix();
        this.renderer.render(this.scene, cam3);

        // Bottom-Right (P4)
        this.renderer.setViewport(halfW, 0, width - halfW, halfH);
        this.renderer.setScissor(halfW, 0, width - halfW, halfH);
        const cam4 = this.cameras[3];
        cam4.aspect = (width - halfW) / halfH;
        cam4.updateProjectionMatrix();
        this.renderer.render(this.scene, cam4);

        // Top-Left (P1)
        this.renderer.setViewport(0, halfH, halfW, height - halfH);
        this.renderer.setScissor(0, halfH, halfW, height - halfH);
        const cam1 = this.cameras[0];
        cam1.aspect = halfW / (height - halfH);
        cam1.updateProjectionMatrix();
        this.renderer.render(this.scene, cam1);

        // Top-Right (P2)
        this.renderer.setViewport(halfW, halfH, width - halfW, height - halfH);
        this.renderer.setScissor(halfW, halfH, width - halfW, height - halfH);
        const cam2 = this.cameras[1];
        cam2.aspect = (width - halfW) / (height - halfH);
        cam2.updateProjectionMatrix();
        this.renderer.render(this.scene, cam2);
      }

      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, width, height);
    } else {
      // Single Screen (Solo, Dedicated/My Car, or Shared Chase Mode in Party Mode)
      this.renderer.setViewport(0, 0, width, height);
      this.renderer.setScissorTest(false);

      let activeCam = this.cameras[0];
      if (this.viewMode === 'shared' && this.vehicles.length >= 2) {
        activeCam = this.camera1;
      } else {
        const focusIdx = Math.max(0, Math.min(this.cameras.length - 1, this.focusVehicleIndex));
        activeCam = this.cameras[focusIdx] || this.cameras[0];
      }

      activeCam.aspect = width / height;
      activeCam.updateProjectionMatrix();
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, activeCam);
      }
    }

    // Telemetry Callback for HUD (15 Hz)
    if (
      typeof this.onTelemetryUpdate === 'function' &&
      currentTime - this.lastTelemetryUpdate >= this.telemetryIntervalMs
    ) {
      this.lastTelemetryUpdate = currentTime;
      const renderInfo = this.renderer.info.render;

      let countdownText = null;
      if (this.countdownTimer > 2.5) countdownText = '3';
      else if (this.countdownTimer > 1.5) countdownText = '2';
      else if (this.countdownTimer > 0.5) countdownText = '1';
      else if (this.countdownTimer > -0.8) countdownText = 'GO!';

      const formatTime = (seconds) => {
        if (seconds === null || seconds === undefined || isNaN(seconds)) return '--:--.--';
        const m = Math.floor(seconds / 60);
        const s = Math.floor(seconds % 60);
        const ms = Math.floor((seconds % 1) * 100);
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
      };

      const playersTelem = this.vehicles.map((e) => {
        const driftInfo = e.vehicle.getDriftTelemetry();
        const pInfo = this.track && this.track.curve ? this.track.getTrackTelemetry(e.vehicle.position, e.vehicle.trackCache) : null;
        return {
          id: e.id,
          playerIndex: e.playerIndex,
          name: e.name,
          color: e.color,
          avatar: e.avatar,
          speedKmh: e.vehicle.getSpeedKmh(),
          nitro: Math.round(e.vehicle.nitro),
          isNitroActive: e.vehicle.isNitroActive,
          isReversing: e.vehicle.speed < -0.5,
          isDrifting: driftInfo.isDrifting,
          driftScore: driftInfo.driftScore,
          driftMultiplier: driftInfo.driftMultiplier,
          lap: Math.min(this.TOTAL_LAPS, e.lap),
          racePosition: e.racePosition,
          trackProgress: Math.round((pInfo?.t || 0) * 100),
          bestLapTime: e.bestLapTime,
          bestLapTimeFormatted: formatTime(e.bestLapTime),
          steerAngle: e.vehicle.steeringAngle || 0,
          steerInput: this.inputController ? (this.inputController.getInput(e.id, e.playerIndex).steer || 0) : 0,
          minimapCoord: this.track ? this.track.getMinimapCoord(e.vehicle.position) : { x: 80, y: 80 },
          finished: e.finished || false,
          finishTime: e.finishTime || null,
          finishTimeFormatted: e.finishTime ? formatTime(e.finishTime) : null,
        };
      });

      const focusIndex = Math.max(0, Math.min(this.vehicles.length - 1, this.focusVehicleIndex));
      const focusEntry = this.vehicles[focusIndex] || this.vehicles[0];
      const focusDrift = focusEntry ? focusEntry.vehicle.getDriftTelemetry() : { isDrifting: false, driftScore: 0, driftMultiplier: 1.0, driftComboActive: false };
      const focusInfo = this.track && this.track.curve && focusEntry ? this.track.getTrackTelemetry(focusEntry.vehicle.position, focusEntry.vehicle.trackCache) : null;

      if (!this.isMultiplayer && this.rival && focusEntry) {
        const rivalRank = focusEntry.racePosition === 1 ? 2 : 1;
        playersTelem.push({
          id: 'rival_ai',
          playerIndex: 2,
          name: 'Rival AI',
          color: '#f5b820',
          avatar: '⚡',
          speedKmh: this.rival.getSpeedKmh(),
          nitro: 100,
          isNitroActive: false,
          isReversing: false,
          isDrifting: this.rival.isDrifting,
          driftScore: 0,
          driftMultiplier: 1.0,
          lap: Math.min(this.TOTAL_LAPS, this.rival.lap),
          racePosition: rivalRank,
          trackProgress: Math.round(this.rival.t * 100),
          bestLapTime: null,
          bestLapTimeFormatted: '--:--.--',
          minimapCoord: this.track ? this.track.getMinimapCoord(this.rival.position) : { x: 80, y: 80 },
        });
      }

      // 4) Off-screen indicators for shared camera mode
      const offscreenList = [];
      if (this.viewMode === 'shared' && this.vehicles && this.vehicles.length >= 2 && this.camera1) {
        _projScreenMatrix.multiplyMatrices(this.camera1.projectionMatrix, this.camera1.matrixWorldInverse);
        _frustum.setFromProjectionMatrix(_projScreenMatrix);
        this.camera1.getWorldDirection(_camForward);

        for (let i = 0; i < this.vehicles.length; i++) {
          const entry = this.vehicles[i];
          if (!entry.vehicle) continue;

          _tempVec.copy(entry.vehicle.position);
          _tempVec.y += 0.8;

          if (!_frustum.containsPoint(_tempVec)) {
            const projected = _tempVec.clone().project(this.camera1);
            const toCar = _tempVec.clone().sub(this.camera1.position);
            const isBehind = _camForward.dot(toCar) <= 0;

            let ndcX = projected.x;
            let ndcY = projected.y;

            if (isBehind) {
              ndcX = -ndcX;
              ndcY = -ndcY;
              if (Math.abs(ndcX) < 0.001 && Math.abs(ndcY) < 0.001) {
                ndcY = -1.0;
              }
            }

            const maxNdcX = 0.92;
            const maxNdcY = 0.85;
            const scale = Math.max(Math.abs(ndcX) / maxNdcX, Math.abs(ndcY) / maxNdcY, 1.0);
            const clampedX = Number((ndcX / scale).toFixed(3));
            const clampedY = Number((ndcY / scale).toFixed(3));

            const angleRad = Math.atan2(-clampedY, clampedX);
            const angleDeg = Math.round((angleRad * 180) / Math.PI);

            offscreenList.push({
              id: entry.id,
              color: entry.color || '#38bdf8',
              playerIndex: entry.playerIndex,
              ndcX: clampedX,
              ndcY: clampedY,
              angleDeg,
            });
          }
        }
      }

      this.onTelemetryUpdate({
        speedKmh: focusEntry ? focusEntry.vehicle.getSpeedKmh() : 0,
        nitro: focusEntry ? Math.round(focusEntry.vehicle.nitro) : 100,
        isNitroActive: focusEntry ? focusEntry.vehicle.isNitroActive : false,
        fps: this.fps,
        drawCalls: renderInfo.calls,
        triangles: renderInfo.triangles,
        isReversing: focusEntry ? focusEntry.vehicle.speed < -0.5 : false,
        isDrifting: focusDrift.isDrifting,
        driftScore: focusDrift.driftScore,
        driftMultiplier: focusDrift.driftMultiplier,
        driftComboActive: focusDrift.driftComboActive,
        raceState: this.raceState,
        countdown: countdownText,
        raceTime: this.raceTimer,
        raceTimeFormatted: formatTime(this.raceTimer),
        bestLapTime: focusEntry ? focusEntry.bestLapTime : null,
        bestLapTimeFormatted: formatTime(focusEntry ? focusEntry.bestLapTime : null),
        lap: focusEntry ? Math.min(this.TOTAL_LAPS, focusEntry.lap) : 1,
        totalLaps: this.TOTAL_LAPS,
        racePosition: focusEntry ? focusEntry.racePosition : 1,
        trackProgress: Math.round((focusInfo?.t || 0) * 100),
        steerAngle: focusEntry ? focusEntry.vehicle.steeringAngle : 0,
        steerInput: focusEntry && this.inputController ? this.inputController.getInput(focusEntry.id, focusEntry.playerIndex, true).steer : 0,
        isMultiplayer: this.isMultiplayer,
        viewMode: this.viewMode,
        cameraMode: this.cameraMode,
        focusVehicleIndex: focusIndex,
        focusedPlayer: focusEntry ? {
          id: focusEntry.id,
          playerIndex: focusEntry.playerIndex,
          name: focusEntry.name,
          color: focusEntry.color,
          avatar: focusEntry.avatar,
        } : null,
        playersTelemetry: playersTelem,
        results: this.results || [],
        offscreen: offscreenList,
        minimap: {
          points: this.track ? this.track.getMinimapPoints() : [],
          player: this.track && focusEntry ? this.track.getMinimapCoord(focusEntry.vehicle.position) : { x: 80, y: 80 },
          playerAngle: focusEntry ? focusEntry.vehicle.heading : 0,
        },
      });
    }
  }

  stop() {
    this.isRunning = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this.handleResize);

    if (this.renderer?.domElement) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    }

    if (this.inputController) {
      this.inputController.dispose();
      this.inputController = null;
    }

    if (this.vehicles) {
      this.vehicles.forEach((e) => {
        if (e.nameTag && e.vehicle?.model?.root) {
          e.vehicle.model.root.remove(e.nameTag);
          if (e.nameTag.material) {
            if (e.nameTag.material.map) e.nameTag.material.map.dispose();
            e.nameTag.material.dispose();
          }
        }
        if (e.vehicle) e.vehicle.dispose();
      });
      this.vehicles = [];
    }

    if (this.rival) {
      if (this.rivalNameTag && this.rival.model?.root) {
        this.rival.model.root.remove(this.rivalNameTag);
        if (this.rivalNameTag.material) {
          if (this.rivalNameTag.material.map) this.rivalNameTag.material.map.dispose();
          this.rivalNameTag.material.dispose();
        }
      }
      this.rival.dispose();
      this.rival = null;
    }

    if (this.track && typeof this.track.dispose === 'function') {
      this.track.dispose();
    }

    if (this.particleSystem && typeof this.particleSystem.dispose === 'function') {
      this.particleSystem.dispose();
    }

    if (this.skidmarkSystem && typeof this.skidmarkSystem.dispose === 'function') {
      this.skidmarkSystem.dispose();
    }

    if (this.driftSmoke && typeof this.driftSmoke.dispose === 'function') {
      this.driftSmoke.dispose();
      this.driftSmoke = null;
    }

    if (this.engineAudio && typeof this.engineAudio.dispose === 'function') {
      this.engineAudio.dispose();
      this.engineAudio = null;
    }

    if (this.composer) {
      this.composer.dispose();
    }

    if (this.renderTarget) {
      this.renderTarget.dispose();
    }

    if (this.environmentTexture) {
      this.environmentTexture.dispose();
    }

    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement && this.renderer.domElement.parentNode) {
        this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
      }
    }
  }
}
