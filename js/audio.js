// Lush cathedral-acoustics Web Audio synthesis + recorded dog bark, gesture-gated.
// Every public function is safe to call even if audio is unavailable.

let ctx = null;
let master = null;
let dryBus = null;
let wetBus = null;
let muted = false;

function createCathedralImpulse(a, seconds = 1.55, decay = 2.8) {
  const len = Math.floor(a.sampleRate * seconds);
  const buf = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      // Gentle dark-stone lowpass smoothing so reverb tail feels vaulted & silky
      lp = lp * 0.72 + white * 0.28;
      d[i] = lp * env * 0.55;
    }
  }
  return buf;
}

function ac() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.18;

      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.48;
      master.connect(comp).connect(ctx.destination);

      dryBus = ctx.createGain();
      dryBus.gain.value = 0.88;
      dryBus.connect(master);

      const convolver = ctx.createConvolver();
      convolver.buffer = createCathedralImpulse(ctx);
      wetBus = ctx.createGain();
      wetBus.gain.value = 0.34;
      wetBus.connect(convolver).connect(master);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function route(node, wetScale = 1) {
  node.connect(dryBus);
  if (wetScale > 0) {
    if (wetScale === 1) {
      node.connect(wetBus);
    } else {
      const send = ctx.createGain();
      send.gain.value = wetScale;
      node.connect(send).connect(wetBus);
    }
  }
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.48;
}

export function isMuted() {
  return muted;
}

function env(gain, t0, attack, hold, release, peak) {
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + attack);
  gain.gain.setValueAtTime(peak, t0 + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
}

function noiseBuffer(a, seconds, pink = true) {
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * seconds), a.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (!pink) {
      d[i] = w;
    } else {
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      d[i] = (b0 + b1 + b2 + w * 0.05) * 2.2;
    }
  }
  return buf;
}

// Velvety, cozy feline purr — soft low-passed 26 Hz breath-modulated chest resonance
export function purr() {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime;
  const out = a.createGain();
  env(out, t0, 0.42, 1.5, 0.78, 0.85);

  // Slow breathing swell LFO
  const breath = a.createOscillator();
  breath.frequency.value = 0.68;
  const breathDepth = a.createGain();
  breathDepth.gain.value = 0.24;
  breath.connect(breathDepth).connect(out.gain);

  // Soft lowpass to strip all harsh sawtooth buzz
  const warmLP = a.createBiquadFilter();
  warmLP.type = "lowpass";
  warmLP.frequency.value = 340;
  warmLP.Q.value = 0.8;
  out.connect(warmLP);
  route(warmLP, 0.45);

  const pulses = a.createOscillator();
  pulses.type = "triangle";
  pulses.frequency.value = 26;

  // Sub-fundamental warmth + chest formant resonators
  for (const [freq, q, g] of [[95, 1.8, 1.6], [190, 2.4, 0.85], [310, 2.2, 0.32]]) {
    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq;
    bp.Q.value = q;
    const bg = a.createGain();
    bg.gain.value = g;
    pulses.connect(bp).connect(bg).connect(out);
  }

  // Subtle velvety breath noise
  const air = a.createBufferSource();
  air.buffer = noiseBuffer(a, 2.8, true);
  const airLP = a.createBiquadFilter();
  airLP.type = "bandpass";
  airLP.frequency.value = 260;
  airLP.Q.value = 1.4;
  const airG = a.createGain();
  env(airG, t0, 0.4, 1.4, 0.8, 0.14);
  air.connect(airLP).connect(airG).connect(out);

  pulses.start(t0);
  breath.start(t0);
  air.start(t0);
  pulses.stop(t0 + 2.8);
  breath.stop(t0 + 2.8);
  air.stop(t0 + 2.8);
}

// Expressive formant-filtered kitten chirp/mew (replaces bare sine sweep)
export function mew() {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime;

  const out = a.createGain();
  env(out, t0, 0.032, 0.14, 0.19, 0.52);
  route(out, 0.85);

  const osc = a.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(640, t0);
  osc.frequency.exponentialRampToValueAtTime(1040, t0 + 0.09);
  osc.frequency.exponentialRampToValueAtTime(860, t0 + 0.21);
  osc.frequency.exponentialRampToValueAtTime(590, t0 + 0.35);

  // Dual vocal-tract formant filters turn the waveform into a sweet feline "mew"
  for (const [f0, f1, q, g] of [[1120, 1480, 4.5, 0.55], [2250, 2680, 5.2, 0.26]]) {
    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(f0, t0);
    bp.frequency.exponentialRampToValueAtTime(f1, t0 + 0.11);
    bp.frequency.exponentialRampToValueAtTime(f0 * 0.9, t0 + 0.34);
    bp.Q.value = q;
    const fg = a.createGain();
    fg.gain.value = g;
    osc.connect(bp).connect(fg).connect(out);
  }

  // Delicate airy onset puff
  const breath = a.createBufferSource();
  breath.buffer = noiseBuffer(a, 0.12, true);
  const hp = a.createBiquadFilter();
  hp.type = "bandpass";
  hp.frequency.value = 2400;
  hp.Q.value = 2.0;
  const bg = a.createGain();
  env(bg, t0, 0.015, 0.03, 0.06, 0.09);
  breath.connect(hp).connect(bg).connect(out);

  osc.start(t0);
  breath.start(t0);
  osc.stop(t0 + 0.38);
  breath.stop(t0 + 0.12);
}

// Struck machined brass wrench modal ring + crisp impact transient
export function clank() {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime;
  const out = a.createGain();
  out.gain.value = 0.62;
  route(out, 1.15);

  // Sharp metallic strike click
  const strike = a.createBufferSource();
  strike.buffer = noiseBuffer(a, 0.04, false);
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 3400;
  bp.Q.value = 1.6;
  const sg = a.createGain();
  env(sg, t0, 0.002, 0.004, 0.025, 0.45);
  strike.connect(bp).connect(sg).connect(out);
  strike.start(t0);
  strike.stop(t0 + 0.04);

  // Inharmonic metallic modal partials of machined gold/brass
  for (const [f, peak, decay] of [
    [1186, 0.34, 0.34],
    [1942, 0.22, 0.24],
    [2895, 0.15, 0.18],
    [4310, 0.08, 0.11],
  ]) {
    const osc = a.createOscillator();
    osc.type = "sine";
    osc.frequency.value = f;
    const g = a.createGain();
    env(g, t0, 0.002, 0.006, decay, peak);
    osc.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + decay + 0.04);
  }
}

// Fetching bytes does not enable audio. Decode and play only after a click.
const dogBytes = fetch(new URL("../assets/audio/dog-bark.wav?v=fd92261926eb", import.meta.url))
  .then((response) => (response.ok ? response.arrayBuffer() : null))
  .catch(() => null);
let dogBuffer = null;
let dogPlaying = false;

async function playDog(rate, volume) {
  if (muted || dogPlaying) return;
  const a = ac();
  if (!a) return;
  dogPlaying = true;
  try {
    const bytes = await dogBytes;
    if (!bytes) { dogPlaying = false; return; }
    dogBuffer ??= await a.decodeAudioData(bytes.slice(0));
    if (muted || a.state !== "running") { dogPlaying = false; return; }
    const source = a.createBufferSource();
    source.buffer = dogBuffer;
    source.playbackRate.value = rate;

    // Deep, husky English Bulldog acoustic shaping
    const bass = a.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 240;
    bass.gain.value = 5.5;
    const warmth = a.createBiquadFilter();
    warmth.type = "lowpass";
    warmth.frequency.value = 2400;
    const gain = a.createGain();
    gain.gain.value = volume;
    source.connect(bass).connect(warmth).connect(gain);
    route(gain, 0.55);

    source.onended = () => {
      source.disconnect();
      bass.disconnect();
      warmth.disconnect();
      gain.disconnect();
      dogPlaying = false;
    };
    source.start();
  } catch {
    dogPlaying = false;
  }
}

// Deep, hearty English Bulldog woof at Firebox No. 1
export function woof() {
  return playDog(0.78, 0.84);
}

// Bright, nimble synthesized terrier double-yip from the high airship rafters
export function yip() {
  const a = ac();
  if (!a) return;
  const baseT = a.currentTime;

  for (const [offset, pitch, peak] of [[0, 1.0, 0.52], [0.165, 1.14, 0.44]]) {
    const t0 = baseT + offset;
    const out = a.createGain();
    env(out, t0, 0.012, 0.048, 0.075, peak);
    route(out, 1.05);

    // Glottal pulse excitation with sharp playful upward terrier inflection
    const osc = a.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(340 * pitch, t0);
    osc.frequency.exponentialRampToValueAtTime(610 * pitch, t0 + 0.036);
    osc.frequency.exponentialRampToValueAtTime(420 * pitch, t0 + 0.12);

    // Dual canine vocal-tract formant resonators
    for (const [f0, f1, q, g] of [
      [880 * pitch, 1420 * pitch, 4.2, 0.68],
      [1820 * pitch, 2450 * pitch, 5.0, 0.34],
    ]) {
      const bp = a.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(f0, t0);
      bp.frequency.exponentialRampToValueAtTime(f1, t0 + 0.038);
      bp.frequency.exponentialRampToValueAtTime(f0 * 0.92, t0 + 0.12);
      bp.Q.value = q;
      const fg = a.createGain();
      fg.gain.value = g;
      osc.connect(bp).connect(fg).connect(out);
    }

    // Snappy breathy bark onset puff
    const puff = a.createBufferSource();
    puff.buffer = noiseBuffer(a, 0.06, true);
    const pbp = a.createBiquadFilter();
    pbp.type = "bandpass";
    pbp.frequency.value = 1950 * pitch;
    pbp.Q.value = 1.8;
    const pg = a.createGain();
    env(pg, t0, 0.005, 0.016, 0.032, 0.28);
    puff.connect(pbp).connect(pg).connect(out);

    osc.start(t0);
    puff.start(t0);
    osc.stop(t0 + 0.145);
    puff.stop(t0 + 0.06);
  }
}

// Lush 3-chime cathedral brass steam whistle with pressure rise & steam tail
export function toot() {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime;
  const out = a.createGain();
  out.gain.value = 0.7;
  route(out, 1.35);

  const vib = a.createOscillator();
  vib.frequency.value = 4.6;
  const vibDepth = a.createGain();
  vibDepth.gain.value = 4.5;
  vib.connect(vibDepth);

  // Warm musical brass chime triad (D5 + F#5 + A5) with slight steam pitch-rise on attack
  for (const [f, peak] of [[587.3, 0.28], [740.0, 0.2], [880.0, 0.14], [1174.6, 0.05]]) {
    const osc = a.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(f * 0.94, t0);
    osc.frequency.exponentialRampToValueAtTime(f, t0 + 0.11);
    osc.frequency.setValueAtTime(f, t0 + 0.95);
    osc.frequency.exponentialRampToValueAtTime(f * 0.97, t0 + 1.48);
    vibDepth.connect(osc.frequency);

    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2400;
    const g = a.createGain();
    env(g, t0, 0.08, 0.85, 0.58, peak);
    osc.connect(lp).connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + 1.58);
  }

  // Pressurized steam chuff & tail
  const steam = a.createBufferSource();
  steam.buffer = noiseBuffer(a, 1.7, true);
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(1400, t0);
  bp.frequency.exponentialRampToValueAtTime(2200, t0 + 0.25);
  bp.frequency.exponentialRampToValueAtTime(950, t0 + 1.55);
  bp.Q.value = 1.2;
  const sg = a.createGain();
  env(sg, t0, 0.05, 0.85, 0.72, 0.24);
  steam.connect(bp).connect(sg).connect(out);

  steam.start(t0);
  vib.start(t0);
  steam.stop(t0 + 1.65);
  vib.stop(t0 + 1.65);
}

// Tactile mechanical brass telegraph click + warm crystalline chime (pattern: 1 = dash, 0 = dot)
export function morse(pattern, freq = 784) {
  const a = ac();
  if (!a) return;
  let t0 = a.currentTime;
  for (const sym of pattern) {
    const dur = sym ? 0.14 : 0.055;
    // Crisp mechanical brass relay click
    const click = a.createBufferSource();
    click.buffer = noiseBuffer(a, 0.018, false);
    const hp = a.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.value = 2600;
    hp.Q.value = 2.4;
    const cg = a.createGain();
    env(cg, t0, 0.001, 0.003, 0.012, 0.22);
    click.connect(hp).connect(cg);
    route(cg, 0.35);
    click.start(t0);
    click.stop(t0 + 0.018);

    // Warm glass-bell telegraph tone
    const osc = a.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const overtone = a.createOscillator();
    overtone.type = "sine";
    overtone.frequency.value = freq * 2;

    const g = a.createGain();
    env(g, t0, 0.006, dur, 0.065, 0.18);
    const og = a.createGain();
    og.gain.value = 0.22;

    osc.connect(g);
    overtone.connect(og).connect(g);
    route(g, 0.7);

    osc.start(t0);
    overtone.start(t0);
    osc.stop(t0 + dur + 0.08);
    overtone.stop(t0 + dur + 0.08);
    t0 += dur + 0.095;
  }
}

// Luminous crystalline bioluminescent aether surge (replaces retro square beep)
export function zap() {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime;
  const out = a.createGain();
  out.gain.value = 0.72;
  route(out, 1.45);

  // Shimmering harmonic glass-plasma chord sweep
  for (const [fStart, fEnd, peak] of [
    [220, 440, 0.24],
    [330, 660, 0.18],
    [523.25, 1046.5, 0.15],
    [784, 1568, 0.09],
  ]) {
    const osc = a.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(fStart, t0);
    osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + 0.28);
    osc.frequency.exponentialRampToValueAtTime(fEnd * 0.88, t0 + 0.72);
    const g = a.createGain();
    env(g, t0, 0.02, 0.14, 0.56, peak);
    osc.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + 0.76);
  }

  // Delicate crystalline plasma sparkle burst
  const crackle = a.createBufferSource();
  crackle.buffer = noiseBuffer(a, 0.45, false);
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(4200, t0);
  bp.frequency.exponentialRampToValueAtTime(1400, t0 + 0.38);
  bp.Q.value = 3.2;
  const cg = a.createGain();
  env(cg, t0, 0.008, 0.05, 0.34, 0.24);
  crackle.connect(bp).connect(cg).connect(out);
  crackle.start(t0);
  crackle.stop(t0 + 0.44);
}

// Pressurized boiler valve steam release
export function steamVent() {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime;
  const out = a.createGain();
  out.gain.value = 0.65;
  route(out, 0.9);

  // Subtle metallic valve click
  const tick = a.createOscillator();
  tick.type = "triangle";
  tick.frequency.value = 1520;
  const tg = a.createGain();
  env(tg, t0, 0.002, 0.006, 0.045, 0.2);
  tick.connect(tg).connect(out);
  tick.start(t0);
  tick.stop(t0 + 0.06);

  // Sweeping pressurized steam hiss
  const hiss = a.createBufferSource();
  hiss.buffer = noiseBuffer(a, 0.95, true);
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(2800, t0 + 0.02);
  bp.frequency.exponentialRampToValueAtTime(820, t0 + 0.85);
  bp.Q.value = 1.1;
  const hg = a.createGain();
  env(hg, t0 + 0.02, 0.04, 0.2, 0.65, 0.34);
  hiss.connect(bp).connect(hg).connect(out);
  hiss.start(t0 + 0.02);
  hiss.stop(t0 + 0.92);
}

// Soft cascading Solari split-flap mechanical chatter for manual repo flips
export function flapClick() {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime;
  const out = a.createGain();
  out.gain.value = 0.28;
  route(out, 0.22);

  for (let i = 0; i < 6; i++) {
    const delay = i * 0.044;
    const freq = 1350 - i * 80 + (i % 2) * 190;
    const peak = 0.36 * (1 - i * 0.1);
    const src = a.createBufferSource();
    src.buffer = noiseBuffer(a, 0.022, false);
    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq;
    bp.Q.value = 2.8;
    const g = a.createGain();
    env(g, t0 + delay, 0.001, 0.002, 0.014, peak);
    src.connect(bp).connect(g).connect(out);
    src.start(t0 + delay);
    src.stop(t0 + delay + 0.02);
  }
}
