import * as THREE from 'three';

/**
 * Single-pass GLSL Cinema Post-Processing Shader:
 * Combines Refractive Shockwave Air-Lens + Radial Zoom/Whip Motion Blur +
 * Tilt-Shift / Radial Optical Depth-of-Field Bokeh + Optical Lens Chromatic Aberration +
 * Organic fBm Ink-Wash Beat-Drop Transition + Filmic Contrast/Tint/Vignette/Film Grain!
 */
export const CinemaPostShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(540, 960) },
    uTime: { value: 0 },
    uFocusUv: { value: new THREE.Vector2(0.5, 0.5) },
    uDofStrength: { value: 0 },
    uMotionBlur: { value: 0 },
    uChromatic: { value: 0 },
    uShockwave: { value: 0 },
    uInkWash: { value: 0 },
    uInkColor: { value: new THREE.Color(0xffffff) },
    uVignette: { value: 0.4 },
    uContrast: { value: 1.08 },
    uSaturation: { value: 1.0 },
    uGrain: { value: 0.032 },
    uTintColor: { value: new THREE.Color(0x38bdf8) },
    uTintStrength: { value: 0.0 },
  },

  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform vec2 uFocusUv;
    uniform float uDofStrength;
    uniform float uMotionBlur;
    uniform float uChromatic;
    uniform float uShockwave;
    uniform float uInkWash;
    uniform vec3 uInkColor;
    uniform float uVignette;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uGrain;
    uniform vec3 uTintColor;
    uniform float uTintStrength;

    varying vec2 vUv;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float valueNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float amp = 0.5;
      for (int i = 0; i < 4; i++) {
        v += amp * valueNoise(p);
        p = p * 2.04 + vec2(17.1, 31.7);
        amp *= 0.5;
      }
      return v;
    }

    vec3 sampleScene(vec2 uv, float chromaAmt, vec2 dirFromCenter) {
      if (chromaAmt <= 0.0001) {
        return texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
      }
      vec2 offset = dirFromCenter * chromaAmt;
      float r = texture2D(tDiffuse, clamp(uv + offset, 0.001, 0.999)).r;
      float g = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).g;
      float b = texture2D(tDiffuse, clamp(uv - offset, 0.001, 0.999)).b;
      return vec3(r, g, b);
    }

    void main() {
      float aspect = uResolution.x / max(1.0, uResolution.y);
      vec2 uv = vUv;
      vec2 toFocus = uv - uFocusUv;
      vec2 toFocusAspect = vec2(toFocus.x * aspect, toFocus.y);
      float distFocus = length(toFocusAspect);

      // 1. Refractive Shockwave Air-Lens Distortion (expands from impact square!)
      float waveGlow = 0.0;
      if (uShockwave > 0.005 && uShockwave < 0.995) {
        float ringRadius = uShockwave * 0.95;
        float ringWidth = 0.075 + uShockwave * 0.04;
        float diff = distFocus - ringRadius;
        float band = exp(-(diff * diff) / (ringWidth * ringWidth));
        float fade = (1.0 - uShockwave) * (1.0 - uShockwave);
        vec2 radialDir = distFocus > 0.001 ? normalize(toFocus) : vec2(0.0);
        uv -= radialDir * band * fade * 0.028;
        waveGlow = band * fade * 0.32;
      }

      vec2 centered = uv - 0.5;
      float edgeDist = length(vec2(centered.x * aspect, centered.y));
      float chromaAmt = uChromatic * (0.002 + edgeDist * 0.012);

      // 2. Optical Tilt-Shift / Radial Depth-of-Field Bokeh (sharp at hero square, creamy edges)
      float bandDist = abs(uv.y - uFocusUv.y) * 0.92 + distFocus * 0.36;
      float blurFactor = smoothstep(0.24, 0.68, bandDist) * uDofStrength;
      vec3 col = vec3(0.0);

      if (blurFactor > 0.015) {
        vec2 texel = (1.0 / max(vec2(1.0), uResolution)) * (1.0 + blurFactor * 5.2);
        // 8-tap Golden-Angle Bokeh ring + center
        col += sampleScene(uv, chromaAmt, centered) * 0.20;
        col += sampleScene(uv + vec2( 0.866,  0.500) * texel * 1.1, chromaAmt, centered) * 0.10;
        col += sampleScene(uv + vec2(-0.866,  0.500) * texel * 1.1, chromaAmt, centered) * 0.10;
        col += sampleScene(uv + vec2( 0.000, -1.000) * texel * 1.1, chromaAmt, centered) * 0.10;
        col += sampleScene(uv + vec2( 0.500, -0.866) * texel * 1.8, chromaAmt, centered) * 0.10;
        col += sampleScene(uv + vec2(-0.500, -0.866) * texel * 1.8, chromaAmt, centered) * 0.10;
        col += sampleScene(uv + vec2( 1.000,  0.000) * texel * 1.8, chromaAmt, centered) * 0.10;
        col += sampleScene(uv + vec2(-1.000,  0.000) * texel * 1.8, chromaAmt, centered) * 0.10;
        col += sampleScene(uv + vec2( 0.000,  1.000) * texel * 1.8, chromaAmt, centered) * 0.10;
      } else {
        col = sampleScene(uv, chromaAmt, centered);
      }

      // 3. Radial Zoom / Whip Motion Blur on beat drops, cuts, and fly-bys
      if (uMotionBlur > 0.015) {
        vec3 mbAccum = col * 0.28;
        vec2 mbDir = toFocus * (uMotionBlur * 0.065);
        for (int s = 1; s <= 5; s++) {
          float k = float(s) / 5.0;
          mbAccum += texture2D(tDiffuse, clamp(uv - mbDir * k, 0.001, 0.999)).rgb * 0.144;
        }
        col = mbAccum;
      }

      // Subtle refractive energy shimmer along shockwave crest
      col += uTintColor * waveGlow;

      // 4. Organic fBm Ink-Wash / Energy Wipe Transition on 2D -> 3D Beat Drop!
      if (uInkWash > 0.005 && uInkWash < 0.995) {
        float noiseVal = fbm(vec2(uv.x * aspect, uv.y) * 5.2 + vec2(0.0, uTime * 0.35));
        float waveFront = uInkWash * 1.45;
        float distNoise = distFocus + (noiseVal - 0.5) * 0.42;
        float ribbon = exp(-pow((distNoise - waveFront) / 0.16, 2.0));
        float envelope = sin(uInkWash * 3.14159265);
        float washAmt = clamp(ribbon * envelope * 1.25 + envelope * envelope * 0.25, 0.0, 0.92);
        col = mix(col, uInkColor, washAmt);
      }

      // 5. Filmic Grading (Saturation + S-Curve Contrast + Mood Tint)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      col = mix(col, col * (vec3(0.88) + uTintColor * 0.35), uTintStrength);

      // 6. Smooth Cinematic Vignette
      float vig = smoothstep(0.32, 1.05, edgeDist);
      col *= (1.0 - vig * uVignette);

      // 7. Subtle Animated Film Grain (prevents color banding in dark gradients & adds cinema grit)
      float grain = (hash21(gl_FragCoord.xy + fract(uTime * 19.7) * 100.0) - 0.5) * uGrain;
      col += grain;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * Custom additive 3D Saber / Plasma Energy Beam shader material (triggers UnrealBloomPass).
 */
export function createSaberBeamMaterial(coreHex: number, glowHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uGlowColor: { value: new THREE.Color(glowHex) },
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
      uniform float uOpacity;
      uniform vec3 uCoreColor;
      uniform vec3 uGlowColor;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float core = pow(facing, 2.4);
        float pulse = 0.84 + 0.16 * sin(vUv.y * 26.0 - uTime * 28.0) * cos(vUv.y * 11.0 + uTime * 14.0);
        float endFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        vec3 color = mix(uGlowColor, uCoreColor * 1.85, core) * pulse;
        float alpha = (0.35 + core * 0.65) * endFade * uOpacity;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}
