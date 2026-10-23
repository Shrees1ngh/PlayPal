import * as THREE from 'three';
import { createVehicleModel } from './VehicleModel';
import { createTrackTelemetryCache } from './CanyonTrack';

/**
 * High-Performance Sports Car Vehicle Simulator
 * Features authentic lateral drift physics, counter-steering,
 * tire smoke generation, road skidmark ribbons, speed-dependent steering lock,
 * and progressive throttle/braking dynamics.
 */
export class Vehicle {
  constructor(scene, color = '#FF0055', particleSystem = null, skidmarkSystem = null, onLoaded = null) {
    this.scene = scene;
    this.particleSystem = particleSystem;
    this.skidmarkSystem = skidmarkSystem;

    // Build sports car model with GLB loader and procedural fallback
    this.model = createVehicleModel({
      primaryColor: color,
      stripeColor1: '#ffffff',
      stripeColor2: '#ff6622',
      isOpponent: false,
      onLoaded,
    });
    this.scene.add(this.model.root);

    // Transform State
    this.position = new THREE.Vector3(0, 0, 0);
    this.heading = 0; // Visual & vehicle orientation angle (radians)
    this.velocity = new THREE.Vector3(0, 0, 0); // Actual travel velocity vector
    this.speed = 0; // Forward speed scalar (m/s)
    this.steeringAngle = 0; // Front wheel steer angle (radians)

    // Drift Physics State
    this.isDrifting = false;
    this.driftAngle = 0; // Angle between heading and velocity
    this.driftScore = 0;
    this.driftMultiplier = 1.0;
    this.driftComboTimer = 0;
    this.lateralVelocity = 0; // Sideways slide velocity

    // Physics Tuning (Balanced arcade-realism like Forza Horizon)
    this.MAX_SPEED = 44.0; // ~158 km/h standard top speed
    this.MAX_REVERSE_SPEED = -14.0; // ~50 km/h reverse speed
    this.ACCELERATION = 16.5; // Progressive sports car acceleration
    this.BRAKING = 36.0; // Responsive braking
    this.DRAG = 0.988; // Aerodynamic & rolling resistance
    this.STEER_SPEED = 5.8; // Quick steering snap
    this.MAX_STEER = 0.58; // Max front wheel angle (~33 deg)
    this.TURN_RATE = 2.75;

    // Drift Parameters
    this.DRIFT_THRESHOLD_SPEED = 14.0; // ~50 km/h to initiate drift
    this.DRIFT_TRACTION = 0.94; // Lateral slide retention during drift
    this.NORMAL_TRACTION = 0.70; // Rapid grip recovery when exiting drift

    // Nitro Boost System
    this.nitro = 100.0; // 0 - 100%
    this.isNitroActive = false;
    this.NITRO_BOOST_SPEED = 59.0; // ~212 km/h boost speed
    this.NITRO_ACCELERATION = 28.0;
    this.NITRO_CONSUMPTION_RATE = 28.0;
    this.NITRO_RECHARGE_RATE = 14.0;

    // Visual Chassis Dynamics (Lean / Pitch / Camera shake)
    this.chassisRoll = 0;
    this.chassisPitch = 0;
    this.radius = 1.35;
    this.currentThrottle = 0;
    this.isNitroLocked = false;
    this.catchupMultiplier = 1.0; // Rubber-banding catch-up speed multiplier (1.0 = normal, 1.10 = +10% boost)

    // Independent per-vehicle track telemetry and collision cache
    this.trackCache = createTrackTelemetryCache();
  }

  setColor(color) {
    if (this.model && typeof this.model.setColor === 'function') {
      this.model.setColor(color);
    }
  }

  getSpeedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  getDriftTelemetry() {
    return {
      isDrifting: this.isDrifting,
      driftScore: Math.round(this.driftScore),
      driftMultiplier: Number(this.driftMultiplier.toFixed(1)),
      driftComboActive: this.driftComboTimer > 0,
    };
  }

  update(dt, input, track) {
    // 1. Process Nitro State (with 25% lockout)
    if (this.nitro <= 0.05) {
      this.nitro = 0;
      this.isNitroLocked = true;
    } else if (this.isNitroLocked && this.nitro >= 25.0) {
      this.isNitroLocked = false;
    }

    const canUseNitro = !this.isNitroLocked && this.nitro > 0;
    if (input.nitro && canUseNitro) {
      this.isNitroActive = true;
      this.nitro = Math.max(0, this.nitro - this.NITRO_CONSUMPTION_RATE * dt);
      if (this.nitro === 0) {
        this.isNitroLocked = true;
        this.isNitroActive = false;
      }
    } else {
      this.isNitroActive = false;
      this.nitro = Math.min(100.0, this.nitro + this.NITRO_RECHARGE_RATE * dt);
    }

    // Auto-throttle: Pressing nitro applies 100% drive so users don't need 3 fingers
    const effectiveThrottle = this.isNitroActive ? 1.0 : (input.throttle || 0);

    // 2. Process Throttle & Braking
    const throttleLerp = 1 - Math.pow(1 - 0.12, dt * 60);
    this.currentThrottle += (effectiveThrottle - this.currentThrottle) * throttleLerp;

    const baseMaxForward = this.isNitroActive ? this.NITRO_BOOST_SPEED : this.MAX_SPEED;
    const baseAccel = this.isNitroActive ? this.NITRO_ACCELERATION : this.ACCELERATION;
    const boostFactor = this.catchupMultiplier || 1.0;
    const maxForward = baseMaxForward * boostFactor;
    const accelRate = baseAccel * boostFactor;

    // Smooth nitro overshoot decay: decelerate at 24 m/s² down to maxForward without snapping
    if (this.speed > maxForward) {
      this.speed = Math.max(maxForward, this.speed - 24.0 * dt);
    }

    if (input.brake > 0) {
      // Responsive braking works regardless of whether throttle is held
      if (this.speed > 0.4) {
        this.speed = Math.max(0, this.speed - this.BRAKING * input.brake * dt);
      } else if (effectiveThrottle === 0) {
        // Reverse only when virtually stopped and not pressing throttle
        this.speed = Math.max(this.MAX_REVERSE_SPEED, this.speed - accelRate * 0.70 * input.brake * dt);
      }
    }

    if (effectiveThrottle > 0 && input.brake === 0) {
      if (this.speed < 0) {
        this.speed += this.BRAKING * dt;
        if (this.speed > 0) this.speed = 0;
      } else if (this.speed < maxForward) {
        // Natural progressive launch torque curve (rich low-end launch, tapering at top end)
        const speedNorm = this.speed / maxForward;
        const torqueCurve = THREE.MathUtils.lerp(1.15, 0.45, Math.pow(speedNorm, 0.85));
        this.speed = Math.min(maxForward, this.speed + accelRate * this.currentThrottle * torqueCurve * dt);
      }
    } else if (effectiveThrottle === 0 && input.brake === 0) {
      // Off-throttle natural drag deceleration
      this.speed *= Math.pow(this.DRAG, dt * 60);
      if (Math.abs(this.speed) < 0.08) this.speed = 0;
    }

    // 3. Process Steering (Speed-dependent responsiveness for straight-line stability)
    const speedRatio = Math.min(1.0, Math.abs(this.speed) / this.MAX_SPEED);
    const dynamicSteerLimit = this.MAX_STEER / (1.0 + 1.25 * speedRatio);
    // Invert sign so positive steer input (+X: right arrow, right stick, tilt right) steers the vehicle to the right
    const targetSteer = -input.steer * dynamicSteerLimit;
    const steerLerp = 1 - Math.pow(1 - 0.28, dt * 60);
    this.steeringAngle += (targetSteer - this.steeringAngle) * steerLerp;

    // 4. Drift Mechanics Detection & Handling
    const isDriftInput = Boolean(input.drift);
    const isHighSpeed = Math.abs(this.speed) >= this.DRIFT_THRESHOLD_SPEED;
    const isHardTurn = Math.abs(this.steeringAngle) > 0.12;
    const isInitiatingDrift = isDriftInput || (input.brake > 0.1 && isHardTurn);

    // Initiate drift on dedicated DRIFT button/space or hard brake turn
    if (isHighSpeed && isInitiatingDrift && (isHardTurn || Math.abs(input.steer) > 0.2)) {
      this.isDrifting = true;
    } else if (Math.abs(this.speed) < 7.5 || (!isDriftInput && Math.abs(this.steeringAngle) < 0.04 && input.brake <= 0.1)) {
      this.isDrifting = false;
    }

    // Yaw Turn Rate with Kinematic Ackermann at low speeds and Tire Grip Limit at high speeds
    const absSpeed = Math.abs(this.speed);
    if (absSpeed > 0.25) {
      // Kinematic Ackermann formula: omega = (v / L) * tan(delta), wheelbase L = 2.65m
      const kinematicYaw = (this.speed / 2.65) * Math.tan(this.steeringAngle);
      // Realistic lateral tire grip limit (13.5 m/s² lateral acceleration ceiling)
      const maxGripYaw = 13.5 / Math.max(2.5, absSpeed);
      // Agile drift yaw multiplier during drift
      const driftBoost = this.isDrifting ? 1.45 : 1.0;
      const clampedYaw = Math.max(-maxGripYaw * driftBoost, Math.min(maxGripYaw * driftBoost, kinematicYaw));
      this.heading += clampedYaw * dt;
    } else if (effectiveThrottle > 0 || Math.abs(input.steer) > 0.04) {
      // Responsive stationary / creeping steering response (starting grid or standstill preview)
      const pivotRate = effectiveThrottle > 0 ? 1.25 : 0.55;
      const stationaryTurn = this.steeringAngle * pivotRate * dt;
      this.heading += stationaryTurn;
    }

    // 5. Calculate Velocity with Drift Slip & Lateral Slide
    const forwardX = Math.sin(this.heading);
    const forwardZ = Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    if (this.isDrifting) {
      // True centrifugal lateral slide: sliding outward relative to the turn direction
      // When counter-steering, the driver controls the slip angle without violent snap
      const targetLateral = this.steeringAngle * Math.abs(this.speed) * 0.45;
      const slideLerp = 1 - Math.pow(1 - 0.12, dt * 60);
      this.lateralVelocity += (targetLateral - this.lateralVelocity) * slideLerp;

      // Controlled speed scrubbing during sustained drift
      if (input.throttle > 0 && input.brake === 0) {
        this.speed = Math.max(9.0, this.speed - 2.2 * dt);
      }
      // Accumulate drift points
      this.driftScore += Math.abs(this.lateralVelocity) * 12.0 * dt * this.driftMultiplier;
      this.driftMultiplier = Math.min(4.0, this.driftMultiplier + 0.15 * dt);
      this.driftComboTimer = 1.8;
    } else {
      // Progressive lateral grip recovery so the car doesn't slide when driving normally
      const gripRecovery = 1 - Math.pow(1 - 0.32, dt * 60);
      this.lateralVelocity += (0 - this.lateralVelocity) * gripRecovery;
      if (Math.abs(this.lateralVelocity) < 0.02) this.lateralVelocity = 0;

      // Drift combo cooldown timer
      if (this.driftComboTimer > 0) {
        this.driftComboTimer -= dt;
        if (this.driftComboTimer <= 0) {
          this.driftMultiplier = 1.0;
        }
      }
    }

    // Total displacement: forward velocity + sideways lateral drift
    const totalVelX = forwardX * this.speed + rightX * this.lateralVelocity;
    const totalVelZ = forwardZ * this.speed + rightZ * this.lateralVelocity;

    let nextX = this.position.x + totalVelX * dt;
    let nextZ = this.position.z + totalVelZ * dt;

    // 6. Track / Canyon Guardrail Collision & Solid Clamping
    if (track) {
      const collision = track.checkCollision(nextX, nextZ, this.heading, this.trackCache);
      if (collision.collided) {
        // Strictly clamp car position within the guardrail with safety margin
        const pushX = (collision.normalX || 0) * 0.08;
        const pushZ = (collision.normalZ || 0) * 0.08;
        nextX = collision.clampedX + pushX;
        nextZ = collision.clampedZ + pushZ;

        // Bounce lateral velocity off the guardrail back toward road center
        this.lateralVelocity = -this.lateralVelocity * 0.40;
        this.isDrifting = false;

        // Realistic friction scrub
        this.speed = Math.max(0, this.speed * Math.pow(0.985, dt * 60));

        // Smoothly realign car heading with track curve
        const angleDiff = Math.atan2(
          Math.sin(collision.tangentHeading - this.heading),
          Math.cos(collision.tangentHeading - this.heading)
        );
        this.heading += angleDiff * Math.min(1.0, 12.0 * dt);
      }
    }

    this.position.x = nextX;
    this.position.z = nextZ;

    // Sync vertical elevation with track curve
    if (track && track.curve) {
      const tInfo = track.getTrackTelemetry(this.position, this.trackCache);
      if (tInfo && tInfo.trackPoint) {
        const yLerp = 1 - Math.pow(1 - 0.22, dt * 60);
        this.position.y += (tInfo.trackPoint.y - this.position.y) * yLerp;
      }
    }

    // 7. Visual Transformations on 3D Model
    this.model.root.position.copy(this.position);
    // Apply yaw only on root in 'YXZ' Euler order so the contact shadow stays firmly flat on the tarmac
    this.model.root.rotation.set(0, this.heading, 0, 'YXZ');

    // Steer front wheel pivots
    this.model.frontLeftPivot.rotation.y = this.steeringAngle;
    this.model.frontRightPivot.rotation.y = this.steeringAngle;

    // Spin all wheels (v = omega * r)
    const wheelRotDelta = (this.speed * dt) / 0.38;
    this.model.frontLeftWheel.rotation.x += wheelRotDelta;
    this.model.frontRightWheel.rotation.x += wheelRotDelta;
    this.model.rearLeftWheel.rotation.x += wheelRotDelta;
    this.model.rearRightWheel.rotation.x += wheelRotDelta;

    // Dynamic chassis body roll & pitch applied strictly to chassisGroup
    const targetRoll = (-this.steeringAngle - (this.lateralVelocity / 24.0)) * 0.14;
    const targetPitch = (effectiveThrottle - input.brake) * (this.isNitroActive ? 0.05 : 0.025);

    const chassisLerp = 1 - Math.pow(1 - 0.18, dt * 60);
    this.chassisRoll += (targetRoll - this.chassisRoll) * chassisLerp;
    this.chassisPitch += (targetPitch - this.chassisPitch) * chassisLerp;

    if (this.model.chassisGroup) {
      this.model.chassisGroup.rotation.set(this.chassisPitch, 0, this.chassisRoll, 'YXZ');
    } else {
      this.model.root.rotation.z = this.chassisRoll;
      this.model.root.rotation.x = this.chassisPitch;
    }

    // 8. Visual Nitro Flames & Particle Effects
    const showFlames = this.isNitroActive;
    if (this.model.flameL && this.model.flameR) {
      this.model.flameL.visible = showFlames;
      this.model.flameR.visible = showFlames;
      if (showFlames) {
        const flicker = 0.85 + Math.random() * 0.35;
        this.model.flameL.scale.set(flicker, flicker, flicker * (1.1 + Math.random() * 0.4));
        this.model.flameR.scale.copy(this.model.flameL.scale);
        if (this.model.nitroFlameMaterial) {
          this.model.nitroFlameMaterial.opacity = 0.95;
        }
      }
    }

    // Tire smoke & skidmarks during drift or hard braking
    if (this.isDrifting || (input.brake > 0.5 && this.speed > 8.0)) {
      const rearL = new THREE.Vector3(-0.94, 0.05, -1.35)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
        .add(this.position);
      const rearR = new THREE.Vector3(0.94, 0.05, -1.35)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
        .add(this.position);

      if (this.particleSystem && Math.random() < 0.4) {
        this.particleSystem.emitSmoke(rearL.x, rearL.y, rearL.z, null, 0.5);
        this.particleSystem.emitSmoke(rearR.x, rearR.y, rearR.z, null, 0.5);
      }

      if (this.skidmarkSystem) {
        this.skidmarkSystem.addSkidmark(rearL, rearR, this.heading, 0.8);
      }
    }
  }

  reset(x = 0, z = 0, heading = 0, y = 0) {
    this.position.set(x, y, z);
    this.heading = heading;
    this.speed = 0;
    this.lateralVelocity = 0;
    this.steeringAngle = 0;
    this.isDrifting = false;
    this.isNitroActive = false;
    this.nitro = 100.0;
    this.isNitroLocked = false;
    this.catchupMultiplier = 1.0;
    this.currentThrottle = 0;
    this.chassisRoll = 0;
    this.chassisPitch = 0;

    if (this.model && this.model.root) {
      this.model.root.position.copy(this.position);
      this.model.root.rotation.set(0, this.heading, 0);
      if (this.model.flameL) this.model.flameL.visible = false;
      if (this.model.flameR) this.model.flameR.visible = false;
    }

    if (this.trackCache) {
      this.trackCache.hasCachedT = false;
      this.trackCache.cachedT = 0;
    }
  }

  dispose() {
    if (this.model && this.model.root && this.model.root.parent) {
      this.model.root.parent.remove(this.model.root);
    }
    if (this.model && this.model.materials) {
      this.model.materials.forEach((m) => {
        if (m && typeof m.dispose === 'function') m.dispose();
      });
    }
    if (this.model && this.model.geometries) {
      this.model.geometries.forEach((g) => {
        if (g && typeof g.dispose === 'function') g.dispose();
      });
    }
  }
}
