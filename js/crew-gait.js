// Footfall planner for the kitten. A paw in stance keeps one fixed floor position while the body
// travels over it; a paw in swing is carried by the body as it arcs forward to its next landing.

import { damp } from "./crew-animation.js?v=5c5d4a6ac8b9";

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (x) => x - Math.floor(x);
const smooth = (t) => t * t * (3 - 2 * t);
export const smoothstep = (a, b, x) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))));

// `at` is each paw's touchdown, in cycles. The trot lands diagonal pairs together; the gallop lands
// the hind pair, then the fore pair. Stride and duty keep half a stance (duty * stride / 2) inside
// the 0.15 a leg can reach at running height.
const TROT = { stride: 0.52, duty: 0.5, lift: 0.055, at: { hl: 0, fr: 0, hr: 0.5, fl: 0.5 } };
const GALLOP = { stride: 1.1, duty: 0.26, lift: 0.1, at: { hl: 0, hr: 0.12, fl: 0.5, fr: -0.38 } };
const MIN_RATE = 1.1; // cycles per second, so a paw caught mid-air at a standstill still lands
const RETIME = 0.5; // how much of its own pace a swinging paw may gain or lose to change gait
const REACH = 0.22; // furthest a paw may stray from its rest spot before the body drags it along
const YAW_PER_CYCLE = 2.2; // radians the body may turn before every paw has stepped

/**
 * @param {Record<"fl"|"fr"|"hl"|"hr", [number, number]>} homes Paw rest [x, z] in body space.
 */
export function createGait(homes, { x, yaw, velocity }) {
  const gait = { phase: 0, run: 0, feet: {} };

  // Turns an offset in the body's axes into one along the floor
  const toFloor = (bx, bz, bodyYaw) => {
    const c = Math.cos(bodyYaw);
    const s = Math.sin(bodyYaw);
    return [bx * c + bz * s, bz * c - bx * s];
  };

  // Start mid-stride so the first frame, the only one shown with reduced motion, is a running pose
  for (const [name, home] of Object.entries(homes)) {
    const u = wrap(gait.phase - TROT.at[name]);
    const stance = u < TROT.duty;
    const f = stance ? u / TROT.duty : (u - TROT.duty) / (1 - TROT.duty);
    const half = (TROT.duty * TROT.stride) / 2;
    const [hx, hz] = toFloor(...home, yaw);
    const stray = Math.sign(velocity) * (stance ? lerp(half, -half, f) : lerp(-half, half, smooth(f)));
    gait.feet[name] = { x: x + hx + stray, y: 0, z: hz, fromX: 0, fromZ: -half, slack: 1, planted: stance, u: f, at: TROT.at[name] };
  }

  /** Advance by `dt` seconds. `velocity` and `yawRate` are the body's, in world units and radians per second. */
  gait.step = (dt, { x: bodyX, yaw: bodyYaw, velocity: v, yawRate }) => {
    if (dt <= 0) return;
    const speed = Math.abs(v);
    gait.run = damp(gait.run, smoothstep(1.15, 1.7, speed), 6, dt);
    const stride = lerp(TROT.stride, GALLOP.stride, gait.run);
    const duty = lerp(TROT.duty, GALLOP.duty, gait.run);
    const lift = lerp(TROT.lift, GALLOP.lift, gait.run);
    const rate = Math.max(MIN_RATE, speed / stride, Math.abs(yawRate) / YAW_PER_CYCLE);
    gait.phase = wrap(gait.phase + rate * dt);

    for (const name of Object.keys(homes)) {
      const foot = gait.feet[name];
      // Only a paw in the air changes its timing: a planted one would be left behind by the body
      if (!foot.planted) {
        const shift = lerp(TROT.at[name], GALLOP.at[name], gait.run) - foot.at;
        foot.at += Math.max(-RETIME * rate * dt, Math.min(RETIME * rate * dt, shift));
      }
      const u = wrap(gait.phase - foot.at);
      const [hx, hz] = toFloor(...homes[name], bodyYaw);
      const homeX = bodyX + hx;
      if (u < duty) {
        foot.planted = true;
        foot.u = u / duty;
        foot.y = Math.max(0, foot.y - dt * 1.2);
        const stray = Math.hypot(foot.x - homeX, foot.z - hz);
        if (stray > REACH) {
          foot.x = lerp(homeX, foot.x, REACH / stray);
          foot.z = lerp(hz, foot.z, REACH / stray);
        }
        continue;
      }
      if (foot.planted) {
        // The swing is measured from the paw's rest spot in the body's axes, so a turn carries it round
        foot.planted = false;
        [foot.fromX, foot.fromZ] = toFloor(foot.x - homeX, foot.z - hz, -bodyYaw);
        foot.slack = Math.min(1, Math.max(0, REACH - Math.hypot(foot.fromX, foot.fromZ)) / 0.07);
      }
      const s = (u - duty) / (1 - duty);
      const e = smooth(s);
      // It lands half a stance ahead, so the body ends up passing over it
      const [aheadX, aheadZ] = toFloor((v * duty) / rate / 2, 0, -bodyYaw);
      const [dx, dz] = toFloor(lerp(foot.fromX, aheadX, e), lerp(foot.fromZ, aheadZ, e), bodyYaw);
      // The paw leaves the floor and meets it again at the floor's speed, not the body's. One that is
      // already at full stretch (no slack) has to go with the body at once.
      const swing = (v * (1 - duty)) / rate;
      foot.u = s;
      foot.x = homeX + dx + swing * s * (1 - s) * (s - (1 - s) * foot.slack);
      foot.z = hz + dz;
      foot.y = lift * Math.sin(Math.PI * Math.pow(s, 0.8));
    }
  };

  /** Sine of the stride, `beats` per cycle. */
  gait.wave = (beats, offset = 0) => Math.sin((gait.phase * beats + offset) * TAU);
  return gait;
}
