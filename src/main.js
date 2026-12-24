import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const HAS_ARMS = true; // set to false for the armless version

// ---------- scene, camera, renderer ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(2.4, 1.9, 2.9);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.style.margin = '0';
document.body.style.overflow = 'hidden';
document.body.appendChild(renderer.domElement);

// soft studio reflections give the plastic its sheen
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 1.5;
controls.maxDistance = 8;
controls.target.set(0, 0.65, 0);

// ---------- lights ----------
const mainLight = new THREE.DirectionalLight(0xffffff, 2);
mainLight.position.set(3, 6, 4);
mainLight.castShadow = true;
mainLight.shadow.mapSize.set(2048, 2048);
Object.assign(mainLight.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
mainLight.shadow.bias = -0.0002;
mainLight.shadow.normalBias = 0.01;
scene.add(mainLight);

const plastic = new THREE.MeshPhysicalMaterial({
  color: 0xf1f0ea, roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.35
});

const chair = new THREE.Group();
scene.add(chair);

// ---------- moulding helper ----------
// Sweeps a rounded-rectangle section along a smooth curve.
// w = width, h = thickness, thick = direction the thickness faces.
function mould(points, w, h, thick = [0, 0, 1]) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const N = 64, M = 24;
  const hint = new THREE.Vector3(...thick);
  const pos = [], idx = [], rings = [];
  const round = a => Math.sign(a) * Math.pow(Math.abs(a), 0.5);

  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const c = curve.getPointAt(t);
    const T = curve.getTangentAt(t);
    const n = hint.clone().addScaledVector(T, -hint.dot(T)).normalize();
    const s = new THREE.Vector3().crossVectors(n, T);
    const width = typeof w === 'function' ? w(c) : w;
    const depth = typeof h === 'function' ? h(c) : h;
    const ring = [];
    for (let j = 0; j < M; j++) {
      const a = (j / M) * Math.PI * 2;
      const p = c.clone()
        .addScaledVector(s, round(Math.cos(a)) * width / 2)
        .addScaledVector(n, round(Math.sin(a)) * depth / 2);
      ring.push(p);
      pos.push(p.x, p.y, p.z);
    }
    rings.push({ c, ring });
  }

  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      const a = i * M + j, b = i * M + (j + 1) % M;
      idx.push(a, b, a + M, b, b + M, a + M);
    }
  }

  // close both ends

  [[rings[0], true], [rings[N], false]].forEach(([{ c, ring }, isStart]) => {
    const base = pos.length / 3;
    [c, ...ring].forEach(p => pos.push(p.x, p.y, p.z));
    for (let j = 0; j < M; j++) {
      const a = base + 1 + j, b = base + 1 + (j + 1) % M;
      idx.push(base, isStart ? b : a, isStart ? a : b);
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, plastic);
  mesh.castShadow = mesh.receiveShadow = true;
  chair.add(mesh);
}

// ---------- seat ----------
const halfWidth = z => 0.37 + (z + 0.36) / 0.78 * 0.06;
const seatY = (x, z) => 0.47 - 0.022 * Math.max(0, 1 - (x / 0.4) ** 2);

// side rails
[-1, 1].forEach(s => {
  mould([-0.36, -0.1, 0.2, 0.42].map(z => [s * (halfWidth(z) - 0.015), 0.47, z]),
    0.075, 0.055, [0, 1, 0]);
});

// back band, front band and front lip
function band(z, y, depth, thickness, dish = true) {
  const hw = halfWidth(z);
  mould([-1, -0.5, 0, 0.5, 1].map(u => [u * hw, dish ? seatY(u * hw, z) : y, z]),
    depth, thickness, [0, 1, 0]);
}
band(-0.31, 0.47, 0.12, 0.04);
band(0.35, 0.47, 0.13, 0.04);
band(0.42, 0.445, 0.05, 0.075, false);

// seat slats
for (let i = -4; i <= 4; i++) {
  mould([-0.28, -0.1, 0.1, 0.31].map(z => {
    const x = (i / 4) * (halfWidth(z) - 0.07);
    return [x, seatY(x, z), z];
  }), 0.064, 0.028, [0, 1, 0]);
}

// ---------- curved backrest ----------
const backZ = (x, y) => -0.35 - (y - 0.47) * 0.2 + 0.55 * x * x;
const onBack = (x, y) => [x, y, backZ(x, y)];

// rear leg and back post in one piece
[-1, 1].forEach(s => {
  mould(
    [[s * 0.45, 0.02, -0.50], [s * 0.405, 0.25, -0.42], [s * 0.36, 0.47, -0.33],
     onBack(s * 0.355, 0.7), onBack(s * 0.355, 0.95), onBack(s * 0.345, 1.16)],
    p => p.y > 0.55 ? 0.09 : 0.08,
    p => p.y > 0.55 ? 0.045 : 0.065);
});

// top rail
mould([[-0.347, 1.11], [-0.315, 1.22], [-0.18, 1.265], [0, 1.28],
       [0.18, 1.265], [0.315, 1.22], [0.347, 1.11]].map(p => onBack(...p)),
  0.11, 0.042);

// lower back rail
mould([-0.355, -0.18, 0, 0.18, 0.355].map(x => onBack(x, 0.64)), 0.075, 0.038);

// fanned back slats
for (let i = -2; i <= 2; i++) {
  mould([0, 0.25, 0.5, 0.75, 1].map(t =>
    onBack(i * (0.095 + 0.03 * t), 0.65 + t * (0.585 - 0.012 * i * i))),
    0.062, 0.026);
}

// ---------- front legs and armrests ----------
[-1, 1].forEach(s => {
  if (HAS_ARMS) {
    const k = p => THREE.MathUtils.smoothstep(p.y, 0.55, 0.73);
    mould(
      [onBack(s * 0.365, 0.79), [s * 0.45, 0.755, -0.2], [s * 0.48, 0.74, 0.1],
       [s * 0.48, 0.725, 0.3], [s * 0.475, 0.65, 0.40], [s * 0.465, 0.45, 0.405],
       [s * 0.51, 0.02, 0.50]],
      p => THREE.MathUtils.lerp(0.085, 0.04, k(p)),
      p => THREE.MathUtils.lerp(0.065, 0.115, k(p)),
      [1, 0, 0]);
  } else {
    mould([[s * 0.41, 0.46, 0.39], [s * 0.44, 0.25, 0.43], [s * 0.48, 0.02, 0.49]],
      0.085, 0.065);
  }
});

// ---------- floor ----------
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.MeshStandardMaterial({ color: 0xbdbdbd, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// ---------- piles and stacking ----------
const colours = [0xf1f0ea, 0xc62828, 0x1565c0, 0x2e7d32, 0xf9a825, 0x222222];
const piles = [{ x: 0, z: 0, chairs: [chair] }];
const added = [];

function makeChair(colour) {
  const copy = chair.clone();
  const material = plastic.clone();
  material.color.set(colour);
  copy.traverse(part => { if (part.isMesh) part.material = material; });
  scene.add(copy);
  return copy;
}

function addChair() {
  if (added.length >= 7 || drag) return;
  if (piles.length === 0) return;
  const c = makeChair(colours[1 + added.length % 4]);
  const pile = piles[0];
  c.position.set(pile.x, pile.chairs.length * 0.11 + 1, pile.z);
  pile.chairs.push(c);
  added.push(c);
}

function removeChair() {
  if (drag) return;
  const c = added.pop();
  if (!c) return;
  scene.remove(c);
  const i = piles.findIndex(p => p.chairs.includes(c));
  piles[i].chairs.splice(piles[i].chairs.indexOf(c), 1);
  if (piles[i].chairs.length === 0) piles.splice(i, 1);
}

// ---------- dragging and colours ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let drag = null;

function aim(e) {
  const box = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - box.left) / box.width) * 2 - 1,
              -((e.clientY - box.top) / box.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
}

renderer.domElement.addEventListener('pointerdown', e => {
  if (drag || e.button !== 0) return;
  aim(e);
  const hit = raycaster.intersectObjects(piles.flatMap(p => p.chairs), true)[0];
  if (!hit) return;

  let target = hit.object;
  while (target.parent !== scene) target = target.parent;

  controls.enabled = false;
  renderer.domElement.setPointerCapture(e.pointerId);
  drag = {
    id: e.pointerId, chair: target, material: hit.object.material,
    startX: e.clientX, startY: e.clientY, pile: null, offset: new THREE.Vector3()
  };
}, { capture: true });

renderer.domElement.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.pile && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) return;

  aim(e);
  const point = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
  if (!point) return;

  if (!drag.pile) {
    const from = piles.find(p => p.chairs.includes(drag.chair));
    const chairs = from.chairs.splice(from.chairs.indexOf(drag.chair));
    if (from.chairs.length === 0) piles.splice(piles.indexOf(from), 1);
    drag.pile = { x: from.x, z: from.z, chairs };
    drag.offset.set(from.x - point.x, 0, from.z - point.z);
    piles.push(drag.pile);
  }

  drag.pile.x = THREE.MathUtils.clamp(point.x + drag.offset.x, -3, 3);
  drag.pile.z = THREE.MathUtils.clamp(point.z + drag.offset.z, -3, 3);
});

function release(e) {
  if (!drag || e.pointerId !== drag.id) return;

  if (drag.pile) {
    const near = piles.find(p => p !== drag.pile &&
      Math.hypot(p.x - drag.pile.x, p.z - drag.pile.z) < 0.35);
    if (near) {
      near.chairs.push(...drag.pile.chairs);
      piles.splice(piles.indexOf(drag.pile), 1);
    }
  } else if (e.type === 'pointerup') {
    const now = colours.indexOf(drag.material.color.getHex());
    drag.material.color.set(colours[(now + 1) % colours.length]);
  }

  drag = null;
  controls.enabled = true;
}
renderer.domElement.addEventListener('pointerup', release);
renderer.domElement.addEventListener('pointercancel', release);

// ---------- buttons ----------
const bar = document.createElement('div');
bar.style.cssText = 'position:fixed;bottom:20px;left:20px;display:flex;gap:10px;';
document.body.appendChild(bar);
[['Stack chair', addChair], ['Remove chair', removeChair]].forEach(([label, action]) => {
  const button = document.createElement('button');
  button.textContent = label;
  button.style.cssText = 'padding:10px 14px;';
  button.addEventListener('click', action);
  bar.appendChild(button);
});

// ---------- loop and resize ----------
const goal = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  piles.forEach(pile => {
    const lift = drag && drag.pile === pile ? 0.08 : 0;
    pile.chairs.forEach((c, level) => {
      goal.set(pile.x, level * 0.11 + lift, pile.z + level * 0.012);
      c.position.lerp(goal, 0.25);
    });
  });
  controls.update();
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- press R to record, R again to stop and save ----------
let recorder = null;
window.addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'r' || e.repeat) return;
  if (recorder) {
    recorder.stop();
    recorder = null;
    return;
  }
  const type = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.640028')
    ? 'video/mp4;codecs=avc1.640028' : 'video/webm';
  const chunks = [];
  recorder = new MediaRecorder(renderer.domElement.captureStream(30),
    { mimeType: type, videoBitsPerSecond: 12000000 });
  recorder.ondataavailable = event => chunks.push(event.data);
  recorder.onstop = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(chunks, { type }));
    link.download = type.startsWith('video/mp4') ? 'chair.mp4' : 'chair.webm';
    link.click();
  };
  recorder.start();
});


// ---------- press P to save a poster picture ----------
window.addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'p' || e.repeat || recorder) return;

  // switch to poster size for one frame
  renderer.setPixelRatio(1);
  renderer.setSize(3508, 4961, false);
  camera.aspect = 3508 / 4961;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);

  renderer.domElement.toBlob(blob => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'chair-poster.png';
    link.click();
  }, 'image/png');

  // go back to normal
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});