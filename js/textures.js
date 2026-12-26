import * as THREE from "../vendor/three-bundle.min.js?v=5c5d4a6ac8b9";

const ARCH_FONT = '"SF Pro Display", "Inter", "Avenir Next", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d") };
}

export function createBasaltFloorTextures() {
  const size = 1024;
  const albedo = makeCanvas(size, size);
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rand = seeded(4049);

  const aCtx = albedo.ctx;
  const rCtx = rough.ctx;
  const bCtx = bump.ctx;

  aCtx.fillStyle = "#121c2c";
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#484848";
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#7a7a7a";
  bCtx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const x = gx * step;
      const y = gy * step;
      const tone = 22 + Math.floor(rand() * 12);
      const grad = aCtx.createLinearGradient(x, y, x + step, y + step);
      grad.addColorStop(0, `rgb(${tone}, ${tone + 10}, ${tone + 24})`);
      grad.addColorStop(1, `rgb(${tone - 4}, ${tone + 5}, ${tone + 16})`);
      aCtx.fillStyle = grad;
      aCtx.fillRect(x + 4, y + 4, step - 8, step - 8);

      const rv = 36 + Math.floor(rand() * 26);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x + 5, y + 5, step - 10, step - 10);

      bCtx.fillStyle = "#929292";
      bCtx.fillRect(x + 5, y + 5, step - 10, step - 10);

      for (let v = 0; v < 7; v++) {
        const vx = x + rand() * step;
        const vy = y + rand() * step;
        const len = 30 + rand() * 90;
        const ang = (rand() - 0.5) * 0.7;
        aCtx.strokeStyle = `rgba(95, 155, 195, ${0.025 + rand() * 0.035})`;
        aCtx.lineWidth = 1 + rand() * 1.5;
        aCtx.beginPath();
        aCtx.moveTo(vx, vy);
        aCtx.lineTo(vx + Math.cos(ang) * len, vy + Math.sin(ang) * len);
        aCtx.stroke();
      }
    }
  }

  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    aCtx.strokeStyle = "#04070d";
    aCtx.lineWidth = 6;
    aCtx.beginPath();
    aCtx.moveTo(p, 0); aCtx.lineTo(p, size);
    aCtx.moveTo(0, p); aCtx.lineTo(size, p);
    aCtx.stroke();

    aCtx.strokeStyle = "rgba(214, 174, 96, 0.24)";
    aCtx.lineWidth = 1.5;
    aCtx.beginPath();
    aCtx.moveTo(p + 3, 0); aCtx.lineTo(p + 3, size);
    aCtx.moveTo(0, p + 3); aCtx.lineTo(size, p + 3);
    aCtx.stroke();

    rCtx.strokeStyle = "#bdbdbd";
    rCtx.lineWidth = 6;
    rCtx.beginPath();
    rCtx.moveTo(p, 0); rCtx.lineTo(p, size);
    rCtx.moveTo(0, p); rCtx.lineTo(size, p);
    rCtx.stroke();

    bCtx.strokeStyle = "#202020";
    bCtx.lineWidth = 6;
    bCtx.beginPath();
    bCtx.moveTo(p, 0); bCtx.lineTo(p, size);
    bCtx.moveTo(0, p); bCtx.lineTo(size, p);
    bCtx.stroke();
  }

  for (let i = 0; i < 3200; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const bright = rand() > 0.5 ? 255 : 0;
    aCtx.fillStyle = `rgba(${bright},${bright},${bright},${0.018 + rand() * 0.025})`;
    aCtx.fillRect(px, py, 2, 2);
    const rr = 30 + Math.floor(rand() * 48);
    rCtx.fillStyle = `rgba(${rr},${rr},${rr},0.25)`;
    rCtx.fillRect(px, py, 3, 3);
  }

  const configure = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 5);
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    map: configure(albedo.canvas, true),
    roughnessMap: configure(rough.canvas, false),
    bumpMap: configure(bump.canvas, false),
  };
}

export function createBrushedMetalTextures() {
  const size = 512;
  const rough = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rand = seeded(9187);

  rough.ctx.fillStyle = "#525252";
  rough.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = "#808080";
  bump.ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const v = 56 + Math.floor(rand() * 34);
    rough.ctx.fillStyle = `rgb(${v},${v},${v})`;
    rough.ctx.fillRect(0, y, size, 2);
    const b = 114 + Math.floor(rand() * 26);
    bump.ctx.fillStyle = `rgb(${b},${b},${b})`;
    bump.ctx.fillRect(0, y, size, 1);
  }

  for (const bandY of [48, size - 48]) {
    bump.ctx.fillStyle = "#484848";
    bump.ctx.fillRect(0, bandY - 2, size, 4);
    for (let x = 24; x < size; x += 48) {
      const grad = bump.ctx.createRadialGradient(x - 2, bandY - 2, 1, x, bandY, 7);
      grad.addColorStop(0, "#f2f2f2");
      grad.addColorStop(1, "#606060");
      bump.ctx.fillStyle = grad;
      bump.ctx.beginPath();
      bump.ctx.arc(x, bandY, 7, 0, Math.PI * 2);
      bump.ctx.fill();
    }
  }

  const make = (canvas) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  };
  return { roughnessMap: make(rough.canvas), bumpMap: make(bump.canvas) };
}

// Sculpted luminous slate-sapphire cathedral ashlar stonework & recessed seams
export function createCathedralWallTextures() {
  const size = 512;
  const albedo = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const rand = seeded(7331);
  const aCtx = albedo.ctx;
  const bCtx = bump.ctx;

  aCtx.fillStyle = "#19263a";
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#787878";
  bCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shade = 28 + Math.floor(rand() * 14);
      const g = aCtx.createLinearGradient(x, y, x, y + rowH);
      g.addColorStop(0, `rgb(${shade + 4}, ${shade + 18}, ${shade + 36})`);
      g.addColorStop(1, `rgb(${shade - 2}, ${shade + 10}, ${shade + 25})`);
      aCtx.fillStyle = g;
      aCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      bCtx.fillStyle = "#969696";
      bCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      // Fine architectural top bevel highlight
      aCtx.fillStyle = "rgba(145, 195, 235, 0.08)";
      aCtx.fillRect(x + 2, y + 2, colW - 4, 2);
    }
  }

  for (let i = 0; i < 1600; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const br = rand() > 0.5 ? 220 : 10;
    aCtx.fillStyle = `rgba(${br},${br + 10},${br + 20},0.035)`;
    aCtx.fillRect(px, py, 2, 2);
  }

  const wrap = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.32, 0.32);
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    map: wrap(albedo.canvas, true),
    bumpMap: wrap(bump.canvas, false),
  };
}

export function createFurTexture(style) {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const bump = makeCanvas(size, size);
  const bCtx = bump.ctx;
  const rand = seeded(style.split("").reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17));

  const palettes = {
    orangeTabby: { base: "#e88f3e", mid: "#d6772b", light: "#f9d6aa", stripe: "#9d4412", sheen: 0xffd29a, strokes: 4200 },
    greyTabby: { base: "#8793a8", mid: "#6d798f", light: "#d6dfee", stripe: "#394256", sheen: 0xcbe0ff, strokes: 4200 },
    kitten: { base: "#f5f7fc", mid: "#e8edf6", light: "#ffffff", stripe: "#e68536", sheen: 0xfff2e4, strokes: 3600 },
    sleeper: { base: "#242e40", mid: "#1b2434", light: "#4d6185", stripe: "#111722", sheen: 0x7cb8ff, strokes: 3800 },
    bulldog: { base: "#c68249", mid: "#ae6c37", light: "#f2efe8", stripe: "#7a441d", sheen: 0xf7d7b2, strokes: 3800 },
    pilot: { base: "#9c5321", mid: "#7e3f16", light: "#eddcc7", stripe: "#4f240a", sheen: 0xf5c898, strokes: 3800 },
  };
  const pal = palettes[style] ?? palettes.orangeTabby;

  // Soft tonal undercoat gradient (richer dorsal crown -> plush cream belly)
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, pal.mid);
  grad.addColorStop(0.28, pal.base);
  grad.addColorStop(0.68, pal.base);
  grad.addColorStop(1, pal.light);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = "#787878";
  bCtx.fillRect(0, 0, size, size);

  if (style === "orangeTabby" || style === "greyTabby") {
    // Organic broken mackerel tabby bands + subtle dorsal spine stripe & mottled ticking
    ctx.fillStyle = pal.stripe;
    for (let i = 0; i < 11; i++) {
      const y = 22 + i * 45;
      ctx.globalAlpha = 0.34 + (i % 2) * 0.14;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.25, y - 24, size * 0.55, y + 18, size, y - 6);
      ctx.lineTo(size, y + 14);
      ctx.bezierCurveTo(size * 0.55, y + 36, size * 0.25, y - 2, 0, y + 16);
      ctx.closePath();
      ctx.fill();
    }
    // Fine forehead / dorsal tabby accent streaks
    ctx.globalAlpha = 0.24;
    for (let s = 0; s < 5; s++) {
      const sx = size * (0.28 + s * 0.11);
      ctx.fillRect(sx, 0, 7, size * 0.28);
    }
    ctx.globalAlpha = 1;
  } else if (style === "kitten") {
    // Soft feathered organic calico patches (ginger + warm honey-tortoiseshell feathered edges!)
    for (const [cx, cy, rx, ry, col] of [
      [130, 140, 112, 76, pal.stripe],
      [372, 152, 118, 84, pal.stripe],
      [256, 72, 134, 62, "#d46e22"],
      [148, 128, 62, 42, "#a94d18"],
      [360, 146, 56, 38, "#b8581d"],
    ]) {
      const rg = ctx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.35, cx, cy, Math.max(rx, ry));
      rg.addColorStop(0, col);
      rg.addColorStop(0.76, col);
      rg.addColorStop(1, "rgba(230,133,54,0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === "bulldog") {
    // Creamy chest/muzzle blaze + warm brindle shoulder mottling
    const blaze = ctx.createRadialGradient(size * 0.5, size * 0.72, 22, size * 0.5, size * 0.72, 175);
    blaze.addColorStop(0, pal.light);
    blaze.addColorStop(0.62, pal.light);
    blaze.addColorStop(1, "rgba(242,239,232,0)");
    ctx.fillStyle = blaze;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = pal.stripe;
    ctx.globalAlpha = 0.2;
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      ctx.ellipse(rand() * size, rand() * size * 0.58, 16 + rand() * 28, 6 + rand() * 12, (rand() - 0.5) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (style === "sleeper") {
    // Silky midnight-slate dorsal sheen with faint ghost-tabby velvet shimmer
    const sheen = ctx.createRadialGradient(size * 0.45, size * 0.28, 15, size * 0.45, size * 0.28, 230);
    sheen.addColorStop(0, "rgba(128, 168, 228, 0.38)");
    sheen.addColorStop(1, "rgba(128, 168, 228, 0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = pal.stripe;
    ctx.globalAlpha = 0.28;
    for (let i = 0; i < 8; i++) {
      const y = 36 + i * 58;
      ctx.fillRect(0, y, size, 12);
    }
    ctx.globalAlpha = 1;
  } else if (style === "pilot") {
    // Warm chestnut terrier saddle + lighter honey feathering along lower flanks
    const saddle = ctx.createRadialGradient(size * 0.5, size * 0.24, 20, size * 0.5, size * 0.24, 195);
    saddle.addColorStop(0, pal.stripe);
    saddle.addColorStop(0.65, "rgba(79,36,10,0.35)");
    saddle.addColorStop(1, "rgba(79,36,10,0)");
    ctx.fillStyle = saddle;
    ctx.fillRect(0, 0, size, size);
  }

  // Multi-scale directional plush fur strokes (soft undercoat -> guard hairs -> crisp sunlit hair tips) + paired bump map
  ctx.lineCap = "round";
  bCtx.lineCap = "round";
  for (let i = 0; i < pal.strokes; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const fine = i > pal.strokes * 0.65;
    const len = fine ? 6 + rand() * 10 : 10 + rand() * 16;
    const wave = Math.sin((x / size) * Math.PI * 4) * 0.14;
    const ang = Math.PI * 0.5 + wave + (rand() - 0.5) * 0.48;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    const pick = rand();
    ctx.strokeStyle = pick > 0.62 ? pal.light : pick > 0.28 ? pal.base : pal.stripe;
    ctx.globalAlpha = fine ? 0.16 + rand() * 0.16 : 0.12 + rand() * 0.12;
    ctx.lineWidth = fine ? 0.8 + rand() * 0.9 : 1.5 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Matching micro-hair height stroke in bumpMap so fur responds organically to directional & rim lights
    const lum = pick > 0.5 ? 175 + Math.floor(rand() * 65) : 55 + Math.floor(rand() * 55);
    bCtx.strokeStyle = `rgb(${lum},${lum},${lum})`;
    bCtx.globalAlpha = 0.28;
    bCtx.lineWidth = fine ? 0.9 : 1.7;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  }
  ctx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bump.canvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 4;

  return { map, bumpMap, sheenHex: pal.sheen };
}

// Ornate Cathedral Sidereal Astrolabe / Observatory Clock Dial (512x512)
export function createAstrolabeDialTexture() {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Deep starry midnight sapphire enamel dial
  const bg = ctx.createRadialGradient(cx, cy, 18, cx, cy, 240);
  bg.addColorStop(0, "#102848");
  bg.addColorStop(0.62, "#09182e");
  bg.addColorStop(1, "#050d1a");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();

  // Concentric engraved brass celestial altitude rings
  for (const [r, w, col] of [
    [232, 4, "#e6be68"],
    [206, 2, "rgba(230,190,104,0.55)"],
    [164, 2.5, "rgba(0,229,255,0.45)"],
    [116, 1.5, "rgba(230,190,104,0.45)"],
    [68, 2, "rgba(16,245,168,0.4)"],
  ]) {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Off-center ecliptic orbit ring
  ctx.strokeStyle = "rgba(230,190,104,0.65)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy - 26, 128, 0, Math.PI * 2);
  ctx.stroke();

  // 60 fine degree ticks + 12 Roman numerals around chapter ring
  const numerals = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const major = i % 5 === 0;
    ctx.strokeStyle = major ? "#f0cf80" : "rgba(160,210,235,0.42)";
    ctx.lineWidth = major ? 3 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (major ? 206 : 216), cy + Math.sin(a) * (major ? 206 : 216));
    ctx.lineTo(cx + Math.cos(a) * 230, cy + Math.sin(a) * 230);
    ctx.stroke();

    if (major) {
      ctx.fillStyle = "#f4dc9b";
      ctx.font = "700 22px Georgia, serif";
      ctx.fillText(numerals[i / 5], cx + Math.cos(a) * 184, cy + Math.sin(a) * 184);
    }
  }

  // Subtle constellation star dots inside inner celestial sphere
  const rand = seeded(409);
  for (let i = 0; i < 28; i++) {
    const r = 24 + rand() * 124;
    const a = rand() * Math.PI * 2;
    ctx.fillStyle = i % 3 === 0 ? "#5ef8ff" : "#fff1c8";
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.8 + rand() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 2x Retina Chronometer Watch-Face Analog Gauge (512x512)
export function createAnalogGauge(label = "", accent = "#00f0ff") {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let lastKey = "";

  function update(value, customAccent = accent) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.25));
    const key = `${Math.round(clamped * 200)}:${customAccent}`;
    if (key === lastKey) return;
    lastKey = key;

    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.45;
    ctx.clearRect(0, 0, size, size);

    const bg = ctx.createRadialGradient(cx - 32, cy - 40, 16, cx, cy, r);
    bg.addColorStop(0, "#152538");
    bg.addColorStop(0.68, "#08101c");
    bg.addColorStop(1, "#04070d");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(230, 190, 104, 0.58)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.93, 0, Math.PI * 2);
    ctx.stroke();

    const startAng = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    const valAng = startAng + clamped * sweep;

    ctx.strokeStyle = "rgba(120, 175, 210, 0.2)";
    ctx.lineWidth = 16;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, startAng, startAng + sweep);
    ctx.stroke();

    ctx.strokeStyle = customAccent;
    ctx.shadowColor = customAccent;
    ctx.shadowBlur = 22;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, startAng, valAng);
    ctx.stroke();
    ctx.shadowBlur = 0;

    for (let i = 0; i <= 24; i++) {
      const ang = startAng + (i / 24) * sweep;
      const major = i % 4 === 0;
      const r0 = r * (major ? 0.62 : 0.79);
      const r1 = r * 0.87;
      ctx.strokeStyle = major ? "#f4d692" : "rgba(180, 215, 240, 0.5)";
      ctx.lineWidth = major ? 5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }

    if (label) {
      ctx.fillStyle = "rgba(206, 228, 244, 0.85)";
      ctx.font = `600 32px ${ARCH_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, cx, cy + r * 0.44);
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(valAng);
    ctx.shadowColor = "#ffba3b";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#ffe094";
    ctx.beginPath();
    ctx.moveTo(-34, -8);
    ctx.lineTo(r * 0.75, 0);
    ctx.lineTo(-34, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const hub = ctx.createRadialGradient(cx - 5, cy - 5, 4, cx, cy, 26);
    hub.addColorStop(0, "#fff2c6");
    hub.addColorStop(0.6, "#dca446");
    hub.addColorStop(1, "#5c3f14");
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();

    const glass = ctx.createLinearGradient(cx - r * 0.7, cy - r * 0.8, cx, cy + r * 0.1);
    glass.addColorStop(0, "rgba(210, 248, 255, 0.2)");
    glass.addColorStop(0.55, "rgba(210, 248, 255, 0.02)");
    glass.addColorStop(1, "rgba(210, 248, 255, 0)");
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
    ctx.fill();

    texture.needsUpdate = true;
  }

  update(0.4);
  return { texture, update };
}

function drawTrackedText(ctx, text, cx, cy, letterSpacing) {
  if (!letterSpacing) {
    ctx.fillText(text, cx, cy);
    return;
  }
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + letterSpacing * Math.max(0, chars.length - 1);
  let x = cx - total / 2;
  ctx.textAlign = "left";
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, cy);
    x += widths[i] + letterSpacing;
  }
  ctx.textAlign = "center";
}

function measureTracked(ctx, text, letterSpacing) {
  return ctx.measureText(text).width + letterSpacing * Math.max(0, text.length - 1);
}

function fitTrackedLabel(ctx, text, maxWidth, letterSpacing) {
  if (measureTracked(ctx, text, letterSpacing) <= maxWidth) return text;
  let head = Math.ceil(text.length * 0.56);
  let tail = Math.floor(text.length * 0.34);
  while (head > 3 && tail > 2) {
    const candidate = `${text.slice(0, head)}…${text.slice(-tail)}`;
    if (measureTracked(ctx, candidate, letterSpacing) <= maxWidth) return candidate;
    if (head > tail + 1) head--;
    else tail--;
  }
  return `${text.slice(0, 7)}…`;
}

// 2x Retina Engraved Obsidian & Champagne-Gold Architectural Plaque (1024x224)
export function createPlaqueTexture(initialText, accent = "#00f0ff") {
  const width = 1024;
  const height = 224;
  const { canvas, ctx } = makeCanvas(width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let current = "";

  function setText(text) {
    const clean = String(text ?? "—");
    if (clean === current) return;
    current = clean;

    ctx.clearRect(0, 0, width, height);
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, "#0f1927");
    bg.addColorStop(0.5, "#060b13");
    bg.addColorStop(1, "#0b1422");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(6, 6, width - 12, height - 12, 16);
    ctx.fill();

    // Precision hairline gold border + soft luminous inner accent line
    ctx.strokeStyle = "#d9b060";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(10, 10, width - 20, height - 20, 14);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(24, 24, width - 48, height - 48, 8);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Fine corner accent diamonds instead of heavy bolts
    ctx.fillStyle = "#e8c474";
    for (const [rx, ry] of [[42, height / 2], [width - 42, height / 2]]) {
      ctx.beginPath();
      ctx.moveTo(rx, ry - 9);
      ctx.lineTo(rx + 9, ry);
      ctx.lineTo(rx, ry + 9);
      ctx.lineTo(rx - 9, ry);
      ctx.closePath();
      ctx.fill();
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let fontSize = 72;
    let tracking = 5;
    const maxW = width - 148;
    ctx.font = `600 ${fontSize}px ${ARCH_FONT}`;
    while (fontSize > 48 && measureTracked(ctx, clean, tracking) > maxW) {
      fontSize -= 4;
      tracking = Math.max(1.5, tracking - 0.5);
      ctx.font = `600 ${fontSize}px ${ARCH_FONT}`;
    }
    const label = fitTrackedLabel(ctx, clean, maxW, tracking);

    // Subtle engraved gold-platinum vertical gradient text
    const textGrad = ctx.createLinearGradient(0, height * 0.25, 0, height * 0.78);
    textGrad.addColorStop(0, "#ffffff");
    textGrad.addColorStop(0.55, "#edf5ff");
    textGrad.addColorStop(1, "#cfdcf0");

    ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = textGrad;
    drawTrackedText(ctx, label, width / 2, height / 2 + 3, tracking);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    texture.needsUpdate = true;
  }

  setText(initialText);
  return { texture, setText };
}

// 2x Retina Airship Silk / Holographic Pennant Banner (1280x320)
export function createBannerTexture(initialText) {
  const width = 1280;
  const height = 320;
  const { canvas, ctx } = makeCanvas(width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let current = "";

  function setText(text) {
    const clean = String(text ?? "GITHUB PRS").toUpperCase();
    if (clean === current) return;
    current = clean;

    ctx.clearRect(0, 0, width, height);

    ctx.beginPath();
    ctx.moveTo(width - 24, 30);
    ctx.lineTo(28, 30);
    ctx.lineTo(106, height / 2);
    ctx.lineTo(28, height - 30);
    ctx.lineTo(width - 24, height - 30);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, "rgba(7, 18, 32, 0.92)");
    grad.addColorStop(0.55, "rgba(10, 26, 42, 0.96)");
    grad.addColorStop(1, "rgba(14, 34, 52, 0.96)");
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = "#e6be68";
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.strokeStyle = "rgba(0, 242, 255, 0.72)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(132, 56);
    ctx.lineTo(width - 52, 56);
    ctx.moveTo(132, height - 56);
    ctx.lineTo(width - 52, height - 56);
    ctx.stroke();

    // Glowing emerald status diamond
    ctx.fillStyle = "#10f5a8";
    ctx.shadowColor = "#10f5a8";
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.moveTo(width - 104, height / 2 - 20);
    ctx.lineTo(width - 84, height / 2);
    ctx.lineTo(width - 104, height / 2 + 20);
    ctx.lineTo(width - 124, height / 2);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 84px ${ARCH_FONT}`;
    ctx.fillStyle = "#f4faff";
    ctx.shadowColor = "rgba(0, 232, 255, 0.65)";
    ctx.shadowBlur = 18;
    drawTrackedText(ctx, clean, width * 0.49, height / 2 + 4, 8);
    ctx.shadowBlur = 0;

    texture.needsUpdate = true;
  }

  setText(initialText);
  return { texture, setText };
}

export function createParticleSprite(kind = "glow") {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const c = size / 2;

  if (kind === "steam") {
    const grad = ctx.createRadialGradient(c, c, 4, c, c, c);
    grad.addColorStop(0, "rgba(210, 245, 255, 0.52)");
    grad.addColorStop(0.45, "rgba(155, 220, 240, 0.22)");
    grad.addColorStop(1, "rgba(90, 175, 210, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else if (kind === "spark") {
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.25, "rgba(255, 240, 200, 0.9)");
    grad.addColorStop(0.6, "rgba(255, 200, 120, 0.24)");
    grad.addColorStop(1, "rgba(255, 160, 60, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else {
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.3, "rgba(180, 250, 255, 0.68)");
    grad.addColorStop(0.7, "rgba(40, 215, 235, 0.15)");
    grad.addColorStop(1, "rgba(0, 180, 220, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
