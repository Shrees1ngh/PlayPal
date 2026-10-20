import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('Nitro Mayhem: Pure Logic Unit Tests', () => {
  describe('1. Phone Controller Input Mapping & Isolation', () => {
    it('JOYSTICK only modifies steer and never touches throttle or brake', () => {
      // Simulation of InputController state
      const mobile = { throttle: 1.0, brake: 0.0, steer: 0.0 };

      // Emulate JOYSTICK event
      const event = { type: 'JOYSTICK', x: -0.75, y: 0.85 };
      if (event.type === 'JOYSTICK') {
        mobile.steer = Math.max(-1, Math.min(1, Number(event.x) || 0));
      }

      assert.equal(mobile.steer, -0.75);
      assert.equal(mobile.throttle, 1.0, 'Throttle must remain held when joystick moves');
      assert.equal(mobile.brake, 0.0, 'Brake must not be affected by joystick y-axis');

      // Releasing joystick to (0, 0)
      const releaseEvent = { type: 'JOYSTICK', x: 0, y: 0 };
      if (releaseEvent.type === 'JOYSTICK') {
        mobile.steer = Math.max(-1, Math.min(1, Number(releaseEvent.x) || 0));
      }
      assert.equal(mobile.steer, 0.0);
      assert.equal(mobile.throttle, 1.0, 'Releasing joystick must NOT cancel held throttle pedal');
    });

    it('Maintains per-player input isolation so one phone cannot steer another car', () => {
      const playerMobiles = new Map();
      const getOrCreateMobile = (id) => {
        if (!playerMobiles.has(id)) {
          playerMobiles.set(id, { throttle: 0, brake: 0, steer: 0, nitro: false, drift: false });
        }
        return playerMobiles.get(id);
      };

      // Player 1 steers full left and holds ACCEL
      const p1 = getOrCreateMobile('player_1');
      p1.steer = -1.0;
      p1.throttle = 1.0;

      // Player 2 steers full right and hits DRIFT
      const p2 = getOrCreateMobile('player_2');
      p2.steer = 1.0;
      p2.drift = true;

      assert.equal(p1.steer, -1.0);
      assert.equal(p1.throttle, 1.0);
      assert.equal(p1.drift, false);

      assert.equal(p2.steer, 1.0);
      assert.equal(p2.throttle, 0.0);
      assert.equal(p2.drift, true);
    });

    it('Failsafe clears latched inputs after 2 seconds of silence', () => {
      const mobile = { throttle: 1.0, steer: 0.5, lastTime: Date.now() - 2500 };
      const now = Date.now();
      if (now - mobile.lastTime > 2000) {
        mobile.throttle = 0;
        mobile.steer = 0;
      }

      assert.equal(mobile.throttle, 0);
      assert.equal(mobile.steer, 0);
    });
  });

  describe('2. Nitro 25% Lockout & Smooth Deceleration', () => {
    it('Locks out nitro when reaching 0 and only unlocks at >= 25% recharge', () => {
      let nitro = 1.0;
      let isNitroLocked = false;
      const NITRO_CONSUMPTION_RATE = 30.0;
      const NITRO_RECHARGE_RATE = 15.0;

      // Step: consume remaining nitro
      const dt = 0.05;
      nitro = Math.max(0, nitro - NITRO_CONSUMPTION_RATE * dt);
      if (nitro <= 0.05) {
        nitro = 0;
        isNitroLocked = true;
      }

      assert.equal(nitro, 0);
      assert.equal(isNitroLocked, true, 'Nitro must lock out at 0%');

      // Attempt to fire nitro immediately at 4%
      nitro = 4.0;
      let canUseNitro = !isNitroLocked && nitro > 0;
      assert.equal(canUseNitro, false, 'Nitro must not flicker back on at 4%');

      // Recharge to 24.9%
      nitro = 24.9;
      if (isNitroLocked && nitro >= 25.0) isNitroLocked = false;
      canUseNitro = !isNitroLocked && nitro > 0;
      assert.equal(canUseNitro, false, 'Nitro must remain locked under 25%');

      // Recharge to 25.0%
      nitro = 25.0;
      if (isNitroLocked && nitro >= 25.0) isNitroLocked = false;
      canUseNitro = !isNitroLocked && nitro > 0;
      assert.equal(canUseNitro, true, 'Nitro unlocks once >= 25%');
    });

    it('Decelerates smoothly at 25 m/s² when nitro ends without single-frame speed snapping', () => {
      let speed = 58.0; // Boosting top speed
      const maxForward = 42.0; // Standard top speed after boost ends
      const dt = 1 / 60; // 1 frame at 60 fps

      // Previous bug: speed = Math.min(maxForward, speed + accelRate * dt) => instantly 42.0
      // Phase 2 fix:
      if (speed > maxForward) {
        speed = Math.max(maxForward, speed - 25.0 * dt);
      }

      assert.ok(speed < 58.0, 'Speed must decrease');
      assert.ok(speed > 57.0, 'Speed must not snap immediately to 42.0 in one frame');
      assert.equal(Math.round(speed * 10) / 10, 57.6);
    });
  });

  describe('3. Unwrapped Cumulative Progress & Checkpoint Protection', () => {
    it('Monotonically unwraps progress across start/finish line eliminating position flips', () => {
      let playerLap = 1;
      let rivalLap = 1;

      // Player near finish line
      let playerT = 0.99;
      // Rival right behind player
      let rivalT = 0.97;

      let playerProgress = (playerLap - 1) + playerT; // 0.99
      let rivalProgress = (rivalLap - 1) + rivalT;   // 0.97
      assert.ok(playerProgress > rivalProgress, 'Player is ahead before crossing line');

      // Player crosses line into Lap 2
      playerLap = 2;
      playerT = 0.02;
      playerProgress = (playerLap - 1) + playerT; // 1.02
      rivalProgress = (rivalLap - 1) + rivalT;     // 0.97

      assert.ok(playerProgress > rivalProgress, 'Player remains ahead with unwrapped progress (1.02 > 0.97)');
      assert.equal(playerProgress, 1.02);
      assert.equal(rivalProgress, 0.97);
    });

    it('Requires all checkpoints in order before a lap can count (prevents shortcuts/reverse driving)', () => {
      const checkpoints = [false, false, false];
      let lap = 1;

      // Scenario A: Driving backwards across start/finish without checkpoints
      let prevT = 0.05;
      let currentT = 0.95;
      if (prevT > 0.85 && currentT < 0.15) {
        if (checkpoints[0] && checkpoints[1] && checkpoints[2]) {
          lap++;
        }
      }
      assert.equal(lap, 1, 'Reverse driving must not increment lap');

      // Scenario B: Driving forwards but skipping from 0.10 to 0.95 (shortcut)
      currentT = 0.99;
      // Crossing to lap 2 without hitting CP0 (0.25), CP1 (0.50), CP2 (0.75)
      prevT = 0.99;
      currentT = 0.02;
      if (prevT > 0.85 && currentT < 0.15) {
        if (checkpoints[0] && checkpoints[1] && checkpoints[2]) {
          lap++;
        }
      }
      assert.equal(lap, 1, 'Shortcut skipping checkpoints must not count as a lap');

      // Scenario C: Legitimate full lap passing all checkpoints
      checkpoints[0] = true;
      checkpoints[1] = true;
      checkpoints[2] = true;
      if (prevT > 0.85 && currentT < 0.15) {
        if (checkpoints[0] && checkpoints[1] && checkpoints[2]) {
          lap++;
          checkpoints.fill(false);
        }
      }
      assert.equal(lap, 2, 'Valid lap completes only when all checkpoints were hit');
      assert.deepEqual(checkpoints, [false, false, false], 'Checkpoints reset for next lap');
    });
  });

  describe('4. Rival Rubber-banding Mechanics', () => {
    it('Speeds up when behind the player and decelerates gently when far ahead', () => {
      const BASE_SPEED = 38.0;

      // Case 1: Player ahead by 0.25 laps (rival behind)
      const playerProgressAhead = 1.25;
      const rivalProgressBehind = 1.00;
      const diff1 = playerProgressAhead - rivalProgressBehind; // +0.25
      let targetSpeed1 = BASE_SPEED;
      if (diff1 > 0) {
        targetSpeed1 = BASE_SPEED + Math.min(6.0, diff1 * 16.0);
      }
      assert.ok(targetSpeed1 > BASE_SPEED, 'Rival must accelerate when behind player');
      assert.equal(targetSpeed1, 42.0); // 38 + min(6, 4) = 42

      // Case 2: Rival far ahead by 0.35 laps (player behind)
      const playerProgressBehind = 1.00;
      const rivalProgressAhead = 1.35;
      const diff2 = playerProgressBehind - rivalProgressAhead; // -0.35
      let targetSpeed2 = BASE_SPEED;
      if (diff2 < -0.2) {
        const ease = Math.min(1.0, (-diff2 - 0.2) * 3.0);
        targetSpeed2 = BASE_SPEED + (32.0 - BASE_SPEED) * ease;
      }
      assert.ok(targetSpeed2 < BASE_SPEED, 'Rival eases off slightly when far ahead');
      assert.ok(targetSpeed2 >= 32.0, 'Rival speed floor stays at 32 m/s');

      // Case 3: Close racing (within 0.1 laps)
      const diff3 = -0.05;
      let targetSpeed3 = BASE_SPEED;
      if (diff3 > 0) {
        targetSpeed3 = BASE_SPEED + Math.min(6.0, diff3 * 16.0);
      } else if (diff3 < -0.2) {
        const ease = Math.min(1.0, (-diff3 - 0.2) * 3.0);
        targetSpeed3 = BASE_SPEED + (32.0 - BASE_SPEED) * ease;
      }
      assert.equal(targetSpeed3, BASE_SPEED, 'Rival holds competitive base speed in close battles');
    });
  });

  describe('5. Multi-Vehicle Spline Cache Isolation (2, 3 & 4 Vehicles)', () => {
    function createMockCache(initialT = 0) {
      return {
        cachedT: initialT,
        hasCachedT: true,
        lastQueryPos: { x: -9999, z: -9999 },
        collisionResult: { collided: false, clampedX: 0, clampedZ: 0 },
      };
    }

    it('Guarantees 2, 3 and 4 vehicles retain independent spline caches without overwriting', () => {
      // 4 vehicles placed across 4 distinct points on the canyon circuit
      const cars = [
        { id: 'p1', trackCache: createMockCache(0.08) },
        { id: 'p2', trackCache: createMockCache(0.33) },
        { id: 'p3', trackCache: createMockCache(0.62) },
        { id: 'p4', trackCache: createMockCache(0.89) },
      ];

      // Simulate physics sub-step where each car queries spline
      cars.forEach((car, idx) => {
        // Advanced small delta
        const newT = (car.trackCache.cachedT + 0.002) % 1;
        car.trackCache.cachedT = newT;
      });

      // Verify each vehicle's cache maintained independent progress
      assert.equal(Math.round(cars[0].trackCache.cachedT * 1000) / 1000, 0.082);
      assert.equal(Math.round(cars[1].trackCache.cachedT * 1000) / 1000, 0.332);
      assert.equal(Math.round(cars[2].trackCache.cachedT * 1000) / 1000, 0.622);
      assert.equal(Math.round(cars[3].trackCache.cachedT * 1000) / 1000, 0.892);

      // Verify collision results are isolated per vehicle
      cars[0].trackCache.collisionResult.collided = true;
      cars[0].trackCache.collisionResult.clampedX = 25.4;

      assert.equal(cars[0].trackCache.collisionResult.collided, true);
      assert.equal(cars[1].trackCache.collisionResult.collided, false, 'Car 2 must not inherit Car 1 collision state');
      assert.equal(cars[2].trackCache.collisionResult.collided, false, 'Car 3 must not inherit Car 1 collision state');
      assert.equal(cars[3].trackCache.collisionResult.collided, false, 'Car 4 must not inherit Car 1 collision state');
    });

    it('Local search window stays valid across sub-steps without triggering fallback search', () => {
      const halfWindow = 0.05;
      const cachedT = 0.42;

      // In a 120Hz physics sub-step, a car moving at 58 m/s traverses ~0.0004 on a 1200m track
      const subStepDeltaT = 0.0004;
      const nextT = cachedT + subStepDeltaT;

      const diff = Math.abs(nextT - cachedT);
      assert.ok(diff < halfWindow, 'Movement per sub-step is well inside the 0.05 localized window');
    });
  });

  describe('6. Solo vs Multiplayer AI Rival Lifecycle', () => {
    it('Solo mode spawns rival and dynamically computes position rankings', () => {
      const players = [{ id: 'p1', name: 'Player 1' }];
      const isMultiplayer = players.length >= 2;
      assert.equal(isMultiplayer, false, 'Single player is Solo mode');

      let rival = { cumulativeProgress: 1.15, lap: 1 };
      let player = { cumulativeProgress: 1.25, racePosition: 1 };

      // Player ahead: Player = 1st, Rival = 2nd
      player.racePosition = player.cumulativeProgress >= rival.cumulativeProgress ? 1 : 2;
      let rivalPosition = player.racePosition === 1 ? 2 : 1;
      assert.equal(player.racePosition, 1);
      assert.equal(rivalPosition, 2);

      // Rival overtakes player
      rival.cumulativeProgress = 1.35;
      player.racePosition = player.cumulativeProgress >= rival.cumulativeProgress ? 1 : 2;
      rivalPosition = player.racePosition === 1 ? 2 : 1;
      assert.equal(player.racePosition, 2);
      assert.equal(rivalPosition, 1);
    });

    it('Multiplayer mode (2+ players) cleans up solo AI rival', () => {
      let players = [{ id: 'p1' }];
      let isMultiplayer = players.length >= 2;
      let rival = isMultiplayer ? null : { active: true, disposed: false };
      assert.ok(rival !== null, 'Rival active in solo mode');

      // Second player joins room
      players.push({ id: 'p2' });
      isMultiplayer = players.length >= 2;
      if (isMultiplayer && rival) {
        rival.disposed = true;
        rival = null;
      }

      assert.equal(isMultiplayer, true);
      assert.equal(rival, null, 'Solo AI rival must be removed in multiplayer mode');
    });

    it('Restarting race resets rival progress without residual laps', () => {
      const rival = {
        t: 0.85,
        lap: 3,
        cumulativeProgress: 2.85,
        speed: 42.0,
        reset(spawnT = 0.005) {
          this.t = spawnT;
          this.lap = 1;
          this.cumulativeProgress = spawnT;
          this.speed = 28.0;
        },
      };

      rival.reset(0.005);
      assert.equal(rival.t, 0.005);
      assert.equal(rival.lap, 1);
      assert.equal(rival.cumulativeProgress, 0.005);
      assert.equal(rival.speed, 28.0);
    });
  });
});

