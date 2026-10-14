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
    };

    // Mobile controller analog input state
    this.mobile = {
      throttle: 0,
      brake: 0,
      steer: 0,
      nitro: false,
    };

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  handleKeyDown(e) {
    // Avoid interfering if user is in an input field
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.up = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.down = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = true;
        break;
      case 'Space':
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.nitro = true;
        break;
      case 'KeyP':
      case 'Escape':
        if (typeof this.onPauseToggle === 'function') {
          this.onPauseToggle();
        }
        break;
      default:
        break;
    }
  }

  handleKeyUp(e) {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.up = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.down = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = false;
        break;
      case 'Space':
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.nitro = false;
        break;
      default:
        break;
    }
  }

  /**
   * Handle mobile controller inputs from PlayPal socket
   */
  handleSocketInput(event) {
    if (!event) return;

    if (event.type === 'JOYSTICK') {
      const x = Number(event.x) || 0;
      const y = Number(event.y) || 0;

      // X controls steering (-1.0 to 1.0)
      this.mobile.steer = Math.max(-1, Math.min(1, x));

      // Y controls throttle/brake (in virtual joysticks, negative Y is often up/forward)
      if (y < -0.08) {
        this.mobile.throttle = Math.min(1, Math.abs(y));
        this.mobile.brake = 0;
      } else if (y > 0.08) {
        this.mobile.brake = Math.min(1, y);
        this.mobile.throttle = 0;
      } else {
        this.mobile.throttle = 0;
        this.mobile.brake = 0;
      }
    } else if (event.type === 'BTN_DOWN') {
      if (event.btn === 'A' || event.btn === 'ACCEL') {
        this.mobile.throttle = 1.0;
      } else if (event.btn === 'B' || event.btn === 'NITRO') {
        this.mobile.nitro = true;
      } else if (event.btn === 'BRAKE') {
        this.mobile.brake = 1.0;
      }
    } else if (event.type === 'BTN_UP') {
      if (event.btn === 'A' || event.btn === 'ACCEL') {
        this.mobile.throttle = 0.0;
      } else if (event.btn === 'B' || event.btn === 'NITRO') {
        this.mobile.nitro = false;
      } else if (event.btn === 'BRAKE') {
        this.mobile.brake = 0.0;
      }
    }
  }

  /**
   * Returns current combined normalized input values
   */
  getInput() {
    let throttle = 0;
    let brake = 0;
    let steer = 0;
    let nitro = false;

    // Keyboard inputs
    if (this.keys.up) throttle = 1.0;
    if (this.keys.down) brake = 1.0;
    if (this.keys.left) steer -= 1.0;
    if (this.keys.right) steer += 1.0;
    if (this.keys.nitro) nitro = true;

    // Merge mobile inputs (max of keyboard and mobile)
    throttle = Math.max(throttle, this.mobile.throttle);
    brake = Math.max(brake, this.mobile.brake);
    if (Math.abs(this.mobile.steer) > 0.05) steer = this.mobile.steer;
    if (this.mobile.nitro) nitro = true;

    return {
      throttle: Math.max(0, Math.min(1, throttle)),
      brake: Math.max(0, Math.min(1, brake)),
      steer: Math.max(-1, Math.min(1, steer)),
      nitro,
    };
  }

  dispose() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }
}
