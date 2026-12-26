// Footfall planner for the kitten. A paw in stance keeps one fixed floor position while the body
// travels over it; a paw in swing arcs from where it lifted to where the hip will be when it lands.

import { damp } from "./crew-animation.js?v=ab1d1dd4d653";

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (x) => x - Math.floor(x);
const smooth = (t) => t * t * (3 - 2 * t);
export const smoothstep = (a, b, x) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))));

// `at` is each paw's touchdown, in cycles. The trot lands diagonal pairs together; the gallop lands
// the hind pair, then the fore pair. Stride and duty keep half a stance (duty * stride / 2) inside
// the 0.15 a leg can reach at running height.
const TROT = { stride: 0.52, duty: 0.5, lift: 0.055, at: { hl: 0, fr: 0, hr: 0.5, fl: 0.5 } };
const GALLOP = { stride: 1.1, duty: 0.26, lift: 0.1, at: { hl: 0, hr: 0.12, fl: 0.5, fr: 0.62 } };
const MIN_RATE = 1.1; // cycles per second, so a paw caught mid-air at a standstill still lands
const YAW_PER_CYCLE = 2.2; // radians the body may turn before every paw has stepped

/**
 * @param {Record<"fl"|"fr"|"hl"|"hr", [number, number]>} homes Paw rest [x, z] in body space.
 */
export function createGait(homes, { x, yaw, velocity }) {
  const gait = { phase: 0, run: 0, feet: {} };
  let turnRate = 0; // eased yaw rate, so a sudden turn does not yank a paw that is about to land

  const homeAt = (name, bodyX, bodyYaw) => {
    const [hx, hz] = homes[name];
    const c = Math.cos(bodyYaw);
    const s = Math.sin(bodyYaw);
    return [bodyX + hx * c + hz * s, hz * c - hx * s];
  };

  // Start mid-stride so the first frame, the only one shown with reduced motion, is a running pose
  for (const name of Object.keys(homes)) {
    const u = wrap(gait.phase - TROT.at[name]);
    const stance = u < TROT.duty;
    const f = stance ? u / TROT.duty : (u - TROT.duty) / (1 - TROT.duty);
    const reach = (Math.sign(velocity) * TROT.duty * TROT.stride) / 2;
    const [fx, fz] = homeAt(name, x, yaw);
    const px = fx + (stance ? lerp(reach, -reach, f) : lerp(-reach, reach, smooth(f)));
    gait.feet[name] = { x: px, y: 0, z: fz, fromX: px, fromZ: fz, planted: stance, u: f };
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
    turnRate = damp(turnRate, yawRate, 14, dt);

    for (const name of Object.keys(homes)) {
      const foot = gait.feet[name];
      const u = wrap(gait.phase - lerp(TROT.at[name], GALLOP.at[name], gait.run));
      if (u < duty) {
        foot.planted = true;
        foot.u = u / duty;
        foot.y = Math.max(0, foot.y - dt * 1.2);
        continue;
      }
      const s = (u - duty) / (1 - duty);
      if (foot.planted) {
        // While trot blends into gallop a paw's phase can slip back past its touchdown: it stays down
        if (s > 0.5) continue;
        foot.planted = false;
        foot.fromX = foot.x;
        foot.fromZ = foot.z;
      }
      foot.u = s;
      const untilLanding = ((1 - s) * (1 - duty)) / rate;
      const halfStance = duty / rate / 2;
      const [lx, lz] = homeAt(name, bodyX + v * (untilLanding + halfStance), bodyYaw + turnRate * Math.min(0.12, untilLanding));
      const e = smooth(s);
      foot.x = lerp(foot.fromX, lx, e);
      foot.z = lerp(foot.fromZ, lz, e);
      foot.y = lift * Math.sin(Math.PI * Math.pow(s, 0.8));
    }
  };

  /** Sine of the stride, `beats` per cycle. */
  gait.wave = (beats, offset = 0) => Math.sin((gait.phase * beats + offset) * TAU);
  return gait;
}
