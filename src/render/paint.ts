import * as THREE from "three";

export const rng = (seed: number) => {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

const cache = new Map<string, THREE.CanvasTexture>();

export const ctex = (
  key: string,
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, r: () => number) => void,
  maxAniso = 8,
) => {
  let t = cache.get(key);
  if (!t) {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    draw(cv.getContext("2d")!, rng(key.length * 131 + key.charCodeAt(0)));
    t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.userData = { paintKey: key };
    cache.set(key, t);
  }
  return t;
};

export const rep = (t: THREE.Texture, x: number, y: number) => {
  const c = t.clone();
  c.repeat.set(x, y);
  c.userData = { isRepClone: true, sourceKey: t.userData?.paintKey };
  c.needsUpdate = true;
  return c;
};

function releaseCanvasTexture(t: THREE.Texture) {
  const img = t.image as HTMLCanvasElement | undefined;
  t.dispose();
  if (img && typeof HTMLCanvasElement !== "undefined" && img instanceof HTMLCanvasElement) {
    img.width = 0;
    img.height = 0;
  }
}

function collectUsedTextureKeys(scene: THREE.Scene): { texs: Set<THREE.Texture>; keys: Set<string> } {
  const texs = new Set<THREE.Texture>();
  const keys = new Set<string>();
  scene.traverse((obj) => {
    const m = obj as THREE.Mesh | THREE.Sprite;
    const matOrArr = m.material;
    if (!matOrArr) return;
    const mats = Array.isArray(matOrArr) ? matOrArr : [matOrArr];
    for (const mt of mats) {
      const rec = mt as unknown as Record<string, unknown>;
      for (const k of ["map", "alphaMap", "bumpMap", "normalMap", "roughnessMap", "emissiveMap"]) {
        const tx = rec[k] as THREE.Texture | undefined;
        if (tx && tx.isTexture) {
          texs.add(tx);
          if (tx.userData?.paintKey) keys.add(String(tx.userData.paintKey));
          if (tx.userData?.sourceKey) keys.add(String(tx.userData.sourceKey));
        }
      }
    }
  });
  return { texs, keys };
}

/** Remove an Object3D subtree and dispose all geometries, materials, and unreferenced textures/canvases */
export function disposeSceneObject(root: THREE.Object3D | null | undefined, activeScene?: THREE.Scene) {
  if (!root) return;
  root.parent?.remove(root);

  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const m = obj as THREE.Mesh | THREE.Points | THREE.Sprite;
    if (m.geometry) geos.add(m.geometry);
    if (m.material) {
      const arr = Array.isArray(m.material) ? m.material : [m.material];
      for (const mt of arr) {
        mats.add(mt);
        const rec = mt as unknown as Record<string, unknown>;
        for (const k of ["map", "alphaMap", "bumpMap", "normalMap", "roughnessMap", "emissiveMap"]) {
          const tx = rec[k] as THREE.Texture | undefined;
          if (tx && tx.isTexture) texs.add(tx);
        }
      }
    }
  });

  for (const g of geos) g.dispose();
  for (const mt of mats) mt.dispose();

  const stillUsed = activeScene ? collectUsedTextureKeys(activeScene) : null;
  for (const tx of texs) {
    if (tx.userData?.isRepClone) {
      tx.dispose();
      const srcKey = tx.userData.sourceKey as string | undefined;
      if (srcKey && (!stillUsed || !stillUsed.keys.has(srcKey))) {
        const base = cache.get(srcKey);
        if (base) {
          cache.delete(srcKey);
          releaseCanvasTexture(base);
        }
      }
    } else if (tx.userData?.paintKey) {
      const pKey = String(tx.userData.paintKey);
      if (!stillUsed || !stillUsed.keys.has(pKey)) {
        cache.delete(pKey);
        releaseCanvasTexture(tx);
      }
    } else if (!stillUsed || !stillUsed.texs.has(tx)) {
      tx.dispose();
    }
  }
}

/** Dispose every cached texture & zero its backing canvas */
export function disposePaintCache() {
  for (const t of cache.values()) {
    releaseCanvasTexture(t);
  }
  cache.clear();
}

const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length) % a.length];
const _jc = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };

const jit = (r: () => number, hex: string, dv = 0.1, dh = 5, ds = 0.15) => {
  _jc.set(hex).getHSL(_hsl);
  const k = (a: number) => 1 + (r() * 2 - 1) * a;
  _jc.setHSL(
    (_hsl.h + ((r() * 2 - 1) * dh) / 360 + 1) % 1,
    Math.min(1, _hsl.s * k(ds)),
    Math.min(0.97, _hsl.l * k(dv)),
  );
  return "#" + _jc.getHexString();
};

const TAU = Math.PI * 2;
const rr = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, k: number) => {
  k = Math.max(0, Math.min(k, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
};

const blotch = (g: CanvasRenderingContext2D, x: number, y: number, rad: number, sx: number, rgb: string, a: number) => {
  g.save();
  g.translate(x, y);
  g.scale(sx, 1);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad);
  gr.addColorStop(0, `rgba(${rgb},${a})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(-rad, -rad, rad * 2, rad * 2);
  g.restore();
};

/** 1920s Shibuya brick plaza texture */
export const plazaBrickHD = () =>
  ctex("plazaBrickHD", 1024, 1024, (g, r) => {
    const S = 1024;
    g.fillStyle = "#8a7562";
    g.fillRect(0, 0, S, S);
    const cols = ["#c77a58", "#bc6d4c", "#d08864", "#b46748", "#c48466", "#aa6247"];
    const rows = 16;
    const colsCount = 8;
    const rh = S / rows;
    const rw = S / colsCount;
    for (let row = 0; row < rows; row++) {
      const off = (row % 2) * (rw * 0.5);
      for (let col = -1; col <= colsCount; col++) {
        const x = col * rw + off + 2;
        const y = row * rh + 2;
        const c = jit(r, pick(r, cols), 0.14, 6, 0.15);
        rr(g, x, y, rw - 4, rh - 4, 4);
        g.fillStyle = c;
        g.fill();
        g.fillStyle = "rgba(255,240,220,0.16)";
        g.fillRect(x + 3, y + 1, rw - 10, 4);
        g.fillStyle = "rgba(55,30,22,0.16)";
        g.fillRect(x + 3, y + rh - 9, rw - 10, 4);
      }
    }
    for (let i = 0; i < 24; i++) {
      blotch(g, r() * S, r() * S, 40 + r() * 90, 1.3, r() > 0.5 ? "75,50,35" : "245,220,185", 0.09);
    }
  });

/** Ashlar station foundation & quay stone */
export const stoneHD = (key = "stationStone", cols = ["#d4c5aa", "#c8b89b", "#ddd0b8", "#bfb094"], mortar = "#92836d") =>
  ctex(key, 1024, 1024, (g, r) => {
    const S = 1024;
    const RH = 128;
    const J = 6;
    g.fillStyle = mortar;
    g.fillRect(0, 0, S, S);
    for (let row = 0; row < S / RH; row++) {
      const y = row * RH;
      let x = (row % 2) * 110;
      while (x < S + 160) {
        const w = 180 + r() * 110;
        const c = jit(r, pick(r, cols), 0.1, 4, 0.14);
        rr(g, x + J / 2, y + J / 2, w - J, RH - J, 4);
        g.fillStyle = c;
        g.fill();
        g.fillStyle = "rgba(255,250,240,0.2)";
        g.fillRect(x + 6, y + 4, w - 12, 5);
        g.fillStyle = "rgba(70,58,45,0.14)";
        g.fillRect(x + 6, y + RH - 9, w - 12, 4);
        x += w;
      }
    }
    for (let i = 0; i < 16; i++) {
      blotch(g, r() * S, r() * S, 50 + r() * 110, 1.4, "95,78,56", 0.08);
    }
  });

/** Warm Taisho cedar timber & plank texture */
export const cedarPlankHD = (key = "cedarHD", base = "#8b5736") =>
  ctex(key, 512, 512, (g, r) => {
    const S = 512;
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 8; i++) {
      const y = i * 64;
      g.fillStyle = jit(r, base, 0.08, 3, 0.1);
      g.fillRect(0, y, S, 62);
      g.fillStyle = "rgba(40,20,10,0.5)";
      g.fillRect(0, y + 61, S, 3);
      g.strokeStyle = "rgba(50,25,12,0.22)";
      g.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) {
        const gy = y + 10 + r() * 44;
        g.beginPath();
        g.moveTo(0, gy);
        g.bezierCurveTo(170, gy + 5, 340, gy - 5, S, gy);
        g.stroke();
      }
    }
  });

/** Cream Japanese station plaster facade with wooden lattice & warm arched windows */
export const stationWallHD = () =>
  ctex("stationWallHD", 1024, 512, (g, r) => {
    const W = 1024;
    const H = 512;
    g.fillStyle = "#eadbc1";
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 25; i++) {
      blotch(g, r() * W, r() * H, 40 + r() * 70, 1.4, "165,135,100", 0.07);
    }
    // Lower wainscoting cedar boards
    g.fillStyle = "#6e462d";
    g.fillRect(0, H * 0.68, W, H * 0.32);
    for (let x = 0; x < W; x += 28) {
      g.fillStyle = "rgba(30,15,8,0.35)";
      g.fillRect(x, H * 0.68, 2, H * 0.32);
    }
    // Vertical timber posts
    g.fillStyle = "#563521";
    for (let x = 0; x <= W; x += 128) {
      g.fillRect(x - 8, 0, 16, H);
    }
    g.fillRect(0, 0, W, 18);
    g.fillRect(0, H * 0.66, W, 16);
    // Warm-paned station windows
    for (let i = 0; i < 4; i++) {
      const cx = 128 + i * 256;
      const wx = cx - 54;
      const wy = 95;
      const ww = 108;
      const wh = 190;
      g.fillStyle = "#f7f0e0";
      g.fillRect(wx - 8, wy - 8, ww + 16, wh + 16);
      const gr = g.createLinearGradient(0, wy, 0, wy + wh);
      gr.addColorStop(0, "#ffe49e");
      gr.addColorStop(0.55, "#7e9ad0");
      gr.addColorStop(1, "#4e649c");
      g.fillStyle = gr;
      g.fillRect(wx, wy, ww, wh);
      g.fillStyle = "rgba(255,255,255,0.45)";
      g.beginPath();
      g.moveTo(wx + 8, wy + wh * 0.5);
      g.lineTo(wx + ww * 0.55, wy + 8);
      g.lineTo(wx + ww * 0.75, wy + 8);
      g.lineTo(wx + 8, wy + wh * 0.72);
      g.fill();
      g.fillStyle = "#f7f0e0";
      g.fillRect(cx - 3, wy, 6, wh);
      g.fillRect(wx, wy + wh * 0.38, ww, 5);
      g.fillRect(wx, wy + wh * 0.72, ww, 5);
      g.strokeStyle = "#241726";
      g.lineWidth = 3;
      g.strokeRect(wx - 8, wy - 8, ww + 16, wh + 16);
    }
  });

/** Kawara Japanese clay roof tiles */
export const kawaraRoofHD = (col = "#464d5d") =>
  ctex("kawara_" + col, 1024, 1024, (g, r) => {
    const S = 1024;
    const C = 64;
    const TW = 64;
    g.fillStyle = col;
    g.fillRect(0, 0, S, S);
    for (let row = 0; row < S / C; row++) {
      const y = row * C;
      const off = (row % 2) * (TW * 0.5);
      for (let i = -1; i < S / TW + 1; i++) {
        const x = i * TW + off;
        const gr = g.createLinearGradient(x, 0, x + TW, 0);
        gr.addColorStop(0, "rgba(230,240,255,0.16)");
        gr.addColorStop(0.5, "rgba(0,0,0,0)");
        gr.addColorStop(1, "rgba(18,22,30,0.28)");
        g.fillStyle = gr;
        g.fillRect(x, y, TW, C);
        g.fillStyle = "rgba(18,22,30,0.35)";
        g.fillRect(x, y, 2, C);
      }
      g.fillStyle = "rgba(220,235,250,0.18)";
      g.fillRect(0, y + C - 9, S, 3);
      g.fillStyle = "rgba(15,18,26,0.42)";
      g.fillRect(0, y + C - 5, S, 5);
    }
    for (let i = 0; i < 16; i++) blotch(g, r() * S, r() * S, 60 + r() * 90, 1.4, "35,40,52", 0.1);
  });

/** Lush painted grass for suburban yard & park backdrop */
export const grassHD = () =>
  ctex("hachiGrassHD", 1024, 1024, (g, r) => {
    const S = 1024;
    g.fillStyle = "#70b040";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 18; i++) {
      blotch(g, r() * S, r() * S, 110 + r() * 200, 1.3, r() > 0.5 ? "142,198,82" : "88,150,48", 0.34);
    }
    g.lineWidth = 2;
    g.lineCap = "round";
    for (let i = 0; i < 1100; i++) {
      const x = r() * S;
      const y = r() * S;
      const h = 7 + r() * 14;
      g.strokeStyle = r() < 0.4 ? "rgba(165,218,98,0.38)" : "rgba(74,132,38,0.45)";
      g.beginPath();
      g.moveTo(x - 3, y - h);
      g.lineTo(x, y);
      g.lineTo(x + 3, y - h * 0.85);
      g.stroke();
    }
  });

/** Vintage cream station clock dial (hands are 3D meshes in front of it) */
export const clockFaceTex = () =>
  ctex("clockFaceHD", 512, 512, (g) => {
    g.fillStyle = "#fbf3df";
    g.beginPath();
    g.arc(256, 256, 250, 0, TAU);
    g.fill();
    g.strokeStyle = "#241726";
    g.lineWidth = 14;
    g.stroke();
    g.strokeStyle = "#c4a365";
    g.lineWidth = 6;
    g.beginPath();
    g.arc(256, 256, 224, 0, TAU);
    g.stroke();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU - Math.PI / 2;
      const major = i % 5 === 0;
      const r0 = major ? 186 : 204;
      const r1 = 216;
      g.strokeStyle = "#241726";
      g.lineWidth = major ? 7 : 3;
      g.beginPath();
      g.moveTo(256 + Math.cos(a) * r0, 256 + Math.sin(a) * r0);
      g.lineTo(256 + Math.cos(a) * r1, 256 + Math.sin(a) * r1);
      g.stroke();
    }
    g.fillStyle = "#241726";
    g.font = "bold 40px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let h = 1; h <= 12; h++) {
      const a = (h / 12) * TAU - Math.PI / 2;
      g.fillText(String(h), 256 + Math.cos(a) * 150, 256 + Math.sin(a) * 150);
    }
  });

/** Shibuya Station signboard ("渋谷駅") */
export const shibuyaSignTex = () =>
  ctex("shibuyaSign", 512, 160, (g) => {
    g.fillStyle = "#f4ebd6";
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = "#241726";
    g.lineWidth = 10;
    g.strokeRect(8, 8, 496, 144);
    g.strokeStyle = "#7a4a2a";
    g.lineWidth = 4;
    g.strokeRect(20, 20, 472, 120);
    g.fillStyle = "#241726";
    g.font = "bold 74px 'Hiragino Mincho ProN', 'Yu Mincho', Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("渋 谷 駅", 256, 76);
    g.font = "bold 18px Georgia, serif";
    g.fillStyle = "#6c4832";
    g.fillText("SHIBUYA STATION", 256, 124);
  });

/** 1920s Japanese train carriage side livery */
export const trainCarTex = () =>
  ctex("trainCarTex", 1024, 512, (g) => {
    g.fillStyle = "#31543d";
    g.fillRect(0, 0, 1024, 512);
    // Warm cream upper window band
    g.fillStyle = "#e6d8b8";
    g.fillRect(0, 72, 1024, 210);
    // Brass pinstripe
    g.fillStyle = "#d4a84c";
    g.fillRect(0, 68, 1024, 8);
    g.fillRect(0, 282, 1024, 8);
    g.fillRect(0, 440, 1024, 12);
    // Windows
    for (let i = 0; i < 6; i++) {
      const x = 44 + i * 162;
      rr(g, x, 94, 118, 160, 14);
      const gr = g.createLinearGradient(0, 94, 0, 254);
      gr.addColorStop(0, "#ffe8a6");
      gr.addColorStop(1, "#c89050");
      g.fillStyle = gr;
      g.fill();
      g.strokeStyle = "#241726";
      g.lineWidth = 6;
      g.stroke();
      g.fillStyle = "rgba(255,255,255,0.45)";
      g.fillRect(x + 14, 108, 14, 120);
    }
  });

/** 1932 Tokyo Newspaper front page sharing Hachiko's story */
export const newspaperTex = () =>
  ctex("hachiNewspaper", 768, 1024, (g) => {
    g.fillStyle = "#efe3c4";
    g.fillRect(0, 0, 768, 1024);
    g.strokeStyle = "#241726";
    g.lineWidth = 10;
    g.strokeRect(18, 18, 732, 988);
    g.fillStyle = "#241726";
    g.fillRect(38, 42, 692, 92);
    g.fillStyle = "#efe3c4";
    g.font = "bold 46px Georgia, serif";
    g.textAlign = "center";
    g.fillText("TOKYO ASAHI SHIMBUN", 384, 102);

    g.fillStyle = "#8a2b2b";
    g.font = "bold 58px Georgia, serif";
    g.fillText("FAITHFUL HACHIKO", 384, 212);
    g.fillStyle = "#241726";
    g.font = "bold 36px Georgia, serif";
    g.fillText("NINE YEARS AT SHIBUYA GATE", 384, 266);

    // Illustration box of Hachiko sitting faithfully
    g.fillStyle = "#dfcfa8";
    g.fillRect(68, 300, 632, 360);
    g.strokeStyle = "#241726";
    g.lineWidth = 6;
    g.strokeRect(68, 300, 632, 360);
    // Sunburst inside photo
    g.fillStyle = "#f4dfad";
    g.beginPath();
    g.arc(384, 480, 140, 0, TAU);
    g.fill();
    // Stylized Akita portrait in newspaper ink
    g.fillStyle = "#d9924c";
    g.strokeStyle = "#241726";
    g.lineWidth = 7;
    // ears
    g.beginPath();
    g.moveTo(312, 415);
    g.lineTo(290, 336);
    g.lineTo(356, 382);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(456, 415);
    g.lineTo(482, 344);
    g.lineTo(412, 382);
    g.closePath();
    g.fill();
    g.stroke();
    // body
    g.beginPath();
    g.ellipse(384, 560, 86, 94, 0, 0, TAU);
    g.fill();
    g.stroke();
    // head
    g.beginPath();
    g.ellipse(384, 442, 82, 72, 0, 0, TAU);
    g.fill();
    g.stroke();
    // white chest & muzzle
    g.fillStyle = "#fff5e4";
    g.beginPath();
    g.ellipse(384, 565, 44, 62, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(384, 468, 42, 30, 0, 0, TAU);
    g.fill();
    // nose & eyes
    g.fillStyle = "#241726";
    g.beginPath();
    g.ellipse(384, 456, 13, 9, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.arc(352, 434, 6, 0, TAU);
    g.arc(416, 434, 6, 0, TAU);
    g.fill();

    // Fake column text rules
    g.fillStyle = "#3a312c";
    for (let col = 0; col < 3; col++) {
      const x = 68 + col * 218;
      for (let row = 0; row < 11; row++) {
        g.fillRect(x, 696 + row * 24, row === 10 ? 120 : 196, 10);
      }
    }
  });

/** Cloud sprites (soft cumulus) */
export const cloudHD = (seed: number, pal: { lit: string; mid: string; shade: string }) =>
  ctex(`cloudHD_${pal.lit}_${seed}`, 512, 256, (g) => {
    const r = rng(seed * 7919 + 17);
    const W = 512;
    const H = 256;
    const base = 200;
    const n = 6;
    const lobes: { x: number; y: number; r: number }[] = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const rad = (32 + 54 * Math.sin(Math.PI * t) ** 0.8) * (0.8 + 0.35 * r());
      lobes.push({ x: 80 + t * 352 + (r() - 0.5) * 18, y: base - rad * 0.45, r: rad });
    }
    for (let i = 0; i < 3; i++) {
      const t = 0.25 + 0.5 * r();
      const rad = 32 + 30 * r();
      lobes.push({ x: 80 + t * 352, y: base - 76 - rad * 0.4, r: rad });
    }
    const layer = (dx: number, dy: number, k: number, col: string, blur: number) => {
      g.save();
      g.filter = `blur(${blur}px)`;
      g.fillStyle = col;
      g.beginPath();
      for (const l of lobes) {
        const x = l.x + dx * l.r;
        const y = l.y + dy * l.r;
        g.moveTo(x + l.r * k, y);
        g.arc(x, y, l.r * k, 0, TAU);
      }
      g.fill();
      g.restore();
    };
    layer(0, 0, 1.0, pal.shade, 4);
    layer(-0.04, -0.12, 0.9, pal.mid, 5);
    layer(-0.1, -0.24, 0.72, pal.lit, 6);
    g.globalCompositeOperation = "destination-in";
    const m = g.createLinearGradient(0, base - 12, 0, base + 6);
    m.addColorStop(0, "rgba(0,0,0,1)");
    m.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = m;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "source-over";
  });

export const discTex = () =>
  ctex("sunDiscHachi", 128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 54, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  });

export const haloTex = () =>
  ctex("sunHaloHachi", 128, 128, (g) => {
    const im = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const u = Math.hypot(x - 63.5, y - 63.5) / 64;
        const a =
          (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) *
          (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
        const i = (y * 128 + x) * 4;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
        im.data[i + 3] = Math.round(255 * Math.min(1, a));
      }
    }
    g.putImageData(im, 0, 0);
  });
