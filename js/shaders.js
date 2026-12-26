import * as THREE from "../vendor/three-bundle.min.js?v=5c5d4a6ac8b9";

const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    value += amp * vnoise(p);
    p = rot * p * 2.02;
    amp *= 0.5;
  }
  return value;
}
`;

// 1. Cathedral Aurora, Crescent Moon & Multi-Depth Gothic-Industrial Metropolis Skyline Shader
export function createCathedralSkyMaterial() {
  return new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDayMix: { value: 0 },
      uSurge: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDayMix;
      uniform float uSurge;
      varying vec2 vUv;
      ${NOISE_GLSL}

      // Stepped gothic spire with recessed belfry & needle finial
      float gothicSpire(float x, float cx, float halfW, float baseH, float spireH) {
        float dx = abs(x - cx);
        float body = step(dx, halfW) * baseH;
        float belfry = step(dx, halfW * 0.72) * (baseH + 0.042);
        float pinnacle = step(abs(dx - halfW * 0.76), halfW * 0.14) * (baseH + 0.055);
        float spire = max(0.0, 1.0 - dx / (halfW * 0.44)) * spireH;
        float needle = step(dx, 0.0014) * (baseH + spireH + 0.036);
        return max(max(max(body, belfry), pinnacle), max((baseH + 0.036) * step(dx, halfW * 0.44) + spire, needle));
      }

      // Observatory cupola dome with lantern crown
      float observatoryDome(float x, float cx, float r, float baseH) {
        float dx = abs(x - cx);
        if (dx > r * 1.15) return 0.0;
        float drum = step(dx, r * 1.06) * baseH;
        float arc = dx < r ? sqrt(max(0.0, 1.0 - (dx / r) * (dx / r))) * r * 1.55 : 0.0;
        float lantern = step(dx, r * 0.22) * (baseH + r * 1.55 + 0.025);
        return max(drum, max(baseH + arc, lantern));
      }

      // Pitched industrial gable / factory roof silhouette
      float gableRoof(float x, float cx, float halfW, float baseH, float roofH) {
        float dx = abs(x - cx);
        if (dx > halfW) return 0.0;
        return baseH + (1.0 - dx / halfW) * roofH;
      }

      // Far atmospheric horizon skyline (distant domes, cathedral towers, suspension bridge)
      float farSkylineHeight(float x) {
        float h = 0.28;
        float blk = floor(x * 34.0 + 0.3);
        h = max(h, 0.28 + hash21(vec2(blk, 1.3)) * 0.085);
        h = max(h, observatoryDome(x, 0.255, 0.038, 0.355));
        h = max(h, gothicSpire(x, 0.355, 0.017, 0.365, 0.14));
        h = max(h, gothicSpire(x, 0.505, 0.02, 0.385, 0.165));
        h = max(h, observatoryDome(x, 0.655, 0.042, 0.36));
        h = max(h, gothicSpire(x, 0.785, 0.018, 0.37, 0.145));
        // Distant suspension bridge twin towers & catenary deck spanning center-left valley
        float bridgeSpan = step(0.11, x) * step(x, 0.41);
        float catenary = 0.315 + pow((x - 0.26) / 0.145, 2.0) * 0.095;
        h = max(h, bridgeSpan * step(abs(catenary - 0.35), 0.12) * 0.318);
        h = max(h, step(abs(x - 0.145), 0.0055) * 0.425);
        h = max(h, step(abs(x - 0.375), 0.0055) * 0.425);
        return h;
      }

      // Mid-ground Gothic-Industrial Metropolis (cathedrals, clocktower, observatories, smokestacks)
      float midSkylineHeight(float x) {
        float h = 0.22;
        float col1 = floor(x * 28.0);
        float w1 = hash21(vec2(col1, 2.7));
        h = max(h, 0.23 + w1 * 0.105);
        float col2 = floor(x * 58.0 + 0.5);
        h = max(h, 0.215 + step(0.42, hash21(vec2(col2, 6.1))) * hash21(vec2(col2, 9.7)) * 0.115);

        // Signature architectural landmarks aligned cleanly inside the 4 window frames
        h = max(h, gothicSpire(x, 0.21, 0.023, 0.35, 0.165));
        h = max(h, gableRoof(x, 0.275, 0.026, 0.305, 0.042));
        h = max(h, gothicSpire(x, 0.43, 0.025, 0.385, 0.17));
        h = max(h, observatoryDome(x, 0.505, 0.036, 0.325));
        h = max(h, gothicSpire(x, 0.575, 0.021, 0.365, 0.145));
        h = max(h, gothicSpire(x, 0.745, 0.024, 0.375, 0.16));
        h = max(h, observatoryDome(x, 0.82, 0.032, 0.31));

        // Slender industrial smokestacks with flared rim caps
        for (int i = 0; i < 4; i++) {
          float sx = i == 0 ? 0.172 : (i == 1 ? 0.318 : (i == 2 ? 0.625 : 0.862));
          float sh = i == 0 ? 0.39 : (i == 1 ? 0.375 : (i == 2 ? 0.385 : 0.37));
          float dx = abs(x - sx);
          h = max(h, step(dx, 0.0048) * sh);
          h = max(h, step(dx, 0.0068) * step(sh - 0.008, sh) * (sh - 0.004));
        }
        return h;
      }

      // Near-foreground dark parapets, pitched rooftops & iron chimney pots
      float nearSkylineHeight(float x) {
        float h = 0.175;
        float col = floor(x * 22.0 + 0.15);
        float r = hash21(vec2(col, 14.3));
        float fx = fract(x * 22.0 + 0.15);
        float roof = r > 0.55 ? (1.0 - abs(fx - 0.5) * 2.0) * 0.035 : step(0.15, fx) * step(fx, 0.85) * 0.016;
        h = max(h, 0.18 + r * 0.068 + roof);
        // Parapet crenelations & chimney pots
        float cpot = step(0.86, hash21(vec2(floor(x * 110.0), 3.2))) * 0.022;
        return h + cpot;
      }

      void main() {
        vec2 uv = vUv;
        float t = uTime * 0.18;

        // Luminous Midnight Sapphire-Teal <-> Bright Glacial Twilight Atelier
        vec3 nightTop = vec3(0.028, 0.062, 0.145);
        vec3 nightMid = vec3(0.048, 0.14, 0.265);
        vec3 nightHor = vec3(0.095, 0.275, 0.395);

        vec3 dayTop = vec3(0.085, 0.205, 0.435);
        vec3 dayMid = vec3(0.175, 0.395, 0.635);
        vec3 dayHor = vec3(0.37, 0.67, 0.83);

        vec3 topCol = mix(nightTop, dayTop, uDayMix);
        vec3 midCol = mix(nightMid, dayMid, uDayMix);
        vec3 horCol = mix(nightHor, dayHor, uDayMix);

        vec3 col = mix(horCol, midCol, smoothstep(0.18, 0.54, uv.y));
        col = mix(col, topCol, smoothstep(0.54, 0.94, uv.y));

        // Crisp Crescent Moon & Atmospheric Lunar Halo framed cleanly in open center-right cathedral window sky
        vec2 aspectUv = vec2(uv.x * 1.9, uv.y);
        vec2 moonCenter = vec2(0.585 * 1.9, 0.595);
        float moonDist = length(aspectUv - moonCenter);
        float shadowDist = length(aspectUv - (moonCenter + vec2(0.021, 0.009)));
        float moonDisc = smoothstep(0.038, 0.0345, moonDist);
        float moonCut = smoothstep(0.0355, 0.031, shadowDist);
        float crescent = clamp(moonDisc - moonCut * 0.94, 0.0, 1.0);
        // Subtle mare crater mottling on lit crescent
        float craters = 0.88 + 0.12 * fbm(aspectUv * 36.0);
        float lunarHalo = exp(-moonDist * 9.5) * 0.32 + exp(-moonDist * 3.0) * 0.1;
        float moonVis = mix(1.0, 0.44, uDayMix);
        col += vec3(0.58, 0.88, 1.0) * lunarHalo * moonVis;
        col = mix(col, vec3(0.96, 0.98, 1.0) * craters, crescent * moonVis * 0.94);

        // Layered Wispy Backlit Cloud Strata drifting across the sky
        float cloudN1 = fbm(vec2(uv.x * 5.2 + t * 0.08, uv.y * 9.5));
        float cloudN2 = fbm(vec2(uv.x * 9.0 - t * 0.05 + 4.1, uv.y * 14.0));
        float cloudBand = smoothstep(0.46, 0.78, cloudN1 * 0.7 + cloudN2 * 0.3) * smoothstep(0.28, 0.48, uv.y) * smoothstep(0.92, 0.56, uv.y);
        float cloudRim = smoothstep(0.44, 0.62, cloudN1) * (1.0 - smoothstep(0.62, 0.78, cloudN1));
        vec3 cloudCol = mix(vec3(0.07, 0.18, 0.32), vec3(0.45, 0.68, 0.85), uDayMix);
        col = mix(col, cloudCol, cloudBand * 0.28);
        col += vec3(0.32, 0.76, 0.92) * cloudRim * smoothstep(0.34, 0.6, uv.y) * 0.14;

        // Vivid flowing Aurora Borealis silk ribbons with vertical geomagnetic striations
        float warp1 = fbm(vec2(uv.x * 3.2 + t * 0.3, uv.y * 1.8 - t * 0.15));
        float wave1 = sin(uv.x * 5.8 + t * 1.5 + warp1 * 2.8) * 0.085;
        float band1 = exp(-pow((uv.y - (0.64 + wave1)) * 7.0, 2.0));
        float rays1 = 0.52 + 0.48 * sin(uv.x * 74.0 + t * 2.4 + warp1 * 6.5);

        float warp2 = fbm(vec2(uv.x * 2.4 - t * 0.25 + 5.0, uv.y * 2.0));
        float wave2 = cos(uv.x * 4.2 - t * 1.2 + warp2 * 3.0) * 0.09;
        float band2 = exp(-pow((uv.y - (0.50 + wave2)) * 8.0, 2.0));
        float rays2 = 0.52 + 0.48 * cos(uv.x * 58.0 - t * 1.9 + warp2 * 5.0);

        vec3 auroraCyan = vec3(0.0, 0.86, 1.0);
        vec3 auroraEmerald = vec3(0.08, 0.92, 0.62);
        vec3 auroraIndigo = vec3(0.24, 0.32, 0.95);

        float auroraGain = mix(0.82, 0.44, uDayMix) + uSurge * 0.42;
        col += auroraCyan * band1 * rays1 * 0.46 * auroraGain;
        col += auroraEmerald * band2 * rays2 * 0.44 * auroraGain;
        col += auroraIndigo * band1 * 0.22 * auroraGain;

        // Multi-scale Pinpoint Starfield with subtle twinkle
        vec2 starGrid = floor(uv * vec2(220.0, 115.0));
        float starSeed = hash21(starGrid);
        if (starSeed > 0.985 && uv.y > 0.38) {
          vec2 cell = fract(uv * vec2(220.0, 115.0)) - 0.5;
          float d = length(cell);
          float twinkle = 0.55 + 0.45 * sin(uTime * 2.6 + starSeed * 72.0);
          float star = smoothstep(0.16, 0.015, d) * twinkle * (1.0 - uDayMix * 0.68);
          vec3 sCol = starSeed > 0.994 ? vec3(1.0, 0.92, 0.76) : vec3(0.78, 0.96, 1.0);
          col += sCol * star * 0.95;
        }

        // Warm-teal city horizon mist glow
        float mist = exp(-pow((uv.y - 0.31) * 6.5, 2.0));
        col += mix(vec3(0.05, 0.32, 0.46), vec3(0.26, 0.62, 0.82), uDayMix) * mist * 0.44;

        // ---- LAYER 1: FAR ATMOSPHERIC SKYLINE (Clean Misty Distant Spires, Domes & Suspension Bridge) ----
        float hFar = farSkylineHeight(uv.x);
        float farMask = smoothstep(hFar + 0.0022, hFar - 0.0022, uv.y);
        vec3 farCityCol = mix(vec3(0.068, 0.145, 0.235), vec3(0.165, 0.315, 0.465), uDayMix);
        // Subtle suspension bridge catenary cable & deck silhouette across valley
        if (uv.x > 0.145 && uv.x < 0.375) {
          float cableY = 0.345 + pow((uv.x - 0.26) / 0.115, 2.0) * 0.078;
          float cableLine = exp(-pow((uv.y - cableY) * 260.0, 2.0));
          col += vec3(0.14, 0.3, 0.46) * cableLine * 0.48;
          // Spaced warm bridge-tower & cable road lamps (no pixel snow)
          float lampPhase = fract(uv.x * 75.0);
          float cableLamp = smoothstep(0.18, 0.04, abs(lampPhase - 0.5)) * cableLine;
          col += vec3(1.0, 0.78, 0.38) * cableLamp * 0.58;
        }
        col = mix(col, farCityCol, farMask * 0.84);

        // Soft drifting atmospheric steam plumes rising from mid-ground factory smokestacks
        for (int i = 0; i < 4; i++) {
          float sx = i == 0 ? 0.172 : (i == 1 ? 0.318 : (i == 2 ? 0.625 : 0.862));
          float sy = i == 0 ? 0.39 : (i == 1 ? 0.375 : (i == 2 ? 0.385 : 0.37));
          float dy = uv.y - sy;
          if (dy > 0.0 && dy < 0.13) {
            float drift = sx + dy * 0.45 + sin(dy * 32.0 - uTime * 1.1 + float(i)) * 0.008;
            float spread = 0.007 + dy * 0.14;
            float plume = exp(-pow((uv.x - drift) / spread, 2.0)) * (1.0 - dy / 0.13) * smoothstep(0.0, 0.014, dy);
            float wisp = fbm(vec2(uv.x * 24.0 - uTime * 0.15, uv.y * 22.0 - uTime * 0.35));
            col += mix(vec3(0.24, 0.56, 0.72), vec3(0.62, 0.82, 0.94), uDayMix) * plume * wisp * 0.24;
          }
        }

        // ---- LAYER 2: MID-GROUND GOTHIC-INDUSTRIAL METROPOLIS ----
        float hMid = midSkylineHeight(uv.x);
        float midMask = smoothstep(hMid + 0.0018, hMid - 0.0018, uv.y);
        // Subtle depth-gradient shading down mid-ground facades
        float midGrad = clamp((hMid - uv.y) * 4.5, 0.0, 1.0);
        vec3 midCityCol = mix(
          mix(vec3(0.044, 0.088, 0.155), vec3(0.032, 0.062, 0.115), midGrad),
          mix(vec3(0.105, 0.195, 0.315), vec3(0.075, 0.145, 0.245), midGrad),
          uDayMix
        );

        // Crisp cyan-moonlit silhouette edge rim along mid-ground spires
        float rimHaze = exp(-pow((uv.y - hMid) * 55.0, 2.0)) * 0.18;
        col += vec3(0.12, 0.82, 0.98) * rimHaze;

        // Structured Architectural Facade Windows: distinct tall vertical rectangular panes per building block
        float blkX = uv.x * 28.0;
        float blkId = floor(blkX);
        float blkLocalX = fract(blkX);
        // Keep solid dark stone masonry margins on left & right corners of each building
        float insideFacade = step(0.11, blkLocalX) * step(blkLocalX, 0.89);
        // 5 vertical window bays per building block (~4px x 8px crisp panes on 1440p!)
        float bayX = blkLocalX * 5.0;
        float bayId = floor(bayX);
        float bayF = fract(bayX);
        float storyY = uv.y * 108.0;
        float storyId = floor(storyY);
        float storyF = fract(storyY);

        // Crisp tall vertical rectangular glass pane with thin dark sill/lintel & subtle upper-pane warmth gradient
        float paneX = smoothstep(0.18, 0.26, bayF) * smoothstep(0.82, 0.74, bayF);
        float paneY = smoothstep(0.16, 0.24, storyF) * smoothstep(0.86, 0.78, storyF);
        // Subtle horizontal window sash muntin crossing the middle of each pane
        float sash = 1.0 - smoothstep(0.06, 0.01, abs(storyF - 0.52)) * 0.42;
        float paneRect = paneX * paneY * sash * insideFacade;

        // Room-level occupancy (pairs of windows on the same lit floor turn on together like real rooms!)
        float roomSeed = hash21(vec2(blkId * 7.0 + floor(bayId * 0.5), storyId));
        float winSeed = hash21(vec2(blkId * 13.0 + bayId, storyId * 3.1));
        float floorOcc = hash21(vec2(blkId, storyId));
        float isLit = step(0.66, roomSeed * 0.72 + floorOcc * 0.28) * step(0.24, winSeed);
        // Clamp facade grid cleanly below flat building cornices (never spray random windows onto pointed spire roofs!)
        float flatCap = 0.23 + hash21(vec2(blkId, 2.7)) * 0.105;
        float facadeHeightMask = step(uv.y, min(hMid - 0.014, flatCap - 0.008)) * step(0.165, uv.y);

        // Warm cohesive interior room lighting (amber/candle gold/warm lamp, rare teal lab room) + warm vertical drape shading
        float roomShade = 0.68 + 0.32 * smoothstep(0.2, 0.78, storyF);
        vec3 warmGold = mix(vec3(1.0, 0.7, 0.26), vec3(1.0, 0.85, 0.48), winSeed);
        vec3 roomCol = roomSeed > 0.94 ? vec3(0.22, 0.88, 0.94) : warmGold;
        midCityCol += roomCol * paneRect * isLit * facadeHeightMask * roomShade * 0.78;

        // Tall Narrow Gothic Arched Lancet Windows cleanly centered inside the 4 Cathedral Tower Shafts
        for (int g = 0; g < 4; g++) {
          float tx = g == 0 ? 0.21 : (g == 1 ? 0.43 : (g == 2 ? 0.575 : 0.745));
          float ty = g == 0 ? 0.295 : (g == 1 ? 0.305 : (g == 2 ? 0.305 : 0.298));
          for (int k = -1; k <= 1; k++) {
            vec2 lp = vec2((uv.x - (tx + float(k) * 0.0085)) * 1.9, uv.y - ty);
            float lw = smoothstep(0.0044, 0.0032, abs(lp.x));
            float lh = smoothstep(0.022, 0.019, abs(lp.y)) * step(-0.022, lp.y);
            // Pointed arch top on lancet slot
            float archCap = smoothstep(0.0044, 0.003, length(vec2(lp.x, max(0.0, lp.y - 0.014) * 0.55)));
            float lancet = lw * lh * archCap;
            vec3 lCol = g == 0 ? vec3(0.24, 0.92, 0.96) : vec3(1.0, 0.8, 0.38);
            midCityCol += lCol * lancet * 0.76;
          }
        }

        // Illuminated arched gallery windows ringing the base of the two Observatory Domes
        for (int d = 0; d < 2; d++) {
          float dx = d == 0 ? 0.505 : 0.82;
          float dy = d == 0 ? 0.305 : 0.292;
          float r = d == 0 ? 0.032 : 0.028;
          if (abs(uv.x - dx) < r * 0.85 && abs(uv.y - dy) < 0.012) {
            float gp = fract((uv.x - dx + r) * 145.0);
            float gWin = smoothstep(0.22, 0.32, gp) * smoothstep(0.78, 0.68, gp) * smoothstep(0.01, 0.007, abs(uv.y - dy));
            midCityCol += vec3(1.0, 0.82, 0.44) * gWin * 0.65;
          }
        }

        // Glowing circular clockfaces with delicate dark clock hands on the two grand gothic clocktowers
        for (int c = 0; c < 2; c++) {
          vec2 clkPos = c == 0 ? vec2(0.43 * 1.9, 0.355) : vec2(0.745 * 1.9, 0.345);
          vec2 cp = aspectUv - clkPos;
          float cd = length(cp);
          float face = smoothstep(0.0115, 0.0085, cd);
          float ring = smoothstep(0.0145, 0.0115, cd) - face;
          float handMin = step(0.0, cp.y) * step(cp.y, 0.0075) * smoothstep(0.0014, 0.0005, abs(cp.x));
          float handHr = step(0.0, cp.x) * step(cp.x, 0.0055) * smoothstep(0.0016, 0.0006, abs(cp.y));
          float hands = clamp(handMin + handHr, 0.0, 1.0) * face;
          midCityCol += vec3(0.95, 0.78, 0.4) * face * (0.76 - hands * 0.62) + vec3(0.45, 0.36, 0.18) * ring * 0.58;
        }

        // Luminous stained-glass cathedral rose glow on left spire
        float roseD = length(aspectUv - vec2(0.21 * 1.9, 0.335));
        midCityCol += vec3(0.18, 0.9, 1.0) * smoothstep(0.012, 0.005, roseD) * 0.82;

        col = mix(col, midCityCol, midMask);

        // Pulsing aviation warning beacons on tallest gothic spire needle tips
        for (int b = 0; b < 3; b++) {
          vec2 tip = b == 0 ? vec2(0.21 * 1.9, 0.55) : (b == 1 ? vec2(0.43 * 1.9, 0.59) : vec2(0.745 * 1.9, 0.57));
          float bd = length(aspectUv - tip);
          float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 2.8 + float(b) * 2.1), 3.0);
          col += vec3(1.0, 0.45, 0.18) * exp(-bd * 180.0) * pulse * 0.85;
        }

        // ---- LAYER 3: NEAR-FOREGROUND DARK PARAPETS, CHIMNEY POTS & WARM PANED WORKSHOP WINDOWS ----
        float hNear = nearSkylineHeight(uv.x);
        float nearMask = smoothstep(hNear + 0.0016, hNear - 0.0016, uv.y);
        vec3 nearCol = mix(vec3(0.02, 0.04, 0.075), vec3(0.048, 0.088, 0.155), uDayMix);
        // Subtle cyan mist cushion between mid & near city rooftops
        float valleyMist = exp(-pow((uv.y - hNear) * 28.0, 2.0)) * 0.15;
        col += vec3(0.08, 0.55, 0.72) * valleyMist;

        // Distinct paned warm amber workshop / attic windows on near-foreground facades (no stray dots on roofs)
        float nBlkX = uv.x * 22.0 + 0.15;
        float nBlkId = floor(nBlkX);
        float nLocalX = fract(nBlkX);
        float nInside = step(0.15, nLocalX) * step(nLocalX, 0.85);
        float nBay = nLocalX * 4.0;
        float nBayF = fract(nBay);
        float nStory = uv.y * 82.0;
        float nStoryF = fract(nStory);
        float nWinSeed = hash21(vec2(nBlkId * 9.0 + floor(nBay), floor(nStory)));
        float nPane = smoothstep(0.2, 0.28, nBayF) * smoothstep(0.8, 0.72, nBayF)
          * smoothstep(0.16, 0.24, nStoryF) * smoothstep(0.84, 0.76, nStoryF);
        // Classic 4-pane window cross muntin inside each larger foreground window
        float nMuntin = (1.0 - smoothstep(0.06, 0.015, abs(nBayF - 0.5)) * 0.55)
          * (1.0 - smoothstep(0.06, 0.015, abs(nStoryF - 0.5)) * 0.55);
        float nFlatTop = 0.18 + hash21(vec2(nBlkId, 14.3)) * 0.068 - 0.014;
        float nLit = step(0.82, nWinSeed) * step(uv.y, min(hNear - 0.018, nFlatTop)) * step(0.15, uv.y) * nInside;
        nearCol += vec3(1.0, 0.75, 0.34) * nPane * nMuntin * nLit * 0.74;

        col = mix(col, nearCol, nearMask);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// 2. Bioluminescent Plasma Reactor Core Shader (vivid emerald-cyan fluid + rising bubbles)
export function createPlasmaCoreMaterial(colorA = "#00e8ff", colorB = "#10f5a0") {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uLevel: { value: 0.65 },
      uSurge: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLevel;
      uniform float uSurge;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      ${NOISE_GLSL}

      void main() {
        float ndv = max(0.0, dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndv, 2.0);
        float t = uTime * (1.0 + uSurge * 1.8);

        // Undulating luminous fluid meniscus driven by live repo pressure
        float wave = sin(vUv.x * 12.566 + t * 2.4) * 0.02 + cos(vUv.x * 25.132 - t * 1.8) * 0.01;
        float surfaceY = clamp(uLevel, 0.2, 0.92) + wave;
        float liquidMask = smoothstep(surfaceY + 0.022, surfaceY - 0.014, vUv.y);
        float meniscus = exp(-pow((vUv.y - surfaceY) * 38.0, 2.0));

        // Rich swirling bioluminescent convection currents
        vec2 flowUv = vec2(vUv.x * 5.0 + sin(vUv.y * 4.2 + t * 0.7) * 0.35, vUv.y * 4.8 - t * 0.65);
        float n1 = fbm(flowUv);
        float n2 = fbm(flowUv * 1.9 + vec2(3.1, -t * 0.95));
        float swirl = smoothstep(0.18, 0.85, n1 * 0.6 + n2 * 0.48);

        // Rising luminous micro-bubbles inside the fluid
        float bubbles = 0.0;
        for (int i = 0; i < 6; i++) {
          float fi = float(i);
          float bx = fract(0.13 + fi * 0.17 + sin(t * 0.7 + fi * 2.1) * 0.04);
          float by = fract(t * (0.22 + fi * 0.045) + fi * 0.21) * surfaceY;
          float dx = min(abs(vUv.x - bx), 1.0 - abs(vUv.x - bx));
          float dist = length(vec2(dx * 3.8, (vUv.y - by) * 3.6));
          bubbles += smoothstep(0.14, 0.02, dist) * 0.75;
        }

        vec3 fluidBase = mix(uColorA * 0.36, uColorB * 0.76, swirl);
        vec3 coreCol = fluidBase * (0.76 + swirl * 0.62 + uSurge * 0.45);
        coreCol += vec3(0.32, 0.85, 0.88) * bubbles * 0.48;
        coreCol += mix(uColorA, vec3(0.75, 0.96, 1.0), 0.35) * meniscus * 0.78;

        // Upper glass vapor chamber above meniscus with soft emerald/cyan glow
        vec3 vaporCol = mix(uColorA, uColorB, 0.45) * (0.12 + 0.48 * fresnel) * (1.0 + uSurge * 0.55);
        vec3 finalCol = mix(vaporCol, coreCol + uColorA * fresnel * 0.48, liquidMask);

        // Crisp surge electric filament
        float arc = exp(-pow((vUv.x - 0.5 - sin(vUv.y * 18.0 + t * 9.0) * 0.14) * 28.0, 2.0));
        finalCol += vec3(0.45, 0.94, 0.98) * arc * uSurge * 0.95;

        float alpha = mix(0.22 + fresnel * 0.48, 0.88 + fresnel * 0.1, liquidMask);
        gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 0.96));
      }
    `,
  });
}

// 3. Aether Conduit Energy Stream Shader
export function createConduitMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uPhase: { value: 0 },
      uSurge: { value: 0 },
      uColorA: { value: new THREE.Color("#00e8ff") },
      uColorB: { value: new THREE.Color("#10f5a8") },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPhase;
      uniform float uSurge;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        float fresnel = pow(1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewDir))), 2.0);
        float flow = fract(vUv.x * 5.0 - uPhase * 0.45);
        float packet = exp(-pow((flow - 0.5) * 7.5, 2.0));
        float pulse2 = exp(-pow((fract(vUv.x * 5.0 - uPhase * 0.45 + 0.5) - 0.5) * 11.0, 2.0)) * 0.55;
        float coreWave = 0.5 + 0.5 * sin(vUv.x * 38.0 - uPhase * 5.0);

        vec3 base = mix(uColorA, uColorB, 0.35 + 0.35 * coreWave);
        vec3 col = base * (0.32 + fresnel * 0.55 + (packet + pulse2) * 0.78);
        col += vec3(0.32, 0.88, 0.94) * (packet * 0.34 + uSurge * 0.52);
        col *= (1.0 + uSurge * 0.45);

        float alpha = clamp(0.42 + fresnel * 0.38 + packet * 0.34 + uSurge * 0.18, 0.0, 0.95);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// 4. Volumetric Molten Firebox Shader
export function createFireboxShaderMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      ${NOISE_GLSL}

      void main() {
        vec2 uv = vUv;
        float t = uTime * 3.1;
        float turb = fbm(vec2(uv.x * 4.5, uv.y * 3.8 - t));
        float turb2 = fbm(vec2(uv.x * 9.0 + 2.0, uv.y * 6.5 - t * 1.55));
        float shape = (1.0 - uv.y) * 1.25 - abs(uv.x - 0.5) * 1.45 + (turb * 0.65 + turb2 * 0.35) * 0.78;
        float flame = smoothstep(0.18, 0.88, shape);
        float core = smoothstep(0.56, 1.05, shape);

        vec3 deepOrange = vec3(1.0, 0.28, 0.04);
        vec3 moltenGold = vec3(1.0, 0.72, 0.18);
        vec3 hotWhite = vec3(1.25, 1.12, 0.78);

        vec3 col = mix(deepOrange, moltenGold, flame);
        col = mix(col, hotWhite, core);
        col *= (0.92 + 0.18 * sin(uTime * 11.0)) * uIntensity;

        float edgeFade = smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.86, uv.x) * smoothstep(1.0, 0.72, uv.y);
        float alpha = clamp(flame * edgeFade * 1.12, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// 5. Volumetric Cathedral God Rays Shader
export function createGodRayMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uDayMix: { value: 0 },
      uSurge: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDayMix;
      uniform float uSurge;
      varying vec2 vUv;

      void main() {
        float horiz = sin(vUv.x * 3.14159265);
        horiz = pow(max(0.0, horiz), 2.0);
        float vert = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float shimmer = 0.8 + 0.2 * sin(vUv.x * 16.0 + uTime * 0.45) * cos(vUv.y * 6.0 - uTime * 0.25);

        vec3 nightCol = vec3(0.06, 0.65, 0.85);
        vec3 dayCol = vec3(0.30, 0.68, 0.98);
        vec3 col = mix(nightCol, dayCol, uDayMix);
        float strength = mix(0.065, 0.115, uDayMix) + uSurge * 0.045;

        gl_FragColor = vec4(col * shimmer, horiz * vert * strength);
      }
    `,
  });
}

// 6. Waving Silk / Holographic Airship Pennant Shader
export function createBannerMaterial(map) {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uMap: { value: map },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float dist = 1.0 - uv.x;
        float w = sin(dist * 7.5 - uTime * 4.2) * 0.11 * dist;
        pos.z += w;
        pos.y += cos(dist * 5.2 - uTime * 3.1) * 0.04 * dist;
        vWave = w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.05) discard;
        float sheen = 1.0 + vWave * 1.2;
        gl_FragColor = vec4(tex.rgb * sheen, tex.a);
      }
    `,
  });
}

// 7. Soft Radial Dynamic Light Pool Shader (for reflective obsidian floor)
export function createGlowPoolMaterial(colorHex, opacity = 0.26) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float falloff = exp(-d * d * 3.6) * smoothstep(1.0, 0.65, d);
        gl_FragColor = vec4(uColor, falloff * uOpacity);
      }
    `,
  });
}

// 8. Optical Borosilicate Laboratory Glass Vessel Shader (curved Fresnel thickness, twin softbox speculars, etched graduations)
export function createBorosilicateGlassMaterial(tintHex = "#9ceeff", graduations = true) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTint: { value: new THREE.Color(tintHex) },
      uGraduations: { value: graduations ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uGraduations;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewDir);
        float ndv = clamp(dot(N, V), 0.0, 1.0);

        // Thick optical glass Schlick Fresnel wall edge + inner total-internal-reflection lip
        float fresnel = pow(1.0 - ndv, 2.8);
        float rimEdge = smoothstep(0.55, 0.98, 1.0 - ndv);

        // Twin curved vertical studio-softbox specular highlights wrapping the glass cylinder
        vec3 L1 = normalize(vec3(-0.68, 0.34, 0.66));
        vec3 L2 = normalize(vec3(0.76, 0.24, 0.60));
        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);
        float specSharp1 = pow(max(0.0, dot(N, H1)), 120.0);
        float specBroad1 = pow(max(0.0, dot(N, H1)), 22.0) * 0.22;
        float specSharp2 = pow(max(0.0, dot(N, H2)), 85.0) * 0.65;
        float specBroad2 = pow(max(0.0, dot(N, H2)), 18.0) * 0.14;

        // Subtle warm-gold left bounce & cool-emerald right dispersion along glass cylinder edge
        vec3 edgeDispersion = mix(vec3(1.0, 0.78, 0.42), vec3(0.22, 0.95, 0.86), smoothstep(-0.6, 0.6, N.x));
        vec3 glassCol = uTint * (0.04 + fresnel * 0.56) + edgeDispersion * rimEdge * 0.24;
        glassCol += vec3(0.95, 0.99, 1.0) * (specSharp1 * 0.95 + specBroad1 * 0.65);
        glassCol += vec3(0.72, 0.96, 1.0) * (specSharp2 * 0.68 + specBroad2 * 0.55);

        // Subtle frosted bevel/condensation cushion near brass top & bottom sealing gaskets
        float gasketFrost = (smoothstep(0.09, 0.0, vUv.y) + smoothstep(0.91, 1.0, vUv.y)) * 0.14;
        glassCol += uTint * gasketFrost;

        // Precision etched laboratory volume graduation tick scale down the front-left quadrant
        float etch = 0.0;
        if (uGraduations > 0.5 && gl_FrontFacing) {
          float frontBand = smoothstep(0.045, 0.025, abs(N.x + 0.32)) * step(0.55, N.z);
          float majorBand = smoothstep(0.095, 0.068, abs(N.x + 0.32)) * step(0.55, N.z);
          float tickPhase = fract(vUv.y * 16.0);
          float majorPhase = fract(vUv.y * 4.0);
          float minorTick = smoothstep(0.09, 0.02, abs(tickPhase - 0.5)) * frontBand;
          float majorTick = smoothstep(0.06, 0.015, abs(majorPhase - 0.5)) * majorBand;
          float marginMask = step(0.1, vUv.y) * step(vUv.y, 0.9);
          etch = clamp(minorTick * 0.38 + majorTick * 0.62, 0.0, 0.72) * marginMask;
          glassCol += vec3(0.78, 0.96, 1.0) * etch * 0.72;
        }

        // Crystal-clear center optics so deep emerald-cyan fluid, baffles & DNA helix stay vivid; crisp grazing glass walls!
        float faceMul = gl_FrontFacing ? 1.0 : 0.24;
        float alpha = (0.028 + fresnel * 0.44 + rimEdge * 0.22 + specSharp1 * 0.64 + specSharp2 * 0.42 + gasketFrost * 0.45 + etch * 0.4) * faceMul;
        gl_FragColor = vec4(glassCol, clamp(alpha, 0.0, 0.8));
      }
    `,
  });
}

// 9. Cathedral Leaded-Glass Arched Window Glazing Shader (diamond quarry bevels, moonlit sheen & edge condensation)
export function createCathedralWindowGlassMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDayMix: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDayMix;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}

      void main() {
        // Subtle leaded-glass diamond quarry grid (fine antique cathedral glazing texture)
        vec2 p = vWorldPos.xy * 2.15;
        float d1 = abs(fract(p.x + p.y) - 0.5);
        float d2 = abs(fract(p.x - p.y) - 0.5);
        float leadLine = smoothstep(0.028, 0.008, min(d1, d2));
        float bevelGlint = smoothstep(0.065, 0.028, min(d1, d2)) * 0.35;

        // Diagonal glossy glass reflection sweep across the cathedral pane
        float sweep = exp(-pow((vWorldPos.x * 0.14 + vWorldPos.y * 0.22 - 1.55) * 2.6, 2.0));
        float sweep2 = exp(-pow((vWorldPos.x * 0.14 + vWorldPos.y * 0.22 - 0.55) * 4.2, 2.0)) * 0.55;
        float glassWave = 0.82 + 0.18 * vnoise(vWorldPos.xy * 1.8);

        // Delicate stained-glass teal-sapphire patina near arch edges + cool condensation mist
        float edgeFrost = smoothstep(0.32, 0.92, abs(vUv.x - 0.5) * 2.0) * 0.28 + smoothstep(0.25, 0.0, vUv.y) * 0.22;

        vec3 sheenCol = mix(vec3(0.45, 0.88, 1.0), vec3(0.84, 0.96, 1.0), uDayMix);
        vec3 col = sheenCol * ((sweep + sweep2) * 0.36 * glassWave + bevelGlint * 0.38 + edgeFrost * 0.42);
        // Dark fine lead came line subtly silhouettes against the bright moonlit sky
        col = mix(col, vec3(0.05, 0.09, 0.15), leadLine * 0.58);

        float alpha = clamp(0.045 + (sweep + sweep2) * 0.14 + bevelGlint * 0.08 + edgeFrost * 0.18 + leadLine * 0.24, 0.0, 0.44);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// 10. Convex Optical Watch-Glass Crystal Lens Shader (for analog pressure gauges & astrolabe dial)
export function createWatchGlassMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewDir);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.5);
        vec3 H1 = normalize(normalize(vec3(-0.55, 0.65, 0.72)) + V);
        vec3 H2 = normalize(normalize(vec3(0.45, -0.42, 0.8)) + V);
        float glint1 = pow(max(0.0, dot(N, H1)), 90.0);
        float glint2 = pow(max(0.0, dot(N, H2)), 42.0) * 0.35;
        vec3 col = vec3(0.65, 0.94, 1.0) * fresnel * 0.55 + vec3(1.0) * (glint1 * 0.9 + glint2);
        float alpha = clamp(0.05 + fresnel * 0.36 + glint1 * 0.72 + glint2 * 0.35, 0.0, 0.78);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
