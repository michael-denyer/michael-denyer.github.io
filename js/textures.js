import * as THREE from "../vendor/three-bundle.min.js?v=3e2882ca91e2";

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
  const rand = seeded(style.split("").reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17));

  const palettes = {
    orangeTabby: { base: "#eb9444", light: "#f7cfa0", stripe: "#b35418", strokes: 1800 },
    greyTabby: { base: "#8b96aa", light: "#ced7e6", stripe: "#454f63", strokes: 1800 },
    kitten: { base: "#f4f6fb", light: "#ffffff", stripe: "#ec8c3a", strokes: 1400 },
    sleeper: { base: "#283244", light: "#475775", stripe: "#161d29", strokes: 1600 },
    bulldog: { base: "#c8864e", light: "#f1efe9", stripe: "#8f5427", strokes: 1600 },
    pilot: { base: "#9e5522", light: "#ecdcc8", stripe: "#5c2c0e", strokes: 1500 },
  };
  const pal = palettes[style] ?? palettes.orangeTabby;

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, pal.base);
  grad.addColorStop(0.55, pal.base);
  grad.addColorStop(1, pal.light);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (style === "orangeTabby" || style === "greyTabby") {
    ctx.fillStyle = pal.stripe;
    for (let i = 0; i < 9; i++) {
      const y = 32 + i * 52;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.3, y - 22, size * 0.7, y + 22, size, y);
      ctx.lineTo(size, y + 18);
      ctx.bezierCurveTo(size * 0.7, y + 40, size * 0.3, y - 4, 0, y + 18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (style === "kitten") {
    ctx.fillStyle = pal.stripe;
    ctx.globalAlpha = 0.92;
    for (const [cx, cy, rx, ry] of [
      [130, 140, 110, 75],
      [370, 150, 115, 82],
      [256, 75, 130, 58],
    ]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (style === "bulldog") {
    const blaze = ctx.createRadialGradient(size * 0.5, size * 0.72, 20, size * 0.5, size * 0.72, 165);
    blaze.addColorStop(0, pal.light);
    blaze.addColorStop(0.65, pal.light);
    blaze.addColorStop(1, "rgba(241,239,233,0)");
    ctx.fillStyle = blaze;
    ctx.fillRect(0, 0, size, size);
  } else if (style === "sleeper") {
    const sheen = ctx.createRadialGradient(size * 0.45, size * 0.3, 15, size * 0.45, size * 0.3, 210);
    sheen.addColorStop(0, "rgba(116, 154, 212, 0.35)");
    sheen.addColorStop(1, "rgba(116, 154, 212, 0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, size, size);
  }

  ctx.lineCap = "round";
  for (let i = 0; i < pal.strokes; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 14;
    const ang = Math.PI * 0.5 + (rand() - 0.5) * 0.55;
    ctx.strokeStyle = rand() > 0.5 ? pal.light : pal.stripe;
    ctx.globalAlpha = 0.14 + rand() * 0.14;
    ctx.lineWidth = 1.2 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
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
