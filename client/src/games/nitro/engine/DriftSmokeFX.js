import * as THREE from 'three';

/**
 * Procedural Drift Smoke Particle System for PlayPal Nitro
 * Adapted from Nordschleife Racer (MIT - Yassin Soliman).
 *
 * Generates tire smoke puffs using an in-memory procedural canvas radial gradient.
 * Eliminates external image textures or PNG assets while ensuring bounded particle memory.
 */

const MAX_PARTICLES = 50; // Hard cap for consistent 60fps performance

function createSmokeTexture() {
  if (typeof document === 'undefined') return new THREE.Texture();

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) {
    return new THREE.Texture();
  }

  // Soft radial smoke puff gradient
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 28);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  gradient.addColorStop(0.35, 'rgba(220, 225, 230, 0.50)');
  gradient.addColorStop(0.70, 'rgba(180, 185, 195, 0.18)');
  gradient.addColorStop(1, 'rgba(150, 155, 165, 0)');

  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export class DriftSmokeFX {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'nitro-drift-smoke-root';
    this.root.renderOrder = 10;
    this.scene.add(this.root);

    this.particles = [];
    this.texture = createSmokeTexture();
    this.active = true;
  }

  setActive(active) {
    this.active = Boolean(active);
    if (!this.active) {
      this.clear();
    }
  }

  clear() {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      this.root.remove(p.sprite);
      if (p.sprite.material) {
        p.sprite.material.dispose();
      }
    }
    this.particles = [];
  }

  /**
   * Emit a tire smoke puff at a specific wheel contact point
   * @param {THREE.Vector3} position - Ground position of the slipping tire
   * @param {number} intensity - 0.0 to 1.0 (drift/brake intensity)
   * @param {number} speedMps - Current vehicle forward speed
   */
  emit(position, intensity = 0.5, speedMps = 0) {
    if (!this.active || intensity <= 0.05 || !position) return;

    // Strict FIFO particle bounding: recycle oldest if exceeding maximum limit
    if (this.particles.length >= MAX_PARTICLES) {
      const oldest = this.particles.shift();
      if (oldest) {
        this.root.remove(oldest.sprite);
        if (oldest.sprite.material) {
          oldest.sprite.material.dispose();
        }
      }
    }

    const clampedIntensity = Math.min(1.0, Math.max(0.1, intensity));
    const opacity = THREE.MathUtils.lerp(0.22, 0.52, clampedIntensity);

    const material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      opacity: opacity,
      depthWrite: false,
      depthTest: true,
      color: new THREE.Color(0xdde3ea),
    });

    const sprite = new THREE.Sprite(material);
    sprite.position.set(
      position.x + (Math.random() - 0.5) * 0.15,
      position.y + 0.12,
      position.z + (Math.random() - 0.5) * 0.15
    );

    const baseScale = THREE.MathUtils.lerp(0.7, 1.4, clampedIntensity) + Math.min(0.6, Math.abs(speedMps) * 0.015);
    sprite.scale.set(baseScale, baseScale, baseScale);
    this.root.add(sprite);

    // Initial upward billow velocity with slight random turbulence
    const velocity = new THREE.Vector3(
      (Math.random() - 0.5) * 0.45,
      THREE.MathUtils.lerp(0.6, 1.8, clampedIntensity),
      (Math.random() - 0.5) * 0.45
    );

    const life = THREE.MathUtils.lerp(0.5, 0.95, clampedIntensity);

    this.particles.push({
      sprite,
      velocity,
      age: 0,
      life,
      baseScale,
    });
  }

  /**
   * Update particle lifetimes, expansion, and alpha dissipation
   * @param {number} deltaSeconds
   */
  update(deltaSeconds = 0.016) {
    if (this.particles.length === 0) return;
    const dt = Math.min(0.1, Math.max(0.001, deltaSeconds));

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;

      if (p.age >= p.life) {
        this.root.remove(p.sprite);
        if (p.sprite.material) {
          p.sprite.material.dispose();
        }
        this.particles.splice(i, 1);
        continue;
      }

      // Air resistance damping on billow velocity
      p.velocity.multiplyScalar(Math.pow(0.92, dt * 60));
      p.sprite.position.addScaledVector(p.velocity, dt);

      // Smooth expansion and linear opacity fade
      const lifeRatio = p.age / p.life;
      const opacity = Math.max(0, (1 - lifeRatio) * 0.52);
      p.sprite.material.opacity = opacity;

      const scale = p.baseScale * (1 + lifeRatio * 1.5);
      p.sprite.scale.set(scale, scale, scale);
    }
  }

  dispose() {
    this.clear();
    if (this.texture) {
      this.texture.dispose();
      this.texture = null;
    }
    if (this.root && this.root.parent) {
      this.root.parent.remove(this.root);
    }
    this.scene = null;
  }
}
