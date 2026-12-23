import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadDrones } from './drones.js';

const { clamp, radToDeg } = THREE.MathUtils;

const BACKGROUND = '#010204';
const BLOOM = { strength: 0.45, radius: 0.85, threshold: 0.15 };
const MAX_PIXEL_RATIO = 1.75;
const MIN_FOV = 22, MAX_FOV = 80;
const LENS_FIT = 0.3;   // tangent of the half-width that must stay in frame on narrow screens

function showFallback(message) {
  const note = document.getElementById('fallback');
  note.textContent = message;
  note.hidden = false;
}

function createRenderer() {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  document.getElementById('scene').appendChild(renderer.domElement);
  return renderer;
}

/* A long lens from far away and a little above, so the dome keeps its shape. */
function createCamera(canvas) {
  const camera = new THREE.PerspectiveCamera(30, 1, 2, 15000);
  camera.position.set(0, 428, 1116);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 150, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 60;
  controls.maxDistance = 2600;
  return { camera, controls };
}

function createComposer(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(), BLOOM.strength, BLOOM.radius, BLOOM.threshold));
  composer.addPass(new OutputPass());
  return composer;
}

/* The show loops on its own. For stills: ?t=seconds and ?still. */
function readPlayback({ treeComplete, showLength }) {
  const params = new URLSearchParams(window.location.search);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const startTime = params.has('t') ? parseFloat(params.get('t')) || 0 : reducedMotion ? treeComplete + 3 : 0;
  return {
    startTime: clamp(startTime, 0, showLength),
    playing: !reducedMotion && !params.has('still'),
  };
}

function startShow(renderer, drones) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  scene.add(drones.points);
  const { camera, controls } = createCamera(renderer.domElement);
  const composer = createComposer(renderer, scene, camera);
  let needsRender = true;

  function resize() {
    const width = window.innerWidth, height = window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    camera.aspect = width / height;
    camera.fov = clamp(radToDeg(2 * Math.atan(LENS_FIT / camera.aspect)), MIN_FOV, MAX_FOV);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    drones.setViewport(height, camera.fov, pixelRatio);
    needsRender = true;
  }
  window.addEventListener('resize', resize);
  resize();

  const { startTime, playing } = readPlayback(drones);
  const clock = new THREE.Clock();
  let time = startTime;
  drones.setTime(time);

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    const cameraMoved = controls.update();
    if (playing) {
      time = (time + dt) % drones.showLength;
      drones.setTime(time);
    }
    /* A frozen show only needs a new frame when the view changes. */
    if (playing || cameraMoved || needsRender) composer.render();
    needsRender = false;
  });
}

async function main() {
  let renderer;
  try {
    renderer = createRenderer();
  } catch (error) {
    showFallback('This browser can’t run WebGL, so the scene won’t show. Open the page in Chrome, Safari or Firefox.');
    throw error;
  }
  let drones;
  try {
    drones = await loadDrones('tree.bin');
  } catch (error) {
    showFallback('Could not load the tree. Check your connection and reload the page.');
    throw error;
  }
  startShow(renderer, drones);
}

main();
