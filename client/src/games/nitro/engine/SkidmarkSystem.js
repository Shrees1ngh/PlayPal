import * as THREE from 'three';

/**
 * High-Performance Instanced Skidmark Ribbon System
 * Uses a single THREE.InstancedMesh to render all asphalt skidmarks in 1 draw call.
 */
export class SkidmarkSystem {
  constructor(scene) {
    this.scene = scene;
    this.maxSegments = 260;

    // Single quad geometry for tire patch
    this.skidGeo = new THREE.PlaneGeometry(0.34, 1.05);
    this.skidGeo.rotateX(-Math.PI / 2);

    this.skidMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });

    // Single InstancedMesh for all skid marks — 1 single draw call
    this.instancedMesh = new THREE.InstancedMesh(
      this.skidGeo,
      this.skidMat,
      this.maxSegments
    );
    this.instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.instancedMesh.instanceColor) {
      this.instancedMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    this.instancedMesh.frustumCulled = false;
    this.scene.add(this.instancedMesh);

    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
    this._hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

    // Ring buffer state
    this.cursor = 0;
    this.pool = [];
    for (let i = 0; i < this.maxSegments; i++) {
      this.pool.push({
        active: false,
        life: 0,
        maxLife: 6.0,
        intensity: 1.0,
      });
      this.instancedMesh.setMatrixAt(i, this._hiddenMatrix);
    }

    this.instancedMesh.instanceMatrix.needsUpdate = true;
  }

  addSkidmark(leftTirePos, rightTirePos, heading, intensity = 1.0) {
    const recordSegment = (pos) => {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.maxSegments;

      const seg = this.pool[idx];
      seg.active = true;
      seg.life = 0;
      seg.maxLife = 5.5;
      seg.intensity = Math.min(1.0, Math.max(0.2, intensity));

      this._dummy.position.set(pos.x, pos.y + 0.035, pos.z);
      this._dummy.rotation.set(0, heading, 0);
      this._dummy.scale.set(1.0, 1.0, 1.0);
      this._dummy.updateMatrix();

      this.instancedMesh.setMatrixAt(idx, this._dummy.matrix);

      // Dark rubber tint
      const darkness = 0.08 * seg.intensity;
      this._color.setRGB(darkness, darkness, darkness + 0.01);
      this.instancedMesh.setColorAt(idx, this._color);

      this.instancedMesh.instanceMatrix.needsUpdate = true;
      if (this.instancedMesh.instanceColor) {
        this.instancedMesh.instanceColor.needsUpdate = true;
      }
    };

    if (leftTirePos) recordSegment(leftTirePos);
    if (rightTirePos) recordSegment(rightTirePos);
  }

  update(dt) {
    let hasChanges = false;

    for (let i = 0; i < this.maxSegments; i++) {
      const seg = this.pool[i];
      if (!seg.active) continue;

      seg.life += dt;
      if (seg.life >= seg.maxLife) {
        seg.active = false;
        this.instancedMesh.setMatrixAt(i, this._hiddenMatrix);
        hasChanges = true;
        continue;
      }

      // Smoothly fade rubber darkness into asphalt over the last 2 seconds
      const remaining = seg.maxLife - seg.life;
      if (remaining < 2.0) {
        const fadeRatio = remaining / 2.0;
        const baseDark = 0.08 * seg.intensity;
        // Fade towards road color to simulate wearing off
        const faded = baseDark + (0.18 - baseDark) * (1.0 - fadeRatio);
        this._color.setRGB(faded, faded, faded);
        this.instancedMesh.setColorAt(i, this._color);
        hasChanges = true;
      }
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
    this.skidGeo.dispose();
    this.skidMat.dispose();
    this.instancedMesh.dispose();
    this.pool = [];
  }
}
