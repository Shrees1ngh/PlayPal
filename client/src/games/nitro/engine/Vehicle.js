import * as THREE from 'three';
import { createVehicleModel } from './VehicleModel';
import { createTrackTelemetryCache } from './CanyonTrack';

/**
 * Arcade Canyon Drift Vehicle Simulator
 * Features authentic lateral drift physics, counter-steering,
 * tire smoke generation, road skidmark ribbons, and drift score combo metrics.
 */
export class Vehicle {
  constructor(scene, color = '#9a6bb2', particleSystem = null, skidmarkSystem = null, onLoaded = null) {
    this.scene = scene;
    this.particleSystem = particleSystem;
    this.skidmarkSystem = skidmarkSystem;

    // Build low-poly wedge supercar model matching reference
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

    // Physics Tuning (Smooth, realistic sports car progression)
    this.MAX_SPEED = 42.0; // ~151 km/h standard top speed
    this.MAX_REVERSE_SPEED = -15.0; // ~54 km/h reverse
    this.ACCELERATION = 15.0; // Progressive smooth sports car acceleration (was 32)
    this.BRAKING = 38.0; // Responsive braking
    this.DRAG = 0.988;
    this.STEER_SPEED = 5.2; // Quick steering snap
    this.MAX_STEER = 0.62; // Max front wheel angle (~35 deg)
    this.TURN_RATE = 2.6;

    // Drift Parameters
    this.DRIFT_THRESHOLD_SPEED = 18.0; // Needs at least ~65 km/h to initiate drift
    this.DRIFT_TRACTION = 0.93; // How much sideways slide is allowed during drift
    this.NORMAL_TRACTION = 0.72; // Snappy recovery when exiting drift

    // Nitro Boost System
    this.nitro = 100.0; // 0 - 100%
    this.isNitroActive = false;
    this.NITRO_BOOST_SPEED = 58.0; // ~208 km/h boost speed
    this.NITRO_ACCELERATION = 28.0;
    this.NITRO_CONSUMPTION_RATE = 30.0;
    this.NITRO_RECHARGE_RATE = 15.0;

    // Visual Chassis Dynamics (Lean / Pitch / Camera shake)
    this.chassisRoll = 0;
    this.chassisPitch = 0;
    this.radius = 1.35;
    this.currentThrottle = 0;
    this.isNitroLocked = false;

    // Independent per-vehicle track telemetry and collision cache
    this.trackCache = createTrackTelemetryCache();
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

    // Auto-throttle: Pressing nitro applies 100% drive so users don't need 3 fingers!
    const effectiveThrottle = this.isNitroActive ? 1.0 : (input.throttle || 0);

    // 2. Process Throttle & Braking (Braking works even while throttle is pressed)
    const throttleLerp = 1 - Math.pow(1 - 0.10, dt * 60);
    this.currentThrottle += (effectiveThrottle - this.currentThrottle) * throttleLerp;

    const maxForward = this.isNitroActive ? this.NITRO_BOOST_SPEED : this.MAX_SPEED;
    const accelRate = this.isNitroActive ? this.NITRO_ACCELERATION : this.ACCELERATION;

    // Smooth nitro overshoot decay: decelerate at 25 m/s² down to maxForward without snapping
    if (this.speed > maxForward) {
      this.speed = Math.max(maxForward, this.speed - 25.0 * dt);
    }

    if (input.brake > 0) {
      // Responsive braking works regardless of whether throttle is held
      if (this.speed > 0.5) {
        this.speed = Math.max(0, this.speed - this.BRAKING * input.brake * dt);
      } else if (effectiveThrottle === 0) {
        // Reverse only when virtually stopped and not pressing throttle
        this.speed = Math.max(this.MAX_REVERSE_SPEED, this.speed - accelRate * 0.65 * input.brake * dt);
      }
    }

    if (effectiveThrottle > 0 && input.brake === 0) {
      if (this.speed < 0) {
        this.speed += this.BRAKING * dt;
        if (this.speed > 0) this.speed = 0;
      } else if (this.speed < maxForward) {
        // Natural progressive launch from standstill
        const launchTorque = Math.min(1.0, 0.40 + (this.speed / 12.0) * 0.60);
        this.speed = Math.min(maxForward, this.speed + accelRate * this.currentThrottle * launchTorque * dt);
      }
    } else if (effectiveThrottle === 0 && input.brake === 0) {
      this.speed *= Math.pow(this.DRAG, dt * 60);
      if (Math.abs(this.speed) < 0.08) this.speed = 0;
    }

    // 3. Process Steering (Speed-dependent responsiveness for straight-line stability)
    const speedRatio = Math.min(1.0, Math.abs(this.speed) / this.MAX_SPEED);
    const dynamicSteerLimit = this.MAX_STEER * THREE.MathUtils.lerp(1.0, 0.74, speedRatio);
    const targetSteer = -input.steer * dynamicSteerLimit;
    const steerLerp = 1 - Math.pow(1 - 0.25, dt * 60);
    this.steeringAngle += (targetSteer - this.steeringAngle) * steerLerp;

    // 4. Drift Mechanics Detection & Handling
    const isDriftInput = Boolean(input.drift);
    const isHighSpeed = Math.abs(this.speed) >= 10.0; // ~36 km/h
    const isHardTurn = Math.abs(this.steeringAngle) > 0.16;
    const isInitiatingDrift = isDriftInput || (input.brake > 0.1 && isHardTurn);

    // Initiate drift on dedicated DRIFT button/space or hard brake turn
    if (isHighSpeed && isInitiatingDrift && (isHardTurn || Math.abs(input.steer) > 0.2)) {
      this.isDrifting = true;
    } else if (Math.abs(this.speed) < 8.0 || (!isDriftInput && Math.abs(this.steeringAngle) < 0.05 && input.brake <= 0.1)) {
      this.isDrifting = false;
    }

    // Yaw Turn Rate (Speed-dependent, boosted during drift)
    if (Math.abs(this.speed) > 0.2) {
      const speedNorm = Math.min(1.0, Math.abs(this.speed) / 18.0);
      const direction = Math.sign(this.speed);
      const driftTurnMultiplier = this.isDrifting ? 1.35 : 1.0;
      const yawDelta = this.steeringAngle * this.TURN_RATE * speedNorm * direction * driftTurnMultiplier * dt;
      this.heading += yawDelta;
    }

    // 5. Calculate Velocity with Drift Slip & Lateral Slide
    const forwardX = Math.sin(this.heading);
    const forwardZ = Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    if (this.isDrifting) {
      // Controlled lateral slide builds up in the opposite direction of the steer
      const targetLateral = -this.steeringAngle * this.speed * 0.42;
      const slideLerp = 1 - Math.pow(1 - 0.12, dt * 60);
      this.lateralVelocity += (targetLateral - this.lateralVelocity) * slideLerp;
      // Do not bleed forward speed too quickly during drift if throttle is applied
      if (input.throttle > 0 && input.brake === 0) {
        this.speed = Math.max(8.0, this.speed - 3.0 * dt);
      }
    } else {
      // Rapid lateral grip recovery so the car doesn't slide when driving normally
      this.lateralVelocity *= Math.pow(0.72, dt * 60);
      if (Math.abs(this.lateralVelocity) < 0.04) this.lateralVelocity = 0;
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
        // Strictly clamp car position within the guardrail with safety margin - CANNOT penetrate!
        const pushX = (collision.normalX || 0) * 0.08;
        const pushZ = (collision.normalZ || 0) * 0.08;
        nextX = collision.clampedX + pushX;
        nextZ = collision.clampedZ + pushZ;

        // Bounce lateral velocity off the guardrail back toward road center
        this.lateralVelocity = -this.lateralVelocity * 0.45;
        this.isDrifting = false;

        // Realistic friction scrub (dt-independent)
        this.speed = Math.max(0, this.speed * Math.pow(0.985, dt * 60));

        // Smoothly realign car heading with track curve so it glances cleanly along the guardrail
        const angleDiff = Math.atan2(
          Math.sin(collision.tangentHeading - this.heading),
          Math.cos(collision.tangentHeading - this.heading)
        );
        this.heading += angleDiff * Math.min(1.0, 12.0 * dt);
      }
    }

    this.position.x = nextX;
    this.position.z = nextZ;

    // Sync vertical elevation with track curve if available (dt-independent)
    if (track && track.curve) {
      const tInfo = track.getTrackTelemetry(this.position, this.trackCache);
      if (tInfo && tInfo.trackPoint) {
        const yLerp = 1 - Math.pow(1 - 0.20, dt * 60);
        this.position.y += (tInfo.trackPoint.y - this.position.y) * yLerp;
      }
    }

    // 7. Visual Transformations on 3D Model
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.heading;

    // Steer front wheel pivots
    this.model.frontLeftPivot.rotation.y = this.steeringAngle;
    this.model.frontRightPivot.rotation.y = this.steeringAngle;

    // Spin all wheels
    const wheelRotDelta = (this.speed * dt) / 0.38;
    this.model.frontLeftWheel.rotation.x += wheelRotDelta;
    this.model.frontRightWheel.rotation.x += wheelRotDelta;
    this.model.rearLeftWheel.rotation.x += wheelRotDelta;
    this.model.rearRightWheel.rotation.x += wheelRotDelta;

    // Dynamic chassis body roll & pitch (dt-independent)
    const targetRoll = (-this.steeringAngle - (this.lateralVelocity / 20.0)) * 0.16;
    const targetPitch = (input.throttle - input.brake) * (this.isNitroActive ? 0.07 : 0.035);

    const chassisLerp = 1 - Math.pow(1 - 0.18, dt * 60);
    this.chassisRoll += (targetRoll - this.chassisRoll) * chassisLerp;
    this.chassisPitch += (targetPitch - this.chassisPitch) * chassisLerp;

    this.model.root.rotation.z = this.chassisRoll;
    this.model.root.rotation.x = this.chassisPitch;

    // 8. Drift VFX: Smoke Puffs & Skidmarks
    const rearLeftTireWorld = new THREE.Vector3(-1.0, 0.05, -1.25)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
      .add(this.position);
    const rearRightTireWorld = new THREE.Vector3(1.0, 0.05, -1.25)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), this.heading)
      .add(this.position);

    if (this.isDrifting && Math.abs(this.speed) > 10.0) {
      // Drift Score Accumulation
      const driftPoints = Math.round(Math.abs(this.lateralVelocity) * 12 * this.driftMultiplier);
      this.driftScore += driftPoints;
      this.driftMultiplier = Math.min(5.0, this.driftMultiplier + 0.15 * dt);
      this.driftComboTimer = 1.5;

      // Spawn Billowing Low-Poly Drift Smoke Puffs (Just like in screenshot!)
      if (this.particleSystem && Math.random() < 0.75) {
        this.particleSystem.emitSmoke(
          rearLeftTireWorld.x,
          rearLeftTireWorld.y,
          rearLeftTireWorld.z,
          new THREE.Vector3(totalVelX * 0.1, 0.5, totalVelZ * 0.1),
          0.65
        );
        this.particleSystem.emitSmoke(
          rearRightTireWorld.x,
          rearRightTireWorld.y,
          rearRightTireWorld.z,
          new THREE.Vector3(totalVelX * 0.1, 0.5, totalVelZ * 0.1),
          0.65
        );
      }

      // Lay down dark asphalt tire skidmarks
      if (this.skidmarkSystem) {
        this.skidmarkSystem.addSkidmark(
          rearLeftTireWorld,
          rearRightTireWorld,
          this.heading,
          Math.min(1.0, Math.abs(this.lateralVelocity) / 8.0)
        );
      }
    } else {
      // Drift combo cooldown
      if (this.driftComboTimer > 0) {
        this.driftComboTimer -= dt;
      } else {
        this.driftMultiplier = 1.0;
      }
    }

    // Nitro Exhaust Jet Flames
    if (this.isNitroActive) {
      if (this.model.flameL) this.model.flameL.visible = true;
      if (this.model.flameR) this.model.flameR.visible = true;
      this.model.nitroFlameMaterial.opacity = 0.9 + Math.random() * 0.1;
      const pulseScale = 1.0 + Math.random() * 0.45;
      this.model.flameL.scale.set(pulseScale, pulseScale, pulseScale * 1.6);
      this.model.flameR.scale.set(pulseScale, pulseScale, pulseScale * 1.6);
    } else {
      if (this.model.flameL) this.model.flameL.visible = false;
      if (this.model.flameR) this.model.flameR.visible = false;
      this.model.nitroFlameMaterial.opacity = 0.0;
    }
  }

  getSpeedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  getDriftTelemetry() {
    return {
      isDrifting: this.isDrifting,
      driftScore: this.driftScore,
      driftMultiplier: parseFloat(this.driftMultiplier.toFixed(1)),
      driftComboActive: this.driftComboTimer > 0,
    };
  }

  reset(x = 0, z = 0, heading = 0, y = 0) {
    this.position.set(x, y, z);
    this.heading = heading;
    this.speed = 0;
    this.steeringAngle = 0;
    this.lateralVelocity = 0;
    this.isDrifting = false;
    this.nitro = 100.0;
    this.isNitroActive = false;
    this.isNitroLocked = false;
    this.currentThrottle = 0;
    this.driftScore = 0;
    this.driftMultiplier = 1.0;
    this.driftComboTimer = 0;
    this.chassisRoll = 0;
    this.chassisPitch = 0;
    if (this.trackCache) {
      this.trackCache.hasCachedT = false;
      this.trackCache.lastQueryPos.set(-999999, -999999, -999999);
    }
    if (this.model && this.model.root) {
      this.model.root.position.copy(this.position);
      this.model.root.rotation.set(0, this.heading, 0);
    }
  }

  setColor(newColor) {
    if (this.model && typeof this.model.setColor === 'function') {
      this.model.setColor(newColor);
    }
  }

  dispose() {
    if (this.model.root.parent) {
      this.model.root.parent.remove(this.model.root);
    }
    if (this.model.geometries) {
      this.model.geometries.forEach((geo) => geo.dispose());
    }
    this.model.materials.forEach((mat) => mat.dispose());
  }
}
