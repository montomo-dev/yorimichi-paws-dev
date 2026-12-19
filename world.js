// 部屋（room）と散歩コース（walk）の3D世界を手続き生成する。
import * as THREE from './vendor/three.module.js';
import {
  woodFloorTex, wallTex, rugTex, cushionTex, basketTex, seasideViewTex,
  walkBackdropTex, pathTex, grassTex, frameArtTex, ballTex, ballSeamTex, markerTex,
} from './textures.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const std = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, ...opts });

function box(w, h, d, material, x, y, z, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function leafMesh(len, wid, color) {
  const g = new THREE.SphereGeometry(1, 8, 5);
  g.scale(len, 0.014, wid);
  const m = new THREE.Mesh(g, std(color, { roughness: 0.8 }));
  m.castShadow = true;
  return m;
}

function curtainPanel(width, height, folds, color) {
  const geo = new THREE.PlaneGeometry(width, height, 36, 14);
  const pos = geo.attributes.position;
  const tie = height * 0.42;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const wy = y + height / 2;
    const d = Math.min(Math.abs(wy - tie) / height * 1.9, 1);
    const pinch = 0.34 + 0.66 * THREE.MathUtils.smoothstep(d, 0, 1);
    const u = x / width + 0.5;
    const z = Math.sin(u * Math.PI * folds) * 0.05 * pinch + Math.sin(wy * 4 + u * 5) * 0.006;
    pos.setX(i, x * pinch);
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, std(color, { roughness: 0.96, side: THREE.DoubleSide, metalness: 0 }));
}

// ---------------- 部屋 ----------------
export function buildRoom() {
  const group = new THREE.Group();
  group.name = 'room';
  const W = 9.6, D = 7.3, H = 3.4;
  const backZ = -3.3, frontZ = 4.0;
  const woodFloor = woodFloorTex();
  const wallMat = std(0xffffff, { map: wallTex(), roughness: 0.96 });
  const trimMat = std(0xf4efe4, { roughness: 0.7 });
  const birch = std(0xd9b684, { roughness: 0.72 });
  const birchDark = std(0xc09a68, { roughness: 0.78 });

  // 床
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.2, D + 0.1), std(0xffffff, { map: woodFloor, roughness: 0.62 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (backZ + frontZ) / 2);
  floor.receiveShadow = true;
  group.add(floor);

  // 壁（窓の開口を空けるため、奥壁は分割）
  const winL = 0.95, winR = 3.78, winB = 0.70, winT = 2.74;
  function wallPiece(x0, x1, y0, y1, z) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), wallMat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
    m.receiveShadow = true;
    group.add(m);
  }
  wallPiece(-W / 2, winL, 0, H, backZ);
  wallPiece(winL, winR, winT, H, backZ);
  wallPiece(winL, winR, 0, winB, backZ);
  wallPiece(winR, W / 2, 0, H, backZ);
  // 左右の壁・手前壁・天井
  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat);
  leftWall.rotation.y = Math.PI / 2; leftWall.position.set(-W / 2, H / 2, (backZ + frontZ) / 2); leftWall.receiveShadow = true; group.add(leftWall);
  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wallMat);
  rightWall.rotation.y = -Math.PI / 2; rightWall.position.set(W / 2, H / 2, (backZ + frontZ) / 2); rightWall.receiveShadow = true; group.add(rightWall);
  const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat);
  frontWall.rotation.y = Math.PI; frontWall.position.set(0, H / 2, frontZ); frontWall.receiveShadow = true; group.add(frontWall);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std(0xf3ede3, { roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (backZ + frontZ) / 2); group.add(ceil);

  // 幅木
  group.add(box(W, 0.12, 0.04, trimMat, 0, 0.06, backZ + 0.025, { cast: false }));
  group.add(box(0.04, 0.12, D, trimMat, -W / 2 + 0.025, 0.06, (backZ + frontZ) / 2, { cast: false }));
  group.add(box(0.04, 0.12, D, trimMat, W / 2 - 0.025, 0.06, (backZ + frontZ) / 2, { cast: false }));

  // --- 窓・バルコニー ---
  const view = new THREE.Mesh(new THREE.PlaneGeometry(winR - winL + 0.3, winT - winB + 0.3),
    new THREE.MeshBasicMaterial({ map: seasideViewTex(), toneMapped: false }));
  view.position.set((winL + winR) / 2, (winB + winT) / 2 + 0.05, backZ - 0.22);
  group.add(view);
  const frameW = 0.085;
  const fz = backZ + 0.035;
  group.add(box(winR - winL + 0.2, frameW, 0.14, trimMat, (winL + winR) / 2, winT + 0.02, fz));
  group.add(box(frameW, winT - winB + 0.1, 0.14, trimMat, winL - 0.03, (winB + winT) / 2, fz));
  group.add(box(frameW, winT - winB + 0.1, 0.14, trimMat, winR + 0.03, (winB + winT) / 2, fz));
  const midX = (winL + winR) / 2;
  group.add(box(0.075, winT - winB, 0.1, trimMat, midX, (winB + winT) / 2, fz));
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdff1fa, transparent: true, opacity: 0.16, roughness: 0.06, metalness: 0, depthWrite: false, side: THREE.DoubleSide });
  for (const [x0, x1] of [[winL, midX], [midX, winR]]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, winT - winB), glassMat);
    pane.position.set((x0 + x1) / 2, (winB + winT) / 2, backZ - 0.015);
    pane.renderOrder = 2;
    group.add(pane);
  }
  // 室外の手すり（白い縦格子）
  const railMat = std(0xe9e6dc, { roughness: 0.6 });
  for (let x = winL + 0.08; x < winR; x += 0.34) {
    group.add(box(0.035, 0.78, 0.035, railMat, x, winB + 0.42, backZ - 0.16, { cast: false }));
  }
  group.add(box(winR - winL, 0.055, 0.07, railMat, (winL + winR) / 2, winB + 0.82, backZ - 0.16, { cast: false }));
  group.add(box(winR - winL, 0.045, 0.05, railMat, (winL + winR) / 2, winB + 0.45, backZ - 0.16, { cast: false }));

  // 窓台（猫が寝る場所）
  const sillTop = winB + 0.035;
  const sill = box(winR - winL + 0.26, 0.07, 0.42, trimMat, (winL + winR) / 2, winB, backZ + 0.17);
  group.add(sill);
  const catAnchor = new THREE.Object3D();
  catAnchor.position.set(1.72, sillTop, backZ + 0.19);
  catAnchor.rotation.y = -0.38;
  group.add(catAnchor);

  // カーテンレールとカーテン
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 3.7, 10), std(0x7a6a55, { metalness: 0.35, roughness: 0.45 }));
  rod.rotation.z = Math.PI / 2; rod.position.set((winL + winR) / 2, winT + 0.22, backZ + 0.17);
  group.add(rod);
  for (const sx of [winL - 0.25, winR + 0.25]) {
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), std(0x7a6a55, { metalness: 0.35, roughness: 0.45 }));
    fin.position.set(sx, winT + 0.22, backZ + 0.17); group.add(fin);
  }
  const curtains = [];
  const curW = 0.66, curH = 2.06;
  for (const [cx, folds] of [[winL - 0.02, 5], [winR + 0.02, 5]]) {
    const cg = new THREE.Group();
    const cloth = curtainPanel(curW, curH, folds, 0x93aa6c);
    cloth.castShadow = true; cloth.receiveShadow = true;
    cloth.position.y = 0;
    cg.add(cloth);
    const band = box(curW * 0.44, 0.065, 0.1, std(0x7e9659, { roughness: 0.9 }), 0, -curH / 2 + curH * 0.42, 0.0);
    cg.add(band);
    cg.position.set(cx, winT + 0.2 - curH / 2 - 0.0, backZ + 0.2);
    group.add(cg);
    curtains.push(cg);
  }

  // --- 本棚 ---
  const bcX = -3.08, bcW = 2.14, bcH = 1.74, bcD = 0.5, bcZ = backZ + 0.28;
  const bc = new THREE.Group();
  const sideT = 0.055;
  bc.add(box(sideT, bcH, bcD, birch, -bcW / 2 + sideT / 2, bcH / 2, 0));
  bc.add(box(sideT, bcH, bcD, birch, bcW / 2 - sideT / 2, bcH / 2, 0));
  bc.add(box(bcW, 0.06, bcD, birch, 0, bcH - 0.03, 0));
  bc.add(box(bcW, 0.07, bcD, birchDark, 0, 0.035, 0));
  bc.add(box(bcW, 0.05, bcD - 0.03, birch, 0, 0.48, 0));
  bc.add(box(bcW, 0.05, bcD - 0.03, birch, 0, 0.92, 0));
  bc.add(box(bcW, 0.05, bcD - 0.03, birch, 0, 1.34, 0));
  bc.add(box(bcW - sideT, bcH - 0.1, 0.02, std(0xe6cfab, { roughness: 0.9 }), 0, bcH / 2, -bcD / 2 + 0.02));
  // 本
  const bookCols = [0x7f9fbe, 0x4f6f8f, 0xe9e2d0, 0xd9b56a, 0x88a07a, 0xc8846a, 0x6d7f9c, 0xf1ead9, 0xa9bdcd, 0x9a8f7b, 0x5f8a86, 0xd7a7a0];
  const bookMats = bookCols.map((c) => std(c, { roughness: 0.82 }));
  const r = rng(123);
  const shelfBottoms = [0.075, 0.51, 0.95, 1.37];
  for (const base of shelfBottoms) {
    if (base === 0.075) continue; // 最下段はカゴ
    let x = -bcW / 2 + 0.1;
    while (x < bcW / 2 - 0.14) {
      const bw = 0.035 + r() * 0.045;
      const bh = 0.23 + r() * 0.12;
      const bd = 0.2 + r() * 0.05;
      if (r() < 0.08) { x += 0.05 + r() * 0.08; continue; }
      const b = box(bw, bh, bd, bookMats[Math.floor(r() * bookMats.length)], x + bw / 2, base + bh / 2, 0.02 + r() * 0.05);
      b.rotation.z = r() < 0.12 ? (r() - 0.5) * 0.28 : 0;
      bc.add(b);
      x += bw + 0.006;
    }
  }
  // 編みかご
  const basket = box(0.44, 0.25, 0.34, std(0xffffff, { map: basketTex(), roughness: 0.95 }), 0.52, 0.075 + 0.13, 0.02);
  bc.add(basket);
  const basketRim = box(0.47, 0.04, 0.37, std(0xb89463, { roughness: 0.9 }), 0.52, 0.075 + 0.26, 0.02);
  bc.add(basketRim);
  // 本棚左上に垂れる植物
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.105, 0.22, 16), std(0xf6f2e8, { roughness: 0.55 }));
  pot.position.set(-0.86, bcH + 0.11, -0.02); pot.castShadow = true; bc.add(pot);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 16), std(0x5e4a38, { roughness: 1 }));
  soil.position.set(-0.86, bcH + 0.22, -0.02); bc.add(soil);
  const greens = [0x6f9a5c, 0x82ad6b, 0x5f8b52, 0x94b977];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const lf = leafMesh(0.105, 0.075, greens[i % greens.length]);
    lf.position.set(-0.86 + Math.cos(a) * 0.11, bcH + 0.24 + (i % 3) * 0.045, -0.02 + Math.sin(a) * 0.1);
    lf.rotation.y = -a; lf.rotation.z = 0.55;
    lf.position.y += 0.08;
    bc.add(lf);
  }
  // つる（左わきに垂らす）
  const vine = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    vine.push(new THREE.Vector3(-1.02 - Math.sin(t * 5) * 0.09, bcH + 0.02 - t * 0.95 * (bcH - 0.25) / 0.95, 0.2 + Math.cos(t * 6) * 0.03));
  }
  for (let i = 0; i < vine.length; i++) {
    const p = vine[i];
    const lf = leafMesh(0.085, 0.068, greens[(i + 1) % greens.length]);
    lf.position.copy(p);
    lf.rotation.y = (i % 2 ? 1 : -1) * 0.8;
    lf.rotation.z = 0.5 + (i % 3) * 0.12;
    lf.position.x += (i % 2 ? 1 : -1) * 0.075;
    bc.add(lf);
  }
  // 緑のラジオ
  const radio = new THREE.Group();
  radio.add(box(0.44, 0.25, 0.15, std(0x7e9a60, { roughness: 0.55 }), 0, 0.125, 0));
  const speaker = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 20), std(0x4d5e43, { roughness: 0.6 }));
  speaker.rotation.x = Math.PI / 2; speaker.position.set(-0.1, 0.125, 0.08); radio.add(speaker);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 16), std(0xf0e8d2, { roughness: 0.4 }));
  dial.rotation.x = Math.PI / 2; dial.position.set(0.13, 0.15, 0.08); radio.add(dial);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), std(0xe7d9b8, { roughness: 0.4 }));
  knob.position.set(0.13, 0.08, 0.085); radio.add(knob);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.36, 6), std(0xcfd3cc, { metalness: 0.6, roughness: 0.3 }));
  ant.position.set(0.15, 0.39, -0.02); ant.rotation.z = -0.55; radio.add(ant);
  radio.position.set(0.45, bcH, -0.04);
  radio.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  bc.add(radio);
  bc.position.set(bcX, 0, bcZ);
  bc.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  group.add(bc);

  // 額縁
  const frame = new THREE.Group();
  frame.add(box(0.72, 0.72, 0.05, birch, 0, 0, 0));
  const art = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), std(0xffffff, { map: frameArtTex(), roughness: 0.85 }));
  art.position.z = 0.027; frame.add(art);
  frame.position.set(-1.15, 2.02, backZ + 0.045);
  group.add(frame);

  // --- ラグ（中央のプレイエリア） ---
  const rugBase = new THREE.Mesh(new THREE.ShapeGeometry(roundedRectShape(3.95, 2.9, 0.24), 14), std(0xc4d1de, { roughness: 1 }));
  rugBase.rotation.x = -Math.PI / 2; rugBase.position.set(-0.05, 0.008, 0.55); rugBase.receiveShadow = true; group.add(rugBase);
  const rt = rugTex(); rt.repeat.set(1.7, 1.25);
  const rug = new THREE.Mesh(new THREE.ShapeGeometry(roundedRectShape(3.72, 2.68, 0.2), 14), std(0xffffff, { map: rt, roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(-0.05, 0.014, 0.55); rug.receiveShadow = true; group.add(rug);

  // --- 犬のベッド（左手前） ---
  const bed = new THREE.Group();
  const ct = cushionTex();
  const bedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.58, 0.18, 28), std(0xffffff, { map: ct, roughness: 0.95 }));
  bedBase.scale.set(1.22, 1, 0.95); bedBase.position.y = 0.09; bedBase.castShadow = true; bedBase.receiveShadow = true; bed.add(bedBase);
  const bedRim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.13, 12, 30), std(0xe6dfd0, { roughness: 0.96 }));
  bedRim.rotation.x = Math.PI / 2; bedRim.scale.set(1.2, 0.95, 1); bedRim.position.y = 0.2; bedRim.castShadow = true; bedRim.receiveShadow = true; bed.add(bedRim);
  const bedInner = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 24), std(0xdfe6ec, { roughness: 1 }));
  bedInner.scale.set(1.2, 1, 0.95); bedInner.position.y = 0.2; bedInner.receiveShadow = true; bed.add(bedInner);
  bed.position.set(-3.35, 0, 1.72); bed.rotation.y = 0.18;
  group.add(bed);

  // --- テニスボール ---
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.085, 22, 16), std(0xffffff, { map: ballTex(), roughness: 0.9 }));
  ball.position.set(2.55, 0.086, -1.72); ball.castShadow = true; ball.receiveShadow = true; group.add(ball);
  for (const rot of [[0, 0, 0], [Math.PI / 2, 0.6, 0]]) {
    const seam = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.012, 6, 24, Math.PI), std(0xf6f6e8, { roughness: 0.9 }));
    seam.rotation.set(rot[0], rot[1], rot[2]); seam.position.copy(ball.position); seam.castShadow = true; group.add(seam);
  }

  // --- 窓ぎわの小さな植木鉢 ---
  const pot2 = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.28, 16), std(0xd9a680, { roughness: 0.85 }));
  pot2.position.set(0.5, 0.14, -2.72); pot2.castShadow = true; pot2.receiveShadow = true; group.add(pot2);
  const soil2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 16), std(0x5e4a38, { roughness: 1 }));
  soil2.position.set(0.5, 0.285, -2.72); group.add(soil2);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, rad = 0.05 + (i % 3) * 0.055;
    const lf = leafMesh(0.15, 0.085, greens[i % greens.length]);
    lf.position.set(0.5 + Math.cos(a) * rad, 0.38 + (i % 4) * 0.075, -2.72 + Math.sin(a) * rad);
    lf.rotation.y = -a; lf.rotation.z = 0.35 + (i % 3) * 0.14;
    group.add(lf);
  }

  function tick(t) {
    curtains[0].rotation.z = Math.sin(t * 0.7) * 0.006;
    curtains[1].rotation.z = Math.sin(t * 0.7 + 1.4) * 0.006;
  }

  return { group, catAnchor, tick, sillTop };
}

// ---------------- 散歩コース ----------------
export function buildWalk() {
  const group = new THREE.Group();
  group.name = 'walk';
  group.visible = false;

  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(90, 45), new THREE.MeshBasicMaterial({ map: walkBackdropTex(), toneMapped: false }));
  backdrop.position.set(0, 16, 44);
  backdrop.rotation.y = Math.PI;
  group.add(backdrop);

  const gt = grassTex();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 76), std(0xffffff, { map: gt, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-11.5, -0.012, 22);
  ground.receiveShadow = true;
  group.add(ground);
  // 海側の砂浜
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 76), std(0xe9d9b6, { roughness: 1 }));
  sand.rotation.x = -Math.PI / 2; sand.position.set(2.9, -0.008, 22); sand.receiveShadow = true; group.add(sand);
  const pt = pathTex(); pt.repeat.set(1, 7);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 56), std(0xffffff, { map: pt, roughness: 0.98 }));
  path.rotation.x = -Math.PI / 2; path.position.set(0, 0.004, 23); path.receiveShadow = true; group.add(path);
  // 海
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(90, 80), std(0x4f9fc4, { roughness: 0.28, metalness: 0.1 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(47.2, -0.12, 22); group.add(sea);
  const foamTex = grassTex();
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 76), new THREE.MeshBasicMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.5, depthWrite: false }));
  foam.rotation.x = -Math.PI / 2; foam.position.set(3.75, -0.06, 22); group.add(foam);

  // ガードレール（海側）
  const railMat = std(0xf2efe4, { roughness: 0.6 });
  for (let z = -5; z <= 42; z += 3.2) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.95, 8), railMat);
    p.position.set(3.28, 0.475, z); p.castShadow = true; group.add(p);
  }
  for (const y of [0.92, 0.56]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 48, 8), railMat);
    rail.rotation.x = Math.PI / 2; rail.position.set(3.28, y, 18.5); rail.castShadow = true; group.add(rail);
  }

  // 木・茂み・花（左側）
  const trunkMat = std(0x8b6b4d, { roughness: 0.9 });
  const leafMats = [0x6f9c5a, 0x7eab64, 0x5d8a4e, 0x8fb870].map((c) => std(c, { roughness: 0.92 }));
  const rr = rng(77);
  function tree(x, z, s = 1) {
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.16 * s, 1.9 * s, 8), trunkMat);
    tr.position.set(x, 0.95 * s, z); tr.castShadow = true; group.add(tr);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.IcosahedronGeometry((0.62 + rr() * 0.26) * s, 1), leafMats[Math.floor(rr() * leafMats.length)]);
      f.position.set(x + (rr() - 0.5) * 1.1 * s, (1.7 + rr() * 0.8) * s, z + (rr() - 0.5) * 1.0 * s);
      f.castShadow = true; group.add(f);
    }
  }
  tree(-5.2, 2.5, 1.0); tree(-4.4, 10.5, 1.25); tree(-6.5, 17, 1.1); tree(-4.8, 25, 1.3); tree(-7, 33, 1.2);
  tree(-3.9, -2.5, 0.9); tree(-1.8, 30, 0.9);
  for (let i = 0; i < 16; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32 + rr() * 0.24, 1), leafMats[i % 4]);
    b.position.set(-2.0 - rr() * 0.9, 0.22 + rr() * 0.1, 1.5 + i * 2.6 + rr() * 1.2);
    b.scale.y = 0.8; b.castShadow = true; b.receiveShadow = true; group.add(b);
  }
  // 遠くの丘
  for (const [x, z, sx, sy] of [[-13, 10, 9, 2.4], [-15, 26, 11, 3.2], [-9, 40, 8, 2.6], [-18, 36, 12, 3.6]]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), leafMats[2]);
    hill.scale.set(sx, sy, 6); hill.position.set(x, -0.05, z); hill.receiveShadow = true; group.add(hill);
  }

  const flowerCols = [0xfff2f0, 0xffd76a, 0xffb3c6, 0xfff7fa];
  function flower(x, z, s = 1) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.24 * s, 5), std(0x6f9a57));
    stem.position.set(x, 0.12 * s, z); group.add(stem);
    const c = flowerCols[Math.floor(rr() * flowerCols.length)];
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.055 * s, 0), std(c, { roughness: 0.7, emissive: c, emissiveIntensity: 0.08 }));
    head.position.set(x, 0.25 * s, z); group.add(head);
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.025 * s, 6, 5), std(0xffd34f));
    center.position.set(x, 0.27 * s, z); group.add(center);
  }
  for (let i = 0; i < 46; i++) {
    flower(-1.7 - rr() * 5.5, 0 + rr() * 38, 0.8 + rr() * 0.9);
  }
  // 野花スポットの主役クラスタ
  for (let i = 0; i < 16; i++) {
    const a = i * 2.399, rad = 0.18 + Math.sqrt(i) * 0.13;
    flower(-1.45 + Math.cos(a) * rad, 12 + Math.sin(a) * rad, 1.5 + (i % 3) * 0.25);
  }

  // 貝がらスポット
  const shell = new THREE.Group();
  const shellBase = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xffe3d5, { roughness: 0.55 }));
  shellBase.scale.set(1, 0.42, 0.92); shellBase.castShadow = true; shell.add(shellBase);
  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.13 + Math.abs(i) * 0.035, 0.012, 6, 14, Math.PI), std(0xf7c6b4, { roughness: 0.5 }));
    rib.rotation.x = Math.PI / 2; rib.rotation.z = i * 0.42; rib.position.set(0, 0.035, 0.02); rib.scale.set(0.75, 1, 1);
    shell.add(rib);
  }
  shell.position.set(1.75, 0.03, 6.0); shell.rotation.y = 0.8; group.add(shell);

  // ベンチ（灯台ビュースポット）
  const bench = new THREE.Group();
  for (const dz of [-0.16, 0, 0.16]) bench.add(box(1.25, 0.04, 0.12, std(0xc79b6a, { roughness: 0.8 }), 0, 0.44, dz));
  for (const dz of [-0.18, 0.18]) {
    bench.add(box(0.07, 0.44, 0.07, std(0xb98c5d), -0.5, 0.22, dz));
    bench.add(box(0.07, 0.44, 0.07, std(0xb98c5d), 0.5, 0.22, dz));
  }
  for (const dz of [0.16, 0.24]) bench.add(box(1.25, 0.12, 0.035, std(0xc79b6a, { roughness: 0.8 }), 0, 0.62 + (dz - 0.16) * 1.5, -0.22 - (dz - 0.16) * 0.25));
  bench.position.set(-2.1, 0, 18.5); bench.rotation.y = 0.45; bench.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); group.add(bench);

  // 灯台（右手前の岬に）
  const lh = new THREE.Group();
  const lhWhite = std(0xf7f4ec, { roughness: 0.7 });
  const lhRed = std(0xd96457, { roughness: 0.65 });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.05, 4.4, 20), lhWhite);
  tower.position.y = 2.2; lh.add(tower);
  for (const y of [1.45, 3.0]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.88 - y * 0.045, 0.94 - y * 0.045, 0.42, 20), lhRed);
    band.position.y = y; lh.add(band);
  }
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.18, 20), std(0x5b6a74, { roughness: 0.6 }));
  deck.position.y = 4.45; lh.add(deck);
  const lampRoom = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.62, 14), std(0xffe89a, { roughness: 0.3, emissive: 0xffd766, emissiveIntensity: 0.6 }));
  lampRoom.position.y = 4.86; lh.add(lampRoom);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.72, 0.6, 16), lhRed);
  cap.position.y = 5.48; lh.add(cap);
  lh.position.set(7.6, 0.3, 32);
  lh.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  group.add(lh);
  const cape = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x7fa16a, { roughness: 1 }));
  cape.scale.set(5.2, 0.85, 5.4); cape.position.set(7.2, -0.05, 31.5); cape.receiveShadow = true; group.add(cape);
  for (let i = 0; i < 7; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + rr() * 0.34, 0), std(0x9aa3a0, { roughness: 0.95 }));
    rock.position.set(3.6 + rr() * 1.8, -0.02, 27 + rr() * 8); rock.rotation.set(rr() * 3, rr() * 3, rr() * 3);
    rock.castShadow = true; rock.receiveShadow = true; group.add(rock);
  }

  // 発見スポット
  const mTex = markerTex();
  const spotDefs = [
    { id: 'shell', name: '貝がら', z: 6.0, x: 1.78, y: 0.62, hint: '海辺でひろった 貝がら' },
    { id: 'flowers', name: '野花', z: 12.0, x: -1.45, y: 0.86, hint: '風にゆれる 小さな花たち' },
    { id: 'lighthouse', name: '灯台', z: 18.4, x: 1.1, y: 1.05, hint: '海の向こうに 灯台が見える' },
  ];
  const spots = [];
  for (const d of spotDefs) {
    const holder = new THREE.Group();
    holder.position.set(d.x, d.y, d.z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.022, 8, 32), new THREE.MeshBasicMaterial({ color: 0xfff3b8, transparent: true, opacity: 0.9, toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    holder.add(ring);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: mTex, transparent: true, depthWrite: false, depthTest: true, toneMapped: false }));
    sprite.scale.set(0.62, 0.62, 1);
    holder.add(sprite);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), std(0xfffdf0, { emissive: 0xffe58a, emissiveIntensity: 0.8 }));
    pupil.position.y = 0.05; holder.add(pupil);
    group.add(holder);
    spots.push({ ...d, holder, ring, sprite, done: false, baseY: d.y, worldPos: new THREE.Vector3(d.x, d.y, d.z) });
  }

  function tick(t, activeIndex = -1) {
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      s.holder.visible = !s.done;
      if (s.done) continue;
      s.holder.position.y = s.baseY + Math.sin(t * 2.1 + i * 1.7) * 0.07;
      s.worldPos.set(s.x, s.holder.position.y, s.z);
      s.ring.rotation.z = t * 0.8 + i;
      const pulse = i === activeIndex ? 1.35 + Math.sin(t * 6) * 0.12 : 1;
      s.sprite.scale.setScalar(0.62 * pulse);
      s.ring.scale.setScalar(i === activeIndex ? 1.15 + Math.sin(t * 6) * 0.08 : 0.85);
    }
  }

  return { group, spots, tick };
}
