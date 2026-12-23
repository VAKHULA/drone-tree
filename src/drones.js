/* The drones: one THREE.Points object whose lights are animated entirely on the GPU. */
import * as THREE from 'three';

const LINE_SIZE = 2.04;   // glow size of a drone on the roots, trunk or branches, metres
const CROWN_SIZE = 5;     // glow size of a crown drone, metres

const vertexShader = /* glsl */`
  attribute vec3 color;
  attribute vec2 timing;    // light on, light off, as fractions of the show
  attribute vec3 glow;      // brightness, twinkles per second, twinkle phase
  uniform float uTime;
  uniform float uShowLength;
  uniform float uSparkle;   // 0..1, strength of the twinkles
  uniform int uLineCount;   // drones before this index hang on the lines, the rest in the crown
  uniform float uLineSize;
  uniform float uCrownSize;
  uniform float uScale;     // pixels per metre at a distance of one metre
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vCrown;

  const float FADE_IN = 0.18;
  const float FADE_OUT = 0.6;
  const float FOG_FAR = 9000.0;
  const float MIN_PX = 1.7;
  const float MAX_PX = 48.0;
  const float PI = 3.141592653589793;

  void hide() {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec3(0.0);
    vAlpha = 0.0;
    vCrown = 0.0;
  }

  void main() {
    float since = uTime - timing.x * uShowLength;
    float after = uTime - timing.y * uShowLength;
    if (since < 0.0 || after >= FADE_OUT) { hide(); return; }

    // fade in with a short flash, fade out at the end; line drones flash harder
    bool crown = gl_VertexID >= uLineCount;
    float alpha = glow.x * min(1.0, since / FADE_IN) * (1.0 + (crown ? 1.0 : 1.6) * exp(-since / 0.3));
    if (after > 0.0) alpha *= 1.0 - after / FADE_OUT;

    vec3 col = color;
    float phase = fract(uTime * glow.y + glow.z);
    if (crown && uSparkle > 0.0 && phase < 0.04) {
      float flash = sin(phase / 0.04 * PI) * uSparkle;
      alpha *= 1.0 + 1.6 * flash;
      col += (1.0 - col) * 0.7 * flash;
    }

    vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(-viewPos.z, 1.0);
    alpha *= exp(-pow(dist / FOG_FAR, 2.0));
    if (alpha < 0.004) { hide(); return; }
    float px = (crown ? uCrownSize : uLineSize) * uScale / dist;
    alpha *= clamp(px / MIN_PX, 0.4, 1.0);   // points clamped up to the minimum size get dimmer instead
    gl_PointSize = clamp(px, MIN_PX, MAX_PX) * uPixelRatio;
    gl_Position = projectionMatrix * viewPos;
    vColor = col;
    vAlpha = alpha;
    vCrown = crown ? 1.0 : 0.0;
  }`;

const fragmentShader = /* glsl */`
  varying vec3 vColor;
  varying float vAlpha;
  varying float vCrown;
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(c, c);
    if (r2 > 1.0) discard;
    vec3 col;
    if (vCrown > 0.5) {
      // crown drone: a small near-white core inside a soft coloured glow
      float core = exp(-r2 * 30.0);
      col = vColor * 0.12 * exp(-r2 * 7.0) + mix(vColor, vec3(1.0), 0.3) * core;
    } else {
      // line drone: a crisp white bead
      float r = sqrt(r2);
      col = vColor * ((1.0 - smoothstep(0.08, 0.55, r)) + 0.12 * exp(-r2 * 4.0));
    }
    gl_FragColor = vec4(col * vAlpha, 1.0);
  }`;

/* Unpacks tree.bin; the format is described in scripts/build-tree.mjs. */
function parseTree(buffer) {
  const HEADER_LENGTH = 5;
  const [count, lineCount, treeComplete, showLength, positionScale] = new Float32Array(buffer, 0, HEADER_LENGTH);
  const geometry = new THREE.BufferGeometry();
  let offset = HEADER_LENGTH * Float32Array.BYTES_PER_ELEMENT;
  for (const [name, itemSize] of [['position', 3], ['color', 3], ['timing', 2], ['glow', 3]]) {
    const values = new Int16Array(buffer, offset, count * itemSize);
    geometry.setAttribute(name, new THREE.BufferAttribute(values, itemSize, true));
    offset += values.byteLength;
  }
  return { geometry, lineCount, treeComplete, showLength, positionScale };
}

export async function loadDrones(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const { geometry, lineCount, treeComplete, showLength, positionScale } = parseTree(await response.arrayBuffer());

  const uniforms = {
    uTime: { value: 0 },
    uShowLength: { value: showLength },
    uSparkle: { value: 0 },
    uLineCount: { value: lineCount },
    uLineSize: { value: LINE_SIZE },
    uCrownSize: { value: CROWN_SIZE },
    uScale: { value: 1 },
    uPixelRatio: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.scale.setScalar(positionScale);

  return {
    points,
    treeComplete,
    showLength,
    setTime(time) {
      uniforms.uTime.value = time;
      uniforms.uSparkle.value = THREE.MathUtils.smoothstep(time, treeComplete - 1, treeComplete + 2);   // twinkles once the tree stands
    },
    /* Drone sizes are in metres, so the shader has to know how many pixels a metre takes. */
    setViewport(height, fov, pixelRatio) {
      uniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
      uniforms.uPixelRatio.value = pixelRatio;
    },
  };
}
