// きみと、寄り道。 — 部屋で暮らす柴犬「むぎ」とのんびり過ごす 3D ペット試作
// なでる / 自律移動 / カメラ / お世話 / 着せ替え / おさんぽ（写真）を1つのループで動かす。
// 状態(state)は描画オブジェクトから分離し、描画は state を読むだけにする。
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { buildRoom, buildWalk } from './world.js';
import { particleTex } from './textures.js';

// ---------- 状態（シミュレーション側） ----------
const state = {
  pleasure: 0,     // 0..1 気持ちよさ。ゆっくりなでるほど上がり、放っておくと下がる
  eyelid: 0,       // 0 開 .. 1 閉（pleasureに遅れて追従）
  earBack: 0,      // 耳が後ろへ寝る量
  headYaw: 0,      // 手の方へ向ける量（rad）
  headTilt: 0,     // 頭の傾き（rad）
  bodyShiftX: 0,   // 重心の横移動
  bodySink: 0,     // 胸の沈み込み
  bodyRoll: 0,     // 手の方へ体を預ける傾き（rad）
  tailWag: 0,
  stroking: false,
  lastZone: null,
  hand: { x: 0, y: 0 },
  handDir: 0,
  // お世話・おさんぽ
  hunger: 0.72,
  mood: 0.62,
  bond: 0.12,
  mode: 'room',
  dress: { neck: 'collar', head: 'none' },
};

const SWEET_MAX_PX_PER_S = 700;
const ZONE_GAIN = { head: 1.0, neck: 1.0, body: 0.5, rump: 0.15 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const dampAngle = (cur, target, rate, dt) => {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + d * (1 - Math.exp(-rate * dt));
};
const $ = (id) => document.getElementById(id);

// ---------- 描画セットアップ ----------
const canvas = $('c');
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (window.__yorimichiFail) window.__yorimichiFail('グラフィックの接続が切れました。タップで再読み込み');
});
const MOBILE_LITE = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE_LITE ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping || THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = MOBILE_LITE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdce9ef);
const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 140);

const hemi = new THREE.HemisphereLight(0xfff6e8, 0x9b826a, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d6, 2.25);
sun.castShadow = true;
sun.shadow.mapSize.set(MOBILE_LITE ? 512 : 1024, MOBILE_LITE ? 512 : 1024);
sun.shadow.camera.left = -7.5; sun.shadow.camera.right = 7.5;
sun.shadow.camera.top = 7.5; sun.shadow.camera.bottom = -7.5;
sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 22;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
scene.add(sun);
scene.add(sun.target);
const fill = new THREE.DirectionalLight(0xd6e6ff, 0.42);
fill.position.set(-4, 3, 3.5);
scene.add(fill);
const windowGlow = new THREE.PointLight(0xfff2d8, 5.5, 7, 2);
windowGlow.position.set(2.3, 2.1, -2.65);
scene.add(windowGlow);

const room = buildRoom();
scene.add(room.group);
const walk = buildWalk();
scene.add(walk.group);

// ---------- モデル読み込み ----------
const loader = new GLTFLoader();
let gltfMugi;
const gltfKinako = { scene: new THREE.Group() }; // 猫は今日の版では非表示のため読み込まない
const loadingHint = $('hint');
function setLoadingHint(text) { if (loadingHint) loadingHint.textContent = text; }
try {
  setLoadingHint('むぎを よびだし中…');
  gltfMugi = await new Promise((resolve, reject) => {
    loader.load('./assets/mugi.glb?v=20261219d', resolve, (ev) => {
      if (ev && ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        setLoadingHint(`むぎを よびだし中… ${pct}%`);
      }
    }, reject);
  });
} catch (err) {
  setLoadingHint('むぎを よびだせませんでした。通信をたしかめて、タップで再よみこみ。');
  if (loadingHint) {
    loadingHint.style.background = 'rgba(160, 45, 45, 0.92)';
    loadingHint.style.pointerEvents = 'auto';
    loadingHint.onclick = () => location.reload();
  }
  if (window.__yorimichiFail) window.__yorimichiFail((err && err.message) || 'モデルよみこみエラー');
  throw err;
}

// --- むぎ（柴犬） ---
const dog = new THREE.Group();
scene.add(dog);
const model = gltfMugi.scene;
let noseFix = null;
model.traverse((o) => {
  if (!o.isMesh) return;
  o.castShadow = true; o.receiveShadow = true;
  if (o.material) {
    o.material.roughness = 1.0;
    o.material.metalness = 0;
    if (o.material.normalScale) o.material.normalScale.set(0.85, 0.85);
    if (o.material.color) o.material.color.setRGB(1.22, 1.16, 1.08);
    o.material.needsUpdate = true;
  }
});
// 造形バグ修正: head_nose の POSITION が X 方向に約11倍伸びて顔を横切る棒になっていた
model.traverse((o) => {
  if (!o.isMesh || !/head_nose/i.test(o.name)) return;
  const g = o.geometry;
  g.computeBoundingBox();
  const bb = g.boundingBox;
  if (!bb) return;
  const w = bb.max.x - bb.min.x;
  if (w > 0.2) {
    const cx = (bb.max.x + bb.min.x) / 2;
    const k = 0.045 / w;
    g.translate(-cx, 0, 0); g.scale(k, 1, 1); g.translate(cx, 0, 0);
    g.computeBoundingBox(); g.computeBoundingSphere();
    noseFix = { before: w, after: k * w };
  }
});
model.rotation.y = 0; // Tripo GLBは+Z（カメラ側）向き
scene.updateMatrixWorld(true);
const rawBox = new THREE.Box3().setFromObject(model);
const rawSize = rawBox.getSize(new THREE.Vector3());
const rawCenter = rawBox.getCenter(new THREE.Vector3());
const fitScale = 1.12 / Math.max(0.001, rawSize.y);
model.scale.setScalar(fitScale);
model.position.set(-rawCenter.x * fitScale, -rawBox.min.y * fitScale, -rawCenter.z * fitScale);
dog.add(model);
scene.updateMatrixWorld(true);
const dogBounds = new THREE.Box3().setFromObject(model);
const dogBoundsSize = dogBounds.getSize(new THREE.Vector3());
const dogBoundsCenter = dogBounds.getCenter(new THREE.Vector3());

const bones = {};
const boneList = ['head', 'ear_L', 'ear_R', 'eyelid_L', 'eyelid_R', 'tail', 'spine', 'neck', 'leg_BL', 'leg_BR', 'leg_FL', 'leg_FR'];
model.traverse((o) => {
  if (o.isBone && boneList.includes(o.name)) bones[o.name] = o;
});
const headPivot = bones.head || dog;
const ears = [];
if (bones.ear_L) ears.push({ pivot: bones.ear_L, side: -1 });
if (bones.ear_R) ears.push({ pivot: bones.ear_R, side: 1 });
const eyelids = [];
if (bones.eyelid_L) eyelids.push({ bone: bones.eyelid_L });
if (bones.eyelid_R) eyelids.push({ bone: bones.eyelid_R });
const legs = [
  { bone: bones.leg_FL, phase: 0, front: true },
  { bone: bones.leg_BR, phase: 0, front: false },
  { bone: bones.leg_FR, phase: Math.PI, front: true },
  { bone: bones.leg_BL, phase: Math.PI, front: false },
].filter((l) => l.bone);

// アクセサリ（最初は赤い首輪＋鈴だけ表示）
const dressMeshes = { collar: [], bell: [], bandana: [], ribbon: [], hat: [], clover: [] };
const hitMeshes = [];
model.traverse((o) => {
  if (!o.isMesh) return;
  const n = (o.name || '').toLowerCase();
  if (n.includes('neck_acc_collar')) dressMeshes.collar.push(o);
  else if (n.includes('neck_acc_bell')) dressMeshes.bell.push(o);
  else if (n.includes('neck_acc_bandana')) dressMeshes.bandana.push(o);
  else if (n.includes('neck_acc_ribbon')) dressMeshes.ribbon.push(o);
  else if (n.includes('head_acc_hat')) dressMeshes.hat.push(o);
  else if (n.includes('head_acc_clover')) dressMeshes.clover.push(o);
  let zone = 'body';
  if (n.includes('head') || n.includes('snout') || n.includes('nose') || n.includes('cheek') || n.includes('eye') || n.includes('iris') || n.includes('eyelid') || n.includes('brow') || n.includes('ear') || n.includes('muzzle')) zone = 'head';
  else if (n.includes('neck')) zone = 'neck';
  else if (n.includes('rump') || n.includes('tail')) zone = 'rump';
  o.userData.zone = zone;
  hitMeshes.push(o);
});
const surfaceMeshes = hitMeshes.filter((m) => !/neck_acc_|head_acc_|eyelid|iris|eye|nose|teeth|tongue/i.test(m.name || ''));
function applyDress() {
  const isNeckCollar = state.dress.neck === 'collar';
  for (const k of Object.keys(dressMeshes)) {
    let vis = false;
    if (k === 'collar' || k === 'bell') vis = isNeckCollar;
    else if (k === 'bandana' || k === 'ribbon') vis = state.dress.neck === k;
    else vis = state.dress.head === k;
    for (const m of dressMeshes[k]) m.visible = vis;
  }
}
applyDress();
function isShown(o) {
  let p = o;
  while (p) { if (!p.visible) return false; p = p.parent; }
  return true;
}
// なでる場所は、メッシュ名に頼らず犬のローカル座標の高さ・前後で判定する。
// Tripoなど単一メッシュのモデルでも頭・首・体・おしりを分けられる。
function zoneForWorldPoint(worldPoint) {
  const local = dog.worldToLocal(worldPoint.clone());
  const h = Math.max(0.001, dogBounds.max.y - dogBounds.min.y);
  const d = Math.max(0.001, dogBounds.max.z - dogBounds.min.z);
  const yN = (local.y - dogBounds.min.y) / h;
  const zN = (local.z - dogBounds.min.z) / d;
  if (yN > 0.50 && zN > 0.66) return 'head';
  if (yN > 0.34 && zN > 0.62) return 'neck';
  if (zN < 0.30 && yN < 0.86) return 'rump';
  return 'body';
}

// --- きなこ（窓辺の猫） ---
const catModel = gltfKinako.scene;
const catMats = new Set();
catModel.traverse((o) => {
  if (!o.isMesh) return;
  o.castShadow = true; o.receiveShadow = true;
  if (o.material) catMats.add(o.material);
});
catModel.rotation.y = Math.PI; // GLBの猫は-Z向き → +Z へ
catModel.scale.setScalar(0.84);
const cat = new THREE.Group();
cat.add(catModel);
room.catAnchor.add(cat);
const catBaseY = catModel.position.y;
cat.visible = false; // 窓辺の猫は試作モデルの造形が荒いため、今日の版では隠す

// ---------- パーティクル（ハート・音符・きらめき・肉球） ----------
const particleTextures = {
  heart: particleTex('heart'), note: particleTex('note'), sparkle: particleTex('sparkle'), paw: particleTex('paw'),
};
const particles = [];
for (let i = 0; i < 44; i++) {
  const mat = new THREE.SpriteMaterial({ map: particleTextures.heart, transparent: true, depthWrite: false, opacity: 0 });
  const sp = new THREE.Sprite(mat);
  sp.visible = false; sp.renderOrder = 5;
  scene.add(sp);
  particles.push({ sp, life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 0.2, age: 0, sway: 0, swaySpeed: 0 });
}
let particleCursor = 0;
function spawnParticle(kind, x, y, z, opts = {}) {
  const p = particles[particleCursor];
  particleCursor = (particleCursor + 1) % particles.length;
  p.sp.material.map = particleTextures[kind] || particleTextures.heart;
  p.sp.material.needsUpdate = true;
  p.sp.position.set(x, y, z);
  p.sp.visible = true;
  p.size = opts.size || 0.2;
  p.max = opts.life || 1.2;
  p.life = p.max; p.age = 0;
  p.vx = opts.vx ?? (Math.random() - 0.5) * 0.35;
  p.vy = opts.vy ?? 0.55 + Math.random() * 0.3;
  p.vz = opts.vz ?? (Math.random() - 0.5) * 0.25;
  p.sway = opts.sway ?? 0.08;
  p.swaySpeed = opts.swaySpeed ?? 5 + Math.random() * 3;
  p.sp.scale.setScalar(p.size * 0.5);
  p.sp.material.opacity = 1;
}
function burst(kind, x, y, z, n, opts = {}) {
  for (let i = 0; i < n; i++) {
    spawnParticle(kind, x + (Math.random() - 0.5) * (opts.spread ?? 0.25), y + (Math.random() - 0.5) * (opts.spread ?? 0.18), z + (Math.random() - 0.5) * (opts.spread ?? 0.2), opts);
  }
}
function updateParticles(dt) {
  for (const p of particles) {
    if (!p.sp.visible) continue;
    p.age += dt;
    const k = p.age / p.max;
    if (k >= 1) { p.sp.visible = false; p.sp.material.opacity = 0; continue; }
    p.sp.position.x += (p.vx + Math.sin(p.age * p.swaySpeed) * p.sway) * dt;
    p.sp.position.y += p.vy * dt;
    p.sp.position.z += p.vz * dt;
    p.vy *= Math.exp(-0.9 * dt);
    const s = p.size * (0.6 + 0.7 * Math.sin(Math.min(k * 2.2, 1) * Math.PI * 0.5));
    p.sp.scale.setScalar(s);
    p.sp.material.opacity = Math.min(1, (1 - k) * 2.2) * Math.min(1, k * 8 + 0.2);
  }
}

// ---------- シャワー（泡でこする → 流す → ブルブルッ） ----------
const shower = {
  phase: 'off', foam: 0, zone: { head: 0, neck: 0, body: 0 },
  t: 0, rinseT: 0, shakeT: 0, scrubAcc: 0,
  dirt: [], dirtMats: {}, shakeInit: false,
};
const SHOWER_NEED_PX = { head: 230, neck: 190, body: 300 };

function makeBubbleTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(54, 48, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.98)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.86)');
  grad.addColorStop(0.86, 'rgba(214,240,250,0.6)');
  grad.addColorStop(1, 'rgba(214,240,250,0)');
  g.fillStyle = grad; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.98)'; g.beginPath(); g.ellipse(44, 40, 13, 8, -0.6, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeDropletTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(214,244,255,0.92)');
  grad.addColorStop(1, 'rgba(190,232,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const bubbleTex = makeBubbleTex();
const dropletTex = makeDropletTex();

// 泡は1つのPoints（1ドローコール）で描く。スマホでのドローコール削減のため。
const BUBBLE_N = 220;
const bubblePool = [];
let bubbleCursor = 0;
const bubblePositions = new Float32Array(BUBBLE_N * 3);
const bubbleSizes = new Float32Array(BUBBLE_N);
const bubbleAlphas = new Float32Array(BUBBLE_N);
for (let i = 0; i < BUBBLE_N; i++) {
  bubblePositions[i * 3 + 1] = -10;
  bubblePool.push({ active: false, age: 0, size: 0.06 });
}
const bubbleGeo = new THREE.BufferGeometry();
bubbleGeo.setAttribute('position', new THREE.BufferAttribute(bubblePositions, 3));
bubbleGeo.setAttribute('aSize', new THREE.BufferAttribute(bubbleSizes, 1));
bubbleGeo.setAttribute('aAlpha', new THREE.BufferAttribute(bubbleAlphas, 1));
const bubbleMat = new THREE.ShaderMaterial({
  uniforms: { uMap: { value: bubbleTex }, uScale: { value: 1000 } },
  vertexShader: `
    attribute float aSize;
    attribute float aAlpha;
    varying float vAlpha;
    uniform float uScale;
    void main() {
      vAlpha = aAlpha;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min(420.0, aSize * uScale / max(0.5, -mv.z));
    }`,
  fragmentShader: `
    uniform sampler2D uMap;
    varying float vAlpha;
    void main() {
      vec4 c = texture2D(uMap, gl_PointCoord);
      float a = c.a * vAlpha;
      if (a < 0.01) discard;
      gl_FragColor = vec4(c.rgb, a);
    }`,
  transparent: true, depthWrite: false, depthTest: true,
});
const bubblePoints = new THREE.Points(bubbleGeo, bubbleMat);
bubblePoints.frustumCulled = false; bubblePoints.renderOrder = 6; scene.add(bubblePoints);
let bubblePosDirty = false;
function spawnBubble(point, size = 0.07) {
  const i = bubbleCursor;
  bubbleCursor = (bubbleCursor + 1) % BUBBLE_N;
  const b = bubblePool[i];
  b.active = true; b.age = 0; b.size = size;
  bubblePositions[i * 3] = point.x + (Math.random() - 0.5) * 0.08;
  bubblePositions[i * 3 + 1] = point.y + (Math.random() - 0.5) * 0.08 + 0.014;
  bubblePositions[i * 3 + 2] = point.z + (Math.random() - 0.5) * 0.08;
  bubbleSizes[i] = 0.001; bubbleAlphas[i] = 0;
  bubblePosDirty = true;
}
function hideAllBubbles() {
  for (let i = 0; i < BUBBLE_N; i++) { bubblePool[i].active = false; bubbleAlphas[i] = 0; bubbleSizes[i] = 0.001; }
  bubbleGeo.attributes.aAlpha.needsUpdate = true;
  bubbleGeo.attributes.aSize.needsUpdate = true;
}
function updateBubbles(dt) {
  if (bubbleGeo) bubbleMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5));
  let any = false;
  for (let i = 0; i < BUBBLE_N; i++) {
    const b = bubblePool[i];
    if (!b.active) continue;
    any = true;
    b.age += dt;
    const grow = Math.min(1, b.age / 0.14);
    let op = 0.95 * grow;
    let sc = b.size * (0.55 + 0.45 * grow);
    if (shower.phase === 'rinse') {
      const k = clamp(shower.rinseT / 2.1, 0, 1);
      op *= (1 - k);
      sc *= 1 + 0.5 * k;
      if (k >= 1 || op <= 0.01) { b.active = false; bubbleAlphas[i] = 0; bubbleSizes[i] = 0.001; continue; }
    } else if (shower.phase !== 'scrub' && shower.phase !== 'ready') {
      b.active = false; bubbleAlphas[i] = 0; bubbleSizes[i] = 0.001; continue;
    }
    bubbleAlphas[i] = op; bubbleSizes[i] = sc;
  }
  if (any || bubblePosDirty) {
    if (bubblePosDirty) { bubbleGeo.attributes.position.needsUpdate = true; bubblePosDirty = false; }
    bubbleGeo.attributes.aAlpha.needsUpdate = true;
    bubbleGeo.attributes.aSize.needsUpdate = true;
  }
}

// 汚れ（シャワー開始時に犬の表面へ付ける）
const dirtGeo = new THREE.SphereGeometry(1, 8, 6);
function clearDirtSpots() {
  for (const d of shower.dirt) { if (d.mesh.parent) d.mesh.parent.remove(d.mesh); }
  shower.dirt.length = 0;
  for (const k of Object.keys(shower.dirtMats)) { shower.dirtMats[k].dispose?.(); delete shower.dirtMats[k]; }
}
function updateDirtVisual() {
  const levels = { head: 1 - shower.zone.head, neck: 1 - shower.zone.neck, body: 1 - shower.zone.body, rump: 1 - shower.zone.body };
  for (const zone of Object.keys(shower.dirtMats)) {
    const lv = clamp(levels[zone] ?? 0, 0, 1);
    shower.dirtMats[zone].opacity = 0.94 * lv;
  }
  for (const d of shower.dirt) d.mesh.visible = (shower.dirtMats[d.zone]?.opacity ?? 0) > 0.02;
}
const _dogQuatTmp = new THREE.Quaternion();
function sampleDogSurface(wantZone) {
  const meshes = surfaceMeshes;
  if (!meshes.length) return null;
  scene.updateMatrixWorld(true);
  const dogWorld = new THREE.Vector3(); dog.getWorldPosition(dogWorld);
  const viewDir = camera.position.clone().sub(dogWorld).normalize();
  let best = null, bestDot = -Infinity;
  for (let attempt = 0; attempt < 70; attempt++) {
    const mesh = meshes[Math.floor(Math.random() * meshes.length)];
    const g = mesh.geometry;
    const pos = g?.attributes?.position;
    if (!pos) continue;
    const idx = g.index;
    const nTri = Math.floor((idx ? idx.count : pos.count) / 3);
    if (nTri < 1) continue;
    const tri = Math.floor(Math.random() * nTri) * 3;
    const ia = idx ? idx.getX(tri) : tri;
    const ib = idx ? idx.getX(tri + 1) : tri + 1;
    const ic = idx ? idx.getX(tri + 2) : tri + 2;
    const a = new THREE.Vector3().fromBufferAttribute(pos, ia);
    const b = new THREE.Vector3().fromBufferAttribute(pos, ib);
    const c = new THREE.Vector3().fromBufferAttribute(pos, ic);
    let u = Math.random(), v = Math.random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const p = a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-12) continue;
    n.normalize().transformDirection(mesh.matrixWorld);
    mesh.localToWorld(p);
    const zone = zoneForWorldPoint(p);
    if (wantZone && zone !== wantZone) continue;
    const dot = n.dot(viewDir);
    if (dot > 0.45) return { p, n, zone };
    if (dot > bestDot) { bestDot = dot; best = { p, n, zone }; }
  }
  return best;
}
function createDirtSpots() {
  clearDirtSpots();
  const counts = { head: 4, neck: 2, body: 8, rump: 3 };
  const baseColors = { head: 0x8a5c35, neck: 0x94653b, body: 0x8f6038, rump: 0x8a5a34 };
  scene.updateMatrixWorld(true);
  dog.getWorldQuaternion(_dogQuatTmp).invert();
  for (const zone of Object.keys(counts)) {
    shower.dirtMats[zone] = new THREE.MeshStandardMaterial({ color: baseColors[zone], roughness: 0.98, transparent: true, opacity: 0.94, depthWrite: false });
    for (let i = 0; i < counts[zone]; i++) {
      const hit = sampleDogSurface(zone);
      if (!hit) continue;
      const pL = dog.worldToLocal(hit.p.clone());
      const nL = hit.n.clone().applyQuaternion(_dogQuatTmp).normalize();
      const r = 0.032 + Math.random() * 0.04;
      const mesh = new THREE.Mesh(dirtGeo, shower.dirtMats[zone]);
      mesh.position.copy(pL).addScaledVector(nL, 0.008);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nL);
      mesh.scale.set(r * (0.85 + Math.random() * 0.35), r, 0.014);
      mesh.renderOrder = 4;
      dog.add(mesh);
      shower.dirt.push({ mesh, zone });
    }
  }
  updateDirtVisual();
}

// シャワーヘッド・水しぶき
const showerGroup = new THREE.Group();
showerGroup.visible = false;
scene.add(showerGroup);
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdfe7ea, metalness: 0.8, roughness: 0.28 });
const showerPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.95, 14), chromeMat);
showerPipe.position.set(0, 2.22, 0); showerPipe.castShadow = true; showerGroup.add(showerPipe);
const showerHeadMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.17, 0.075, 24), chromeMat);
showerHeadMesh.position.set(0, 1.74, 0); showerHeadMesh.castShadow = true; showerGroup.add(showerHeadMesh);
const showerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.025, 20), new THREE.MeshStandardMaterial({ color: 0x8fb9c6, metalness: 0.4, roughness: 0.35 }));
showerCap.position.set(0, 1.695, 0); showerGroup.add(showerCap);
const sprayMat = new THREE.MeshBasicMaterial({ color: 0xd8f2ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
const sprayCone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.9, 30, 1, true), sprayMat);
sprayCone.position.y = 1.69 - 0.95;
sprayCone.renderOrder = 2;
showerGroup.add(sprayCone);

const WATER_N = 190;
const waterPositions = new Float32Array(WATER_N * 3);
const waterData = Array.from({ length: WATER_N }, () => ({ active: false, vx: 0, vy: 0, vz: 0 }));
const waterGeo = new THREE.BufferGeometry();
waterGeo.setAttribute('position', new THREE.BufferAttribute(waterPositions, 3));
const waterMat = new THREE.PointsMaterial({ map: dropletTex, color: 0xd6f2ff, size: 0.065, transparent: true, opacity: 0.92, depthWrite: false, sizeAttenuation: true, alphaTest: 0.02 });
const waterPoints = new THREE.Points(waterGeo, waterMat);
waterPoints.frustumCulled = false; waterPoints.visible = false; waterPoints.renderOrder = 3;
scene.add(waterPoints);
function waterSetPos(i, x, y, z) { waterPositions[i * 3] = x; waterPositions[i * 3 + 1] = y; waterPositions[i * 3 + 2] = z; }
function waterHideAll() {
  for (let i = 0; i < WATER_N; i++) { waterData[i].active = false; waterSetPos(i, 0, -10, 0); }
  waterGeo.attributes.position.needsUpdate = true;
}
function initRinseDrops() {
  for (let i = 0; i < WATER_N; i++) {
    const d = waterData[i]; d.active = true;
    const y = 0.25 + Math.random() * 1.42;
    const k = clamp((1.69 - y) / 1.44, 0, 1);
    const r = 0.04 + Math.random() * 0.5 * k;
    const a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    d.vx = x / 0.43; d.vz = z / 0.43; d.vy = -3.7 - Math.random() * 0.8;
    waterSetPos(i, dogPos.x + x, y, dogPos.z - 0.06 + z);
  }
  waterGeo.attributes.position.needsUpdate = true;
}
function initShakeDrops() {
  for (let i = 0; i < WATER_N; i++) {
    const d = waterData[i]; d.active = true;
    const a = Math.random() * Math.PI * 2, e = 0.15 + Math.random() * 0.9;
    const sp = 1.2 + Math.random() * 2.2;
    d.vx = Math.cos(a) * Math.cos(e) * sp;
    d.vz = Math.sin(a) * Math.cos(e) * sp;
    d.vy = Math.sin(e) * sp + 0.8;
    const rx = Math.cos(a) * 0.28, rz = Math.sin(a) * 0.28;
    waterSetPos(i, dogPos.x + rx, 0.62 + (Math.random() - 0.3) * 0.42, dogPos.z + rz);
  }
  waterGeo.attributes.position.needsUpdate = true;
}
function updateWaterDrops(dt) {
  const baseX = dogPos.x, baseZ = dogPos.z - 0.06;
  for (let i = 0; i < WATER_N; i++) {
    const d = waterData[i];
    if (!d.active) continue;
    let x = waterPositions[i * 3] + d.vx * dt;
    let y = waterPositions[i * 3 + 1] + d.vy * dt;
    let z = waterPositions[i * 3 + 2] + d.vz * dt;
    if (shower.phase === 'rinse') {
      d.vy -= 3.2 * dt;
      if (y < 0.03) {
        const r = 0.03 + Math.random() * 0.09;
        const a = Math.random() * Math.PI * 2;
        const fallTime = 0.43 + Math.random() * 0.07;
        const targetR = 0.04 + Math.random() * 0.5;
        x = baseX + Math.cos(a) * r; y = 1.69; z = baseZ + Math.sin(a) * r;
        d.vx = (Math.cos(a) * Math.max(0, targetR - r)) / fallTime;
        d.vz = (Math.sin(a) * Math.max(0, targetR - r)) / fallTime;
        d.vy = -(1.69 - 0.02) / fallTime;
      }
      waterSetPos(i, x, y, z);
    } else if (shower.phase === 'shake') {
      d.vy -= 4.5 * dt;
      if (y < 0.02) { d.active = false; waterSetPos(i, 0, -10, 0); continue; }
      waterSetPos(i, x, y, z);
    }
  }
  waterGeo.attributes.position.needsUpdate = true;
}

const SHOWER_ART = {
  'btn-rinse': 'btn-rinse',
  'btn-shower-photo': 'btn-photo-take',
  'btn-shower-share': 'btn-x-share',
  'btn-shower-done': 'btn-done',
};
function setShowerBar(title, sub, buttons, fillPct) {
  $('shower-title').textContent = title;
  $('shower-sub').textContent = sub;
  if (typeof fillPct === 'number') $('shower-fill').style.width = `${Math.round(fillPct * 100)}%`;
  const wrap = $('shower-buttons');
  wrap.classList.toggle('two-col', buttons.length >= 4);
  wrap.innerHTML = buttons.map((b) => {
    const art = SHOWER_ART[b.id];
    if (art) return `<button class="art-act" id="${b.id}" type="button" aria-label="${b.label}" ${b.disabled ? 'disabled' : ''}><img src="./assets/ui/${art}.png" alt="" draggable="false"></button>`;
    return `<button class="pill ${b.cls || ''}" type="button" id="${b.id}" ${b.disabled ? 'disabled' : ''}>${b.label}</button>`;
  }).join('');
}
function updateShowerProgress() {
  if (shower.phase !== 'scrub' && shower.phase !== 'ready') return;
  $('shower-fill').style.width = `${Math.round(shower.foam * 100)}%`;
  $('shower-sub').textContent = shower.phase === 'ready' ? 'ぜんぶ あわだらけ！ シャワーで ながそう' : `むぎを ゆっくり なでて あわだてよう（${Math.round(shower.foam * 100)}%）`;
  const b = $('btn-rinse'); if (b) b.disabled = shower.phase !== 'ready';
}
function updateShowerUI() {
  if (shower.phase === 'scrub' || shower.phase === 'ready') {
    setShowerBar('むぎを あらおう', shower.phase === 'ready' ? 'ぜんぶ あわだらけ！ シャワーで ながそう' : 'むぎを ゆっくり なでて あわだてよう（0%）', [
      { id: 'btn-rinse', label: 'シャワーで流す', cls: 'primary', disabled: shower.phase !== 'ready' },
      { id: 'btn-shower-cancel', label: 'やめる' },
    ], shower.foam);
  } else if (shower.phase === 'rinse') {
    setShowerBar('シャワーで あらいながし中…', 'あわと よごれを ながしているよ', [
      { id: 'btn-rinse', label: '流しています…', disabled: true },
    ], 1);
  } else if (shower.phase === 'shake') {
    setShowerBar('ブルブルッ！', 'みずを はねとばしているよ', [], 1);
  } else if (shower.phase === 'done') {
    setShowerBar('きれいになったね！', 'ふわふわの むぎに なったよ', [
      { id: 'btn-shower-photo', label: '写真を撮る', cls: 'primary' },
      { id: 'btn-shower-share', label: 'Xで共有' },
      { id: 'btn-shower-again', label: 'もういちど' },
      { id: 'btn-shower-done', label: 'おわる' },
    ], 1);
  }
}
function scrubAt(zone, distPx, point) {
  if (shower.phase !== 'scrub' && shower.phase !== 'ready') return;
  const key = zone === 'rump' ? 'body' : zone;
  if (!(key in shower.zone)) return;
  const need = SHOWER_NEED_PX[key] || 260;
  shower.zone[key] = clamp(shower.zone[key] + distPx / need, 0, 1);
  shower.scrubAcc += distPx;
  while (shower.scrubAcc >= 20) {
    shower.scrubAcc -= 20;
    spawnBubble(point, 0.055 + Math.random() * 0.06);
    if (Math.random() < 0.55) spawnBubble(point, 0.045 + Math.random() * 0.045);
  }
  shower.foam = (shower.zone.head + shower.zone.neck + shower.zone.body) / 3;
  updateDirtVisual();
  if (shower.foam >= 0.999) {
    shower.foam = 1;
    if (shower.phase !== 'ready') {
      shower.phase = 'ready';
      updateShowerUI();
      if (!portraitNow()) toast('ぜんぶ あわだらけ！ シャワーで ながそう');
    }
  }
  updateShowerProgress();
}
function startShower() {
  if (state.mode !== 'room') return false;
  if (shower.phase !== 'off') return false;
  closePanel();
  endStrokeUI();
  state.stroking = false; state.lastZone = null;
  careAnim = null; auto.eat = 0; auto.groom = 0; auto.kick = 0; auto.shake = 0;
  auto.wantMove = false; auto.moveBlend = 0;
  aiState = 'idle'; aiTarget = { x: dogPos.x, z: dogPos.z }; aiTimer = 99999;
  const dx = camera.position.x - dogPos.x, dz = camera.position.z - dogPos.z;
  heading = Math.atan2(dx, dz);
  shower.phase = 'scrub'; shower.foam = 0; shower.t = 0; shower.rinseT = 0; shower.shakeT = 0; shower.scrubAcc = 0; shower.shakeInit = false;
  shower.zone = { head: 0, neck: 0, body: 0 };
  hideAllBubbles();
  waterHideAll(); waterPoints.visible = false;
  showerGroup.visible = false; sprayMat.opacity = 0;
  createDirtSpots();
  document.body.classList.add('showering');
  $('shower-bar').hidden = false;
  $('hint').textContent = 'むぎを なでて あわだてよう（ドラッグ）';
  updateShowerUI();
  resetCamera();
  cam.wantDist = roomDefaults().dist + 0.4;
  if (!portraitNow()) toast('むぎ、どろんこ！ あわで あらってあげよう');
  return true;
}
function startRinse() {
  if (shower.phase !== 'ready' && shower.phase !== 'scrub') return false;
  if (shower.foam < 1) return false;
  shower.phase = 'rinse'; shower.rinseT = 0; shower.shakeT = 0;
  showerGroup.position.set(dogPos.x, 0, dogPos.z - 0.06);
  showerGroup.visible = true;
  sprayMat.opacity = 0;
  waterPoints.visible = true;
  initRinseDrops();
  updateShowerUI();
  $('hint').textContent = 'シャワーで あらいながそう';
  return true;
}
function finishShower() {
  shower.phase = 'done';
  clearDirtSpots();
  hideAllBubbles();
  showerGroup.visible = false; sprayMat.opacity = 0;
  waterPoints.visible = false; waterHideAll();
  state.mood = clamp(state.mood + 0.26, 0, 1);
  state.bond = clamp(state.bond + 0.12, 0, 1);
  state.pleasure = clamp(state.pleasure + 0.15, 0, 1);
  auto.kick = 0.5;
  burst('heart', dogPos.x, 1.0, dogPos.z, 4, { size: 0.2, life: 1.2, vy: 0.6 });
  burst('sparkle', dogPos.x, 0.8, dogPos.z, 8, { size: 0.16, life: 1.0, vy: 0.35, spread: 0.7 });
  if (!portraitNow()) toast('ふわふわ きれいになったね！', 2600);
  $('hint').textContent = 'ふわふわ きれいになったね！';
  updateShowerUI();
  syncHud(true);
}
function endShower() {
  if (shower.phase === 'off') return false;
  shower.phase = 'off'; shower.foam = 0; shower.rinseT = 0; shower.shakeT = 0; shower.scrubAcc = 0;
  shower.zone = { head: 0, neck: 0, body: 0 };
  auto.shake = 0;
  clearDirtSpots();
  hideAllBubbles();
  showerGroup.visible = false; sprayMat.opacity = 0;
  waterPoints.visible = false; waterHideAll();
  document.body.classList.remove('showering');
  $('shower-bar').hidden = true;
  $('hint').textContent = 'ワンちゃんを ゆっくり なでてみて（ドラッグで 見わたせるよ）';
  aiTimer = 1.2; aiState = 'idle';
  resetCamera();
  return true;
}
function updateShower(dt, t) {
  if (shower.phase === 'off') return;
  updateBubbles(dt);
  if (shower.phase === 'rinse') {
    shower.rinseT += dt;
    const fade = 1 - clamp(shower.rinseT / 2.1, 0, 1);
    sprayMat.opacity = 0.17 * clamp(shower.rinseT * 2.2, 0, 1) * clamp(fade * 1.4, 0, 1);
    for (const k of Object.keys(shower.dirtMats)) shower.dirtMats[k].opacity = 0.94 * fade;
    for (const d of shower.dirt) d.mesh.visible = fade > 0.02;
    updateWaterDrops(dt);
    if (shower.rinseT >= 2.7) {
      shower.phase = 'shake'; shower.shakeT = 0; shower.shakeInit = false;
      sprayMat.opacity = 0; showerGroup.visible = false;
      clearDirtSpots(); hideAllBubbles();
      waterPoints.visible = true; waterHideAll();
      auto.shake = 1;
      if (!portraitNow()) toast('ブルブルッ！', 1400);
      updateShowerUI();
    }
  } else if (shower.phase === 'shake') {
    shower.shakeT += dt;
    if (!shower.shakeInit) { shower.shakeInit = true; initShakeDrops(); }
    updateWaterDrops(dt);
    auto.shake = 0.85;
    if (shower.shakeT >= 1.15) {
      shower.phase = 'done';
      auto.shake = 0;
      waterPoints.visible = false; waterHideAll();
      finishShower();
    }
  }
  if (showerGroup.visible) showerGroup.position.set(dogPos.x, 0, dogPos.z - 0.06);
}

// ---------- カメラ（オービット） ----------
const cam = {
  yaw: 0.24, pitch: 0.32, dist: 4.6,
  target: new THREE.Vector3(0.5, 0.72, 0.1),
  wantYaw: 0.24, wantPitch: 0.32, wantDist: 4.6,
  wantTarget: new THREE.Vector3(0.5, 0.72, 0.1),
};
let defaultDist = 4.6;
let userZoomed = false;
function portraitNow() { return innerWidth < innerHeight; }
function roomDefaults() {
  if (portraitNow()) return { yaw: 0.17, pitch: 0.27, dist: 5.0, target: new THREE.Vector3(0.3, 0.62, 0.25) };
  return { yaw: 0.24, pitch: 0.3, dist: 4.7, target: new THREE.Vector3(0.55, 0.72, 0.1) };
}
function walkDefaults() {
  if (portraitNow()) return { yaw: 0.16, pitch: 0.3, dist: 5.4 };
  return { yaw: 0.2, pitch: 0.28, dist: 4.2 };
}
function resetCamera(instant = false) {
  const d = state.mode === 'room' ? roomDefaults() : walkDefaults();
  cam.wantYaw = d.yaw; cam.wantPitch = d.pitch; cam.wantDist = d.dist;
  if (d.target) cam.wantTarget.copy(d.target);
  userZoomed = false;
  if (instant) { cam.yaw = cam.wantYaw; cam.pitch = cam.wantPitch; cam.dist = cam.wantDist; cam.target.copy(cam.wantTarget); }
  $('btn-reset-camera').classList.remove('nudge');
}
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
function updateCamera(dt, snap = false) {
  const r = snap ? 1 : 1 - Math.exp(-12 * dt);
  cam.yaw += (cam.wantYaw - cam.yaw) * r;
  cam.pitch += (cam.wantPitch - cam.pitch) * r;
  cam.dist += (cam.wantDist - cam.dist) * r;
  const wrap = $('panel-wrap');
  const sheetOpen = !wrap.hidden && wrap.classList.contains('open');
  // 縦画面でボトムシートを開いた時は少し広い画角にして、犬の全身をシートの上に残す
  const wantFov = portraitNow() && state.mode === 'room' && sheetOpen ? 56 : (portraitNow() ? 47 : 38);
  if (Math.abs(camera.fov - wantFov) > 0.02) {
    camera.fov += (wantFov - camera.fov) * (snap ? 1 : 1 - Math.exp(-10 * dt));
    camera.updateProjectionMatrix();
  }
  // 散歩中はわんちゃんを追いかける
  if (state.mode === 'walk') {
    const wd = walkDefaults();
    cam.wantDist = userZoomed ? cam.wantDist : wd.dist;
    cam.wantTarget.set(dogPos.x * 0.7, 0.52, dogPos.z + 1.15);
  } else {
    // 部屋では、むぎが歩き回っても画面から消えないように少し追いかける。
    const d = roomDefaults();
    const showering = shower.phase !== 'off';
    if (showering) {
      cam.wantTarget.set(dogPos.x, portraitNow() ? 0.52 : 0.6, dogPos.z + 0.02);
    } else if (portraitNow()) {
      cam.wantTarget.set(dogPos.x, 0.62 - (sheetOpen ? 0.4 : 0), dogPos.z + 0.08);
    } else {
      cam.wantTarget.set(
        d.target.x + (dogPos.x - 0.3) * 0.55,
        d.target.y,
        d.target.z + (dogPos.z - 0.25) * 0.5,
      );
    }
  }
  cam.target.lerp(cam.wantTarget, snap ? 1 : 1 - Math.exp(-6 * dt));
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  _camPos.set(
    cam.target.x + Math.sin(cam.yaw) * cp * cam.dist,
    cam.target.y + sp * cam.dist,
    cam.target.z + Math.cos(cam.yaw) * cp * cam.dist,
  );
  if (state.mode === 'room') {
    _camPos.x = clamp(_camPos.x, -4.5, 4.5);
    _camPos.y = clamp(_camPos.y, 0.3, 3.25);
    _camPos.z = clamp(_camPos.z, -3.0, 3.9);
  } else {
    _camPos.y = Math.max(_camPos.y, 0.22);
  }
  camera.position.copy(_camPos);
  _camTarget.copy(cam.target);
  camera.lookAt(_camTarget);
  camera.updateMatrixWorld();
}

// ---------- 犬の自律・お世話 ----------
const dogPos = new THREE.Vector3(0.2, 0, 0.35);
let heading = 0.12;
const ROOM_BOUNDS = { x0: -2.0, x1: 2.35, z0: -1.15, z1: 2.15 };
const auto = { moveBlend: 0, phase: 0, wantMove: false, lookYaw: 0, earTwitch: 0, eat: 0, groom: 0, kick: 0, shake: 0 };
let aiState = 'idle';
let aiTimer = 1.1;
let aiTarget = { x: 0.5, z: 0.4 };
let aiWanderT = 0;
let careAnim = null;
let bowl = null, bowlRemoveT = 0;
let groomFxT = 0;
let savedRoom = null;
let walkPhase = 'walk';
let activeSpot = null;
let walkCool = 0;
const walkState = { markers: [], donePanelShown: false };
const album = [];

function pickRoomTarget() {
  // ラグの上を歩き回る。ときどきボールや窓辺のほうへ寄る
  const r = Math.random();
  let tx, tz;
  if (r < 0.25) { tx = 2.0 + Math.random() * 0.3; tz = -0.9 + Math.random() * 0.7; }
  else { tx = ROOM_BOUNDS.x0 + Math.random() * (ROOM_BOUNDS.x1 - ROOM_BOUNDS.x0); tz = ROOM_BOUNDS.z0 + Math.random() * (ROOM_BOUNDS.z1 - ROOM_BOUNDS.z0); }
  aiTarget = { x: tx, z: tz };
  aiState = 'walk';
}
function makeBowl() {
  const g = new THREE.Group();
  const bowlMat = new THREE.MeshStandardMaterial({ color: 0xe8866f, roughness: 0.5 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.11, 0.085, 20, 1, true), bowlMat);
  base.position.y = 0.0425; base.castShadow = true; base.receiveShadow = true; g.add(base);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), new THREE.MeshStandardMaterial({ color: 0xd5705a, roughness: 0.6, side: THREE.DoubleSide }));
  bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.005; g.add(bottom);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.016, 8, 24), new THREE.MeshStandardMaterial({ color: 0xf5a48e, roughness: 0.45 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.086; g.add(rim);
  const food = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 10), new THREE.MeshStandardMaterial({ color: 0x9a6b45, roughness: 0.95 }));
  food.scale.set(1, 0.42, 1); food.position.y = 0.06; g.add(food);
  g.userData.food = food;
  return g;
}
function feed() {
  if (state.mode !== 'room') return false;
  if (careAnim) return false;
  if (state.hunger > 0.94) { toast('おなか いっぱいみたい'); return false; }
  closePanel();
  if (bowl) { scene.remove(bowl); bowl = null; }
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const bx = clamp(dogPos.x + fx * 0.64, ROOM_BOUNDS.x0, ROOM_BOUNDS.x1);
  const bz = clamp(dogPos.z + fz * 0.64, ROOM_BOUNDS.z0, ROOM_BOUNDS.z1);
  bowl = makeBowl();
  bowl.position.set(bx, 0.012, bz);
  bowl.scale.setScalar(0.01);
  scene.add(bowl);
  bowlRemoveT = 0;
  // 犬がボウルの方へ向く
  heading = Math.atan2(bx - dogPos.x, bz - dogPos.z);
  careAnim = { type: 'eat', t: 0, dur: 2.7, bx, bz };
  aiState = 'idle'; aiTarget = { x: dogPos.x, z: dogPos.z };
  auto.wantMove = false;
  return true;
}
function groom() {
  if (state.mode !== 'room') return false;
  if (careAnim) return false;
  closePanel();
  careAnim = { type: 'groom', t: 0, dur: 2.6 };
  aiState = 'idle';
  auto.wantMove = false;
  heading = camera.position.clone().sub(dogPos).setY(0).normalize();
  heading = Math.atan2(heading.x, heading.z) * 0.5 + heading * 0.5;
  heading = Math.atan2(camera.position.x - dogPos.x, camera.position.z - dogPos.z) * 0.45;
  groomFxT = 0;
  return true;
}
function finishCare() {
  const a = careAnim;
  careAnim = null;
  if (!a) return;
  if (a.type === 'eat') {
    state.hunger = clamp(state.hunger + 0.48, 0, 1);
    state.mood = clamp(state.mood + 0.14, 0, 1);
    state.bond = clamp(state.bond + 0.06, 0, 1);
    auto.kick = 0.6;
    toast('ごはん、おいしかったみたい');
    if (bowl) { bowlRemoveT = 4.5; if (bowl.userData.food) bowl.userData.food.scale.y = 0.02; }
    burst('heart', dogPos.x, 0.95, dogPos.z, 3, { size: 0.2, vy: 0.65 });
    aiTimer = 1.4; aiState = 'idle';
  } else if (a.type === 'groom') {
    state.mood = clamp(state.mood + 0.24, 0, 1);
    state.bond = clamp(state.bond + 0.08, 0, 1);
    state.pleasure = Math.max(state.pleasure, 0.55);
    auto.kick = 0.5;
    toast('ふわふわに なったよ');
    aiTimer = 1.2; aiState = 'idle';
  }
}

function updateRoom(dt, t) {
  // おなかは少しずつ減る
  state.hunger = clamp(state.hunger - 0.0042 * dt * (auto.wantMove ? 1.4 : 1), 0, 1);
  if (bowl && bowlRemoveT > 0) {
    bowlRemoveT -= dt;
    if (bowlRemoveT <= 0) { scene.remove(bowl); bowl = null; }
  }
  // ごはんの出現アニメ
  if (bowl) {
    bowl.scale.setScalar(Math.min(1, bowl.scale.x + dt * 5.5));
  }
  // お世話アニメ
  if (careAnim) {
    careAnim.t += dt;
    auto.wantMove = false;
    if (careAnim.type === 'eat') {
      // ボウルに向ける
      const wantH = Math.atan2(careAnim.bx - dogPos.x, careAnim.bz - dogPos.z);
      heading = dampAngle(heading, wantH, 10, dt);
      // ボウルのそばまで詰める
      const dx = careAnim.bx - dogPos.x, dz = careAnim.bz - dogPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.5) { dogPos.x += (dx / dist) * dt * 1.6; dogPos.z += (dz / dist) * dt * 1.6; }
      const prog = clamp(careAnim.t / careAnim.dur, 0, 1);
      auto.eat = damp(auto.eat, prog > 0.12 && prog < 0.9 ? 1 : 0, 8, dt);
      if (bowl && bowl.userData.food) bowl.userData.food.scale.y = 0.42 * (1 - prog * 0.92) + 0.01;
      if (careAnim.t >= careAnim.dur) finishCare();
    } else if (careAnim.type === 'groom') {
      auto.groom = damp(auto.groom, 0.6, 3, dt);
      groomFxT -= dt;
      if (groomFxT <= 0) {
        groomFxT = 0.11;
        spawnParticle('sparkle', dogPos.x + (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.55, dogPos.z + (Math.random() - 0.5) * 0.7,
          { size: 0.14 + Math.random() * 0.08, life: 0.85, vy: 0.25, sway: 0.05 });
      }
      if (careAnim.t >= careAnim.dur) { auto.groom = 0; finishCare(); }
    }
  } else {
    auto.eat = damp(auto.eat, 0, 5, dt);
    auto.groom = damp(auto.groom, 0, 4, dt);
  }
  // 自律移動
  const canMove = !careAnim && !state.stroking && shower.phase === 'off';
  auto.wantMove = false;
  aiWanderT += dt;
  if (canMove) {
    if (aiState === 'idle') {
      aiTimer -= dt;
      if (aiTimer <= 0) pickRoomTarget();
    } else {
      const dx = aiTarget.x - dogPos.x, dz = aiTarget.z - dogPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.14) {
        aiState = 'idle';
        aiTimer = 1.6 + Math.random() * 3.2;
      } else {
        const speed = 0.62;
        const wantH = Math.atan2(dx, dz);
        heading = dampAngle(heading, wantH, 5.5, dt);
        dogPos.x += Math.sin(heading) * speed * dt;
        dogPos.z += Math.cos(heading) * speed * dt;
        dogPos.x = clamp(dogPos.x, ROOM_BOUNDS.x0 - 0.3, ROOM_BOUNDS.x1 + 0.3);
        dogPos.z = clamp(dogPos.z, ROOM_BOUNDS.z0 - 0.3, ROOM_BOUNDS.z1 + 0.3);
        auto.wantMove = true;
      }
    }
  } else if (state.stroking) {
    aiTimer = Math.max(aiTimer, 1.5);
  }
  auto.moveBlend = damp(auto.moveBlend, auto.wantMove ? 1 : 0, 6, dt);
  if (auto.wantMove) auto.phase += dt * 9.2;
  // 止まっているときは、きょろきょろ見回す
  let lookTarget = 0;
  if (auto.wantMove) lookTarget = Math.sin(t * 1.3) * 0.1 + Math.sin(auto.phase) * 0.05;
  else if (aiState === 'idle') lookTarget = Math.sin(aiWanderT * 0.9) * 0.34 + Math.sin(aiWanderT * 0.41 + 1.3) * 0.22;
  if (careAnim || shower.phase !== 'off') lookTarget = 0;
  auto.lookYaw = damp(auto.lookYaw, clamp(lookTarget, -0.55, 0.55), state.stroking ? 5 : 2.4, dt);
  // 耳のぴくっと
  const tw = Math.sin(t * 1.9) * 0.5 + 0.5;
  auto.earTwitch = Math.pow(tw, 26) * 0.18;
  auto.kick = damp(auto.kick, 0, 3.2, dt);
}

// ---------- おさんぽ ----------
function enterWalk() {
  if (state.mode === 'walk') return;
  closePanel();
  savedRoom = { x: dogPos.x, z: dogPos.z, heading };
  state.mode = 'walk';
  room.group.visible = false;
  walk.group.visible = true;
  scene.background = new THREE.Color(0xcfe8f5);
  sun.target.position.set(0, 0, 4);
  windowGlow.visible = false;
  // 散歩コースは毎回最初から（撮った写真はアルバムに残る）
  for (const s of walk.spots) { s.done = false; s.holder.visible = true; }
  dogPos.set(0, 0, 0.4);
  heading = 0;
  auto.moveBlend = 0; auto.phase = 0; auto.lookYaw = 0;
  careAnim = null; auto.eat = 0; auto.groom = 0;
  state.stroking = false; state.pleasure = 0;
  endStrokeUI();
  walkPhase = 'walk'; activeSpot = null; walkCool = 0; walkState.donePanelShown = false;
  $('walk-bar').hidden = false;
  $('photo-bar').hidden = true;
  $('btn-walk').hidden = true;
  $('btn-walk-home').hidden = false;
  $('btn-reset-camera').hidden = false;
  $('pet-card').classList.add('walking');
  document.body.classList.add('walking');
  $('hint').textContent = '見つけた景色を 写真に とってみよう';
  resetCamera();
  toast('おさんぽに でかけよう');
}
function exitWalk() {
  if (state.mode !== 'walk') return;
  closePanel();
  state.mode = 'room';
  room.group.visible = true;
  walk.group.visible = false;
  scene.background = new THREE.Color(0xdce9ef);
  windowGlow.visible = true;
  if (savedRoom) { dogPos.set(savedRoom.x, 0, savedRoom.z); heading = savedRoom.heading; }
  auto.moveBlend = 0; auto.wantMove = false; aiState = 'idle'; aiTimer = 1.2;
  walkPhase = 'walk'; activeSpot = null;
  $('walk-bar').hidden = true;
  $('photo-bar').hidden = true;
  $('btn-walk-home').hidden = true;
  $('pet-card').classList.remove('walking');
  document.body.classList.remove('walking');
  $('hint').textContent = 'ワンちゃんを ゆっくり なでてみて（ドラッグで 見わたせるよ）';
  resetCamera();
  toast('ただいま。おかえり');
}
function showPhotoBar(spot) {
  $('photo-bar').hidden = false;
  $('photo-title').textContent = spot.name;
  $('photo-sub').textContent = spot.hint;
}
function skipSpot() {
  if (!activeSpot) return;
  activeSpot.done = true;
  activeSpot = null;
  $('photo-bar').hidden = true;
  const remaining = walk.spots.filter((s) => !s.done).length;
  if (remaining === 0) {
    walkPhase = 'done';
    toast('おさんぽ おしまい。おうちへ もどろう');
  } else {
    walkPhase = 'walk';
    walkCool = 0.35;
    toast('先へ すすもう');
  }
}
let flashTimer = 0;
function photo() {
  if (state.mode !== 'walk' || !activeSpot) return false;
  const spot = activeSpot;
  renderer.render(scene, camera);
  const src = renderer.domElement;
  const tw = 300, th = 225;
  const off = document.createElement('canvas');
  off.width = tw; off.height = th;
  const ctx = off.getContext('2d');
  const sw = src.width, sh = src.height;
  let cw = sw, ch = sw * (th / tw);
  if (ch > sh) { ch = sh; cw = sh * (tw / th); }
  ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, tw, th);
  let url = '';
  try { url = off.toDataURL('image/jpeg', 0.82); } catch { url = ''; }
  album.push({ url, title: spot.name, hint: spot.hint });
  spot.done = true;
  burst('sparkle', spot.x, spot.y + 0.1, spot.z, 5, { size: 0.22, life: 0.9, vy: 0.35 });
  burst('heart', dogPos.x, 0.95, dogPos.z, 2, { size: 0.2, life: 1.1, vy: 0.6 });
  activeSpot = null;
  $('photo-bar').hidden = true;
  $('album-count').textContent = String(album.length);
  // フラッシュ
  const fl = $('flash');
  fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on');
  clearTimeout(flashTimer);
  const remaining = walk.spots.filter((s) => !s.done).length;
  if (remaining === 0) {
    walkPhase = 'done'; auto.wantMove = false;
    toast('3つの 思い出が できたよ');
    flashTimer = setTimeout(() => { if (state.mode === 'walk') openPanel('walkdone'); }, 650);
  } else {
    walkPhase = 'walk'; walkCool = 0.55;
    toast(`${spot.title || spot.name}の 写真を とったよ`);
  }
  state.mood = clamp(state.mood + 0.05, 0, 1);
  state.bond = clamp(state.bond + 0.05, 0, 1);
  syncHud();
  return true;
}
function updateWalk(dt, t) {
  const spd = 1.05;
  auto.eat = damp(auto.eat, 0, 5, dt); auto.groom = damp(auto.groom, 0, 5, dt);
  if (walkPhase === 'walk') {
    walkCool = Math.max(0, walkCool - dt);
    if (walkCool <= 0) {
      const prevZ = dogPos.z;
      dogPos.z += spd * dt;
      dogPos.x = Math.sin(dogPos.z * 0.52) * 0.34;
      const dxdt = Math.cos(dogPos.z * 0.52) * 0.34 * 0.52;
      heading = dampAngle(heading, Math.atan2(dxdt, 1), 4, dt);
      auto.moveBlend = damp(auto.moveBlend, 1, 5, dt);
      auto.phase += dt * 10.5;
      auto.wantMove = true;
      // 次の発見スポットに到着した？
      const next = walk.spots.find((s) => !s.done);
      if (next && dogPos.z >= next.z - 0.85 && prevZ <= next.z) {
        activeSpot = next;
        walkPhase = 'wait';
        auto.wantMove = false;
        showPhotoBar(next);
        toast(`「${next.name}」を 見つけた！`);
      }
      if (!next) { walkPhase = 'done'; }
    } else {
      auto.moveBlend = damp(auto.moveBlend, 0, 6, dt); auto.wantMove = false;
    }
    auto.lookYaw = damp(auto.lookYaw, Math.sin(t * 1.1) * 0.12, 3, dt);
  } else if (walkPhase === 'wait' && activeSpot) {
    auto.moveBlend = damp(auto.moveBlend, 0, 6, dt); auto.wantMove = false;
    const s = activeSpot;
    const wantH = Math.atan2(s.x - dogPos.x, s.z - dogPos.z);
    heading = dampAngle(heading, wantH * 0.4, 4, dt);
    // スポットの方を向く
    const phi = Math.atan2(s.x - dogPos.x, s.z - dogPos.z);
    let delta = phi - heading;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    auto.lookYaw = damp(auto.lookYaw, clamp(delta, -0.65, 0.65) * 0.85, 5, dt);
    if (Math.random() < dt * 1.4) {
      burst('sparkle', s.x, s.y + 0.15, s.z, 1, { size: 0.14, life: 0.8, vy: 0.3, spread: 0.4 });
    }
  } else if (walkPhase === 'done') {
    auto.moveBlend = damp(auto.moveBlend, 0, 6, dt); auto.wantMove = false;
    const wantH = Math.atan2(camera.position.x - dogPos.x, camera.position.z - dogPos.z);
    heading = dampAngle(heading, wantH * 0.45, 3, dt);
    auto.lookYaw = damp(auto.lookYaw, Math.sin(t * 1.4) * 0.2, 3, dt);
    if (!walkState.donePanelShown) {
      walkState.donePanelShown = true;
    }
  }
  // 猫・光
  sun.target.position.set(dogPos.x, 0, dogPos.z + 2.0);
  sun.position.set(dogPos.x + 4.5, 6.5, dogPos.z + 5.0);
  fill.position.set(dogPos.x - 4, 3.5, dogPos.z + 4.0);
  // マーカー
  walk.tick(t, activeSpot ? walk.spots.indexOf(activeSpot) : -1);
  // タップ判定用のスクリーン座標
  walkState.markers.length = 0;
  for (const s of walk.spots) {
    if (s.done) continue;
    const p = _proj.copy(s.worldPos).project(camera);
    walkState.markers.push({
      spot: s, x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight, visible: p.z < 1 && p.z > -1,
    });
  }
}

// ---------- 入力（なでる・カメラ・ピンチ） ----------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const _proj = new THREE.Vector3();
const handRing = document.createElement('div');
Object.assign(handRing.style, {
  position: 'fixed', width: '38px', height: '38px', margin: '-19px 0 0 -19px',
  border: '3px solid #fff9', borderRadius: '50%', pointerEvents: 'none', display: 'none',
  boxShadow: '0 0 0 1px #0003, 0 2px 10px #0002', zIndex: 30,
});
document.body.appendChild(handRing);

const pointers = new Map();
let mode = null;            // 'pet' | 'orbit' | 'pinch'
let orbitId = null;
let prev = null;
let strokeSpeed = 0;
let downInfo = null;
let pinchStart = null;
let lastHover = 0;

function screenPtr(e) { return { x: e.clientX, y: e.clientY, t: performance.now() }; }
function toNdc(x, y) {
  const r = canvas.getBoundingClientRect();
  return { x: ((x - r.left) / r.width) * 2 - 1, y: -(((y - r.top) / r.height) * 2 - 1) };
}
function pickDog(x, y) {
  const p = toNdc(x, y);
  ndc.set(p.x, p.y);
  raycaster.setFromCamera(ndc, camera);
  const list = hitMeshes.filter(isShown);
  const hit = raycaster.intersectObjects(list, false)[0];
  if (!hit) return { p, zone: null, point: null, normal: null };
  const point = hit.point.clone();
  const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
  return { p, zone: zoneForWorldPoint(point), point, normal };
}
const _touchPoint = new THREE.Vector3();
function onPetMove(e, info) {
  handRing.style.left = e.clientX + 'px'; handRing.style.top = e.clientY + 'px';
  const now = performance.now();
  if (prev) {
    const dt = Math.max((now - prev.t) / 1000, 0.001);
    const v = Math.hypot(e.clientX - prev.x, e.clientY - prev.y) / dt;
    strokeSpeed = strokeSpeed * 0.7 + v * 0.3;
  }
  prev = { x: e.clientX, y: e.clientY, t: now };
  const { p, zone, point } = pickDog(e.clientX, e.clientY);
  state.hand = p;
  if (zone) {
    state.lastZone = zone;
    if (point) { _touchPoint.copy(point); state.touch = { x: point.x, y: point.y, z: point.z }; }
    info.movedSinceHit = false;
  } else if (state.lastZone) {
    // ポインタが犬の外へ出た
    state.lastZone = null;
  }
  info.totalMove += 1;
  // なでた位置からハート
  if (zone && state.lastZone) {
    info.fxAcc = (info.fxAcc || 0) + 1;
    if (info.fxAcc % 9 === 0 && point) {
      spawnParticle('heart', point.x, point.y + 0.08, point.z, { size: 0.13 + Math.random() * 0.07, life: 1.0, vy: 0.5, sway: 0.06 });
    }
  }
}
function onScrubMove(e, info) {
  handRing.style.left = e.clientX + 'px'; handRing.style.top = e.clientY + 'px';
  const now = performance.now();
  let dist = 0;
  if (prev) dist = Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
  prev = { x: e.clientX, y: e.clientY, t: now };
  const hit = pickDog(e.clientX, e.clientY);
  state.hand = hit.p;
  if (hit.zone) {
    state.lastZone = hit.zone;
    if (hit.point) { _touchPoint.copy(hit.point); state.touch = { x: hit.point.x, y: hit.point.y, z: hit.point.z }; }
    info.movedSinceHit = false;
    if (dist > 0.4 && hit.point) scrubAt(hit.zone, dist, hit.point);
  } else if (state.lastZone) {
    state.lastZone = null;
  }
  info.totalMove += 1;
}
function endStrokeUI() {
  handRing.style.display = 'none';
  prev = null; strokeSpeed = 0; mode = null;
}
function startOrbit(e) {
  mode = 'orbit'; orbitId = e.pointerId;
  downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, zone: null, point: null };
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* noop */ }
    if (state.mode === 'room') {
      const hit = pickDog(e.clientX, e.clientY);
      downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, zone: hit.zone, point: hit.point };
      const scrubbing = shower.phase === 'scrub' || shower.phase === 'ready';
      const canPet = shower.phase === 'off' || shower.phase === 'done';
      if (scrubbing && hit.zone) {
        mode = 'scrub';
        state.lastZone = hit.zone;
        prev = screenPtr(e);
        state.hand = hit.p;
        if (hit.point) { _touchPoint.copy(hit.point); state.touch = { x: hit.point.x, y: hit.point.y, z: hit.point.z }; }
        handRing.style.display = 'block';
        handRing.style.left = e.clientX + 'px'; handRing.style.top = e.clientY + 'px';
      } else if (canPet && hit.zone) {
        mode = 'pet';
        state.stroking = true;
        state.lastZone = hit.zone;
        prev = screenPtr(e);
        strokeSpeed = 0;
        state.hand = hit.p;
        if (hit.point) { _touchPoint.copy(hit.point); state.touch = { x: hit.point.x, y: hit.point.y, z: hit.point.z }; }
        handRing.style.display = 'block';
        handRing.style.left = e.clientX + 'px'; handRing.style.top = e.clientY + 'px';
        // 触れた瞬間の小さな反応
        state.pleasure = clamp(state.pleasure + ZONE_GAIN[hit.zone] * 0.025, 0, 1);
      } else {
        startOrbit(e);
      }
    } else {
      startOrbit(e);
    }
  } else if (pointers.size === 2) {
    // ピンチズーム開始
    const pts = [...pointers.values()];
    pinchStart = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1, dist: cam.wantDist };
    if (mode === 'pet' || mode === 'scrub') { state.stroking = false; state.lastZone = null; endStrokeUI(); }
    mode = 'pinch';
    pointers.delete(orbitId);
    orbitId = null;
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) { const p = pointers.get(e.pointerId); p.x = e.clientX; p.y = e.clientY; }
  if (mode === 'scrub' && downInfo) {
    const dx = e.clientX - downInfo.x, dy = e.clientY - downInfo.y;
    if (Math.hypot(dx, dy) > 5) downInfo.moved = Math.max(downInfo.moved, Math.hypot(dx, dy));
    onScrubMove(e, downInfo);
    return;
  }
  if (mode === 'pet' && downInfo) {
    const dx = e.clientX - downInfo.x, dy = e.clientY - downInfo.y;
    if (Math.hypot(dx, dy) > 5) downInfo.moved = Math.max(downInfo.moved, Math.hypot(dx, dy));
    onPetMove(e, downInfo);
    return;
  }
  if (mode === 'orbit' && orbitId === e.pointerId && downInfo) {
    const dx = e.clientX - downInfo.x, dy = e.clientY - downInfo.y;
    downInfo.moved = Math.max(downInfo.moved, Math.hypot(dx, dy) || 0);
    if (downInfo.moved > 6) {
      const ddx = e.movementX || dx * 0.35, ddy = e.movementY || dy * 0.35;
      cam.wantYaw = clamp(cam.wantYaw - ddx * 0.0055, -1.25, 1.25);
      cam.wantPitch = clamp(cam.wantPitch + ddy * 0.0038, 0.07, 1.12);
      downInfo.x = e.clientX; downInfo.y = e.clientY;
    }
    return;
  }
  if (mode === 'pinch' && pointers.size >= 2) {
    const pts = [...pointers.values()];
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
    if (pinchStart) {
      cam.wantDist = clamp(pinchStart.dist * (pinchStart.d / d), 1.9, 7.2);
      userZoomed = true;
    }
    return;
  }
  // ホバー時のカーソル
  if (e.pointerType === 'mouse' && state.mode === 'room') {
    const now = performance.now();
    if (now - lastHover > 90) {
      lastHover = now;
      const { zone } = pickDog(e.clientX, e.clientY);
      canvas.style.cursor = zone ? 'pointer' : 'grab';
    }
  }
});
function onPointerEnd(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (mode === 'scrub' && downInfo) {
    state.stroking = false; state.lastZone = null;
    endStrokeUI();
    downInfo = null;
    if (pointers.size === 1) {
      const [id, p] = [...pointers.entries()][0];
      orbitId = id; mode = 'orbit';
      downInfo = { x: p.x, y: p.y, t: performance.now(), moved: 99, zone: null, point: null };
    }
    return;
  }
  if (mode === 'pet' && downInfo) {
    const elapsed = performance.now() - downInfo.t;
    const isTap = downInfo.moved < 8 && elapsed < 380 && downInfo.zone;
    state.stroking = false;
    state.lastZone = null;
    if (isTap) {
      const z = downInfo.zone;
      state.pleasure = clamp(state.pleasure + ZONE_GAIN[z] * 0.06, 0, 1);
      state.mood = clamp(state.mood + 0.012, 0, 1);
      auto.kick = 1;
      const pt = downInfo.point || new THREE.Vector3(dogPos.x, 0.8, dogPos.z);
      burst('heart', pt.x, pt.y + 0.1, pt.z, z === 'head' || z === 'neck' ? 3 : 2, { size: 0.18, life: 1.0, vy: 0.6 });
      burst('sparkle', pt.x, pt.y + 0.05, pt.z, 2, { size: 0.13, life: 0.7, vy: 0.3 });
    }
    endStrokeUI();
    downInfo = null;
    if (pointers.size === 1) {
      // 残った指でオービット継続
      const [id, p] = [...pointers.entries()][0];
      orbitId = id; mode = 'orbit';
      downInfo = { x: p.x, y: p.y, t: performance.now(), moved: 99, zone: null, point: null };
    }
    return;
  }
  if (mode === 'orbit' && orbitId === e.pointerId) {
    const elapsed = performance.now() - downInfo?.t || 0;
    const isTap = downInfo && downInfo.moved < 9 && elapsed < 420;
    if (isTap) {
      if (state.mode === 'room') {
        // 犬以外の場所をトンと押したら、その方向を少し見る
        auto.lookYaw = clamp(auto.lookYaw + (Math.random() < 0.5 ? -1 : 1) * 0.15, -0.5, 0.5);
      } else if (state.mode === 'walk') {
        // マーカーの近くなら写真をとる
        let best = null, bestD = 58;
        for (const m of walkState.markers) {
          if (!m.visible) continue;
          const d = Math.hypot(m.x - e.clientX, m.y - e.clientY);
          if (d < bestD) { bestD = d; best = m; }
        }
        if (best && activeSpot && best.spot === activeSpot) photo();
      }
    }
    mode = null; orbitId = null; downInfo = null;
  }
  if (mode === 'pinch') {
    if (pointers.size === 1) {
      const [id, p] = [...pointers.entries()][0];
      orbitId = id; mode = 'orbit';
      downInfo = { x: p.x, y: p.y, t: performance.now(), moved: 99, zone: null, point: null };
    } else {
      mode = null; orbitId = null; pinchStart = null;
    }
  }
}
canvas.addEventListener('pointerup', onPointerEnd);
canvas.addEventListener('pointercancel', onPointerEnd);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.wantDist = clamp(cam.wantDist * Math.exp(e.deltaY * 0.0012), 1.9, 7.2);
  userZoomed = true;
}, { passive: false });

// ---------- 更新（stateだけを動かす） ----------
const headScreen = new THREE.Vector3();
const headEdge = new THREE.Vector3();
const camRight = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const touchTime = { last: 0 };

function updateReaction(dt) {
  // 気持ちよさ: ゆっくりなでている間だけ増える
  const gain = state.stroking && state.lastZone ? ZONE_GAIN[state.lastZone] : 0;
  const slow = clamp(1 - strokeSpeed / SWEET_MAX_PX_PER_S, 0, 1);
  const moving = clamp(strokeSpeed / 60, 0, 1);
  state.pleasure = clamp(state.pleasure + gain * slow * moving * 1.4 * dt - 0.22 * dt, 0, 1);
  if (state.stroking && state.lastZone && state.pleasure > 0.35) {
    state.mood = clamp(state.mood + 0.03 * state.pleasure * dt, 0, 1);
    state.bond = clamp(state.bond + 0.018 * (0.5 + state.pleasure * 0.5) * dt, 0, 1);
    // なでた位置からときどきハート
    touchTime.last += dt;
    if (touchTime.last > 0.32 && state.touch) {
      touchTime.last = 0;
      spawnParticle('heart', state.touch.x, state.touch.y + 0.08, state.touch.z,
        { size: 0.15 + state.pleasure * 0.07, life: 1.0, vy: 0.5, sway: 0.06 });
    }
  } else {
    touchTime.last = 0;
  }
  // ごきげんは少しずつ落ち着く。おなかが空くと下がりやすい
  state.mood = clamp(state.mood - (0.003 + (state.hunger < 0.22 ? 0.006 : 0)) * dt, 0, 1);

  // 手が頭のどちら側か（頭の画面位置との差）
  headPivot.getWorldPosition(headScreen);
  headEdge.copy(headScreen).addScaledVector(camRight.setFromMatrixColumn(camera.matrixWorld, 0), 0.3);
  headScreen.project(camera);
  headEdge.project(camera);
  const headRadiusNdc = Math.max(Math.abs(headEdge.x - headScreen.x), 0.02);
  state.handDir = state.stroking ? clamp((state.hand.x - headScreen.x) / (headRadiusNdc * 1.5), -1, 1) : damp(state.handDir, 0, 4, dt);

  const p = state.pleasure;
  state.eyelid = damp(state.eyelid, p > 0.25 ? clamp((p - 0.25) / 0.5, 0, 1) : 0, 5, dt);
  state.earBack = damp(state.earBack, p, 6, dt);
  state.headYaw = damp(state.headYaw, state.handDir * 0.45 * (0.4 + p), 5, dt);
  state.headTilt = damp(state.headTilt, -state.handDir * 0.3 * p, 4, dt);
  state.bodyShiftX = damp(state.bodyShiftX, state.handDir * 0.07 * p, 3, dt);
  state.bodyRoll = damp(state.bodyRoll, -state.handDir * 0.07 * p, 3, dt);
  state.bodySink = damp(state.bodySink, 0.05 * p, 3, dt);
  state.tailWag = damp(state.tailWag, Math.max(p, auto.kick * 0.7), 3, dt);
}

// ---------- 反映（stateを見た目へ） ----------
// GLBのボーンはローカル軸がワールド軸と一致しないため、レスト時のワールド回転からローカル軸へ変換する。
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const WORLD_RIGHT = new THREE.Vector3(1, 0, 0);
const WORLD_FWD = new THREE.Vector3(0, 0, 1);
const restQuat = new Map();
const baseQuat = new Map();
scene.updateMatrixWorld(true);
for (const b of [bones.head, bones.neck, bones.spine, bones.tail, ...ears.map((e) => e.pivot), ...legs.map((l) => l.bone)]) {
  if (!b) continue;
  restQuat.set(b, b.getWorldQuaternion(new THREE.Quaternion()));
  baseQuat.set(b, b.quaternion.clone());
}
const _inv = new THREE.Quaternion();
const _axis = new THREE.Vector3();
function applyBone(bone, deltas) {
  if (!bone || !baseQuat.has(bone)) return;
  bone.quaternion.copy(baseQuat.get(bone));
  const wq = restQuat.get(bone);
  for (const [worldAxis, angle] of deltas) {
    if (!angle) continue;
    _axis.copy(worldAxis).applyQuaternion(_inv.copy(wq).invert()).normalize();
    bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(_axis, angle));
  }
}
const eyelidBase = new Map();
for (const e of eyelids) eyelidBase.set(e.bone, { pos: e.bone.position.clone(), scale: e.bone.scale.clone() });
const headUpLocal = restQuat.get(bones.head)
  ? WORLD_UP.clone().applyQuaternion(restQuat.get(bones.head).clone().invert()).normalize()
  : WORLD_UP.clone();

let clock = 0;
function applyPose(dt, t) {
  const breathe = Math.sin(t * 2) * 0.006;
  const moving = auto.moveBlend;
  const bob = moving * Math.abs(Math.sin(auto.phase)) * 0.035;
  const hop = auto.kick * 0.035 * Math.abs(Math.sin(t * 11));
  const sh = auto.shake;
  dog.position.set(
    dogPos.x + state.bodyShiftX + moving * Math.sin(auto.phase) * 0.015 + sh * Math.sin(t * 41) * 0.02,
    -state.bodySink + breathe + bob + hop + (auto.eat * -0.02) + sh * Math.abs(Math.sin(t * 43)) * 0.015,
    dogPos.z,
  );
  dog.rotation.y = heading + sh * Math.sin(t * 36) * 0.12;
  dog.rotation.z = state.bodyRoll + moving * Math.sin(auto.phase) * 0.028 + sh * Math.sin(t * 42) * 0.075;
  dog.rotation.x = auto.eat * 0.045 + moving * 0.02 + sh * Math.sin(t * 47) * 0.03;

  applyBone(bones.spine, [[WORLD_RIGHT, state.bodySink * 0.4 + auto.eat * 0.22 + moving * 0.03]]);
  applyBone(bones.neck, [[WORLD_RIGHT, state.bodySink * 0.35 + auto.eat * 0.4 + auto.groom * 0.12]]);
  const chew = auto.eat * Math.sin(t * 15) * 0.045;
  applyBone(bones.head, [
    [WORLD_UP, state.headYaw + auto.lookYaw + moving * Math.sin(auto.phase) * 0.02 + sh * Math.sin(t * 36) * 0.12],
    [WORLD_FWD, state.headTilt + auto.groom * Math.sin(t * 7.5) * 0.07],
    [WORLD_RIGHT, -0.1 * state.eyelid + auto.eat * 0.52 + chew - auto.groom * 0.06],
  ]);
  // まぶた：なでられた時 + ときどき瞬き
  const blinkPhase = (t % 4.3);
  const blink = clamp(1 - Math.abs(blinkPhase - 2.1) / 0.065, 0, 1) * 0.92;
  const lid = clamp(Math.max(state.eyelid, blink), 0, 1);
  for (const e of eyelids) {
    const b = eyelidBase.get(e.bone);
    const s = THREE.MathUtils.lerp(1, 6.5, lid);
    e.bone.scale.set(b.scale.x, b.scale.y * s, b.scale.z);
    e.bone.position.copy(b.pos).addScaledVector(headUpLocal, -0.018 * lid);
  }
  for (const ear of ears) {
    const sideTwitch = auto.earTwitch * (ear.side > 0 ? Math.sin(t * 2.3) : Math.sin(t * 2.3 + 1.7));
    applyBone(ear.pivot, [
      [WORLD_RIGHT, -state.earBack * 0.85 - auto.earTwitch * 0.5 - sh * 0.35 * Math.sin(t * 44)],
      [WORLD_FWD, -ear.side * (state.earBack * 0.35 + auto.earTwitch * 0.4) + sideTwitch * 0.3 + sh * Math.sin(t * 44) * 0.3 * ear.side],
    ]);
  }
  if (bones.tail) {
    const wagAmp = 0.15 + state.tailWag * 0.5 + moving * 0.18 + sh * 0.45;
    const wagSpd = 5.5 + state.tailWag * 10 + moving * 2 + sh * 14;
    applyBone(bones.tail, [[WORLD_UP, Math.sin(t * wagSpd) * wagAmp + Math.sin(t * 1.7) * 0.06]]);
  }
  // 足：対角の2本を同位相で振る
  for (const l of legs) {
    const swing = Math.sin(auto.phase + l.phase) * 0.5 * moving;
    applyBone(l.bone, [[WORLD_RIGHT, swing]]);
  }
}

// ---------- 猫のささやかな動き ----------
function applyCat(t) {
  if (!cat || !cat.visible) return;
  const br = Math.sin(t * 1.6);
  catModel.position.y = catBaseY + br * 0.004;
  catModel.scale.setScalar(0.84 * (1 + br * 0.008));
  room.catAnchor.rotation.z = Math.sin(t * 0.5) * 0.008;
  room.catAnchor.rotation.y = -0.38 + Math.sin(t * 0.33) * 0.05;
}

// ---------- UI ----------
const hud = {
  mood: $('mood-fill'), hunger: $('hunger-fill'), bond: $('bond-fill'),
  status: $('status-chip'), moodVal: $('mood-val'), hungerVal: $('hunger-val'), bondVal: $('bond-val'),
};
let hudPct = { mood: -1, hunger: -1, bond: -1 };
let hudTextAt = 0;
function syncHud(force = false) {
  const mp = Math.round(state.mood * 100), hp = Math.round(state.hunger * 100), bp = Math.round(state.bond * 100);
  if (force || mp !== hudPct.mood) { hudPct.mood = mp; hud.mood.style.width = `${mp}%`; }
  if (force || hp !== hudPct.hunger) { hudPct.hunger = hp; hud.hunger.style.width = `${hp}%`; }
  if (force || bp !== hudPct.bond) { hudPct.bond = bp; hud.bond.style.width = `${bp}%`; }
  const now = performance.now();
  if (force || now - hudTextAt > 350) {
    hudTextAt = now;
    hud.status.textContent = state.mode === 'walk' ? 'おさんぽ中' : hueLabel(state.mood);
    hud.moodVal.textContent = moodLabel(state.mood);
    hud.hungerVal.textContent = state.hunger > 0.7 ? 'まんぷく' : state.hunger > 0.35 ? 'ふつう' : 'ぺこぺこ';
    hud.bondVal.textContent = state.bond > 0.7 ? 'むつまじい' : state.bond > 0.35 ? 'なかよし' : 'これから';
  }
}
function moodLabel(v) {
  return v > 0.8 ? 'ごきげん' : v > 0.55 ? 'いいかんじ' : v > 0.3 ? 'ふつう' : 'ちょっと さみしい';
}
function hueLabel(v) {
  return v > 0.8 ? 'ごきげん' : v > 0.55 ? 'いいかんじ' : v > 0.3 ? 'ふつう' : 'さみしい';
}
let toastTimer = 0;
function toast(msg, dur = 2300) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), dur);
}
let roomPhoto = null;
let photoContext = 'photo';
function captureRoomPhoto() {
  if (state.mode !== 'room') return false;
  renderer.render(scene, camera);
  const src = renderer.domElement;
  const tw = Math.min(src.width, 1280);
  const th = Math.round(src.height * (tw / src.width));
  const off = document.createElement('canvas'); off.width = tw; off.height = th;
  off.getContext('2d').drawImage(src, 0, 0, tw, th);
  let url = '';
  try { url = off.toDataURL('image/jpeg', 0.9); } catch { url = ''; }
  roomPhoto = { url, name: `mugi-${Date.now()}.jpg` };
  photoContext = shower.phase === 'done' ? 'shower' : 'photo';
  const fl = $('flash'); fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on');
  openPanel('photo');
  return true;
}
function shareTextFor(kind) {
  return kind === 'shower' ? 'きみと、寄り道。\nむぎをシャワーでふわふわにした！' : 'きみと、寄り道。\nむぎとのんびり過ごした';
}
function buildShareUrl(kind = 'photo') {
  const text = shareTextFor(kind);
  let url = location.origin + location.pathname;
  if (url.endsWith('/index.html')) url = url.slice(0, -10);
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}
function shareToX(kind = 'photo') {
  const u = buildShareUrl(kind);
  window.open(u, '_blank', 'noopener,noreferrer');
  return u;
}
function openPanel(name) {
  const panel = $('panel'), body = $('panel-body'), title = $('panel-title');
  let html = '';
  if (name === 'care') {
    title.textContent = 'おせわ';
    html = `
      <div class="care-row">
        <div class="care-art food"></div>
        <div class="care-text"><b>ごはん</b><span>おなか: ${hud.hungerVal.textContent}</span></div>
        <button class="pill primary" id="btn-feed" ${state.hunger > 0.94 ? 'disabled' : ''}>あげる</button>
      </div>
      <div class="care-row">
        <div class="care-art brush"></div>
        <div class="care-text"><b>ブラッシング</b><span>ふわふわになって ごきげんアップ</span></div>
        <button class="pill primary" id="btn-groom">とかす</button>
      </div>
      <p class="panel-note">ゆっくり なでるのも、おせわの ひとつ。</p>`;
  } else if (name === 'dress') {
    title.textContent = 'きせかえ';
    const neck = [['collar', '赤い首輪'], ['bandana', 'バンダナ'], ['ribbon', 'リボン'], ['none', 'なし']];
    const head = [['none', 'なし'], ['hat', '麦わら帽子'], ['clover', 'クローバー']];
    html = `
      <div class="dress-group"><h3>くびまわり</h3><div class="chips">
        ${neck.map(([k, l]) => `<button class="chip ${state.dress.neck === k ? 'on' : ''}" data-neck="${k}">${l}</button>`).join('')}
      </div></div>
      <div class="dress-group"><h3>あたま</h3><div class="chips">
        ${head.map(([k, l]) => `<button class="chip ${state.dress.head === k ? 'on' : ''}" data-head="${k}">${l}</button>`).join('')}
      </div></div>`;
  } else if (name === 'album') {
    title.textContent = 'アルバム';
    if (album.length === 0) {
      html = `<p class="panel-note">まだ 写真はないみたい。<br>おさんぽで 見つけた景色を とってみよう。</p>
        <button class="pill primary wide" id="btn-album-walk">おさんぽへ</button>`;
    } else {
      html = `<div class="album-grid">${album.map((a) => `
        <figure class="shot">${a.url ? `<img src="${a.url}" alt="${a.title}">` : '<div class="shot-empty">写真</div>'}<figcaption>${a.title}</figcaption></figure>`).join('')}
      </div>
      <button class="pill wide" id="btn-album-walk">また おさんぽへ</button>`;
    }
  } else if (name === 'walkdone') {
    title.textContent = 'おさんぽ かんりょう';
    html = `
      <p class="panel-note">3つの 思い出を もってかえろう。</p>
      <div class="album-grid">${album.map((a) => `
        <figure class="shot">${a.url ? `<img src="${a.url}" alt="${a.title}">` : '<div class="shot-empty">写真</div>'}<figcaption>${a.title}</figcaption></figure>`).join('')}
      </div>
      <button class="pill primary wide" id="btn-go-home">おうちへ もどる</button>`;
  } else if (name === 'photo') {
    title.textContent = '写真';
    html = `${roomPhoto?.url ? `<img class="photo-preview" src="${roomPhoto.url}" alt="むぎの写真">` : ''}
      <p class="panel-note">いい 一枚が とれたよ。</p>
      <div class="panel-actions">
        <button class="art-act" id="btn-photo-share" type="button" aria-label="Xで共有"><img src="./assets/ui/btn-x-share.png" alt="" draggable="false"></button>
        ${roomPhoto?.url ? `<a class="pill" id="btn-save-photo" href="${roomPhoto.url}" download="${roomPhoto.name}">画像を保存</a>` : ''}
        <button class="pill" id="btn-photo-close" type="button">とじる</button>
      </div>`;
  }
  body.innerHTML = html;
  const wrap = $('panel-wrap');
  wrap.dataset.view = name;
  wrap.hidden = false;
  requestAnimationFrame(() => wrap.classList.add('open'));
  // 選択ボタンの表示同期
  document.querySelectorAll('#panel-body .chip').forEach((c) => {
    if (c.dataset.neck) c.classList.toggle('on', state.dress.neck === c.dataset.neck);
    if (c.dataset.head) c.classList.toggle('on', state.dress.head === c.dataset.head);
  });
  const closeBtn = $('panel-close');
  if (closeBtn) closeBtn.classList.remove('pulse');
  $('btn-care').classList.toggle('active', name === 'care');
  $('btn-dress').classList.toggle('active', name === 'dress');
  $('btn-album').classList.toggle('active', name === 'album');
}
let panelHideTimer = 0;
function closePanel() {
  const wrap = $('panel-wrap');
  if (wrap.hidden) return;
  wrap.classList.remove('open');
  delete wrap.dataset.view;
  clearTimeout(panelHideTimer);
  panelHideTimer = setTimeout(() => { if (!wrap.classList.contains('open')) wrap.hidden = true; }, 280);
  $('btn-care').classList.remove('active');
  $('btn-dress').classList.remove('active');
  $('btn-album').classList.remove('active');
}
function togglePanel(name) {
  const wrap = $('panel-wrap');
  if (!wrap.hidden && wrap.dataset.view === name && wrap.classList.contains('open')) closePanel();
  else openPanel(name);
}
function setNeck(v) {
  if (!['collar', 'bandana', 'ribbon', 'none'].includes(v)) return;
  state.dress.neck = v;
  applyDress();
  const labels = { collar: '赤い首輪', bandana: 'バンダナ', ribbon: 'リボン', none: 'なし' };
  toast(`くびまわり: ${labels[v]}`);
  if ($('panel-wrap').dataset.view === 'dress') openPanel('dress');
}
function setHead(v) {
  if (!['none', 'hat', 'clover'].includes(v)) return;
  state.dress.head = v;
  applyDress();
  const labels = { hat: '麦わら帽子', clover: 'クローバー', none: 'なし' };
  toast(`あたま: ${labels[v]}`);
  if ($('panel-wrap').dataset.view === 'dress') openPanel('dress');
}

// ボタン群
$('btn-care').addEventListener('click', () => togglePanel('care'));
$('btn-dress').addEventListener('click', () => togglePanel('dress'));
$('btn-album').addEventListener('click', () => togglePanel('album'));
$('btn-walk').addEventListener('click', enterWalk);
$('btn-walk-home').addEventListener('click', exitWalk);
$('btn-shower').addEventListener('click', () => { if (shower.phase === 'off') startShower(); else endShower(); });
$('btn-photo-room').addEventListener('click', () => captureRoomPhoto());
$('btn-x-share').addEventListener('click', () => { shareToX(shower.phase === 'done' ? 'shower' : 'photo'); });
$('shower-buttons').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'btn-rinse') startRinse();
  else if (b.id === 'btn-shower-cancel') endShower();
  else if (b.id === 'btn-shower-again') { endShower(); startShower(); }
  else if (b.id === 'btn-shower-photo') captureRoomPhoto();
  else if (b.id === 'btn-shower-share') shareToX('shower');
  else if (b.id === 'btn-shower-done') endShower();
});
$('btn-reset-camera').addEventListener('click', () => resetCamera());
$('panel-close').addEventListener('click', closePanel);
$('panel').addEventListener('click', (e) => {
  if (e.target === $('panel')) { closePanel(); return; }
  const t = e.target.closest('button');
  if (!t) return;
  if (t.id === 'btn-feed') { feed(); }
  else if (t.id === 'btn-groom') { groom(); }
  else if (t.id === 'btn-album-walk') { closePanel(); if (state.mode === 'room') enterWalk(); }
  else if (t.id === 'btn-go-home') { exitWalk(); }
  else if (t.id === 'btn-photo-share') { shareToX(photoContext); }
  else if (t.id === 'btn-photo-close') { closePanel(); }
  else if (t.dataset.neck) setNeck(t.dataset.neck);
  else if (t.dataset.head) setHead(t.dataset.head);
});
$('btn-photo').addEventListener('click', () => photo());
$('btn-skip').addEventListener('click', () => skipSpot());
addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });
$('album-count').textContent = '0';

// ---------- ループ・リサイズ ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = portraitNow() ? 47 : 38;
  camera.updateProjectionMatrix();
  if (state.mode === 'room') {
    const d = roomDefaults();
    if (!userZoomed) { cam.wantDist = d.dist; }
    cam.wantTarget.copy(d.target);
  } else {
    const d = walkDefaults();
    if (!userZoomed) cam.wantDist = d.dist;
  }
  defaultDist = cam.wantDist;
}
addEventListener('resize', resize);

const _camSnap = { first: true };
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.12);
  last = now;
  clock += dt;
  const t = clock;

  if (state.mode === 'room') {
    updateRoom(dt, t);
    sun.target.position.set(0.4, 0.35, 0.2);
    sun.position.set(4.2, 5.6, 3.0);
    fill.position.set(-4, 3, 3.5);
  } else {
    updateWalk(dt, t);
  }
  updateShower(dt, t);
  updateCamera(dt, _camSnap.first);
  _camSnap.first = false;
  updateReaction(dt);
  applyPose(dt, t);
  applyCat(t);
  updateParticles(dt);
  room.tick(t);
  syncHud(false);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

resize();
resetCamera(true);
updateCamera(0.016, true);
syncHud(true);
requestAnimationFrame((t) => { last = t; frame(t); });

if (loadingHint) loadingHint.textContent = 'ワンちゃんを ゆっくり なでてみて（ドラッグで 見わたせるよ）';
// 検証用フック（ブラウザ試験から読む）
window.__yorimichi = {
  state, camera, renderer, scene, headPivot, ears, eyes: eyelids.map((e) => ({ lid: e.bone, baseY: 1 })),
  dog, cat, bones, model, room, walk, dogPos, auto, cam, album, walkState, noseFix,
  shower, showerGroup, waterPoints, bubblePool, dogBounds,
  get roomPhoto() { return roomPhoto; },
  get heading() { return heading; },
  get aiState() { return aiState; },
  get careAnim() { return careAnim; },
  get activeSpot() { return activeSpot; },
  get walkPhase() { return walkPhase; },
  get bowlVisible() { return !!bowl; },
  get catAnchor() { return room.catAnchor; },
  actions: {
    enterWalk, exitWalk, photo, skipSpot, feed, groom, setNeck, setHead, resetCamera, openPanel, closePanel,
    startShower, endShower, startRinse, captureRoomPhoto, shareToX, buildShareUrl,
    pickDogAt(x, y) {
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return { zone: null, point: null };
      const h = pickDog(x, y);
      return { zone: h.zone, point: h.point ? h.point.toArray() : null };
    },
    setDog(x, z) { dogPos.set(x, 0, z); },
    setAi(stateName, tx, tz, timer = 3) { aiState = stateName; aiTarget = { x: tx, z: tz }; aiTimer = timer; },
  },
  ready: true,
};
document.documentElement.dataset.ready = '1';
