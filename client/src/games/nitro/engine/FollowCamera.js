import * as THREE from 'three';

/**
 * Cinematic Dynamic Chase Camera
 * Features inertia smoothing, drift sway, bounded roll tilting, and speed-reactive FOV.
 * Fixes cumulative camera roll bug by using an explicitly bounded, smoothed target roll.
 */
export class FollowCamera {
  constructor(camera) {
    this.camera = camera;
    this.distance = 5.8; // Low-slung chase distance
    this.height = 1.75; // Just above car roof for dramatic speed perspective
    this.lookAheadDistance = 7.5;

    this.currentPosition = new THREE.Vector3();
    this.currentTarget = new THREE.Vector3();

    // FOV Tuning
    this.baseFov = 64;
    this.nitroFov = 76;
    this.currentFov = 64;

    // Camera roll tracking (strictly bounded, non-accumulative)
    this.currentRoll = 0;
    this.maxRoll = 0.20; // ~11.5 degrees maximum tilt

    this.initialized = false;
  }

  update(vehicle, dt) {
    if (!vehicle || !this.camera) return;

    const carPos = vehicle.position;
    const heading = vehicle.heading;
    const speed = vehicle.speed;
    const speedNorm = Math.min(1.0, Math.abs(speed) / vehicle.MAX_SPEED);

    // Direction vector of the car
    const forwardX = Math.sin(heading);
    const forwardZ = Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    // Dynamic camera distance based on speed and boost
    const dynamicDist = this.distance + speedNorm * 1.4 + (vehicle.isNitroActive ? 2.0 : 0);
    const dynamicHeight = this.height + speedNorm * 0.3;

    // Camera drift sway offset: camera lags slightly behind sideways slide to frame the drift angle
    const driftSway = (vehicle.lateralVelocity || 0) * 0.16;

    // Desired camera position behind vehicle
    const desiredX = carPos.x - forwardX * dynamicDist + rightX * driftSway;
    const desiredY = carPos.y + dynamicHeight;
    const desiredZ = carPos.z - forwardZ * dynamicDist + rightZ * driftSway;

    // Look target ahead of car hood
    const targetX = carPos.x + forwardX * this.lookAheadDistance;
    const targetY = carPos.y + 0.85;
    const targetZ = carPos.z + forwardZ * this.lookAheadDistance;

    if (!this.initialized) {
      this.currentPosition.set(desiredX, desiredY, desiredZ);
      this.currentTarget.set(targetX, targetY, targetZ);
      this.initialized = true;
    } else {
      // Smooth position lerp with cinematic lag
      const posLerp = Math.min(1.0, 7.8 * dt);
      const targetLerp = Math.min(1.0, 11.0 * dt);

      this.currentPosition.x += (desiredX - this.currentPosition.x) * posLerp;
      this.currentPosition.y += (desiredY - this.currentPosition.y) * posLerp;
      this.currentPosition.z += (desiredZ - this.currentPosition.z) * posLerp;

      this.currentTarget.x += (targetX - this.currentTarget.x) * targetLerp;
      this.currentTarget.y += (targetY - this.currentTarget.y) * targetLerp;
      this.currentTarget.z += (targetZ - this.currentTarget.z) * targetLerp;
    }

    // Dynamic FOV rush when nitro is engaged
    const targetFov = vehicle.isNitroActive ? this.nitroFov : this.baseFov + speedNorm * 6;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1.0, 8.0 * dt);
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    // Bounded camera roll: smoothly tilts into turns and slides without accumulating
    const targetRoll = THREE.MathUtils.clamp(
      (vehicle.steeringAngle * 0.08) - (driftSway * 0.045),
      -this.maxRoll,
      this.maxRoll
    );
    this.currentRoll += (targetRoll - this.currentRoll) * Math.min(1.0, 8.5 * dt);

    // Apply camera transform and true view-axis camera roll
    this.camera.position.copy(this.currentPosition);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.currentTarget);
    this.camera.rotateZ(this.currentRoll);
  }

  reset() {
    this.initialized = false;
    this.currentRoll = 0;
    if (this.camera && this.camera.up) {
      this.camera.up.set(0, 1, 0);
    }
  }
}
