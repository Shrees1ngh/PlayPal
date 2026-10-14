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
 * NitroEngine — Master 3D Canyon Drift Racing Lifecycle
 * Orchestrates WebGLRenderer, Canyon Highway Environment, Drift Physics,
 * Particle Systems, AI Rival Racer, and Telemetry Updates.
 */
export class NitroEngine {
  constructor({ container, onTelemetryUpdate, onPauseToggle, onError, playerColor = '#9a6bb2' }) {
    this.container = container;
    this.onTelemetryUpdate = onTelemetryUpdate;
    this.onPauseToggle = onPauseToggle;
    this.onError = onError;
    this.playerColor = playerColor;

    this.isRunning = false;
    this.isPaused = false;
    this.animationFrameId = null;

    // Diagnostics / Telemetry
    this.lastTime = performance.now();
    this.frameCount = 0;
    this.fps = 60;
    this.lastFpsUpdate = performance.now();
    this.lastTelemetryUpdate = 0;
    this.telemetryIntervalMs = 66; // 15 Hz throttle to decouple WebGL 60fps from React re-renders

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

      // 2. Initialize Three.js Scene with Seamless Daytime Sky Dome & Atmospheric Fog
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0xcce6fd); // Matches base of sky dome gradient
      this.scene.fog = new THREE.Fog(0xcce6fd, 140, 720); // Seamless linear fog blending into sky horizon

      // 3. Perspective Camera
      this.camera = new THREE.PerspectiveCamera(64, width / height, 0.2, 850);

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
      const renderTarget = new THREE.WebGLRenderTarget(
        width * pixelRatio,
        height * pixelRatio,
        {
          type: THREE.HalfFloatType,
          samples: 4,
        }
      );
      this.composer = new EffectComposer(this.renderer, renderTarget);
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(width, height);

      const renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.20,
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

      // Initialize Player Vehicle
      this.vehicle = new Vehicle(
        this.scene,
        this.playerColor,
        this.particleSystem,
        this.skidmarkSystem
      );

      // Initialize AI Rival Racer (Racing ahead on the canyon track)
      this.rival = new RivalVehicle(
        this.scene,
        this.track,
        this.particleSystem,
        this.skidmarkSystem
      );

      this.followCamera = new FollowCamera(this.camera);
      this.inputController = new InputController(this.onPauseToggle);

      // Position player at start of the canyon track facing forward along tangent
      this.resetVehicle();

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
    if (!this.container || !this.renderer || !this.camera) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
  }

  handleMobileInput(event) {
    if (this.inputController) {
      this.inputController.handleSocketInput(event);
    }
  }

  setPaused(paused) {
    this.isPaused = Boolean(paused);
  }

  resetVehicle() {
    if (this.vehicle && this.track && this.track.curve) {
      const startPt = this.track.curve.getPointAt(0);
      const tangent = this.track.curve.getTangentAt(0).normalize();
      const heading = Math.atan2(tangent.x, tangent.z);

      // Position car in left lane at start line
      const up = new THREE.Vector3(0, 1, 0);
      const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const spawnPos = startPt.clone().addScaledVector(binormal, -2.0);

      this.vehicle.reset(spawnPos.x, spawnPos.z, heading);
      this.vehicle.position.y = spawnPos.y;

      if (this.followCamera) {
        this.followCamera.reset();
      }

      if (this.rival) {
        this.rival.reset(0.045); // Start ahead of the player as seen in screenshot
      }
    }
  }

  loop(currentTime) {
    if (!this.isRunning) return;

    this.animationFrameId = requestAnimationFrame(this.loop);

    // Delta Time Calculation
    const rawDt = (currentTime - this.lastTime) / 1000;
    this.lastTime = currentTime;
    const dt = Math.min(0.066, Math.max(0.001, rawDt));

    // Performance FPS Counter
    this.frameCount++;
    if (currentTime - this.lastFpsUpdate >= 500) {
      this.fps = Math.round((this.frameCount * 1000) / (currentTime - this.lastFpsUpdate));
      this.frameCount = 0;
      this.lastFpsUpdate = currentTime;
    }

    // Physics & Vehicle Step (When not paused)
    if (!this.isPaused) {
      const input = this.inputController.getInput();

      this.vehicle.update(dt, input, this.track);

      if (this.rival) {
        this.rival.update(dt, this.vehicle.position);
      }

      this.particleSystem.update(dt);
      this.skidmarkSystem.update(dt);
      this.followCamera.update(this.vehicle, dt);

      // Dynamically focus directional sun shadow frustum on player position
      if (this.track && typeof this.track.updateShadows === 'function') {
        this.track.updateShadows(this.vehicle.position);
      }
    }

    // Render 3D Frame
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Throttled Telemetry Update callback for React HUD (15 Hz)
    if (
      typeof this.onTelemetryUpdate === 'function' &&
      currentTime - this.lastTelemetryUpdate >= this.telemetryIntervalMs
    ) {
      this.lastTelemetryUpdate = currentTime;
      const renderInfo = this.renderer.info.render;
      const driftInfo = this.vehicle.getDriftTelemetry();

      // Calculate track progress & race position (1st vs 2nd)
      let playerT = 0;
      let isAheadOfRival = false;

      if (this.track && this.track.curve) {
        const pInfo = this.track.getTrackTelemetry(this.vehicle.position);
        if (pInfo) {
          playerT = Math.round(pInfo.t * 100);
          if (this.rival) {
            isAheadOfRival = pInfo.t > this.rival.t;
          }
        }
      }

      this.onTelemetryUpdate({
        speedKmh: this.vehicle.getSpeedKmh(),
        nitro: Math.round(this.vehicle.nitro),
        isNitroActive: this.vehicle.isNitroActive,
        fps: this.fps,
        drawCalls: renderInfo.calls,
        triangles: renderInfo.triangles,
        isReversing: this.vehicle.speed < -0.5,
        // Drift and Race Metrics
        isDrifting: driftInfo.isDrifting,
        driftScore: driftInfo.driftScore,
        driftMultiplier: driftInfo.driftMultiplier,
        driftComboActive: driftInfo.driftComboActive,
        racePosition: isAheadOfRival ? 1 : 2,
        trackProgress: playerT,
        rivalSpeedKmh: this.rival ? this.rival.getSpeedKmh() : 0,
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

    if (this.inputController) {
      this.inputController.dispose();
      this.inputController = null;
    }

    if (this.track) {
      this.track.dispose();
      this.track = null;
    }

    if (this.particleSystem) {
      this.particleSystem.dispose();
      this.particleSystem = null;
    }

    if (this.skidmarkSystem) {
      this.skidmarkSystem.dispose();
      this.skidmarkSystem = null;
    }

    if (this.vehicle) {
      this.vehicle.dispose();
      this.vehicle = null;
    }

    if (this.rival) {
      this.rival.dispose();
      this.rival = null;
    }

    if (this.environmentTexture) {
      this.environmentTexture.dispose();
      this.environmentTexture = null;
    }

    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }

    if (this.renderer) {
      if (this.renderer.domElement) {
        this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
        if (this.renderer.domElement.parentNode) {
          this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
        }
      }
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
