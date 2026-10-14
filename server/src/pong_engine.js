// Server-Authoritative Pong Engine for PlayPal Remote Multiplayer
// Runs synchronized 30 Hz simulation, evaluates ball physics, paddle collisions,
// scores, countdowns, and broadcasts versioned state snapshots to all displays.

export const WIDTH = 1000;
export const HEIGHT = 600;
export const PADDLE_HEIGHT = 110;
export const PADDLE_WIDTH = 16;
export const BALL_RADIUS = 9;
export const INITIAL_SPEED = 6.5;
export const MAX_SPEED = 15.0;
export const WINNING_SCORE = 5;
export const PADDLE_1_X = 40;
export const PADDLE_2_X = WIDTH - 40 - PADDLE_WIDTH; // 944

export class PongEngine {
  constructor(roomCode, broadcastFn, playersMap, roomBroadcastFn) {
    this.roomCode = roomCode;
    this.broadcast = broadcastFn;
    this.playersMap = playersMap;
    this.roomBroadcast = typeof roomBroadcastFn === 'function' ? roomBroadcastFn : () => {};

    this.seq = 0;
    this.state = 'COUNTDOWN'; // 'COUNTDOWN' | 'ACTIVE' | 'GOAL_PAUSE' | 'MATCH_OVER'
    this.countdown = 3;
    this.scores = { p1: 0, p2: 0 };
    this.winner = null;

    this.ball = {
      x: WIDTH / 2,
      y: HEIGHT / 2,
      vx: 0,
      vy: 0,
      speed: INITIAL_SPEED,
    };

    this.p1 = {
      y: 245,
      targetY: 245,
      btnDir: 0, // -1: up, 1: down, 0: idle
      id: null,
      playerIndex: 1,
    };

    this.p2 = {
      y: 245,
      targetY: 245,
      btnDir: 0,
      id: null,
      playerIndex: 2,
    };

    this.lastEvent = null;
    this.loopInterval = null;
    this.countdownTimer = null;
    this.pauseTimeout = null;
    this.lastTick = performance.now();

    this.resolvePlayerSlots();
    this.startCountdown();

    // Start 30 Hz physics loop (~33.3ms)
    this.loopInterval = setInterval(() => this.tick(), 33);
  }

  resolvePlayerSlots() {
    if (!this.playersMap) return;
    for (const p of this.playersMap.values()) {
      const idx = Number(p.playerIndex);
      if (idx === 1 && !this.p1.id) this.p1.id = p.id;
      if (idx === 2 && !this.p2.id) this.p2.id = p.id;
    }
  }

  startCountdown() {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    if (this.pauseTimeout) clearTimeout(this.pauseTimeout);

    this.state = 'COUNTDOWN';
    this.countdown = 3;
    this.ball.x = WIDTH / 2;
    this.ball.y = HEIGHT / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.lastEvent = { type: 'COUNTDOWN', count: 3 };
    this.roomBroadcast('game:event', { type: 'COUNTDOWN', count: 3 });

    this.countdownTimer = setInterval(() => {
      this.countdown -= 1;
      if (this.countdown > 0) {
        this.lastEvent = { type: 'COUNTDOWN', count: this.countdown };
        this.roomBroadcast('game:event', { type: 'COUNTDOWN', count: this.countdown });
      } else {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this.serveBall(Math.random() > 0.5 ? 1 : -1);
      }
    }, 1000);
  }

  serveBall(direction = 1) {
    this.state = 'ACTIVE';
    this.ball.x = WIDTH / 2;
    this.ball.y = HEIGHT / 2;
    this.ball.speed = INITIAL_SPEED;

    const angle = (Math.random() * 0.8 - 0.4); // slight vertical deflection
    this.ball.vx = direction * INITIAL_SPEED * Math.cos(angle);
    this.ball.vy = INITIAL_SPEED * Math.sin(angle);
    this.lastEvent = { type: 'SERVE', direction };
    this.roomBroadcast('game:event', { type: 'PONG_ACTIVE' });
  }

  handleInput(inputEvent) {
    if (!inputEvent || typeof inputEvent !== 'object') return;

    this.resolvePlayerSlots();

    let targetPaddle = null;

    if (inputEvent.playerId) {
      // Verified controller input: player ID must match assigned paddle slot
      if (this.p1.id && inputEvent.playerId === this.p1.id) {
        targetPaddle = this.p1;
      } else if (this.p2.id && inputEvent.playerId === this.p2.id) {
        targetPaddle = this.p2;
      } else if (!this.p1.id && Number(inputEvent.playerIndex) === 1) {
        this.p1.id = inputEvent.playerId;
        targetPaddle = this.p1;
      } else if (!this.p2.id && Number(inputEvent.playerIndex) === 2) {
        this.p2.id = inputEvent.playerId;
        targetPaddle = this.p2;
      }
    } else {
      // Display keyboard fallback or unit-test input with playerIndex
      const pIdx = Number(inputEvent.playerIndex);
      if (pIdx === 1) targetPaddle = this.p1;
      else if (pIdx === 2) targetPaddle = this.p2;
    }

    if (!targetPaddle) return;

    const maxPaddleY = HEIGHT - PADDLE_HEIGHT;
    const type = inputEvent.type;

    if (type === 'PADDLE_MOVE') {
      const normY = Number(inputEvent.y);
      if (!isNaN(normY)) {
        targetPaddle.targetY = Math.max(10, Math.min(maxPaddleY - 10, normY * maxPaddleY));
      }
    } else if (type === 'JOYSTICK') {
      const dy = Number(inputEvent.y);
      if (!isNaN(dy) && Math.abs(dy) > 0.06) {
        targetPaddle.targetY = Math.max(10, Math.min(maxPaddleY - 10, targetPaddle.targetY + dy * 24));
      }
    } else if (type === 'BTN_DOWN') {
      const btn = String(inputEvent.btn || '').toUpperCase();
      const dir = btn === 'UP' ? -1 : btn === 'DOWN' ? 1 : 0;
      targetPaddle.btnDir = dir;
      if (dir !== 0) {
        targetPaddle.targetY = Math.max(10, Math.min(maxPaddleY - 10, targetPaddle.targetY + dir * 40));
      }
    } else if (type === 'BTN_UP') {
      targetPaddle.btnDir = 0;
    }
  }

  handleAction(action) {
    // Rematch is ONLY permitted when the match has concluded (MATCH_OVER)
    if (action === 'rematch' && this.state === 'MATCH_OVER') {
      this.scores = { p1: 0, p2: 0 };
      this.winner = null;
      this.p1.y = 245;
      this.p1.targetY = 245;
      this.p2.y = 245;
      this.p2.targetY = 245;
      this.startCountdown();
    }
  }

  tick() {
    const maxPaddleY = HEIGHT - PADDLE_HEIGHT;

    // Delta time calculation normalized to 60 FPS (1.0 = 16.667ms)
    // Ensures ball speed strictly matches 390 px/s even under Render CPU jitter
    const now = performance.now();
    const elapsedMs = this.lastTick ? (now - this.lastTick) : 33.333;
    this.lastTick = now;
    const dt = Math.max(0.6, Math.min(4.8, elapsedMs / 16.667));

    // 1. Advance paddles with continuous button movement & lerp toward targetY
    for (const p of [this.p1, this.p2]) {
      if (p.btnDir !== 0) {
        p.targetY = Math.max(10, Math.min(maxPaddleY - 10, p.targetY + p.btnDir * 18 * dt));
      }
      p.y += (p.targetY - p.y) * Math.min(1.0, 0.45 * dt);
      p.y = Math.max(10, Math.min(maxPaddleY - 10, p.y));
    }

    // 2. Active ball simulation
    if (this.state === 'ACTIVE') {
      this.ball.x += this.ball.vx * dt;
      this.ball.y += this.ball.vy * dt;

      // Wall reflections (Top / Bottom)
      if (this.ball.y <= BALL_RADIUS + 6) {
        this.ball.y = BALL_RADIUS + 7;
        this.ball.vy = Math.abs(this.ball.vy);
        this.lastEvent = { type: 'WALL_HIT', x: Math.round(this.ball.x), y: Math.round(this.ball.y) };
      } else if (this.ball.y >= HEIGHT - BALL_RADIUS - 6) {
        this.ball.y = HEIGHT - BALL_RADIUS - 7;
        this.ball.vy = -Math.abs(this.ball.vy);
        this.lastEvent = { type: 'WALL_HIT', x: Math.round(this.ball.x), y: Math.round(this.ball.y) };
      }

      // Left Paddle Collision (P1)
      const p1Right = PADDLE_1_X + PADDLE_WIDTH;
      if (
        this.ball.vx < 0 &&
        this.ball.x - BALL_RADIUS <= p1Right &&
        this.ball.x + BALL_RADIUS >= PADDLE_1_X &&
        this.ball.y >= this.p1.y - 6 &&
        this.ball.y <= this.p1.y + PADDLE_HEIGHT + 6
      ) {
        this.ball.x = p1Right + BALL_RADIUS;
        const hitOffset = (this.ball.y - (this.p1.y + PADDLE_HEIGHT / 2)) / (PADDLE_HEIGHT / 2);
        const clampedOffset = Math.max(-1, Math.min(1, hitOffset));
        const bounceAngle = clampedOffset * (Math.PI / 3);

        this.ball.speed = Math.min(MAX_SPEED, this.ball.speed + 0.45);
        this.ball.vx = Math.abs(this.ball.speed * Math.cos(bounceAngle));
        this.ball.vy = this.ball.speed * Math.sin(bounceAngle);
        this.lastEvent = { type: 'HIT_P1', x: Math.round(p1Right), y: Math.round(this.ball.y) };
        if (this.p1.id) {
          this.roomBroadcast('game:event', { type: 'PONG_HIT', targetPlayerId: this.p1.id });
        }
      }

      // Right Paddle Collision (P2)
      if (
        this.ball.vx > 0 &&
        this.ball.x + BALL_RADIUS >= PADDLE_2_X &&
        this.ball.x - BALL_RADIUS <= PADDLE_2_X + PADDLE_WIDTH &&
        this.ball.y >= this.p2.y - 6 &&
        this.ball.y <= this.p2.y + PADDLE_HEIGHT + 6
      ) {
        this.ball.x = PADDLE_2_X - BALL_RADIUS;
        const hitOffset = (this.ball.y - (this.p2.y + PADDLE_HEIGHT / 2)) / (PADDLE_HEIGHT / 2);
        const clampedOffset = Math.max(-1, Math.min(1, hitOffset));
        const bounceAngle = clampedOffset * (Math.PI / 3);

        this.ball.speed = Math.min(MAX_SPEED, this.ball.speed + 0.45);
        this.ball.vx = -Math.abs(this.ball.speed * Math.cos(bounceAngle));
        this.ball.vy = this.ball.speed * Math.sin(bounceAngle);
        this.lastEvent = { type: 'HIT_P2', x: Math.round(PADDLE_2_X), y: Math.round(this.ball.y) };
        if (this.p2.id) {
          this.roomBroadcast('game:event', { type: 'PONG_HIT', targetPlayerId: this.p2.id });
        }
      }

      // Scoring: Left boundary (P2 scores) or Right boundary (P1 scores)
      if (this.ball.x < -10) {
        this.handleScore('p2');
      } else if (this.ball.x > WIDTH + 10) {
        this.handleScore('p1');
      }
    }

    // 3. Broadcast snapshot to displays
    this.seq += 1;
    const snapshot = {
      seq: this.seq,
      state: this.state,
      countdown: this.countdown,
      scores: { ...this.scores },
      winner: this.winner,
      ball: {
        x: Math.round(this.ball.x * 10) / 10,
        y: Math.round(this.ball.y * 10) / 10,
        vx: Math.round(this.ball.vx * 10) / 10,
        vy: Math.round(this.ball.vy * 10) / 10,
      },
      p1: { y: Math.round(this.p1.y * 10) / 10 },
      p2: { y: Math.round(this.p2.y * 10) / 10 },
      event: this.lastEvent,
    };

    this.lastEvent = null; // Clear one-shot event
    this.broadcast('pong:sync', snapshot);
  }

  handleScore(scorer) {
    this.scores[scorer] += 1;
    this.state = 'GOAL_PAUSE';

    if (this.scores[scorer] >= WINNING_SCORE) {
      this.state = 'MATCH_OVER';
      this.winner = scorer;
      const winnerPlayer = scorer === 'p1' ? this.playersMap?.get(this.p1.id) : this.playersMap?.get(this.p2.id);
      const winnerName = winnerPlayer?.name || (scorer === 'p1' ? 'Player 1' : 'Player 2');
      this.lastEvent = { type: 'MATCH_WIN', winner: scorer, scores: { ...this.scores } };
      this.roomBroadcast('game:event', {
        type: 'PONG_WINNER',
        winnerId: winnerPlayer?.id || scorer,
        winnerName,
      });
    } else {
      this.lastEvent = { type: 'SCORE', scorer, scores: { ...this.scores } };
      this.roomBroadcast('game:event', {
        type: 'PONG_SCORE',
        score1: this.scores.p1,
        score2: this.scores.p2,
        scorer,
      });
      // Schedule next serve toward the player who just scored
      this.pauseTimeout = setTimeout(() => {
        this.serveBall(scorer === 'p1' ? 1 : -1);
      }, 1200);
    }
  }

  destroy() {
    if (this.loopInterval) clearInterval(this.loopInterval);
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    if (this.pauseTimeout) clearTimeout(this.pauseTimeout);
    this.loopInterval = null;
    this.countdownTimer = null;
    this.pauseTimeout = null;
  }
}
