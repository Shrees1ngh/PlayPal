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
    playerColor = '#9a6bb2',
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

    // View Mode for Party Multiplayer: 'shared' (Default) | 'split' | 'vertical' | 'horizontal'
    this.viewMode = 'shared';
    this.isMultiplayer = false;

    // Remote snapshot interpolation buffer (for non-owner / online client mode)
    this.remoteSnapshot = null;
    this.lastSnapshotTime = 0;

    // Race State Machine
    this.TOTAL_LAPS = 3;
    this.raceState = 'COUNTDOWN'; // 'COUNTDOWN' | 'RACING' | 'FINISHED'
    this.countdownTimer = 3.5;
    this.raceTimer = 0;
    this.currentLap = 1;
    this.currentLapTime = 0;
    this.bestLapTime = null;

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
      this.renderer.toneMappingExposure = 0.95;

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
      this.scene.environmentIntensity = 0.25;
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

      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.18,
        0.35,
        1.25
      );
      this.composer.addPass(bloomPass);

      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);

      // 5. Initialize Subsystems
      this.particleSystem = new ParticleSystem(this.scene);
      this.skidmarkSystem = new SkidmarkSystem(this.scene);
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

      this.inputController = new InputController(this.onPauseToggle);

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
    if (mode === 'vertical' || mode === 'horizontal' || mode === 'shared' || mode === 'split') {
      this.viewMode = mode;
      this.handleResize();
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
          this.rival.model.root.remove(this.rivalNameTag);
          if (this.rivalNameTag.material) this.rivalNameTag.material.dispose();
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

    // Grow vehicles list if more players joined
    while (this.vehicles.length < list.length) {
      const idx = this.vehicles.length;
      const p = list[idx];
      const pColor = p.color || (idx === 1 ? '#00F0FF' : idx === 2 ? '#ff3366' : '#ffd700');
      const newV = new Vehicle(
        this.scene,
        pColor,
        this.particleSystem,
        this.skidmarkSystem
      );

      const nameTag = createArcadePlayerMarker(p.name || `P${idx + 1}`, p.avatar || '🏎️', pColor, p.playerIndex || (idx + 1));
      if (nameTag) newV.model.root.add(nameTag);

      this.vehicles.push({
        id: p.id || 'p_' + (idx + 1),
        index: idx,
        playerIndex: p.playerIndex || (idx + 1),
        name: p.name || `Player ${idx + 1}`,
        avatar: p.avatar || '🏎️',
        color: pColor,
        vehicle: newV,
        nameTag: nameTag,
        cumulativeProgress: 0,
        checkpoints: [false, false, false],
        lap: 1,
        currentLapTime: 0,
        bestLapTime: null,
        prevT: 0,
        racePosition: idx + 1,
      });
    }

    // Shrink vehicles list if players left
    while (this.vehicles.length > list.length && this.vehicles.length > 1) {
      const extra = this.vehicles.pop();
      if (extra && extra.vehicle && extra.vehicle !== this.vehicle) {
        if (extra.nameTag) {
          extra.vehicle.model.root.remove(extra.nameTag);
          if (extra.nameTag.material) extra.nameTag.material.dispose();
        }
        extra.vehicle.dispose();
      }
    }

    // Update identities, colors and floating 3D name tags
    list.forEach((p, idx) => {
      const entry = this.vehicles[idx];
      if (entry) {
        entry.id = p.id;
        entry.index = idx;
        entry.playerIndex = p.playerIndex || (idx + 1);
        entry.name = p.name || `Player ${idx + 1}`;
        entry.avatar = p.avatar || '🏎️';

        if (p.color && p.color !== entry.color) {
          entry.color = p.color;
          entry.vehicle.setColor(p.color);
        }

        if (entry.nameTag) {
          entry.vehicle.model.root.remove(entry.nameTag);
          if (entry.nameTag.material) entry.nameTag.material.dispose();
          entry.nameTag = null;
        }
        if (list.length > 1) {
          entry.nameTag = createArcadePlayerMarker(entry.name, entry.avatar, entry.color, entry.playerIndex);
          entry.vehicle.model.root.add(entry.nameTag);
        }
      }
    });

    if (this.raceState === 'COUNTDOWN') {
      this.resetVehicle(true);
    }
  }

  getPlayerTelemetry(playerId) {
    const entry =
      (this.vehicles && this.vehicles.find((v) => v.id === playerId)) ||
      (this.vehicles && this.vehicles[0]);
    if (!entry || !entry.vehicle) return { speedKmh: 0, nitro: 100 };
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
      vehicles: this.vehicles.map((e) => ({
        id: e.id,
        playerIndex: e.playerIndex,
        x: e.vehicle.position.x,
        y: e.vehicle.position.y,
        z: e.vehicle.position.z,
        heading: e.vehicle.heading,
        speed: e.vehicle.speed,
        steeringAngle: e.vehicle.steeringAngle,
        isDrifting: e.vehicle.isDrifting,
        lateralVelocity: e.vehicle.lateralVelocity,
        nitro: e.vehicle.nitro,
        isNitroActive: e.vehicle.isNitroActive,
        lap: e.lap,
        cumulativeProgress: e.cumulativeProgress,
        racePosition: e.racePosition,
      })),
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
    };
  }

  // Applies remote snapshot on non-owner displays and online clients
  applyRemoteSnapshot(snapshot) {
    if (!snapshot) return;
    this.remoteSnapshot = snapshot;
    this.lastSnapshotTime = performance.now();

    if (snapshot.raceState) this.raceState = snapshot.raceState;
    if (snapshot.countdownTimer !== undefined) this.countdownTimer = snapshot.countdownTimer;
    if (snapshot.raceTimer !== undefined) this.raceTimer = snapshot.raceTimer;
  }

  _resolveCarCollision(v1, v2) {
    if (!v1 || !v2 || v1 === v2) return;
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
        this.vehicles.forEach((entry, idx) => {
          const slot = gridSlots[idx % gridSlots.length];
          const spawnPos = startPt
            .clone()
            .addScaledVector(binormal, slot[0])
            .addScaledVector(tangent, slot[1]);

          entry.vehicle.reset(spawnPos.x, spawnPos.z, heading, spawnPos.y);
          entry.cumulativeProgress = 0;
          entry.checkpoints = [false, false, false];
          entry.lap = 1;
          entry.currentLapTime = 0;
          entry.prevT = 0;
          entry.racePosition = idx + 1;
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
    if (this.inputController) {
      this.inputController.resetMobileInputs();
    }
    if (this.rival) {
      this.rival.reset(0.005);
    }
    this.resetVehicle(true);
  }

  updateSharedCamera(dt) {
    if (!this.vehicles || this.vehicles.length === 0 || !this.camera1) return;

    const validVehicles = this.vehicles.map((e) => e.vehicle).filter(Boolean);
    if (validVehicles.length === 0) return;

    if (validVehicles.length === 1) {
      if (this.followCameras[0]) {
        this.followCameras[0].update(validVehicles[0], dt);
      }
      return;
    }

    // Centroid & bounding box of all active racing cars
    const center = new THREE.Vector3();
    let minX = Infinity, maxX = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    let forwardXSum = 0, forwardZSum = 0;

    validVehicles.forEach((v) => {
      center.add(v.position);
      minX = Math.min(minX, v.position.x);
      maxX = Math.max(maxX, v.position.x);
      minZ = Math.min(minZ, v.position.z);
      maxZ = Math.max(maxZ, v.position.z);
      forwardXSum += Math.sin(v.heading);
      forwardZSum += Math.cos(v.heading);
    });

    center.divideScalar(validVehicles.length);

    const dx = maxX - minX;
    const dz = maxZ - minZ;
    const spread = Math.sqrt(dx * dx + dz * dz);

    let packHeading = Math.atan2(forwardXSum, forwardZSum);
    if (isNaN(packHeading)) packHeading = validVehicles[0].heading;

    const forwardX = Math.sin(packHeading);
    const forwardZ = Math.cos(packHeading);

    // Clamped framing so cars remain clear and visible without zooming into outer space
    const targetDist = THREE.MathUtils.clamp(9.0 + spread * 0.85, 9.0, 24.0);
    const targetHeight = THREE.MathUtils.clamp(4.0 + spread * 0.45, 4.0, 14.0);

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
            const input = isInputLocked
              ? { throttle: 0, brake: 0, steer: rawInput.steer, nitro: false, drift: false }
              : rawInput;

            entry.vehicle.update(this.FIXED_DT, input, this.track);

            if (this.track && this.track.curve) {
              const pInfo = this.track.getTrackTelemetry(entry.vehicle.position, entry.vehicle.trackCache);
              if (pInfo) {
                if (pInfo.t >= 0.20 && pInfo.t < 0.40) entry.checkpoints[0] = true;
                if (pInfo.t >= 0.45 && pInfo.t < 0.65) entry.checkpoints[1] = true;
                if (pInfo.t >= 0.70 && pInfo.t < 0.90) entry.checkpoints[2] = true;

                if (entry.prevT > 0.85 && pInfo.t < 0.15) {
                  if (entry.checkpoints[0] && entry.checkpoints[1] && entry.checkpoints[2]) {
                    if (entry.bestLapTime === null || entry.currentLapTime < entry.bestLapTime) {
                      entry.bestLapTime = entry.currentLapTime;
                    }
                    entry.currentLapTime = 0;
                    entry.lap++;
                    entry.checkpoints = [false, false, false];

                    if (entry.lap > this.TOTAL_LAPS) {
                      this.raceState = 'FINISHED';
                    }
                  }
                }
                entry.prevT = pInfo.t;
                entry.cumulativeProgress = (Math.max(1, entry.lap) - 1) + pInfo.t;
              }
            }
          }

          if (!this.isMultiplayer && this.rival) {
            if (this.raceState === 'COUNTDOWN') {
              this.rival.speed = 0;
            } else if (this.raceState === 'RACING') {
              const playerProgress = this.vehicles[0]?.cumulativeProgress || 0;
              this.rival.update(this.FIXED_DT, playerProgress);

              if (this.rival.lap > this.TOTAL_LAPS && this.raceState !== 'FINISHED') {
                this.raceState = 'FINISHED';
              }
            } else if (this.raceState === 'FINISHED') {
              this.rival.speed = Math.max(0, this.rival.speed - 12.0 * this.FIXED_DT);
            }

            if (this.vehicles[0]?.vehicle) {
              this._resolveCarCollision(this.vehicles[0].vehicle, this.rival);
            }
          }

          // Relative rankings
          if (!this.isMultiplayer && this.rival && this.vehicles[0]) {
            const pProg = this.vehicles[0].cumulativeProgress;
            const rProg = this.rival.cumulativeProgress;
            this.vehicles[0].racePosition = pProg >= rProg ? 1 : 2;
          } else {
            const sorted = [...this.vehicles].sort((a, b) => b.cumulativeProgress - a.cumulativeProgress);
            sorted.forEach((e, rIdx) => {
              e.racePosition = rIdx + 1;
            });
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
          this.accumulator -= this.FIXED_DT;
        }
      } else {
        // Non-owner / Online Participant: Smoothly interpolate towards remote authoritative snapshot
        if (this.remoteSnapshot && this.remoteSnapshot.vehicles) {
          const interpRate = Math.min(1.0, 16.0 * dt);
          this.remoteSnapshot.vehicles.forEach((rv) => {
            const localEntry = this.vehicles.find((e) => e.id === rv.id || e.playerIndex === rv.playerIndex);
            if (localEntry && localEntry.vehicle) {
              localEntry.vehicle.position.lerp(new THREE.Vector3(rv.x, rv.y, rv.z), interpRate);
              // Angular heading interpolation
              const diffHeading = Math.atan2(Math.sin(rv.heading - localEntry.vehicle.heading), Math.cos(rv.heading - localEntry.vehicle.heading));
              localEntry.vehicle.heading += diffHeading * interpRate;
              localEntry.vehicle.speed = rv.speed;
              localEntry.vehicle.isNitroActive = rv.isNitroActive;
              localEntry.vehicle.isDrifting = rv.isDrifting;
              localEntry.vehicle.steeringAngle = rv.steeringAngle;
              localEntry.lap = rv.lap;
              localEntry.cumulativeProgress = rv.cumulativeProgress;
              localEntry.racePosition = rv.racePosition;

              localEntry.vehicle.model.root.position.copy(localEntry.vehicle.position);
              localEntry.vehicle.model.root.rotation.y = localEntry.vehicle.heading;
              localEntry.vehicle.model.frontLeftPivot.rotation.y = localEntry.vehicle.steeringAngle;
              localEntry.vehicle.model.frontRightPivot.rotation.y = localEntry.vehicle.steeringAngle;
            }
          });

          if (this.remoteSnapshot.rival && this.rival) {
            const rr = this.remoteSnapshot.rival;
            this.rival.position.lerp(new THREE.Vector3(rr.x, rr.y, rr.z), interpRate);
            const diffRival = Math.atan2(Math.sin(rr.heading - this.rival.heading), Math.cos(rr.heading - this.rival.heading));
            this.rival.heading += diffRival * interpRate;
            this.rival.speed = rr.speed;
            this.rival.lap = rr.lap;
            this.rival.cumulativeProgress = rr.cumulativeProgress;
            this.rival.updateTransform(dt);
          }
        }
        this.particleSystem.update(dt);
        this.skidmarkSystem.update(dt);
      }

      // Camera Updates
      if (this.viewMode === 'shared' && this.isMultiplayer && this.vehicles.length >= 2) {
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
      // Single Screen (Solo or Shared Chase Mode in Party Mode)
      this.renderer.setViewport(0, 0, width, height);
      this.renderer.setScissorTest(false);
      const activeCam = this.cameras[0];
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
        };
      });

      const p1 = this.vehicles[0];
      const p1Drift = p1 ? p1.vehicle.getDriftTelemetry() : { isDrifting: false, driftScore: 0, driftMultiplier: 1.0, driftComboActive: false };
      const p1Info = this.track && this.track.curve && p1 ? this.track.getTrackTelemetry(p1.vehicle.position, p1.vehicle.trackCache) : null;

      if (!this.isMultiplayer && this.rival && p1) {
        const rivalRank = p1.racePosition === 1 ? 2 : 1;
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

      this.onTelemetryUpdate({
        speedKmh: p1 ? p1.vehicle.getSpeedKmh() : 0,
        nitro: p1 ? Math.round(p1.vehicle.nitro) : 100,
        isNitroActive: p1 ? p1.vehicle.isNitroActive : false,
        fps: this.fps,
        drawCalls: renderInfo.calls,
        triangles: renderInfo.triangles,
        isReversing: p1 ? p1.vehicle.speed < -0.5 : false,
        isDrifting: p1Drift.isDrifting,
        driftScore: p1Drift.driftScore,
        driftMultiplier: p1Drift.driftMultiplier,
        driftComboActive: p1Drift.driftComboActive,
        raceState: this.raceState,
        countdown: countdownText,
        raceTime: this.raceTimer,
        raceTimeFormatted: formatTime(this.raceTimer),
        bestLapTime: p1 ? p1.bestLapTime : null,
        bestLapTimeFormatted: formatTime(p1 ? p1.bestLapTime : null),
        lap: p1 ? Math.min(this.TOTAL_LAPS, p1.lap) : 1,
        totalLaps: this.TOTAL_LAPS,
        racePosition: p1 ? p1.racePosition : 1,
        trackProgress: Math.round((p1Info?.t || 0) * 100),
        steerAngle: p1 ? p1.vehicle.steeringAngle : 0,
        steerInput: p1 && this.inputController ? this.inputController.getInput(p1.id, p1.playerIndex, true).steer : 0,
        isMultiplayer: this.isMultiplayer,
        viewMode: this.viewMode,
        cameraMode: this.cameraMode,
        playersTelemetry: playersTelem,
        minimap: {
          points: this.track ? this.track.getMinimapPoints() : [],
          player: this.track && p1 ? this.track.getMinimapCoord(p1.vehicle.position) : { x: 80, y: 80 },
          playerAngle: p1 ? p1.vehicle.heading : 0,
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
          if (e.nameTag.material) e.nameTag.material.dispose();
        }
        if (e.vehicle) e.vehicle.dispose();
      });
      this.vehicles = [];
    }

    if (this.rival) {
      if (this.rivalNameTag && this.rival.model?.root) {
        this.rival.model.root.remove(this.rivalNameTag);
        if (this.rivalNameTag.material) this.rivalNameTag.material.dispose();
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
