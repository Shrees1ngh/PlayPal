import * as THREE from 'three';
import { createVehicleModel } from './VehicleModel';
import { createTrackTelemetryCache } from './CanyonTrack';

/**
 * AI Competitor Racer
 * Yellow low-poly drift supercar with blue/red racing stripes (matching reference image!).
 * Navigates along the canyon track spline, actively counter-steering and drifting through turns.
 */
export class RivalVehicle {
  constructor(scene, track, particleSystem, skidmarkSystem) {
    this.scene = scene;
    this.track = track;
    this.particleSystem = particleSystem;
    this.skidmarkSystem = skidmarkSystem;

    // Create Opponent Model (Yellow body, cobalt blue & red racing stripes)
    this.model = createVehicleModel({
      primaryColor: '#f5b820',
      stripeColor1: '#2563eb', // Cobalt Blue
      stripeColor2: '#dc2626', // Crimson Red
      isOpponent: true,
    });
    this.scene.add(this.model.root);

    // Track progression state
    this.t = 0.045; // Start ahead of the player on the road (just like screenshot)
    this.lap = 1;
    this.cumulativeProgress = 0.045;
    this.checkpoints = [false, false, false];
    this.speed = 28.0;
    this.BASE_SPEED = 38.0; // ~90.5% of player top speed without nitro (42 m/s)
    this.targetSpeed = 38.0;
    this.laneOffset = 1.8; // Right lane
    this.actualLaneOffset = 1.8;
    this.heading = 0;
    this.steeringAngle = 0;
    this.isDrifting = false;

    this.position = new THREE.Vector3();
    this.radius = 1.4;
    this.lateralVelocity = 0;
    this.trackCache = createTrackTelemetryCache();

    this.updateTransform(0);
  }

  update(dt, playerProgress = null) {
    if (!this.track || !this.track.curve) return;

    // Phase 3 Rubber-Banding: signed progress difference
    let dynamicTargetSpeed = this.BASE_SPEED;
    if (playerProgress !== null && playerProgress !== undefined) {
      const progressDiff = playerProgress - this.cumulativeProgress;
      if (progressDiff > 0) {
        // Player is ahead: rival speeds up aggressively to stay competitive
        dynamicTargetSpeed = this.BASE_SPEED + Math.min(6.0, progressDiff * 16.0);
      } else if (progressDiff < -0.2) {
        // Rival is far ahead: ease off slightly so player can stay in the fight
        const ease = Math.min(1.0, (-progressDiff - 0.2) * 3.0);
        dynamicTargetSpeed = THREE.MathUtils.lerp(this.BASE_SPEED, 32.0, ease);
      } else {
        // Close battle: hold full competitive race speed
        dynamicTargetSpeed = this.BASE_SPEED;
      }
    }

    const accelLerp = 1 - Math.pow(1 - 0.06, dt * 60);
    this.speed += (dynamicTargetSpeed - this.speed) * accelLerp;

    // Advance along track curve
    const trackLength = this.track.trackLength || 1200;
    const progressDelta = (this.speed * dt) / trackLength;
    const prevT = this.t;
    this.t = (this.t + progressDelta) % 1;

    // Checkpoint & Lap Advancement
    if (this.t >= 0.20 && this.t < 0.40) this.checkpoints[0] = true;
    if (this.t >= 0.45 && this.t < 0.65) this.checkpoints[1] = true;
    if (this.t >= 0.70 && this.t < 0.90) this.checkpoints[2] = true;

    if (prevT > 0.85 && this.t < 0.15) {
      if (this.checkpoints[0] && this.checkpoints[1] && this.checkpoints[2]) {
        this.lap++;
        this.checkpoints = [false, false, false];
      }
    }

    this.cumulativeProgress = (this.lap - 1) + this.t;
    this.updateTransform(dt);
  }

  updateTransform(dt) {
    const pt = this.track.curve.getPointAt(this.t);
    const tangent = this.track.curve.getTangentAt(this.t).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const binormal = new THREE.Vector3().crossVectors(tangent, up).normalize();

    // Look-ahead point to detect upcoming turns
    const lookAheadT = (this.t + 0.02) % 1;
    const futureTangent = this.track.curve.getTangentAt(lookAheadT).normalize();
    const curvature = tangent.clone().cross(futureTangent).y; // Positive = left turn, negative = right turn

    // Determine drift state on sharp curves
    this.isDrifting = Math.abs(curvature) > 0.08 && this.speed > 22.0;

    // Desired position with smooth lane offset change (no sudden pops when drift starts/stops)
    const laneWander = Math.sin(this.t * Math.PI * 8) * 0.8;
    const desiredOffset = this.laneOffset + (this.isDrifting ? Math.sign(curvature) * -1.2 : laneWander);
    const offsetLerp = dt > 0 ? (1 - Math.pow(1 - 0.08, dt * 60)) : 1.0;
    this.actualLaneOffset += (desiredOffset - this.actualLaneOffset) * offsetLerp;

    // Apply lateral collision bump impulse if bumped by player
    if (Math.abs(this.lateralVelocity) > 0.01) {
      this.actualLaneOffset += this.lateralVelocity * (dt || 0.016);
      this.lateralVelocity *= Math.pow(0.85, (dt || 0.016) * 60);
    }
    // Safety clamp to ensure rival never clips through outer canyon guardrails
    this.actualLaneOffset = Math.max(-5.2, Math.min(5.2, this.actualLaneOffset));

    this.position.copy(pt).addScaledVector(binormal, this.actualLaneOffset);
    this.position.y = pt.y;

    // Heading aligned with tangent plus drift yaw angle
    let targetHeading = Math.atan2(tangent.x, tangent.z);
    if (this.isDrifting) {
      // Rotate car into drift slide angle
      targetHeading += curvature * 3.5;
      this.steeringAngle = -curvature * 2.8; // Counter-steer
    } else {
      this.steeringAngle = curvature * 2.0;
    }

    this.heading = targetHeading;

    // Apply to 3D model
    this.model.root.position.copy(this.position);
    this.model.root.rotation.set(0, this.heading, 0, 'YXZ');

    // Steer wheels
    this.model.frontLeftPivot.rotation.y = this.steeringAngle;
    this.model.frontRightPivot.rotation.y = this.steeringAngle;

    // Spin wheels
    const wheelRotDelta = (this.speed * (dt || 0.016)) / 0.38;
    this.model.frontLeftWheel.rotation.x += wheelRotDelta;
    this.model.frontRightWheel.rotation.x += wheelRotDelta;
    this.model.rearLeftWheel.rotation.x += wheelRotDelta;
    this.model.rearRightWheel.rotation.x += wheelRotDelta;

    // Slight chassis roll into turn applied to chassisGroup
    if (this.model.chassisGroup) {
      this.model.chassisGroup.rotation.set(0, 0, -this.steeringAngle * 0.12, 'YXZ');
    } else {
      this.model.root.rotation.z = -this.steeringAngle * 0.12;
    }

    // Emit drift smoke and skidmarks from rival car
    if (this.isDrifting && dt > 0) {
      const rearL = new THREE.Vector3(-1.0, 0.1, -1.2)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
        .add(this.position);
      const rearR = new THREE.Vector3(1.0, 0.1, -1.2)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
        .add(this.position);

      if (this.particleSystem && Math.random() < 0.4) {
        this.particleSystem.emitSmoke(rearL.x, rearL.y, rearL.z, null, 0.5);
        this.particleSystem.emitSmoke(rearR.x, rearR.y, rearR.z, null, 0.5);
      }

      if (this.skidmarkSystem && Math.random() < 0.6) {
        this.skidmarkSystem.addSkidmark(rearL, rearR, this.heading, 0.6);
      }
    }
  }

  getSpeedKmh() {
    return Math.round(this.speed * 3.6);
  }

  reset(t = 0.045) {
    this.t = t;
    this.lap = 1;
    this.cumulativeProgress = t;
    this.checkpoints = [false, false, false];
    this.actualLaneOffset = this.laneOffset;
    this.lateralVelocity = 0;
    if (this.trackCache) {
      this.trackCache.hasCachedT = false;
    }
    this.speed = 28.0;
    this.updateTransform(0);
  }

  dispose() {
    if (this.model.root.parent) {
      this.model.root.parent.remove(this.model.root);
    }
    if (this.model.geometries) {
      this.model.geometries.forEach((g) => g.dispose());
    }
    this.model.materials.forEach((m) => m.dispose());
  }
}
