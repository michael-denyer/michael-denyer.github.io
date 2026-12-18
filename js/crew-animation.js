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
  const travel = (kitten.velocity * dt) / 1000;
  kitten.x += travel;
  kitten.distance += Math.abs(travel);
  if (Math.abs(kitten.velocity) > 10) kitten.dir = Math.sign(kitten.velocity);
}

// Smooth exponential damping toward a target angle or scalar
export function damp(current, target, lambda, dtSec) {
  return current + (target - current) * (1 - Math.exp(-lambda * Math.max(0, dtSec)));
}

// Natural periodic eye blink factor: 0 = open, 1 = fully closed
export function blinkFactor(tSec, offset = 0, period = 4.2) {
  const phase = ((tSec + offset) % period + period) % period;
  if (phase > 0.19) return 0;
  return Math.sin((phase / 0.19) * Math.PI);
}

// Rhythmic Morse key-press envelope: 0 = raised, 1 = key depressed
export function morsePress(tSec, speed = 1) {
  const step = ((tSec * 2.9 * speed) % 8 + 8) % 8;
  // Pattern: dot (0..0.45), dot (1.0..1.45), dash (2.1..3.15), dot (4.0..4.45), rest
  const pulse = (start, len) => {
    if (step < start || step > start + len) return 0;
    const u = (step - start) / len;
    return Math.sin(u * Math.PI);
  };
  return Math.max(
    pulse(0.1, 0.42),
    pulse(0.95, 0.42),
    pulse(1.9, 0.95),
    pulse(3.45, 0.42),
    pulse(4.4, 0.42)
  );
}
