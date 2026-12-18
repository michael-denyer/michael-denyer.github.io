import * as THREE from "../vendor/three-bundle.min.js?v=3e2882ca91e2";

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

// 1. Cathedral Aurora & Crisp Gothic Architectural Skyline Shader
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

      // Crisp stepped gothic tower with needle spire
      float gothicTower(float x, float cx, float halfW, float baseH, float spireH) {
        float dx = abs(x - cx);
        float body = step(dx, halfW) * baseH;
        float tier = step(dx, halfW * 0.62) * (baseH + 0.045);
        float spire = max(0.0, 1.0 - dx / (halfW * 0.42)) * spireH;
        return max(max(body, tier), (baseH + 0.04) * step(dx, halfW * 0.42) + spire);
      }

      float domeTower(float x, float cx, float r, float baseH) {
        float dx = abs(x - cx);
        if (dx > r) return 0.0;
        float arc = sqrt(max(0.0, 1.0 - (dx / r) * (dx / r))) * r * 1.65;
        return baseH + arc;
      }

      float skylineHeight(float x) {
        float h = 0.22;
        // Layered stepped city blocks (crisp architectural edges, no blobby hills)
        float col1 = floor(x * 26.0);
        h = max(h, 0.23 + hash21(vec2(col1, 2.1)) * 0.11);
        float col2 = floor(x * 48.0 + 0.4);
        h = max(h, 0.21 + step(0.45, hash21(vec2(col2, 5.7))) * hash21(vec2(col2, 9.3)) * 0.13);

        // Signature gothic spires & observatory domes framed cleanly through the 4 arches
        h = max(h, gothicTower(x, 0.21, 0.022, 0.36, 0.16));
        h = max(h, gothicTower(x, 0.29, 0.014, 0.32, 0.11));
        h = max(h, gothicTower(x, 0.43, 0.024, 0.39, 0.17));
        h = max(h, domeTower(x, 0.51, 0.036, 0.33));
        h = max(h, gothicTower(x, 0.57, 0.02, 0.37, 0.14));
        h = max(h, gothicTower(x, 0.74, 0.023, 0.38, 0.16));
        h = max(h, domeTower(x, 0.82, 0.032, 0.31));
        return h;
      }

      void main() {
        vec2 uv = vUv;
        float t = uTime * 0.18;

        // Luminous Midnight Sapphire-Teal <-> Bright Glacial Twilight Atelier
        vec3 nightTop = vec3(0.035, 0.075, 0.16);
        vec3 nightMid = vec3(0.055, 0.155, 0.28);
        vec3 nightHor = vec3(0.095, 0.27, 0.38);

        vec3 dayTop = vec3(0.09, 0.21, 0.44);
        vec3 dayMid = vec3(0.18, 0.40, 0.64);
        vec3 dayHor = vec3(0.36, 0.66, 0.82);

        vec3 topCol = mix(nightTop, dayTop, uDayMix);
        vec3 midCol = mix(nightMid, dayMid, uDayMix);
        vec3 horCol = mix(nightHor, dayHor, uDayMix);

        vec3 col = mix(horCol, midCol, smoothstep(0.18, 0.54, uv.y));
        col = mix(col, topCol, smoothstep(0.54, 0.94, uv.y));

        // Vivid flowing Aurora Borealis silk ribbons (cyan, emerald & deep sapphire-violet)
        float warp1 = fbm(vec2(uv.x * 3.2 + t * 0.3, uv.y * 1.8 - t * 0.15));
        float wave1 = sin(uv.x * 5.8 + t * 1.5 + warp1 * 2.8) * 0.085;
        float band1 = exp(-pow((uv.y - (0.64 + wave1)) * 7.0, 2.0));
        float rays1 = 0.55 + 0.45 * sin(uv.x * 56.0 + t * 2.4 + warp1 * 6.5);

        float warp2 = fbm(vec2(uv.x * 2.4 - t * 0.25 + 5.0, uv.y * 2.0));
        float wave2 = cos(uv.x * 4.2 - t * 1.2 + warp2 * 3.0) * 0.09;
        float band2 = exp(-pow((uv.y - (0.50 + wave2)) * 8.0, 2.0));
        float rays2 = 0.55 + 0.45 * cos(uv.x * 42.0 - t * 1.9 + warp2 * 5.0);

        vec3 auroraCyan = vec3(0.0, 0.88, 1.0);
        vec3 auroraEmerald = vec3(0.08, 0.94, 0.62);
        vec3 auroraIndigo = vec3(0.24, 0.32, 0.95);

        float auroraGain = mix(0.85, 0.46, uDayMix) + uSurge * 0.45;
        col += auroraCyan * band1 * rays1 * 0.5 * auroraGain;
        col += auroraEmerald * band2 * rays2 * 0.48 * auroraGain;
        col += auroraIndigo * band1 * 0.26 * auroraGain;

        // Soft glowing mist along the city skyline horizon
        float mist = exp(-pow((uv.y - 0.33) * 6.0, 2.0));
        col += mix(vec3(0.04, 0.32, 0.44), vec3(0.24, 0.62, 0.82), uDayMix) * mist * 0.45;

        // Crisp twinkling stars above the horizon
        vec2 starGrid = floor(uv * vec2(160.0, 82.0));
        float starSeed = hash21(starGrid);
        if (starSeed > 0.986 && uv.y > 0.40) {
          vec2 cell = fract(uv * vec2(160.0, 82.0)) - 0.5;
          float d = length(cell);
          float twinkle = 0.55 + 0.45 * sin(uTime * 2.5 + starSeed * 62.0);
          float star = smoothstep(0.18, 0.02, d) * twinkle * (1.0 - uDayMix * 0.62);
          col += vec3(0.78, 0.96, 1.0) * star * 0.95;
        }

        // Crisp Gothic Industrial Skyline Silhouette + Warm/Cyan Windows
        float h = skylineHeight(uv.x);
        float cityMask = smoothstep(h + 0.0025, h - 0.0025, uv.y);
        vec3 cityCol = mix(vec3(0.042, 0.075, 0.13), vec3(0.085, 0.155, 0.26), uDayMix);
        // Subtle glowing cyan rim-haze along skyline silhouette
        float rimHaze = exp(-pow((uv.y - h) * 38.0, 2.0)) * 0.16;
        col += vec3(0.08, 0.78, 0.95) * rimHaze;

        vec2 winGrid = vec2(uv.x * 260.0, uv.y * 135.0);
        vec2 winId = floor(winGrid);
        vec2 winF = fract(winGrid);
        float wRand = hash21(winId);
        float isWin = step(0.81, wRand) * step(0.24, winF.x) * step(winF.x, 0.72) * step(0.26, winF.y) * step(winF.y, 0.74);
        float flicker = 0.82 + 0.18 * sin(uTime * 1.9 + wRand * 45.0);
        vec3 winColor = wRand > 0.91 ? vec3(0.12, 0.9, 1.0) : vec3(1.0, 0.76, 0.34);
        float winMask = isWin * step(uv.y, h - 0.015) * step(0.14, uv.y);
        cityCol += winColor * winMask * flicker * 0.62;

        col = mix(col, cityCol, cityMask);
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
