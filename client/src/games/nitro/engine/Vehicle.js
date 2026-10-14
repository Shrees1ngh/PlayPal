import * as THREE from 'three';
import { createVehicleModel } from './VehicleModel';

/**
 * Arcade Vehicle Controller & Physics Simulator
 * Manages position, velocity, steering angle, drift/traction, and collision bounce.
 */
export class Vehicle {
  constructor(scene, color = 0x00f0ff) {
    this.scene = scene;
    this.model = createVehicleModel(color);
    this.scene.add(this.model.root);

    // Transform State
    this.position = new THREE.Vector3(0, 0, 0);
    this.heading = 0; // Radians (0 = facing +Z)
    this.speed = 0; // m/s
    this.steeringAngle = 0; // Radians of front wheels
    this.lateralVelocity = 0; // Sideways drift

    // Physics Constants (Tuned for responsive, weighty arcade feel)
    this.MAX_SPEED = 38.0; // ~136 km/h standard top speed
    this.MAX_REVERSE_SPEED = -14.0; // ~50 km/h reverse
    this.ACCELERATION = 28.0; // m/s^2
    this.BRAKING = 45.0; // m/s^2
    this.DRAG = 0.982; // Natural rolling resistance
    this.STEER_SPEED = 3.6; // Steering response
    this.MAX_STEER = 0.58; // Max front wheel angle (~33 degrees)
    this.TURN_RATE = 2.2; // Turning rate based on speed

    // Nitro Boost System
    this.nitro = 100.0; // 0 - 100%
    this.isNitroActive = false;
    this.NITRO_BOOST_SPEED = 54.0; // ~194 km/h with nitro
    this.NITRO_ACCELERATION = 55.0;
    this.NITRO_CONSUMPTION_RATE = 32.0; // % per second
    this.NITRO_RECHARGE_RATE = 14.0; // % per second when not boosting

    // Visual Chassis Dynamics (Lean / Pitch)
    this.chassisRoll = 0;
    this.chassisPitch = 0;

    // Radius for circle collision
    this.radius = 1.35;
  }

  update(dt, input, arena) {
    // 1. Process Nitro State
    if (input.nitro && this.nitro > 4.0 && input.throttle > 0.1) {
      this.isNitroActive = true;
      this.nitro = Math.max(0, this.nitro - this.NITRO_CONSUMPTION_RATE * dt);
    } else {
      this.isNitroActive = false;
      this.nitro = Math.min(100.0, this.nitro + this.NITRO_RECHARGE_RATE * dt);
    }

    // 2. Process Throttle & Braking
    const maxForward = this.isNitroActive ? this.NITRO_BOOST_SPEED : this.MAX_SPEED;
    const accelRate = this.isNitroActive ? this.NITRO_ACCELERATION : this.ACCELERATION;

    if (input.throttle > 0) {
      if (this.speed < 0) {
        // Forward input while reversing acts as brake
        this.speed += this.BRAKING * dt;
        if (this.speed > 0) this.speed = 0;
      } else {
        this.speed = Math.min(maxForward, this.speed + accelRate * input.throttle * dt);
      }
    } else if (input.brake > 0) {
      if (this.speed > 0.5) {
        // Brake while moving forward
        this.speed = Math.max(0, this.speed - this.BRAKING * input.brake * dt);
      } else {
        // Reverse once stopped or near stopped
        this.speed = Math.max(this.MAX_REVERSE_SPEED, this.speed - accelRate * 0.65 * input.brake * dt);
      }
    } else {
      // Natural coasting drag
      this.speed *= Math.pow(this.DRAG, dt * 60);
      if (Math.abs(this.speed) < 0.08) this.speed = 0;
    }

    // 3. Process Steering (Smooth return to center)
    const targetSteer = -input.steer * this.MAX_STEER;
    this.steeringAngle += (targetSteer - this.steeringAngle) * Math.min(1.0, this.STEER_SPEED * dt * 4.0);

    // Rotate heading when moving (speed dependent turning)
    if (Math.abs(this.speed) > 0.2) {
      const speedNorm = Math.min(1.0, Math.abs(this.speed) / 18.0);
      const direction = Math.sign(this.speed);
      const yawDelta = this.steeringAngle * this.TURN_RATE * speedNorm * direction * dt;
      this.heading += yawDelta;
    }

    // 4. Calculate Forward Displacement & Velocity
    const forwardX = Math.sin(this.heading);
    const forwardZ = Math.cos(this.heading);

    let nextX = this.position.x + forwardX * this.speed * dt;
    let nextZ = this.position.z + forwardZ * this.speed * dt;

    // 5. Arena Obstacle & Wall Collision Response
    if (arena) {
      const collision = arena.checkCollision(nextX, nextZ, this.radius);
      if (collision.collided) {
        // Push vehicle out along collision normal
        nextX += collision.normalX * (collision.minOverlap + 0.12);
        nextZ += collision.normalZ * (collision.minOverlap + 0.12);

        // Reflect velocity / reduce speed on collision bounce
        this.speed = -this.speed * 0.35;
      }
    }

    this.position.x = nextX;
    this.position.z = nextZ;

    // 6. Visual Animation of 3D Model
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.heading;

    // Steer front wheel pivots
    this.model.frontLeftPivot.rotation.y = this.steeringAngle;
    this.model.frontRightPivot.rotation.y = this.steeringAngle;

    // Spin all 4 wheels proportional to forward travel
    const wheelRotDelta = (this.speed * dt) / 0.38;
    this.model.frontLeftWheel.rotation.x += wheelRotDelta;
    this.model.frontRightWheel.rotation.x += wheelRotDelta;
    this.model.rearLeftWheel.rotation.x += wheelRotDelta;
    this.model.rearRightWheel.rotation.x += wheelRotDelta;

    // Chassis dynamic body roll and pitch
    const targetRoll = -this.steeringAngle * Math.min(1.0, Math.abs(this.speed) / 25.0) * 0.14;
    const targetPitch = (input.throttle - input.brake) * (this.isNitroActive ? 0.08 : 0.04);

    this.chassisRoll += (targetRoll - this.chassisRoll) * 0.15;
    this.chassisPitch += (targetPitch - this.chassisPitch) * 0.15;

    this.model.root.rotation.z = this.chassisRoll;
    this.model.root.rotation.x = this.chassisPitch;

    // Nitro Exhaust Jet Flames
    if (this.isNitroActive) {
      this.model.nitroFlameMaterial.opacity = 0.85 + Math.random() * 0.15;
      const pulseScale = 1.0 + Math.random() * 0.45;
      this.model.flameL.scale.set(pulseScale, pulseScale, pulseScale * 1.5);
      this.model.flameR.scale.set(pulseScale, pulseScale, pulseScale * 1.5);
    } else {
      this.model.nitroFlameMaterial.opacity = 0.0;
    }
  }

  getSpeedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  getForwardDirection() {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  reset(x = 0, z = 0, heading = 0) {
    this.position.set(x, 0, z);
    this.heading = heading;
    this.speed = 0;
    this.steeringAngle = 0;
    this.nitro = 100.0;
    this.isNitroActive = false;
  }

  dispose() {
    if (this.model.root.parent) {
      this.model.root.parent.remove(this.model.root);
    }
    this.model.materials.forEach((mat) => mat.dispose());
  }
}
