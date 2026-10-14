import * as THREE from 'three';

/**
 * Third-Person Dynamic Chase Camera
 * Tracks the vehicle with cinematic position lerp, look-ahead target, and speed-reactive FOV.
 */
export class FollowCamera {
  constructor(camera) {
    this.camera = camera;
    this.distance = 7.8; // Distance behind car
    this.height = 3.6; // Height above car
    this.lookAheadDistance = 5.0; // Distance ahead of car for focus point

    this.currentPosition = new THREE.Vector3();
    this.currentTarget = new THREE.Vector3();

    // FOV Tuning
    this.baseFov = 62;
    this.nitroFov = 75;
    this.currentFov = 62;

    this.initialized = false;
  }

  update(vehicle, dt) {
    if (!vehicle) return;

    const carPos = vehicle.position;
    const heading = vehicle.heading;
    const speedNorm = Math.min(1.0, Math.abs(vehicle.speed) / vehicle.MAX_SPEED);

    // Direction vector of the car
    const forwardX = Math.sin(heading);
    const forwardZ = Math.cos(heading);

    // Dynamic camera distance: pulls slightly further back at high speed
    const dynamicDist = this.distance + speedNorm * 1.6 + (vehicle.isNitroActive ? 2.2 : 0);
    const dynamicHeight = this.height + speedNorm * 0.4;

    // Desired camera position directly behind vehicle's heading
    const desiredX = carPos.x - forwardX * dynamicDist;
    const desiredY = carPos.y + dynamicHeight;
    const desiredZ = carPos.z - forwardZ * dynamicDist;

    // Desired look target slightly ahead of car hood
    const targetX = carPos.x + forwardX * this.lookAheadDistance;
    const targetY = carPos.y + 1.2;
    const targetZ = carPos.z + forwardZ * this.lookAheadDistance;

    if (!this.initialized) {
      this.currentPosition.set(desiredX, desiredY, desiredZ);
      this.currentTarget.set(targetX, targetY, targetZ);
      this.initialized = true;
    } else {
      // Smooth lerp: position lags slightly for cinematic weight
      const posLerp = Math.min(1.0, 7.5 * dt);
      const targetLerp = Math.min(1.0, 10.0 * dt);

      this.currentPosition.x += (desiredX - this.currentPosition.x) * posLerp;
      this.currentPosition.y += (desiredY - this.currentPosition.y) * posLerp;
      this.currentPosition.z += (desiredZ - this.currentPosition.z) * posLerp;

      this.currentTarget.x += (targetX - this.currentTarget.x) * targetLerp;
      this.currentTarget.y += (targetY - this.currentTarget.y) * targetLerp;
      this.currentTarget.z += (targetZ - this.currentTarget.z) * targetLerp;
    }

    // Dynamic FOV when nitro is engaged
    const targetFov = vehicle.isNitroActive ? this.nitroFov : this.baseFov + speedNorm * 5;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1.0, 8.0 * dt);
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentTarget);
  }
}
