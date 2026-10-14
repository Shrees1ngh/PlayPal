import * as THREE from 'three';
import { Arena } from './Arena';
import { Vehicle } from './Vehicle';
import { FollowCamera } from './FollowCamera';
import { InputController } from './InputController';

/**
 * NitroEngine — Master 3D Lifecycle & Scene Manager
 * Orchestrates WebGLRenderer, Scene, Simulation Tick, Performance Diagnostics & Safe Teardown.
 */
export class NitroEngine {
  constructor({ container, onTelemetryUpdate, onPauseToggle, onError }) {
    this.container = container;
    this.onTelemetryUpdate = onTelemetryUpdate;
    this.onPauseToggle = onPauseToggle;
    this.onError = onError;

    this.isRunning = false;
    this.isPaused = false;
    this.animationFrameId = null;

    // Diagnostics / Telemetry
    this.lastTime = performance.now();
    this.frameCount = 0;
    this.fps = 60;
    this.lastFpsUpdate = performance.now();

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

      // 2. Initialize Three.js Scene & Fog
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0a0d14);
      this.scene.fog = new THREE.FogExp2(0x0a0d14, 0.012);

      // 3. Perspective Camera
      this.camera = new THREE.PerspectiveCamera(62, width / height, 0.2, 350);

      // 4. WebGLRenderer with Antialiasing and Shadows
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(width, height);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;

      this.renderer.domElement.style.width = '100%';
      this.renderer.domElement.style.height = '100%';
      this.renderer.domElement.style.display = 'block';

      this.container.appendChild(this.renderer.domElement);

      // 5. Initialize Subsystems
      this.arena = new Arena(this.scene);
      this.vehicle = new Vehicle(this.scene, 0x00f0ff);
      this.followCamera = new FollowCamera(this.camera);
      this.inputController = new InputController(this.onPauseToggle);

      // Spawn vehicle in center facing north
      this.vehicle.reset(0, 0, 0);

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
    if (this.vehicle) {
      this.vehicle.reset(0, 0, 0);
    }
  }

  loop(currentTime) {
    if (!this.isRunning) return;

    this.animationFrameId = requestAnimationFrame(this.loop);

    // Delta Time Calculation (Clamped to avoid spiral of death on tab switch)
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
      this.vehicle.update(dt, input, this.arena);
      this.followCamera.update(this.vehicle, dt);
    }

    // Render 3D Frame
    this.renderer.render(this.scene, this.camera);

    // Telemetry Update callback for React HUD
    if (typeof this.onTelemetryUpdate === 'function') {
      const renderInfo = this.renderer.info.render;
      this.onTelemetryUpdate({
        speedKmh: this.vehicle.getSpeedKmh(),
        nitro: Math.round(this.vehicle.nitro),
        isNitroActive: this.vehicle.isNitroActive,
        fps: this.fps,
        drawCalls: renderInfo.calls,
        triangles: renderInfo.triangles,
        isReversing: this.vehicle.speed < -0.5,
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

    if (this.arena) {
      this.arena.dispose();
      this.arena = null;
    }

    if (this.vehicle) {
      this.vehicle.dispose();
      this.vehicle = null;
    }

    if (this.renderer) {
      if (this.renderer.domElement) {
        this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
        if (this.renderer.domElement.parentNode) {
          this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
        }
      }
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    console.log('[NitroEngine] Safely disposed all WebGL resources and event listeners.');
  }
}
