// Continuous chase physics and shared kinematic helpers for the 3D animal crew.

export function advanceChase(gear, kitten, dt, speed) {
  if (dt <= 0) return;
  gear.x += (gear.dir * speed * dt) / 1000;
  if (gear.x > gear.max) {
    gear.x = 2 * gear.max - gear.x;
    gear.dir = -1;
  }
  if (gear.x < gear.min) {
    gear.x = 2 * gear.min - gear.x;
    gear.dir = 1;
  }
  const target = gear.x - gear.dir * 80;
  const desired = Math.max(-speed, Math.min(speed, (target - kitten.x) * 3));
  kitten.velocity += (desired - kitten.velocity) * (1 - Math.exp(-dt / 110));
  kitten.x += (kitten.velocity * dt) / 1000;
  if (Math.abs(kitten.velocity) > 10) kitten.dir = Math.sign(kitten.velocity);
}

// Smooth exponential damping toward a target angle or scalar
export function damp(current, target, lambda, dtSec) {
  return current + (target - current) * (1 - Math.exp(-lambda * Math.max(0, dtSec)));
}

/**
 * Damped spring solved exactly, so its path does not depend on the frame rate.
 * `omega` is stiffness in radians per second; `zeta` below 1 overshoots. A zero `dt` is a paused
 * frame: the spring holds still, but lands at once on a target that changed during the pause, so a
 * reaction asked for while paused still shows.
 */
export function createSpring(omega, zeta = 1, value = 0) {
  return {
    value,
    velocity: 0,
    target: undefined,
    step(target, dt) {
      const changed = target !== this.target;
      this.target = target;
      if (dt <= 0) {
        if (changed) {
          this.value = target;
          this.velocity = 0;
        }
        return this.value;
      }
      const x = this.value - target;
      const v = this.velocity;
      const decay = Math.exp(-zeta * omega * dt);
      if (zeta >= 1) {
        const k = v + omega * x;
        this.value = target + (x + k * dt) * decay;
        this.velocity = (v - omega * k * dt) * decay;
      } else {
        const w = omega * Math.sqrt(1 - zeta * zeta);
        const k = (v + zeta * omega * x) / w;
        const c = Math.cos(w * dt);
        const s = Math.sin(w * dt);
        this.value = target + (x * c + k * s) * decay;
        this.velocity = decay * ((k * w - zeta * omega * x) * c - (x * w + zeta * omega * k) * s);
      }
      return this.value;
    },
  };
}

// Repeatable 0..1 noise for idle timing, so no two beats of a loop match
function hash(n) {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
}

// Blink envelope: 0 = open, 1 = shut. Lids drop faster than they lift, and some blinks come in pairs.
export function blinkFactor(tSec, seed = 0, period = 4.2) {
  const beat = tSec / period + seed;
  const i = Math.floor(beat);
  const t = (beat - i) * period - hash(i + seed) * period * 0.6;
  const blink = (u) => {
    if (u < 0 || u > 0.22) return 0;
    return u < 0.07 ? u / 0.07 : 1 - (u - 0.07) / 0.15;
  };
  const paired = hash(i + seed + 50) > 0.72;
  return Math.max(blink(t), paired ? blink(t - 0.28) : 0);
}

// Idle point of interest as [yaw, pitch] in -1..1, held for a beat and then swapped for another
export function glance(tSec, seed = 0, period = 2.6) {
  const i = Math.floor(tSec / period + seed);
  return [hash(i + seed) * 2 - 1, hash(i + seed + 90) * 2 - 1];
}

// Occasional quick ear flick, 0..1
export function earFlick(tSec, seed = 0, period = 1.9) {
  const beat = tSec / period + seed;
  const i = Math.floor(beat);
  if (hash(i + seed + 20) > 0.45) return 0;
  const u = ((beat - i) * period) / 0.26;
  return u < 1 ? Math.sin(Math.PI * Math.sqrt(u)) : 0;
}

// Morse key envelope over an 8-beat bar, dot dot dash dot dot: 0 = raised, 1 = key down
export function morsePress(beat) {
  const step = ((beat % 8) + 8) % 8;
  const pulse = (start, len) => {
    if (step < start || step > start + len) return 0;
    return Math.sin(((step - start) / len) * Math.PI);
  };
  return Math.max(
    pulse(0.1, 0.42),
    pulse(0.95, 0.42),
    pulse(1.9, 0.95),
    pulse(3.45, 0.42),
    pulse(4.4, 0.42)
  );
}

// Jaw envelope for one bark, timed to dog-bark.wav at the stoker's playback rate:
// loudest at 0.25 s, over by 0.85 s
export function barkEnvelope(sinceBark) {
  if (sinceBark < 0 || sinceBark > 0.85) return 0;
  if (sinceBark < 0.22) return Math.sin((sinceBark / 0.22) * Math.PI * 0.5);
  return Math.pow(1 - (sinceBark - 0.22) / 0.63, 1.4);
}
