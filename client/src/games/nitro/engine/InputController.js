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
    }
  }

  handleKeyUp(e) {
    // Pure controller driven - keyboard driving keys removed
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
          target.throttle = 1.0; // Auto-gas when nitro is activated!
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

    return {
      throttle: Math.max(0, Math.min(1, m.throttle)),
      brake: Math.max(0, Math.min(1, m.brake)),
      steer: Math.max(-1, Math.min(1, m.steer)),
      nitro: Boolean(m.nitro),
      drift: Boolean(m.drift),
    };
  }

  dispose() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}
