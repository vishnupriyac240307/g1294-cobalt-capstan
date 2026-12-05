import { clamp } from '../physics/Vector2.js';

/**
 * Playable mining engineer character with responsive platformer physics,
 * unstable platform handling, and animation state machine.
 */
export class Engineer {
  constructor(x, y) {
    this.spawn = { x, y };
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.w = 24;
    this.h = 40;
    this.facing = 1; // 1 right, -1 left

    this.grounded = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;

    this.animState = 'idle'; // idle | walk | run | jump | interact | ratchet | victory
    this.animTime = 0;
    this.actionTimer = 0;
    this.stepSoundTimer = 0;
  }

  reset(x = this.spawn.x, y = this.spawn.y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.animState = 'idle';
    this.actionTimer = 0;
  }

  triggerAction(type, duration = 0.35) {
    this.animState = type;
    this.actionTimer = duration;
  }

  update(dt, input, platforms, callbacks = {}) {
    this.animTime += dt;

    // Horizontal movement
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const maxSpeed = 245;
    const accel = this.grounded ? 1900 : 1250;
    const friction = this.grounded ? 1700 : 420;

    if (moveDir !== 0) {
      this.facing = moveDir;
      this.vx += moveDir * accel * dt;
      this.vx = clamp(this.vx, -maxSpeed, maxSpeed);
    } else {
      const decel = friction * dt;
      if (Math.abs(this.vx) <= decel) {
        this.vx = 0;
      } else {
        this.vx -= Math.sign(this.vx) * decel;
      }
    }

    // Coyote time & jump buffer
    if (this.grounded) {
      this.coyoteTimer = 0.11;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed) {
      this.jumpBufferTimer = 0.12;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vy = -475;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      if (callbacks.onJump) callbacks.onJump(this);
    }

    // Gravity
    this.vy = Math.min(720, this.vy + 1080 * dt);

    const prevBottom = this.y + this.h * 0.5;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Clamp to chamber boundaries
    this.x = clamp(this.x, 24, 1256);

    // Update unstable platforms and check one-way / solid platform collisions
    const wasGrounded = this.grounded;
    this.grounded = false;

    for (const plat of platforms) {
      // Handle unstable platform timers
      if (plat.unstable) {
        if (plat.state === 'collapsed') {
          plat.timer -= dt;
          if (plat.timer <= 0) {
            plat.state = 'stable';
            plat.timer = 0;
          }
          continue;
        } else if (plat.state === 'shaking') {
          plat.timer -= dt;
          if (plat.timer <= 0) {
            plat.state = 'collapsed';
            plat.timer = plat.respawnTime || 3.2;
            if (callbacks.onPlatformCollapse) callbacks.onPlatformCollapse(plat);
            continue;
          }
        }
      }

      const halfW = this.w * 0.42;
      const withinX = this.x + halfW > plat.x && this.x - halfW < plat.x + plat.w;
      const newBottom = this.y + this.h * 0.5;

      if (withinX && this.vy >= 0 && prevBottom <= plat.y + 8 && newBottom >= plat.y) {
        this.y = plat.y - this.h * 0.5;
        this.vy = 0;
        this.grounded = true;

        if (plat.unstable && plat.state === 'stable') {
          plat.state = 'shaking';
          plat.timer = plat.collapseDelay || 2.1;
          if (callbacks.onPlatformShake) callbacks.onPlatformShake(plat);
        }
      }
    }

    // Safety net: if engineer falls off bottom catwalk, respawn cleanly at nearest safe catwalk spawn
    if (this.y > 760) {
      this.reset(this.spawn.x, this.spawn.y);
      if (callbacks.onRespawn) callbacks.onRespawn(this);
    }

    if (!wasGrounded && this.grounded && callbacks.onLand) {
      callbacks.onLand(this);
    }

    // Footsteps
    if (this.grounded && Math.abs(this.vx) > 45) {
      this.stepSoundTimer -= dt;
      if (this.stepSoundTimer <= 0) {
        this.stepSoundTimer = Math.abs(this.vx) > 180 ? 0.24 : 0.34;
        if (callbacks.onStep) callbacks.onStep(this);
      }
    }

    // Animation state resolution
    if (this.actionTimer > 0) {
      this.actionTimer -= dt;
    } else if (!this.grounded) {
      this.animState = 'jump';
    } else if (Math.abs(this.vx) > 175) {
      this.animState = 'run';
    } else if (Math.abs(this.vx) > 18) {
      this.animState = 'walk';
    } else {
      this.animState = 'idle';
    }
  }
}
