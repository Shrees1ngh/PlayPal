import * as THREE from 'three';

/**
 * Cinematic Dynamic Racing Camera
 * Supports Chase View (Default), Hood View, and Bumper/Cockpit View.
 * Features inertia smoothing, drift sway, bounded roll tilting, and speed-reactive FOV.
 */
export class FollowCamera {
  constructor(camera, mode = 'chase') {
    this.camera = camera;
    this.mode = mode; // 'chase' | 'hood' | 'bumper'

    // Chase view presets (low-slung, dynamic third-person)
    this.distance = 5.6;
    this.height = 1.68;
    this.lookAheadDistance = 8.0;

    this.currentPosition = new THREE.Vector3();
    this.currentTarget = new THREE.Vector3();

    // FOV Tuning
    this.baseFov = 64;
    this.nitroFov = 74;
    this.currentFov = 64;

    // Camera roll tracking (strictly bounded, non-accumulative)
    this.currentRoll = 0;
    this.maxRoll = 0.16; // ~9.2 degrees maximum tilt

    this.initialized = false;
  }

  setMode(newMode) {
    if (newMode === 'chase' || newMode === 'hood' || newMode === 'bumper') {
      this.mode = newMode;
      // Do not reset position abruptly to keep view transition smooth
    }
  }

  update(vehicle, dt) {
    if (!vehicle || !this.camera) return;

    const carPos = vehicle.position;
    const heading = vehicle.heading;
    const speed = vehicle.speed;
    const speedNorm = Math.min(1.0, Math.abs(speed) / (vehicle.MAX_SPEED || 42.0));

    // Direction vector of the car
    const forwardX = Math.sin(heading);
    const forwardZ = Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    let desiredX = 0;
    let desiredY = 0;
    let desiredZ = 0;
    let targetX = 0;
    let targetY = 0;
    let targetZ = 0;
    let driftSway = 0;
    let targetRollVal = 0;

    if (this.mode === 'hood') {
      // Hood View: Mounted on the bonnet just in front of windshield
      desiredX = carPos.x + forwardX * 0.45;
      desiredY = carPos.y + 0.96;
      desiredZ = carPos.z + forwardZ * 0.45;

      targetX = carPos.x + forwardX * 24.0;
      targetY = carPos.y + 0.92;
      targetZ = carPos.z + forwardZ * 24.0;

      targetRollVal = (vehicle.steeringAngle || 0) * 0.05;
    } else if (this.mode === 'bumper') {
      // Bumper View: Ultra-low asphalt skimming view for raw speed sensation
      desiredX = carPos.x + forwardX * 1.95;
      desiredY = carPos.y + 0.44;
      desiredZ = carPos.z + forwardZ * 1.95;

      targetX = carPos.x + forwardX * 22.0;
      targetY = carPos.y + 0.42;
      targetZ = carPos.z + forwardZ * 22.0;

      targetRollVal = (vehicle.steeringAngle || 0) * 0.04;
    } else {
      // Chase View (Default): Third-person dynamic chase
      const dynamicDist = this.distance + speedNorm * 1.2 + (vehicle.isNitroActive ? 1.8 : 0);
      const dynamicHeight = this.height + speedNorm * 0.25;

      driftSway = (vehicle.lateralVelocity || 0) * 0.14;

      desiredX = carPos.x - forwardX * dynamicDist + rightX * driftSway;
      desiredY = carPos.y + dynamicHeight;
      desiredZ = carPos.z - forwardZ * dynamicDist + rightZ * driftSway;

      // High-speed micro-vibration & drift shake (subtle speed sensation without vertigo)
      if (Math.abs(speed) > 28 || vehicle.isDrifting) {
        const shake = (Math.max(0, Math.abs(speed) - 28) * 0.0012) + (vehicle.isDrifting ? 0.016 : 0);
        desiredX += (Math.random() - 0.5) * shake;
        desiredY += (Math.random() - 0.5) * shake;
      }

      targetX = carPos.x + forwardX * this.lookAheadDistance;
      targetY = carPos.y + 0.85;
      targetZ = carPos.z + forwardZ * this.lookAheadDistance;

      targetRollVal = THREE.MathUtils.clamp(
        ((vehicle.steeringAngle || 0) * 0.07) - (driftSway * 0.04),
        -this.maxRoll,
        this.maxRoll
      );
    }

    if (!this.initialized) {
      this.currentPosition.set(desiredX, desiredY, desiredZ);
      this.currentTarget.set(targetX, targetY, targetZ);
      this.initialized = true;
    } else {
      // Smooth position lerp with cinematic lag
      const posLerpRate = this.mode === 'chase' ? 8.2 : 18.0;
      const targetLerpRate = this.mode === 'chase' ? 12.0 : 20.0;

      const posLerp = Math.min(1.0, posLerpRate * dt);
      const targetLerp = Math.min(1.0, targetLerpRate * dt);

      this.currentPosition.x += (desiredX - this.currentPosition.x) * posLerp;
      this.currentPosition.y += (desiredY - this.currentPosition.y) * posLerp;
      this.currentPosition.z += (desiredZ - this.currentPosition.z) * posLerp;

      this.currentTarget.x += (targetX - this.currentTarget.x) * targetLerp;
      this.currentTarget.y += (targetY - this.currentTarget.y) * targetLerp;
      this.currentTarget.z += (targetZ - this.currentTarget.z) * targetLerp;
    }

    // Dynamic FOV rush when nitro is engaged
    const targetFov = vehicle.isNitroActive
      ? this.nitroFov
      : this.baseFov + speedNorm * (this.mode === 'chase' ? 5 : 8);
    this.currentFov += (targetFov - this.currentFov) * Math.min(1.0, 8.0 * dt);
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    // Bounded camera roll
    this.currentRoll += (targetRollVal - this.currentRoll) * Math.min(1.0, 9.0 * dt);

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
