import * as THREE from 'three';

/**
 * High-Performance Instanced Drift Smoke & Tire Friction Particle System
 * Uses a single THREE.InstancedMesh to render all smoke puffs in exactly 1 draw call.
 */
export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.maxParticles = 120;

    // Stylized low-poly puff geometry
    this.smokeGeo = new THREE.DodecahedronGeometry(0.32, 0);

    // Shared smoke material with soft transparency
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    // Single InstancedMesh for all particles — 1 single GPU draw call
    this.instancedMesh = new THREE.InstancedMesh(
      this.smokeGeo,
      this.smokeMat,
      this.maxParticles
    );
    this.instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.instancedMesh.instanceColor) {
      this.instancedMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    this.instancedMesh.frustumCulled = false;
    this.scene.add(this.instancedMesh);

    // Reusable scratch objects
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
    this._hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

    // Initialize particle data pool
    this.pool = [];
    for (let i = 0; i < this.maxParticles; i++) {
      this.pool.push({
        active: false,
        life: 0,
        maxLife: 1.0,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        vRotX: 0,
        vRotY: 0,
        vRotZ: 0,
        initialScale: 0.4,
        targetScale: 2.4,
        warmTint: 1.0,
      });

      // Initially hide instance at scale 0
      this.instancedMesh.setMatrixAt(i, this._hiddenMatrix);
    }

    this.instancedMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Spawn a smoke puff at world coordinate
   */
  emitSmoke(x, y, z, velocityBoost = null, customScale = 0.6) {
    const p = this.pool.find((item) => !item.active);
    if (!p) return;

    p.active = true;
    p.life = 0;
    p.maxLife = 0.75 + Math.random() * 0.4;
    p.initialScale = customScale * (0.8 + Math.random() * 0.4);
    p.targetScale = customScale * (2.6 + Math.random() * 1.4);

    p.x = x + (Math.random() - 0.5) * 0.28;
    p.y = y + 0.12 + Math.random() * 0.1;
    p.z = z + (Math.random() - 0.5) * 0.28;

    p.vx = (Math.random() - 0.5) * 1.1;
    p.vy = 0.75 + Math.random() * 0.75;
    p.vz = (Math.random() - 0.5) * 1.1;

    if (velocityBoost) {
      p.vx += velocityBoost.x * 0.2;
      p.vz += velocityBoost.z * 0.2;
    }

    p.rotX = Math.random() * Math.PI;
    p.rotY = Math.random() * Math.PI;
    p.rotZ = Math.random() * Math.PI;

    p.vRotX = (Math.random() - 0.5) * 2.2;
    p.vRotY = (Math.random() - 0.5) * 2.2;
    p.vRotZ = (Math.random() - 0.5) * 2.2;

    p.warmTint = 0.85 + Math.random() * 0.15;
  }

  update(dt) {
    let hasChanges = false;

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.life += dt;
      const progress = p.life / p.maxLife;

      if (progress >= 1.0) {
        p.active = false;
        this.instancedMesh.setMatrixAt(i, this._hiddenMatrix);
        hasChanges = true;
        continue;
      }

      // Physics integration
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      p.vx *= 0.94;
      p.vz *= 0.94;

      p.rotX += p.vRotX * dt;
      p.rotY += p.vRotY * dt;
      p.rotZ += p.vRotZ * dt;

      // Expand scale as it dissipates
      const scale = p.initialScale + (p.targetScale - p.initialScale) * Math.sin(progress * Math.PI * 0.5);

      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
      this._dummy.scale.setScalar(scale);
      this._dummy.updateMatrix();

      this.instancedMesh.setMatrixAt(i, this._dummy.matrix);

      // Crisp white daytime smoke fading with life
      const fade = Math.max(0, 1.0 - progress);
      this._color.setRGB(0.96 * fade, 0.97 * fade, 0.99 * fade);
      this.instancedMesh.setColorAt(i, this._color);

      hasChanges = true;
    }

    if (hasChanges) {
      this.instancedMesh.instanceMatrix.needsUpdate = true;
      if (this.instancedMesh.instanceColor) {
        this.instancedMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose() {
    if (this.instancedMesh.parent) {
      this.instancedMesh.parent.remove(this.instancedMesh);
    }
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.instancedMesh.dispose();
    this.pool = [];
  }
}
