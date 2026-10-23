/**
 * Unified Input Controller
 * Merges keyboard inputs and mobile controller socket inputs into normalized { throttle, brake, steer, nitro } values.
 */
export class InputController {
  constructor(onPauseToggle = null) {
    this.onPauseToggle = onPauseToggle;

    this.keys = {
      up: false,
      down: false,
      left: false,
      right: false,
      nitro: false,
      drift: false,
    };

    // Per-player mobile controller input state (Map of playerId/index -> state)
    this.playerMobiles = new Map();
    this.mobile = {
      throttle: 0,
      brake: 0,
      steer: 0,
      nitro: false,
      drift: false,
      lastTime: 0,
    };
    this.playerMobiles.set('default', this.mobile);

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  handleKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (typeof this.onPauseToggle === 'function') {
        this.onPauseToggle();
      }
      return;
    }

    if (e.code === 'ArrowUp' || e.code === 'KeyW') this.keys.up = true;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') this.keys.down = true;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyN') this.keys.nitro = true;
    if (e.code === 'Space' || e.code === 'KeyB') this.keys.drift = true;
  }

  handleKeyUp(e) {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') this.keys.up = false;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') this.keys.down = false;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyN') this.keys.nitro = false;
    if (e.code === 'Space' || e.code === 'KeyB') this.keys.drift = false;
  }

  getOrCreateMobile(playerKey) {
    const key = playerKey || 'default';
    if (!this.playerMobiles.has(key)) {
      this.playerMobiles.set(key, {
        throttle: 0,
        brake: 0,
        steer: 0,
        nitro: false,
        drift: false,
        lastTime: 0,
      });
    }
    return this.playerMobiles.get(key);
  }

  /**
   * Reset latched mobile inputs (called on disconnect, blur, or inactivity failsafe)
   */
  resetMobileInputs(playerKey = null) {
    if (playerKey) {
      const m = this.playerMobiles.get(playerKey);
      if (m) {
        m.throttle = 0;
        m.brake = 0;
        m.steer = 0;
        m.nitro = false;
        m.drift = false;
      }
    } else {
      for (const m of this.playerMobiles.values()) {
        m.throttle = 0;
        m.brake = 0;
        m.steer = 0;
        m.nitro = false;
        m.drift = false;
      }
    }
  }

  /**
   * Handle mobile controller inputs from PlayPal socket, routed per player
   */
  handleSocketInput(event) {
    if (!event) return;

    const applyState = (target) => {
      if (!target) return;
      target.lastTime = Date.now();
      if (event.type === 'JOYSTICK' || event.type === 'STEER' || event.type === 'TILT_STEER') {
        const x = Number(event.x) || 0;
        // Sets steer (-1.0 to 1.0)
        target.steer = Math.max(-1, Math.min(1, x));
      } else if (event.type === 'BTN_DOWN') {
        if (event.btn === 'A' || event.btn === 'ACCEL' || event.btn === 'DRIVE') {
          target.throttle = 1.0;
        } else if (event.btn === 'B' || event.btn === 'NITRO') {
          target.nitro = true;
        } else if (event.btn === 'BRAKE' || event.btn === 'REVERSE') {
          target.brake = 1.0;
        } else if (event.btn === 'DRIFT' || event.btn === 'HANDBRAKE') {
          target.drift = true;
        }
      } else if (event.type === 'BTN_UP') {
        if (event.btn === 'A' || event.btn === 'ACCEL' || event.btn === 'DRIVE') {
          target.throttle = 0.0;
        } else if (event.btn === 'B' || event.btn === 'NITRO') {
          target.nitro = false;
        } else if (event.btn === 'BRAKE' || event.btn === 'REVERSE') {
          target.brake = 0.0;
        } else if (event.btn === 'DRIFT' || event.btn === 'HANDBRAKE') {
          target.drift = false;
        }
      }
    };

    // 1. Route by playerId (session UUID)
    if (event.playerId) {
      applyState(this.getOrCreateMobile(event.playerId));
    }

    // 2. Route by playerIndex (1-indexed: 1 -> p_1, 2 -> p_2)
    if (event.playerIndex !== undefined && event.playerIndex !== null) {
      applyState(this.getOrCreateMobile('p_' + event.playerIndex));
    }

    // 3. Fallback for single-player solo test drive ONLY if event is untagged or from P1
    if (!event.playerIndex || event.playerIndex === 1) {
      applyState(this.mobile);
      applyState(this.getOrCreateMobile('default'));
    }
  }

  /**
   * Returns current normalized input values for a specific player (100% controller driven)
   */
  getInput(playerKey = null, playerIndex = null, allowSoloFallback = false) {
    let m = null;
    if (playerKey && this.playerMobiles.has(playerKey)) {
      m = this.playerMobiles.get(playerKey);
    }
    if ((!m || (m.throttle === 0 && m.brake === 0 && m.steer === 0 && !m.nitro && !m.drift)) && playerIndex !== null && playerIndex !== undefined) {
      const pIdxKey = 'p_' + playerIndex;
      if (this.playerMobiles.has(pIdxKey)) {
        m = this.playerMobiles.get(pIdxKey);
      }
    }
    if ((!m || (m.throttle === 0 && m.brake === 0 && m.steer === 0 && !m.nitro && !m.drift)) && allowSoloFallback) {
      m = this.playerMobiles.get('default') || this.mobile;
    }
    if (!m) {
      m = this.getOrCreateMobile(playerKey || 'default');
    }

    // Host failsafe: If no phone input for > 2.5 seconds while any state is latched, reset it
    const hasLatchedMobile = m.throttle > 0 || m.brake > 0 || m.nitro || m.drift;
    if (hasLatchedMobile && m.lastTime > 0 && Date.now() - m.lastTime > 2500) {
      this.resetMobileInputs(playerKey);
      if (playerIndex !== null && playerIndex !== undefined) {
        this.resetMobileInputs('p_' + playerIndex);
      }
      if (allowSoloFallback) {
        this.resetMobileInputs('default');
      }
    }

    // Merge keyboard driving inputs if active for solo test drives or desktop testing
    const kbThrottle = this.keys.up ? 1.0 : 0.0;
    const kbBrake = this.keys.down ? 1.0 : 0.0;
    const kbSteer = (this.keys.right ? 1.0 : 0.0) - (this.keys.left ? 1.0 : 0.0);
    const kbNitro = Boolean(this.keys.nitro);
    const kbDrift = Boolean(this.keys.drift);

    const useKeyboard = allowSoloFallback && (kbThrottle > 0 || kbBrake > 0 || kbSteer !== 0 || kbNitro || kbDrift);

    const throttleVal = useKeyboard ? Math.max(m.throttle, kbThrottle) : m.throttle;
    const brakeVal = useKeyboard ? Math.max(m.brake, kbBrake) : m.brake;
    const steerVal = useKeyboard && kbSteer !== 0 ? kbSteer : m.steer;
    const nitroVal = useKeyboard ? (m.nitro || kbNitro) : m.nitro;
    const driftVal = useKeyboard ? (m.drift || kbDrift) : m.drift;

    return {
      throttle: Math.max(0, Math.min(1, throttleVal)),
      brake: Math.max(0, Math.min(1, brakeVal)),
      steer: Math.max(-1, Math.min(1, steerVal)),
      nitro: Boolean(nitroVal),
      drift: Boolean(driftVal),
    };
  }

  dispose() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}
