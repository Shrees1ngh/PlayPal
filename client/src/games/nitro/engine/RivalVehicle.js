import * as THREE from 'three';
import { createVehicleModel } from './VehicleModel';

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
    this.speed = 28.0; // ~100 km/h
    this.targetSpeed = 34.0;
    this.laneOffset = 1.8; // Right lane
    this.heading = 0;
    this.steeringAngle = 0;
    this.isDrifting = false;

    this.position = new THREE.Vector3();
    this.radius = 1.4;

    this.updateTransform(0);
  }

  update(dt, playerPos = null) {
    if (!this.track || !this.track.curve) return;

    // Adaptive speed: keeps the race exciting (slows slightly if player is far behind, speeds up if player catches up)
    let dynamicTargetSpeed = this.targetSpeed;
    if (playerPos) {
      const distToPlayer = this.position.distanceTo(playerPos);
      if (distToPlayer > 80) {
        dynamicTargetSpeed *= 0.85; // Allow player to catch up
      } else if (distToPlayer < 20) {
        dynamicTargetSpeed *= 1.15; // Push harder when player is close
      }
    }

    this.speed += (dynamicTargetSpeed - this.speed) * Math.min(1.0, 1.5 * dt);

    // Advance along track curve
    const trackLength = this.track.trackLength || 1200;
    const progressDelta = (this.speed * dt) / trackLength;
    this.t = (this.t + progressDelta) % 1;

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

    // Desired position with slight lane wandering
    const laneWander = Math.sin(this.t * Math.PI * 8) * 0.8;
    const currentOffset = this.laneOffset + (this.isDrifting ? Math.sign(curvature) * -1.2 : laneWander);

    this.position.copy(pt).addScaledVector(binormal, currentOffset);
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
    this.model.root.rotation.y = this.heading;

    // Steer wheels
    this.model.frontLeftPivot.rotation.y = this.steeringAngle;
    this.model.frontRightPivot.rotation.y = this.steeringAngle;

    // Spin wheels
    const wheelRotDelta = (this.speed * (dt || 0.016)) / 0.38;
    this.model.frontLeftWheel.rotation.x += wheelRotDelta;
    this.model.frontRightWheel.rotation.x += wheelRotDelta;
    this.model.rearLeftWheel.rotation.x += wheelRotDelta;
    this.model.rearRightWheel.rotation.x += wheelRotDelta;

    // Slight chassis roll into turn
    this.model.root.rotation.z = -this.steeringAngle * 0.12;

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
