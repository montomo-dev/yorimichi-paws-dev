// 手続き生成のキャンバステクスチャ。外部画像・通信に依存しない。
import * as THREE from './vendor/three.module.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true, filter = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  if (!filter) { t.magFilter = THREE.NearestFilter; }
  return t;
}

export function woodFloorTex() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(11);
    const rows = 8;
    const rh = h / rows;
    for (let i = 0; i < rows; i++) {
      const shade = 12 * (r() - 0.5);
      const base = [214 + shade, 172 + shade, 122 + shade * 0.8];
      const offs = Math.floor(r() * w);
      g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      g.fillRect(0, i * rh, w, rh);
      const joints = [0, (w * 0.5 + (r() - 0.5) * 200 + w) % w];
      for (let k = 0; k < 2; k++) {
        const x0 = (joints[k] + offs) % w;
        const len = 230 + r() * 200;
        const tone = 8 * (r() - 0.5);
        g.fillStyle = `rgb(${base[0] + tone},${base[1] + tone},${base[2] + tone * 0.7})`;
        g.fillRect(x0, i * rh, len, rh);
        if (x0 + len > w) g.fillRect(x0 - w, i * rh, len, rh);
      }
      // 木目
      for (let gN = 0; gN < 16; gN++) {
        const y = i * rh + 6 + r() * (rh - 12);
        const x = r() * w;
        g.strokeStyle = `rgba(120,80,45,${0.05 + r() * 0.07})`;
        g.lineWidth = 0.6 + r() * 1.2;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + 40, y + (r() - 0.5) * 6, x + 90, y + (r() - 0.5) * 6, x + 150, y);
        g.stroke();
      }
      g.fillStyle = 'rgba(104,70,40,0.34)';
      g.fillRect(0, i * rh, w, 1.5);
      // 板の継ぎ目
      g.fillStyle = 'rgba(104,70,40,0.3)';
      const offsJ = Math.floor(r() * w);
      g.fillRect(offsJ, i * rh, 1.5, rh);
      g.fillRect((offsJ + w * 0.5 + 60) % w, i * rh, 1.5, rh);
      // やわらかいハイライト
      g.fillStyle = 'rgba(255,235,205,0.06)';
      g.fillRect(0, i * rh + 2, w, rh * 0.35);
    }
  }, { repeat: [2.2, 1.8] });
}

export function wallTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#eee6da';
    g.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let i = 0; i < 2600; i++) {
      const a = 0.02 + r() * 0.035;
      g.fillStyle = r() > 0.5 ? `rgba(255,252,246,${a})` : `rgba(150,135,115,${a})`;
      const s = 1 + r() * 2.4;
      g.fillRect(r() * w, r() * h, s, s);
    }
    // やわらかい縦の陰影
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,250,240,0.10)');
    gr.addColorStop(1, 'rgba(120,100,80,0.05)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: [2.5, 1.5] });
}

export function rugTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(21);
    g.fillStyle = '#9db2c8';
    g.fillRect(0, 0, w, h);
    // 織り目
    for (let y = 0; y < h; y += 4) {
      g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.05})`;
      g.fillRect(0, y, w, 1.5);
      g.fillStyle = 'rgba(60,84,110,0.10)';
      g.fillRect(0, y + 2, w, 1.5);
    }
    for (let x = 0; x < w; x += 6) {
      g.fillStyle = 'rgba(70,96,124,0.08)';
      g.fillRect(x, 0, 1.5, h);
    }
    for (let i = 0; i < 500; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(220,232,244,0.14)' : 'rgba(80,104,132,0.12)';
      g.fillRect(r() * w, r() * h, 2 + r() * 3, 1 + r() * 2);
    }
  }, { repeat: [7, 5] });
}

export function cushionTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e9e3d6';
    g.fillRect(0, 0, w, h);
    const cols = ['#6c8aa8', '#e9e3d6', '#d9a45f', '#e9e3d6'];
    const bw = w / 16;
    for (let i = 0; i < 16; i++) {
      g.fillStyle = cols[i % cols.length];
      g.fillRect(i * bw, 0, bw, h);
    }
    for (let i = 0; i < 400; i++) {
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 6);
    }
  }, { repeat: [1, 1] });
}

export function basketTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#c8a577'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 16) {
        const off = (Math.floor(y / 8) % 2) * 8;
        g.fillStyle = (Math.floor((x + off) / 16) % 2) ? '#b08c5e' : '#d4b385';
        g.fillRect(x + off, y, 15, 7);
        g.fillStyle = 'rgba(90,64,36,0.3)';
        g.fillRect(x + off, y + 7, 15, 1);
      }
    }
  }, { repeat: [1, 1] });
}

export function seasideViewTex() {
  return canvasTex(512, 384, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#8ec4ea');
    sky.addColorStop(1, '#e6f2fa');
    g.fillStyle = sky; g.fillRect(0, 0, w, h * 0.62);
    const r = rng(7);
    // 雲
    for (let i = 0; i < 8; i++) {
      const cx = r() * w, cy = 20 + r() * h * 0.3, cw = 50 + r() * 80;
      g.fillStyle = 'rgba(255,255,255,0.7)';
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        g.ellipse(cx + (k - 2) * cw * 0.2, cy + Math.sin(k) * 6, cw * 0.28, cw * 0.13, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    // 遠い街並み
    g.fillStyle = '#c3d0da';
    let x = 0;
    while (x < w) {
      const bw = 22 + r() * 44, bh = 26 + r() * 62;
      g.fillStyle = r() > 0.5 ? '#c9d4dd' : '#b9c7d3';
      g.fillRect(x, h * 0.56 - bh, bw, bh + 24);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      for (let wy = h * 0.56 - bh + 6; wy < h * 0.56 - 6; wy += 9) {
        for (let wx = x + 4; wx < x + bw - 4; wx += 8) g.fillRect(wx, wy, 4, 5);
      }
      x += bw + 3 + r() * 10;
    }
    // 海
    const sea = g.createLinearGradient(0, h * 0.58, 0, h);
    sea.addColorStop(0, '#7fbdd6');
    sea.addColorStop(1, '#4b94b4');
    g.fillStyle = sea; g.fillRect(0, h * 0.58, w, h * 0.42);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 50; i++) g.fillRect(r() * w, h * 0.6 + r() * h * 0.36, 8 + r() * 26, 1.4);
    // 緑
    for (let i = 0; i < 5; i++) {
      const tx = r() * w, ty = h * 0.6;
      g.fillStyle = '#8fae83';
      g.beginPath(); g.ellipse(tx, ty, 34 + r() * 34, 12 + r() * 10, 0, 0, Math.PI * 2); g.fill();
    }
  }, { repeat: [1, 1] });
}

export function walkBackdropTex() {
  return canvasTex(1024, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.66);
    sky.addColorStop(0, '#7fb9e6');
    sky.addColorStop(0.55, '#bfe0f4');
    sky.addColorStop(1, '#f2f7f2');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const r = rng(31);
    for (let i = 0; i < 14; i++) {
      const cx = r() * w, cy = 30 + r() * h * 0.36, cw = 80 + r() * 150;
      for (let k = 0; k < 6; k++) {
        g.fillStyle = `rgba(255,255,255,${0.35 + r() * 0.35})`;
        g.beginPath();
        g.ellipse(cx + (k - 2.5) * cw * 0.2, cy + Math.sin(k * 1.7) * 12, cw * 0.3, cw * 0.12, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    // 入道雲
    for (let k = 0; k < 9; k++) {
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.ellipse(760 + (k % 3) * 46, 150 - Math.floor(k / 3) * 34, 78, 40, 0, 0, Math.PI * 2);
      g.fill();
    }
    // 遠い島
    g.fillStyle = '#9dbfc9';
    g.beginPath();
    g.moveTo(0, h * 0.66);
    g.quadraticCurveTo(120, h * 0.54, 260, h * 0.63);
    g.quadraticCurveTo(390, h * 0.57, 520, h * 0.66);
    g.closePath(); g.fill();
    g.fillStyle = '#8fb3c0';
    g.beginPath();
    g.moveTo(620, h * 0.66);
    g.quadraticCurveTo(760, h * 0.58, 900, h * 0.66);
    g.closePath(); g.fill();
    // 海
    const sea = g.createLinearGradient(0, h * 0.64, 0, h);
    sea.addColorStop(0, '#8ec9df');
    sea.addColorStop(0.4, '#5da8cb');
    sea.addColorStop(1, '#3b88ae');
    g.fillStyle = sea; g.fillRect(0, h * 0.65, w, h * 0.35);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 180; i++) {
      const yy = h * 0.66 + r() * h * 0.32;
      g.fillRect(r() * w, yy, 10 + r() * 40, 1.2 + r() * 1.5);
    }
    // 太陽のきらめき
    const gl = g.createLinearGradient(0, h * 0.65, 0, h);
    gl.addColorStop(0, 'rgba(255,244,205,0.55)');
    gl.addColorStop(1, 'rgba(255,244,205,0)');
    g.fillStyle = gl;
    g.beginPath(); g.moveTo(700, h * 0.65); g.lineTo(860, h * 0.65); g.lineTo(940, h); g.lineTo(620, h); g.closePath(); g.fill();
  }, { repeat: [1, 1] });
}

export function pathTex() {
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#e3d3b4'; g.fillRect(0, 0, w, h);
    const r = rng(17);
    for (let i = 0; i < 2200; i++) {
      g.fillStyle = r() > 0.5 ? `rgba(255,246,225,${0.1 + r() * 0.18})` : `rgba(140,116,82,${0.05 + r() * 0.14})`;
      const s = 1 + r() * 3;
      g.beginPath(); g.ellipse(r() * w, r() * h, s * 1.6, s, r() * 3, 0, Math.PI * 2); g.fill();
    }
    // 両端をやわらかく
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(150,124,86,0.4)');
    gr.addColorStop(0.12, 'rgba(150,124,86,0)');
    gr.addColorStop(0.88, 'rgba(150,124,86,0)');
    gr.addColorStop(1, 'rgba(150,124,86,0.4)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: [1, 6] });
}

export function grassTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#9fc27c'; g.fillRect(0, 0, w, h);
    const r = rng(41);
    for (let i = 0; i < 2600; i++) {
      const x = r() * w, y = r() * h;
      g.strokeStyle = r() > 0.5 ? `rgba(196,224,150,${0.22 + r() * 0.25})` : `rgba(88,130,72,${0.18 + r() * 0.26})`;
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 5); g.stroke();
    }
  }, { repeat: [8, 24] });
}

export function frameArtTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f4efe4'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#bfe0f0'; g.fillRect(22, 22, w - 44, 130);
    g.fillStyle = '#f7f2e4'; g.beginPath(); g.arc(176, 66, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7fb9cf'; g.fillRect(22, 140, w - 44, 60);
    g.fillStyle = '#e7dcc6'; g.beginPath();
    g.moveTo(22, 200); g.quadraticCurveTo(96, 150, 170, 200); g.lineTo(170, 214); g.lineTo(22, 214); g.fill();
    // 灯台
    g.fillStyle = '#fbfaf5'; g.fillRect(148, 112, 26, 84);
    g.fillStyle = '#d86a5c'; g.fillRect(148, 134, 26, 14); g.fillRect(148, 162, 26, 14);
    g.fillStyle = '#5f6f7a'; g.fillRect(144, 102, 34, 12); g.fillRect(153, 86, 16, 18);
    g.fillStyle = '#ffe28a'; g.beginPath(); g.arc(161, 96, 6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#cbb99d'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28);
  }, { repeat: [1, 1] });
}

export function ballTex() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#d8e24a'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(0, 10, w, 14);
    g.strokeStyle = '#f6f7e8'; g.lineWidth = 9;
    for (let x = -40; x < w + 40; x += 64) {
      g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + 42, h / 2, x, h); g.stroke();
    }
  }, { repeat: [1, 1] });
}

export function ballSeamTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#f8f8ec'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d9dfbf'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  }, { repeat: [1, 1] });
}

// パーティクル用のやわらかいスプライト
export function particleTex(kind) {
  return canvasTex(96, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineJoin = 'round';
    if (kind === 'heart') {
      g.save();
      g.translate(w / 2, h / 2 + 4);
      g.scale(1.55, 1.55);
      g.beginPath();
      g.moveTo(0, 16);
      g.bezierCurveTo(-30, -6, -21, -30, 0, -13);
      g.bezierCurveTo(21, -30, 30, -6, 0, 16);
      g.closePath();
      g.fillStyle = '#ff86ab';
      g.fill();
      g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.stroke();
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.beginPath(); g.ellipse(37, 34, 5, 8, -0.5, 0, Math.PI * 2); g.fill();
    } else if (kind === 'note') {
      g.save();
      g.translate(w / 2, h / 2);
      g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.fillStyle = '#ff93bd';
      const draw = () => {
        g.beginPath(); g.ellipse(-14, 22, 13, 9, -0.4, 0, Math.PI * 2); g.fill(); g.stroke();
        g.beginPath(); g.ellipse(18, 14, 13, 9, -0.4, 0, Math.PI * 2); g.fill(); g.stroke();
        g.lineWidth = 7; g.beginPath(); g.moveTo(-2, 20); g.lineTo(-2, -26); g.moveTo(30, 12); g.lineTo(30, -32); g.stroke();
        g.lineWidth = 10; g.beginPath(); g.moveTo(-3, -27); g.lineTo(31, -33); g.stroke();
      };
      draw();
      g.restore();
    } else if (kind === 'sparkle') {
      g.save();
      g.translate(w / 2, h / 2);
      g.fillStyle = '#fff6c9';
      g.strokeStyle = '#ffffff'; g.lineWidth = 4;
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, rad = i % 2 === 0 ? 34 : 10;
        g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      g.closePath(); g.fill(); g.stroke();
      g.restore();
    } else {
      // paw print
      g.save(); g.translate(w / 2, h / 2);
      g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(0, 10, 20, 16, 0, 0, Math.PI * 2); g.fill();
      for (const [px, py] of [[-22, -8], [-8, -22], [8, -22], [22, -8]]) {
        g.beginPath(); g.ellipse(px, py, 9, 11, 0, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
  }, { repeat: [1, 1] });
}

export function markerTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const gr = g.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, 60);
    gr.addColorStop(0, 'rgba(255,250,220,0.95)');
    gr.addColorStop(0.5, 'rgba(255,225,140,0.55)');
    gr.addColorStop(1, 'rgba(255,225,140,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff'; g.lineWidth = 7;
    g.beginPath(); g.arc(w / 2, h / 2, 34, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff3b8';
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, rad = i % 2 === 0 ? 24 : 8;
      g.lineTo(w / 2 + Math.cos(a) * rad, h / 2 + Math.sin(a) * rad);
    }
    g.closePath(); g.fill();
  }, { repeat: [1, 1] });
}
