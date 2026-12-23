// Escenografía de los estadios: luz, terreno, gradas, plataformas, peligros y objetos interactivos.
// Unidades: 1 = 48 px del plano de combate. El piso está en y = 0 y se pelea en z = 0.

import * as THREE from 'three';
import { assetUrl } from '../assetUrl.js';
import {
  surfaceMaterial, getSurface, worldUV, glowTexture, puffTexture, skyTexture, environmentCanvas,
  cachedCanvas, fbm, hash, smooth, clamp01,
} from './surfaces.js';

const S = 1 / 48;
const X = (px) => (px - 640) * S;
const Y = (py) => (615 - py) * S;
const FLOOR_UV = 5;
const LANE = 1.36; // media profundidad de la franja de combate (la que se derrumba)

const LOOKS = {
  indigo: {
    floor: 'court', wall: 'concrete', platform: 'court', pit: 0x1d4ed8,
    fog: [0x0c1730, 0.011], sun: [0xffffff, 2.6, [5, 17, 11]], hemi: [0xb9d2ff, 0x17213a, 0.75], env: 0.75,
  },
  volcano: {
    floor: 'basalt', wall: 'basalt', platform: 'basalt', pit: 0xff5a14,
    fog: [0x4a170c, 0.017], sun: [0xffc09a, 2.1, [-9, 13, 9]], hemi: [0x8a4a3a, 0xff5a1a, 1.0], env: 0.5,
  },
  powerplant: {
    floor: 'plate', wall: 'panel', platform: 'plate', pit: 0x38bdf8,
    fog: [0x0f1b2c, 0.016], sun: [0xdbe9ff, 3.0, [7, 15, 10]], hemi: [0x9fc0e8, 0x26364c, 1.25], env: 1.1,
  },
  rockcanyon: {
    floor: 'sand', wall: 'cliff', platform: 'cliff', pit: 0x2a1408,
    fog: [0xd9a877, 0.0085], sun: [0xffe0b0, 3.4, [-11, 12, 10]], hemi: [0xbfd6f0, 0x9a6238, 0.95], env: 0.55,
  },
  skypillar: {
    floor: 'flagstone', wall: 'flagstone', platform: 'flagstone', pit: 0xbfe6ff,
    fog: [0xcfe6f2, 0.009], sun: [0xfff2d6, 3.2, [9, 15, 9]], hemi: [0xd6ecff, 0x6f8f62, 1.05], env: 0.7,
  },
  seafoam: {
    floor: 'flagstone', wall: 'flagstone', platform: 'flagstone', pit: 0x0b3a63, tint: 0xc4ecff,
    fog: [0xbfe4f5, 0.01], sun: [0xf2fbff, 2.8, [8, 15, 9]], hemi: [0xdff5ff, 0x3c6a8a, 1.05], env: 0.8,
  },
  moonlight: {
    floor: 'cliff', wall: 'cliff', platform: 'cliff', pit: 0x3b1d5e, tint: 0xa9a6d8,
    fog: [0x141236, 0.011], sun: [0xcfd8ff, 2.3, [-8, 15, 9]], hemi: [0x8f93e0, 0x2a1c48, 1.1], env: 0.7,
  },
  safari: {
    floor: 'sand', wall: 'cliff', platform: 'flagstone', pit: 0x17300f, tint: 0x9bbf6a,
    fog: [0xbfd9a8, 0.012], sun: [0xfff3c8, 3.0, [-9, 14, 10]], hemi: [0xe4f7c8, 0x3f6030, 1.0], env: 0.6,
  },
  beach: {
    floor: 'concrete', wall: 'cliff', platform: 'bark', pit: 0x0e5a70, tint: 0xfff0c4,
    fog: [0xd98a6a, 0.008], sun: [0xffd9b0, 2.7, [-12, 9, 8]], hemi: [0xffe0d0, 0x5a5a7a, 1.0], env: 0.6,
  },
  distortion: {
    floor: 'obsidian', wall: 'obsidian', platform: 'obsidian', pit: 0xc026d3,
    fog: [0x1a0a38, 0.012], sun: [0xcdb4ff, 1.9, [-6, 15, 10]], hemi: [0x8f6bff, 0x2b0d52, 1.1], env: 1.0,
  },
};

const SPECTATORS = [
  'pikachu', 'charmander', 'bulbasaur', 'squirtle', 'abra', 'machop', 'gastly', 'dratini',
  'scyther', 'treecko', 'torchic', 'ralts', 'gible', 'riolu', 'froakie', 'gengar',
];

// Ruido 3D barato para deformar rocas (continuo, depende solo de la posición)
const bump = (x, y, z, s) =>
  (fbm((x * 0.13 + z * 0.11 + s * 0.37 + 9) % 1, (y * 0.13 + z * 0.07 + s * 0.21 + 9) % 1, 6, 3, s) - 0.5) * 2;

function rockGeometry(seed, rough = 0.42, seg = 18) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + bump(x * 2.2, y * 2.2, z * 2.2, seed) * rough;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

// Texturas que genera cada estadio, para poder prepararlas de a una antes de necesitarlas
const BAKES = {
  indigo: ['court', 'concrete', 'panel'],
  volcano: ['basalt', 'lava'],
  powerplant: ['plate', 'panel', 'concrete'],
  rockcanyon: ['sand', 'cliff', 'bark'],
  skypillar: ['flagstone', 'cliff', 'bark'],
  distortion: ['obsidian', 'lava'],
  seafoam: ['flagstone'],
  moonlight: ['cliff'],
  safari: ['sand', 'cliff', 'flagstone', 'bark'],
  beach: ['sand', 'concrete', 'cliff', 'bark'],
};

export class Scenery {
  constructor(host) {
    this.host = host; // ThreeArenaRenderer
    this.envCache = new Map();
    this.spectatorTex = new Map();
  }

  get texSize() {
    return this.host.low ? 256 : 512;
  }

  mat(name, opts) {
    return surfaceMaterial(name, this.texSize, opts);
  }

  add(obj, parent = this.root) {
    parent.add(obj);
    return obj;
  }

  mesh(geo, mat, x = 0, y = 0, z = 0, { cast = false, receive = true, parent } = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return this.add(m, parent);
  }

  onTick(fn) {
    this.ticks.push(fn);
  }

  // Trabajos cortos que dejan listo un estadio; cada uno se ejecuta en un momento libre
  warmupTasks(stage) {
    const upload = (tex) => tex && this.host.renderer.initTexture(tex);
    return [
      ...(BAKES[stage.id] || []).map((name) => () => {
        const s = getSurface(name, this.texSize);
        for (const tex of [s.map, s.normalMap, s.ormMap, s.emissiveMap]) upload(tex);
      }),
      () => upload(skyTexture(stage.id, this.host.low)),
      () => upload(puffTexture()),
      () => upload(this.courtTexture(stage.id)),
    ];
  }

  // -------------------------------------------------------------- construcción

  build(stage) {
    this.stage = stage;
    this.look = LOOKS[stage.id] || LOOKS.indigo;
    this.root = this.host.stageGroup;
    this.ticks = [];
    this.cheer = { value: 0 };
    this.clock = { value: 0 };
    this.windUniform = null;
    this.wind = 0;

    this.buildLight();
    this.buildSky();
    this.buildFloor();
    ({
      indigo: () => this.buildIndigo(),
      volcano: () => this.buildVolcano(),
      powerplant: () => this.buildPowerPlant(),
      rockcanyon: () => this.buildCanyon(),
      skypillar: () => this.buildSkyPillar(),
      distortion: () => this.buildDistortion(),
      seafoam: () => this.buildSeafoam(),
      moonlight: () => this.buildMoonlight(),
      safari: () => this.buildSafari(),
      beach: () => this.buildBeach(),
    }[stage.id] || (() => this.buildIndigo()))();
    this.buildWalls();
    this.buildPlatforms();
    this.buildHazards();
    this.buildObjects();
  }

  buildLight() {
    const { fog, sun, hemi, env } = this.look;
    const { scene, renderer } = this.host;
    scene.background = new THREE.Color(fog[0]);
    scene.fog = new THREE.FogExp2(fog[0], fog[1]);

    if (!this.envCache.has(this.stage.id)) {
      const tex = new THREE.CanvasTexture(environmentCanvas(this.stage.id));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const gen = new THREE.PMREMGenerator(renderer);
      this.envCache.set(this.stage.id, gen.fromEquirectangular(tex).texture);
      tex.dispose();
      gen.dispose();
    }
    scene.environment = this.envCache.get(this.stage.id);
    scene.environmentIntensity = env;

    this.add(new THREE.HemisphereLight(hemi[0], hemi[1], hemi[2]));
    const key = new THREE.DirectionalLight(sun[0], sun[1]);
    key.position.set(...sun[2]);
    if (!this.host.low) {
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      Object.assign(key.shadow.camera, { left: -17, right: 17, top: 14, bottom: -8, near: 1, far: 50 });
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.04;
    }
    this.key = this.add(key);
    this.add(key.target);
  }

  buildSky() {
    const tex = skyTexture(this.stage.id, this.host.low);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 80),
      new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false, toneMapped: false })
    );
    m.position.set(0, 15.5, -62);
    m.renderOrder = -10;
    this.sky = this.add(m);
  }

  // Piso continuo con un foso real debajo de la franja que se derrumba
  buildFloor() {
    const { stage, look } = this;
    const half = stage.lavaZones ? 8.55 : 15.5;
    const back = stage.id === 'volcano' ? 6 : stage.id === 'skypillar' || stage.id === 'distortion' ? 6.6 : 11;
    const tint = look.tint ? { color: look.tint } : undefined;
    const mat = this.mat(look.floor, tint);
    const slab = (z0, z1, painted = true) => {
      const g = new THREE.PlaneGeometry(half * 2, z1 - z0, 1, 1);
      g.rotateX(-Math.PI / 2);
      const cz = (z0 + z1) / 2;
      worldUV(g, 0, 0, cz, FLOOR_UV);
      this.mesh(g, mat, 0, 0, cz);
      if (painted) this.decal(half * 2, z1 - z0, 0, cz);
    };
    slab(-back, -LANE);
    slab(LANE, 7);
    slab(7, 15, false);

    // Paredes y fondo del foso: solo se ven cuando cae un bloque
    const pitWall = this.mat(look.wall, { color: 0x777788 });
    for (const side of [-1, 1]) {
      const g = new THREE.PlaneGeometry(half * 2, 9);
      if (side > 0) g.rotateY(Math.PI);
      worldUV(g, 0, 0, 0, FLOOR_UV);
      this.mesh(g, pitWall, 0, -4.5, side * LANE);
    }
    const pit = new THREE.PlaneGeometry(half * 2.2, LANE * 2);
    pit.rotateX(-Math.PI / 2);
    this.mesh(pit, new THREE.MeshBasicMaterial({ color: look.pit }), 0, -8, 0);

    // Diez bloques que encajan con el resto del piso
    const x0 = X(stage.wallLeft);
    const w = (X(stage.wallRight) - x0) / 10;
    this.host.stageProps.crumbleSegments = [];
    for (let i = 0; i < 10; i++) {
      const cx = x0 + (i + 0.5) * w;
      const g = new THREE.BoxGeometry(w, 0.7, LANE * 2);
      worldUV(g, cx, 0, 0, FLOOR_UV);
      const m = this.mat(look.floor, tint);
      m.userData.baseEmissive = m.emissive.clone();
      const mesh = this.mesh(g, m, cx, -0.35, 0, { cast: true });
      this.decal(w, LANE * 2, cx, 0, mesh, 0.36);
      this.host.stageProps.crumbleSegments.push({ mesh, mat: m, baseY: -0.35 });
    }

    if (stage.lavaZones) {
      for (const z of stage.lavaZones) {
        const pool = this.lavaPlane(z.w * S + 0.4, LANE * 2 + 9, X(z.x + z.w / 2) + (z.x < 640 ? -0.2 : 0.2), 0.05, -1.2);
        pool.renderOrder = 1;
      }
    }
  }

  // Marcas pintadas de la cancha, recortadas a cada bloque para que caigan con él
  decal(w, d, cx, cz, parent, y = 0.012) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      g.attributes.uv.setXY(i, (p.getX(i) + cx + 14) / 28, 1 - (p.getZ(i) + cz + 7) / 14);
    }
    const tex = this.courtTexture();
    const glow = this.stage.id === 'distortion';
    const m = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
        roughness: 0.55, metalness: 0,
        ...(glow ? { emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.9 } : {}),
      })
    );
    m.receiveShadow = true;
    if (parent) {
      m.position.y = y;
      parent.add(m);
    } else {
      m.position.set(cx, y, cz);
      this.add(m);
    }
  }

  courtTexture(stageId = this.stage.id) {
    const style = {
      indigo: ['#f4f7ff', '#ffd23f', '#e23b4e', 0.92],
      volcano: ['#d9c7b8', '#ff8a3c', '#7a2a18', 0.5],
      powerplant: ['#f5c518', '#f5c518', '#16202e', 0.85],
      rockcanyon: ['#fff3e0', '#fff3e0', '#a8522a', 0.62],
      skypillar: ['#fffdf2', '#d9b64a', '#3f8f6a', 0.62],
      distortion: ['#e879f9', '#7dd3fc', '#6d28d9', 0.8],
      seafoam: ['#ffffff', '#38bdf8', '#0e7490', 0.7],
      moonlight: ['#f5d0fe', '#f9a8d4', '#5b4a9a', 0.55],
      safari: ['#fefce8', '#facc15', '#3f6212', 0.55],
      beach: ['#fff7ed', '#fb923c', '#be123c', 0.5],
    }[stageId] || ['#ffffff', '#ffd23f', '#e23b4e', 0.9];
    return cachedCanvas(`court_${stageId}`, 2048, 1024, (ctx, w, h) => {
      const [line, accent, fill, alpha] = style;
      const u = w / 28;
      const cx = w / 2;
      const cy = h / 2;
      ctx.globalAlpha = alpha;
      // Pokébola central en perspectiva real (círculo sobre el piso)
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.3 * u, Math.PI, 0);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillStyle = line;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.3 * u, 0, Math.PI);
      ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = line;
      ctx.lineWidth = 0.16 * u;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.4 * u, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillRect(cx - 3.3 * u, cy - 0.2 * u, 6.6 * u, 0.4 * u);
      ctx.beginPath();
      ctx.arc(cx, cy, 1.05 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.72 * u, 0, Math.PI * 2);
      ctx.fill();
      // Límites y áreas de cada entrenador
      ctx.strokeRect(1.8 * u, 1.2 * u, w - 3.6 * u, h - 2.4 * u);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 0.09 * u;
      ctx.strokeRect(2.15 * u, 1.55 * u, w - 4.3 * u, h - 3.1 * u);
      ctx.strokeStyle = line;
      for (const side of [1.8 * u, w - 6.2 * u]) ctx.strokeRect(side, 3.6 * u, 4.4 * u, h - 7.2 * u);
      if (stageId === 'powerplant') {
        for (let x = 0; x < 28; x += 0.8) {
          ctx.fillStyle = Math.round(x / 0.8) % 2 ? '#111820' : '#f5c518';
          for (const y of [0.55, 13.05]) {
            ctx.beginPath();
            ctx.moveTo(x * u, y * u);
            ctx.lineTo((x + 0.8) * u, y * u);
            ctx.lineTo((x + 0.5) * u, (y + 0.42) * u);
            ctx.lineTo((x - 0.3) * u, (y + 0.42) * u);
            ctx.fill();
          }
        }
      }
      // Desgaste: la pintura se gastó donde más se pelea
      const img = ctx.getImageData(0, 0, w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const k = (y * w + x) * 4 + 3;
          if (!img.data[k]) continue;
          const n = hash(x >> 1, y >> 1, 5) * 0.25 + fbm(x / w, y / h, 24, 3, 6) * 0.75;
          img.data[k] *= 0.35 + 0.65 * smooth(0.3, 0.52, n);
        }
      }
      ctx.putImageData(img, 0, 0);
    });
  }

  buildWalls() {
    const { stage } = this;
    const glow = new THREE.Color(stage.accent);
    for (const px of [stage.wallLeft, stage.wallRight]) {
      const x = X(px) + (px < 640 ? -0.35 : 0.35);
      this.mesh(new THREE.CylinderGeometry(0.16, 0.24, 9, 10), this.mat(this.look.wall === 'concrete' ? 'panel' : this.look.wall), x, 4.5, -0.9, { cast: true });
      this.mesh(new THREE.BoxGeometry(0.06, 8.4, 0.06), new THREE.MeshBasicMaterial({ color: glow }), x + (px < 640 ? 0.18 : -0.18), 4.4, -0.75, { receive: false });
    }
  }

  // -------------------------------------------------------------- plataformas

  buildPlatforms() {
    const { stage, look, host } = this;
    const rocky = ['volcano', 'rockcanyon', 'skypillar', 'distortion', 'seafoam', 'moonlight', 'beach'].includes(stage.id);
    stage.platforms.forEach((p, idx) => {
      const w = p.w * S;
      const g = new THREE.Group();
      if (rocky) {
        // Bloque tallado: arriba plano, abajo irregular y afinado
        const geo = new THREE.BoxGeometry(w, 0.95, 2.2, Math.round(w * 5), 6, 8);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const depth = clamp01((0.475 - y) / 0.95);
          const taper = 1 - depth * depth * 0.34;
          const n = bump(x * 1.6 + idx * 5, y * 1.6, z * 1.6, 3 + idx) * (0.04 + depth * 0.3);
          pos.setXYZ(i, x * taper + n * 0.4, y - (depth > 0 ? Math.abs(n) * 0.9 * depth : 0), z * taper + n * 0.4);
        }
        geo.computeVertexNormals();
        worldUV(geo, idx * 3, 0, 0, 3.2);
        const m = this.mesh(geo, this.mat(look.platform, stage.id === 'rockcanyon' ? { color: 0xe0a070 } : look.tint ? { color: look.tint } : {}), 0, -0.305, 0, { cast: true, parent: g });
        m.userData.solid = true;
        const edge = new THREE.Color(stage.accent).multiplyScalar(stage.id === 'distortion' ? 1.2 : 0.75);
        this.mesh(new THREE.BoxGeometry(w * 0.985, 0.045, 0.04), new THREE.MeshBasicMaterial({ color: edge }), 0, 0.14, 1.11, { receive: false, parent: g });
      } else {
        const top = new THREE.BoxGeometry(w, 0.16, 2.2);
        worldUV(top, idx * 3, 0, 0, 3);
        this.mesh(top, this.mat(look.platform), 0, 0.09, 0, { cast: true, parent: g });
        const steel = this.mat('panel');
        for (const z of [-0.85, 0.85]) this.mesh(new THREE.BoxGeometry(w * 0.94, 0.26, 0.12), steel, 0, -0.12, z, { cast: true, parent: g });
        const ribs = Math.max(3, Math.round(w));
        for (let i = 0; i < ribs; i++) {
          this.mesh(new THREE.BoxGeometry(0.1, 0.2, 1.7), steel, -w * 0.44 + (i * w * 0.88) / (ribs - 1), -0.12, 0, { parent: g });
        }
        this.mesh(new THREE.BoxGeometry(w * 0.99, 0.05, 0.03), new THREE.MeshBasicMaterial({ color: stage.accent }), 0, 0.06, 1.115, { receive: false, parent: g });
        // Propulsores que explican por qué flota
        for (const sx of [-0.34, 0.34]) {
          this.mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.28, 14), steel, sx * w, -0.34, 0, { cast: true, parent: g });
          this.glow(sx * w, -0.55, 0, 1.0, stage.accent, 0.75, g);
        }
      }
      if (p.bouncy) {
        const pad = this.mesh(
          new THREE.BoxGeometry(w * 0.92, 0.07, 1.9),
          new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xdb2777, emissiveIntensity: 0.9, roughness: 0.25 }),
          0, 0.19, 0, { parent: g }
        );
        this.onTick((t) => {
          pad.material.emissiveIntensity = 0.7 + Math.sin(t * 5) * 0.35;
        });
      }
      this.add(g);
      host.platformMeshes.push(g);
    });
  }

  // -------------------------------------------------------------- piezas comunes

  glow(x, y, z, size, color, opacity = 1, parent = this.root) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
    );
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    parent.add(s);
    return s;
  }

  // Nube de puntos en movimiento: una sola llamada de dibujo para brasas, polvo o polen
  drift({ count, color, size, box, vel, sway = 0.4, opacity = 0.8, additive = true }) {
    const n = this.host.low ? Math.ceil(count / 2) : count;
    const [x0, x1, y0, y1, z0, z1] = box;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x0 + Math.random() * (x1 - x0);
      pos[i * 3 + 1] = y0 + Math.random() * (y1 - y0);
      pos[i * 3 + 2] = z0 + Math.random() * (z1 - z0);
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ map: glowTexture(), color, size, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending })
    );
    pts.frustumCulled = false;
    this.add(pts);
    const state = { boost: [0, 0] };
    this.onTick((t, dt) => {
      const wx = vel[0] + state.boost[0];
      const wy = vel[1] + state.boost[1];
      for (let i = 0; i < n; i++) {
        const k = 0.5 + seed[i];
        let x = pos[i * 3] + (wx * k + Math.sin(t * 1.3 + seed[i] * 40) * sway) * dt;
        let y = pos[i * 3 + 1] + wy * k * dt;
        if (x > x1) x = x0;
        else if (x < x0) x = x1;
        if (y > y1) y = y0;
        else if (y < y0) y = y1;
        pos[i * 3] = x;
        pos[i * 3 + 1] = y;
      }
      geo.attributes.position.needsUpdate = true;
    });
    return state;
  }

  clouds(list, { color = 0xffffff, speed = 0.15, opacity = 0.9, span = 44, lit = false } = {}) {
    const mats = [];
    for (const [x, y, z, w, h] of list) {
      const m = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: puffTexture(), color, transparent: true, opacity, depthWrite: false, fog: !lit })
      );
      m.position.set(x, y, z);
      m.scale.set(w, h, 1);
      this.add(m);
      mats.push(m);
    }
    const state = { wind: 0 };
    this.onTick((t, dt) => {
      for (const m of mats) {
        m.position.x += (speed + state.wind) * dt * (1 + (m.position.z + 40) * 0.02);
        if (m.position.x > span) m.position.x = -span;
        else if (m.position.x < -span) m.position.x = span;
      }
    });
    return state;
  }

  lavaPlane(w, d, x, y, z, scale = 6) {
    const s = getSurface('lava', this.texSize);
    const map = s.map.clone();
    map.repeat.set(w / scale, d / scale);
    map.userData.own = true;
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const m = this.mesh(g, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.25, 1, 0.75) }), x, y, z, { receive: false });
    this.onTick((t) => {
      map.offset.set(t * 0.018 + x * 0.1, t * 0.03);
      m.position.y = y + Math.sin(t * 1.6 + x) * 0.03;
    });
    return m;
  }

  // Relieve real: malla deformada por una función de altura
  terrain({ x0 = -58, x1 = 58, z0, z1, nx = 120, nz = 44, height, mat, uv = 7, tint }) {
    if (this.host.low) {
      nx = Math.round(nx * 0.55);
      nz = Math.round(nz * 0.55);
    }
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
    g.rotateX(-Math.PI / 2);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const p = g.attributes.position;
    const colors = tint ? new Float32Array(p.count * 3) : null;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + cx;
      const z = p.getZ(i) + cz;
      const y = height(x, z);
      p.setXYZ(i, x, y, z);
      g.attributes.uv.setXY(i, x / uv, (y * 1.1 - z * 0.7) / uv);
      if (tint) tint(x, y, z, colors, i * 3);
    }
    if (tint) {
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      mat.vertexColors = true;
    }
    g.computeVertexNormals();
    return this.mesh(g, mat);
  }

  boulders(list, matName, opts) {
    const mat = this.mat(matName, opts);
    list.forEach(([x, y, z, r, sy = 0.8], i) => {
      const m = this.mesh(rockGeometry(i + 3), mat, x, y, z, { cast: true });
      m.scale.set(r, r * sy, r);
      m.rotation.y = i * 1.7;
    });
  }

  // Pokémon mirando la pelea, de frente a la cámara
  spectators(spots, size = 1.45) {
    const list = spots.map(([x, y, z], i) => {
      const id = SPECTATORS[i % SPECTATORS.length];
      if (!this.spectatorTex.has(id)) {
        const tex = this.host.texLoader.load(assetUrl(`pmd/${id}_front.png`));
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = false;
        // El dibujo ocupa solo el centro de la hoja: se recorta para verlo en tamaño real
        tex.repeat.set(0.46, 0.46);
        tex.offset.set(0.27, 0.04);
        this.spectatorTex.set(id, tex);
      }
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.spectatorTex.get(id), alphaTest: 0.1, color: 0x9aa3b5 }));
      s.position.set(x, y, z);
      s.scale.set(size, size, 1);
      return { s: this.add(s), y, ph: i * 1.7 };
    });
    this.onTick((t) => {
      const amp = 0.05 + this.cheer.value * 0.45;
      const spd = 3 + this.cheer.value * 5;
      for (const o of list) o.s.position.y = o.y + Math.abs(Math.sin(t * spd + o.ph)) * amp;
    });
  }

  // Público humano: miles de triángulos en dos llamadas de dibujo, animado en la GPU
  crowd(seats) {
    const n = seats.length;
    const body = new THREE.CapsuleGeometry(0.2, 0.34, 2, 6);
    const head = new THREE.IcosahedronGeometry(0.15, 1);
    const animate = (mat) => {
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uT = this.clock;
        sh.uniforms.uCheer = this.cheer;
        sh.vertexShader = `uniform float uT; uniform float uCheer;\n${sh.vertexShader}`.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
          float wave = max(0.0, sin(uT * 1.1 - instanceMatrix[3].x * 0.22)) * 0.08;
          transformed.y += abs(sin(uT * (2.0 + ph * 3.0 + uCheer * 5.0) + ph * 6.28)) * (0.02 + uCheer * 0.3 * step(0.25, ph)) + wave * step(0.6, ph);`
        );
      };
      return mat;
    };
    const bodies = new THREE.InstancedMesh(body, animate(new THREE.MeshLambertMaterial()), n);
    const heads = new THREE.InstancedMesh(head, animate(new THREE.MeshLambertMaterial()), n);
    const m4 = new THREE.Matrix4();
    const c = new THREE.Color();
    const shirts = [0x34425e, 0x3f4d6b, 0x52423f, 0x2d4a55, 0x5a5f6b, 0x7c2f38, 0x2f5f9a, 0xa98a3c, 0x8d93a0];
    const skins = [0xe0b392, 0xc58f6c, 0x9a6a4a, 0x6d4731, 0x3a2b22];
    seats.forEach(([x, y, z], i) => {
      m4.makeTranslation(x, y + 0.32, z);
      bodies.setMatrixAt(i, m4);
      bodies.setColorAt(i, c.setHex(shirts[Math.floor(hash(i, 1) * shirts.length)]).multiplyScalar(0.7 + hash(i, 2) * 0.5));
      m4.makeTranslation(x, y + 0.82, z + 0.03);
      heads.setMatrixAt(i, m4);
      heads.setColorAt(i, c.setHex(skins[Math.floor(hash(i, 3) * skins.length)]));
    });
    bodies.frustumCulled = heads.frustumCulled = false;
    this.add(bodies);
    this.add(heads);

    // Flashes de cámaras en los golpes fuertes
    const flashes = Array.from({ length: 8 }, () => this.glow(0, -50, 0, 1.6, 0xffffff, 0));
    this.onTick((t, dt) => {
      for (const f of flashes) {
        f.material.opacity = Math.max(0, f.material.opacity - dt * 7);
        if (f.material.opacity === 0 && Math.random() < 0.004 + this.cheer.value * 0.12) {
          const s = seats[Math.floor(Math.random() * n)];
          f.position.set(s[0], s[1] + 1, s[2] + 0.4);
          f.material.opacity = 1;
        }
      }
    });
  }

  // Rayo irregular: cinta que se redibuja sin crear objetos nuevos
  bolt(color, width = 0.12, parts = 18) {
    const make = (w, col, op) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((parts + 1) * 6), 3));
      const idx = [];
      for (let i = 0; i < parts; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.frustumCulled = false;
      m.userData.w = w;
      return this.add(m);
    };
    const layers = [make(width * 2.6, color, 0.26), make(width, 0xffffff, 1)];
    let next = 0;
    return {
      set visible(v) {
        layers.forEach((l) => (l.visible = v));
      },
      draw(t, ax, ay, bx, by, z, jitter) {
        if (t < next && t > next - 1) return;
        next = t + 0.045;
        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const off = [];
        for (let i = 0; i <= parts; i++) off.push(i === 0 || i === parts ? 0 : (Math.random() - 0.5) * jitter);
        for (const l of layers) {
          const a = l.geometry.attributes.position;
          for (let i = 0; i <= parts; i++) {
            const k = i / parts;
            const px = ax + dx * k + nx * off[i];
            const py = ay + dy * k + ny * off[i];
            a.setXYZ(i * 2, px + nx * l.userData.w, py + ny * l.userData.w, z);
            a.setXYZ(i * 2 + 1, px - nx * l.userData.w, py - ny * l.userData.w, z);
          }
          a.needsUpdate = true;
        }
      },
    };
  }

  // -------------------------------------------------------------- Liga Índigo

  buildIndigo() {
    const { stage } = this;
    const CZ = 7;
    const concrete = this.mat('concrete');
    const SPREAD = 1.2;
    const deck = (r0, y0, rows, rise) => {
      const pts = [new THREE.Vector2(r0, y0 - 1.6), new THREE.Vector2(r0, y0)];
      for (let i = 0; i < rows; i++) {
        pts.push(new THREE.Vector2(r0 + (i + 1) * 0.95, y0 + i * rise), new THREE.Vector2(r0 + (i + 1) * 0.95, y0 + (i + 1) * rise));
      }
      const g = new THREE.LatheGeometry(pts, 56, Math.PI - SPREAD, SPREAD * 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 9, uv.getY(i) * 3);
      const mat = concrete.clone();
      mat.flatShading = true;
      mat.side = THREE.DoubleSide;
      this.mesh(g, mat, 0, 0, CZ);
    };
    deck(16.4, 1.5, 9, 0.62);
    deck(26.6, 8.6, 7, 0.8);

    const seats = [];
    const fill = (r0, y0, rows, rise, spacing) => {
      for (let i = 0; i < rows; i++) {
        const r = r0 + i * 0.95 + 0.5;
        const step = spacing / r;
        for (let a = -SPREAD + 0.03; a < SPREAD - 0.03; a += step) {
          const aisle = Math.abs((((a + 9) * 5) % 1) - 0.5) < 0.05;
          if (aisle || hash(Math.round(a * 400), i, r0 | 0) > 0.9) continue;
          seats.push([Math.sin(Math.PI + a) * r, y0 + i * rise, Math.cos(Math.PI + a) * r + CZ]);
        }
      }
    };
    fill(16.4, 1.5, 9, 0.62, this.host.low ? 1.5 : 0.66);
    if (!this.host.low) fill(26.6, 8.6, 7, 0.8, 0.8);
    this.crowd(seats);

    // Cintas LED publicitarias en movimiento
    const ledTex = cachedCanvas('led_indigo', 2048, 64, (ctx) => {
      ctx.fillStyle = '#050b1a';
      ctx.fillRect(0, 0, 2048, 64);
      ctx.font = '800 40px "Segoe UI", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ['LIGA ÍNDIGO', 'POKE-BATTLEARENA', 'GRAN TORNEO', 'SILPH S.A.'].forEach((txt, i) => {
        ctx.fillStyle = i % 2 ? '#ffd23f' : '#7cc7ff';
        ctx.fillText(txt, 40 + i * 512, 34);
      });
    }, { repeat: true });
    for (const [r, y, h] of [[16.3, 0.95, 0.7], [26.5, 8.1, 0.9]]) {
      const map = ledTex.clone();
      map.userData.own = true;
      map.repeat.set(-3, 1);
      const g = new THREE.CylinderGeometry(r, r, h, 56, 1, true, Math.PI - SPREAD, SPREAD * 2);
      this.mesh(g, new THREE.MeshBasicMaterial({ map, side: THREE.BackSide }), 0, y, CZ, { receive: false });
      this.onTick((t) => (map.offset.x = t * 0.02));
    }

    this.spectators([-11, -8.2, -5.4, -2.7, 2.7, 5.4, 8.2, 11].map((x) => [x, 0.68, -7.4 + Math.abs(x) * 0.12]));

    // Cubierta con focos
    const steel = this.mat('panel');
    for (const [y, z] of [[17, -14], [15.4, -9.5]]) {
      for (const dy of [0, 1]) this.mesh(new THREE.CylinderGeometry(0.13, 0.13, 46, 8).rotateZ(Math.PI / 2), steel, 0, y + dy, z);
      for (let x = -22; x <= 22; x += 1.6) {
        const b = this.mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.35, 5), steel, x, y + 0.5, z);
        b.rotation.z = Math.round(x / 1.6) % 2 ? 0.8 : -0.8;
      }
    }
    for (const x of [-12, -7.2, 7.2, 12]) {
      this.mesh(new THREE.BoxGeometry(2.4, 0.7, 0.5), steel, x, 14.9, -9.3);
      for (let i = 0; i < 4; i++) {
        this.mesh(new THREE.CircleGeometry(0.24, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }), x - 0.85 + i * 0.57, 14.9, -9.03, { receive: false });
      }
      this.glow(x, 14.9, -8.9, 6, 0xcfe4ff, 0.7);
      const beam = this.beam(x * 0.6, 7.5, -4.5, 5.2, 15, 0xbcd8ff, 0.05);
      this.onTick((t) => (beam.rotation.z = Math.sin(t * 0.5 + x) * 0.12 - x * 0.02));
    }
    this.jumbotron(0, 10.6, -7.4);
    this.drift({ count: 60, color: 0xbcd8ff, size: 0.09, box: [-15, 15, 0.3, 11, -9, 3], vel: [0.1, 0.12], opacity: 0.5 });
  }

  beam(x, y, z, w, h, color, opacity) {
    const tex = cachedCanvas('beam', 64, 256, (ctx) => {
      const img = ctx.createImageData(64, 256);
      for (let yy = 0; yy < 256; yy++) {
        for (let xx = 0; xx < 64; xx++) {
          const spread = 0.18 + (yy / 256) * 0.82;
          const k = clamp01(1 - Math.abs(xx / 32 - 1) / spread);
          img.data.set([255, 255, 255, 255 * k * k * (1 - yy / 256)], (yy * 64 + xx) * 4);
        }
      }
      ctx.putImageData(img, 0, 0);
    });
    return this.mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: opacity * 5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      x, y, z, { receive: false }
    );
  }

  // Pantalla gigante en vivo: vida, ronda y reloj reales de la pelea
  jumbotron(x, y, z) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 224;
    const ctx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.own = true;
    const steel = this.mat('panel');
    this.mesh(new THREE.BoxGeometry(8.6, 4, 1.2), steel, x, y, z - 0.65);
    this.mesh(new THREE.PlaneGeometry(8.1, 3.55), new THREE.MeshBasicMaterial({ map: tex }), x, y, z + 0.01, { receive: false });
    for (const sx of [-3.2, 3.2]) this.mesh(new THREE.CylinderGeometry(0.07, 0.07, 6, 6), steel, x + sx, y + 4.6, z - 0.6);
    let next = -1;
    this.onTick((t, dt, match) => {
      if (t < next && t > next - 1) return;
      next = t + 0.2;
      ctx.fillStyle = '#060d20';
      ctx.fillRect(0, 0, 512, 224);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd23f';
      ctx.font = '800 64px "Segoe UI", system-ui, sans-serif';
      const left = match.timeLeft;
      ctx.fillText(left === undefined ? 'VS' : match.roundTimeLimit >= 500 ? '∞' : String(Math.ceil(left)), 256, 74);
      ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#9fc4f5';
      ctx.fillText(match.roundNumber ? `RONDA ${match.roundNumber}` : 'LIGA ÍNDIGO', 256, 106);
      [0, 1].forEach((team) => {
        const f = match.fighters.find((o) => (o.team ?? o.slot) === team);
        if (!f) return;
        const bx = team ? 266 : 16;
        const k = clamp01(f.hp / f.maxHp);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = team ? 'right' : 'left';
        ctx.fillText((f.name || f.data?.name || '').toUpperCase(), team ? 496 : 16, 160, 230);
        ctx.fillStyle = '#1b2947';
        ctx.fillRect(bx, 176, 230, 24);
        ctx.fillStyle = k > 0.5 ? '#35d07f' : k > 0.25 ? '#ffb52e' : '#ff4b4b';
        ctx.fillRect(team ? bx + 230 * (1 - k) : bx, 176, 230 * k, 24);
      });
      tex.needsUpdate = true;
    });
  }

  // -------------------------------------------------------------- Volcán

  buildVolcano() {
    const rock = this.mat('basalt', { emissiveIntensity: 0.22 });
    const cone = (x, z) => {
      const d = Math.hypot(x - 3, (z + 40) * 1.05);
      const crater = d < 5.5 ? (5.5 - d) * 0.75 : 0;
      return Math.max(0, 25 - d * 0.98) - crater * 1.5;
    };
    const height = (x, z) => {
      const n = fbm((x + 60) / 120, (z + 60) / 120, 14, 5, 4);
      const ridge = Math.abs(fbm((x + 60) / 120, (z + 60) / 120, 9, 4, 9) - 0.5) * 2;
      const away = smooth(-8, -17, z);
      const sides = smooth(15, 26, Math.abs(x)) * 5;
      return -0.7 + (cone(x, z) + (1 - ridge) * 5 * n + sides * n * 2) * away + (n - 0.5) * 0.8 * away;
    };
    this.terrain({ z0: -56, z1: -6.5, height, mat: rock, uv: 8 });

    // Ríos de lava que bajan siguiendo la ladera
    for (const [sx, drift, w] of [[3, -0.32, 1.5], [6, 0.55, 1], [0.5, -0.9, 0.9]]) {
      const map = getSurface('lava', this.texSize).map.clone();
      map.userData.own = true;
      map.repeat.set(0.4, 2.4);
      const n = 34;
      const g = new THREE.PlaneGeometry(1, 1, 1, n);
      const p = g.attributes.position;
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        const z = -35.5 + k * 27;
        const x = sx + drift * k * 12 + Math.sin(k * 11 + sx) * 1.1 * k;
        const wide = w * (0.6 + k * 1.1);
        for (const s of [0, 1]) {
          const px = x + (s ? wide : -wide);
          p.setXYZ(i * 2 + s, px, Math.max(height(x, z), height(px, z)) + 0.16, z);
        }
      }
      this.mesh(g, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.3, 0.95, 0.7), side: THREE.DoubleSide }), 0, 0, 0, { receive: false });
      this.onTick((t) => (map.offset.y = t * 0.035));
    }
    this.lavaPlane(110, 40, 0, -0.42, -10, 9);
    this.glow(3, 22, -38, 26, 0xff6a1f, 0.9);

    // Penacho de humo del cráter
    const smoke = Array.from({ length: this.host.low ? 5 : 11 }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), color: 0x4a3431, transparent: true, depthWrite: false, fog: false }));
      this.add(s);
      return { s, ph: i / 11 };
    });
    this.onTick((t) => {
      for (const o of smoke) {
        const k = (t * 0.035 + o.ph) % 1;
        o.s.position.set(3 + k * 13 + Math.sin(o.ph * 30) * 2, 21 + k * 17, -40);
        o.s.scale.set(7 + k * 17, 6 + k * 13, 1);
        o.s.material.opacity = Math.sin(k * Math.PI) * 0.72;
        o.s.material.color.setRGB(0.55 - k * 0.32, 0.24 - k * 0.06, 0.16);
      }
    });

    this.boulders([
      [-9.6, 0.2, -4.4, 1.5], [9.8, 0.2, -4.6, 1.7], [-7.4, 0.1, -5.5, 0.9], [7.2, 0.1, -5.7, 1.1],
      [-13.6, 0.2, 3.6, 1.4], [13.8, 0.1, 3.8, 1.3], [-11.8, 0.4, -7.5, 2.2, 1.3], [12.2, 0.4, -7.4, 2.4, 1.4],
    ], 'basalt', { emissiveIntensity: 0.7 });
    this.ledge(8.2, -6.1, 'basalt');
    this.fire = [this.pointLight(-9.8, 1.6, -0.5, 0xff6a1f, 34, 15), this.pointLight(9.8, 1.6, -0.5, 0xff6a1f, 34, 15)];
    this.onTick((t) => this.fire.forEach((l, i) => (l.intensity = 32 + Math.sin(t * 9 + i * 2) * 5 + Math.sin(t * 23) * 3)));
    this.drift({ count: 110, color: 0xff9a3c, size: 0.13, box: [-16, 16, 0, 13, -12, 4], vel: [0.5, 1.5], sway: 0.9, opacity: 0.95 });
  }

  pointLight(x, y, z, color, intensity, dist) {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    return this.add(l);
  }

  // Grada natural de dos escalones con Pokémon mirando
  ledge(half, z, matName, opts) {
    const mat = this.mat(matName, opts);
    for (const [y, dz, w] of [[0.45, 0, half], [1.25, -1.35, half * 0.94]]) {
      const g = new THREE.BoxGeometry(w * 2, 1.0, 1.7, Math.round(w * 6), 5, 5);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const n = bump(p.getX(i) * 0.9, p.getY(i) * 1.3, p.getZ(i), 8 + dz) * 0.2;
        p.setXYZ(i, p.getX(i) + n, p.getY(i) + n * 0.5, p.getZ(i) + n);
      }
      g.computeVertexNormals();
      worldUV(g, 0, y, z, 3.6);
      this.mesh(g, mat, 0, y, z + dz, { cast: true });
    }
    const spots = [];
    const n = Math.floor(half / 1.35);
    for (let i = 0; i < n; i++) {
      const x = 1.6 + i * 1.5;
      if (x > half - 0.6) break;
      spots.push([-x, 1.5, z], [x, 1.5, z]);
      if (i % 2) spots.push([-x - 0.6, 2.3, z - 1.35], [x + 0.6, 2.3, z - 1.35]);
    }
    this.spectators(spots);
  }

  // -------------------------------------------------------------- Central eléctrica

  buildPowerPlant() {
    const wall = this.mat('panel');
    const g = new THREE.PlaneGeometry(64, 24);
    worldUV(g, 0, 0, 0, 7);
    this.mesh(g, wall, 0, 11, -14.5);
    const steel = this.mat('panel', { color: 0x8fa3bf });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a3444, metalness: 0.9, roughness: 0.34 });
    const hazard = cachedCanvas('hazard', 128, 32, (ctx) => {
      ctx.fillStyle = '#f5c518';
      ctx.fillRect(0, 0, 128, 32);
      ctx.fillStyle = '#151a22';
      for (let x = -32; x < 128; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 32);
        ctx.lineTo(x + 16, 32);
        ctx.lineTo(x + 40, 0);
        ctx.lineTo(x + 24, 0);
        ctx.fill();
      }
    }, { repeat: true });

    // Vigas en I y ventanales iluminados
    for (let x = -24; x <= 24; x += 6) {
      for (const [w, d, dz] of [[0.9, 0.12, 0.4], [0.16, 0.8, 0], [0.9, 0.12, -0.4]]) {
        this.mesh(new THREE.BoxGeometry(w, 22, d), steel, x, 11, -13.2 + dz);
      }
      if (x < 24) {
        this.mesh(new THREE.PlaneGeometry(3.6, 1.1), new THREE.MeshBasicMaterial({ color: 0x9fd8ff }), x + 3, 13.4, -14.4, { receive: false });
        this.glow(x + 3, 13.4, -14.2, 6, 0x5cb8ff, 0.3);
      }
    }
    // Pasarela con baranda y trabajadores Pokémon
    this.mesh(new THREE.BoxGeometry(40, 0.18, 2), this.mat('plate'), 0, 5.6, -11.4, { cast: true });
    const stripes = hazard.clone();
    stripes.userData.own = true;
    stripes.repeat.set(26, 1);
    this.mesh(new THREE.PlaneGeometry(40, 0.34), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 }), 0, 5.46, -10.38);
    for (const y of [6.2, 6.7]) this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 40, 6).rotateZ(Math.PI / 2), dark, 0, y, -10.45);
    for (let x = -20; x <= 20; x += 2) this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), dark, x, 6.2, -10.45);
    this.spectators([-10.5, -7.8, -2.6, 0, 2.6, 7.8, 10.5].map((x) => [x, 6.3, -11]));

    // Turbinas con carcasa, rejilla y rotor
    for (const [x, dir] of [[-5.6, 1], [5.6, -1]]) {
      this.mesh(new THREE.CylinderGeometry(2.35, 2.35, 3, 36, 1, true).rotateX(Math.PI / 2), steel, x, 2.6, -8.4, { cast: true });
      for (const z of [-6.9, -7.9]) this.mesh(new THREE.TorusGeometry(2.38, 0.17, 10, 40), dark, x, 2.6, z);
      this.mesh(new THREE.CircleGeometry(2.3, 36), new THREE.MeshStandardMaterial({ color: 0x0a0f18, roughness: 0.9 }), x, 2.6, -9.4);
      const core = this.pointLight(x, 2.6, -8.4, 0x4cc3ff, 14, 8);
      const rotor = new THREE.Group();
      rotor.position.set(x, 2.6, -7.6);
      for (let b = 0; b < 9; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2, 0.06), dark);
        blade.geometry.translate(0, 1.15, 0);
        blade.rotation.set(0, 0.62, 0);
        const arm = new THREE.Group();
        arm.rotation.z = (b / 9) * Math.PI * 2;
        arm.add(blade);
        rotor.add(arm);
      }
      rotor.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), steel));
      this.add(rotor);
      for (let r = 0.8; r < 2.3; r += 0.5) this.mesh(new THREE.TorusGeometry(r, 0.025, 5, 40), dark, x, 2.6, -6.85);
      this.mesh(new THREE.BoxGeometry(4, 0.7, 3), this.mat('concrete'), x, 0.35, -8.4, { cast: true });
      this.onTick((t, dt, match) => {
        const boost = match.hazardState?.teslaPhase === 'idle' ? 1 : 2.6;
        rotor.rotation.z += dt * 5 * dir * boost;
        core.intensity = 12 * boost + Math.sin(t * 30) * 2;
      });
    }
    // Cañerías
    const pipe = (pts, r) => this.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.1), 70, r, 12), dark, 0, 0, 0, { cast: true });
    pipe([[-26, 9, -12.6], [-14, 9, -12.6], [-13.4, 8.4, -12.6], [-13.4, 1, -12.6], [-12.6, 0.5, -12], [-8, 0.5, -10]], 0.34);
    pipe([[26, 10, -12.6], [14, 10, -12.6], [13.4, 9.4, -12.6], [13.4, 1, -12.6], [12.6, 0.5, -12], [8, 0.5, -10]], 0.34);
    pipe([[-26, 17, -12.5], [0, 17, -12.5], [26, 17, -12.5]], 0.5);

    // Bobinas Tesla: base, bobinado de cobre y toroide
    const copper = new THREE.MeshStandardMaterial({ color: 0xc87941, metalness: 1, roughness: 0.32 });
    const coils = [-10.3, 10.3].map((x) => {
      this.mesh(new THREE.CylinderGeometry(1.1, 1.35, 1.1, 20), steel, x, 0.55, -4.3, { cast: true });
      this.mesh(new THREE.CylinderGeometry(0.52, 0.62, 5.2, 18), dark, x, 3.7, -4.3, { cast: true });
      for (let i = 0; i < 16; i++) this.mesh(new THREE.TorusGeometry(0.66 - i * 0.005, 0.085, 8, 22).rotateX(Math.PI / 2), copper, x, 1.5 + i * 0.29, -4.3);
      this.mesh(new THREE.TorusGeometry(1.15, 0.42, 16, 36).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xdfe7f2, metalness: 1, roughness: 0.14 }), x, 6.6, -4.3, { cast: true });
      return { x, halo: this.glow(x, 6.7, -4, 4.6, 0x7fd4ff, 0.5) };
    });
    const link = this.bolt(0x7fd4ff, 0.05, 30);
    this.onTick((t, dt, match) => {
      const ph = match.hazardState?.teslaPhase || 'idle';
      link.visible = ph !== 'idle';
      if (ph !== 'idle') link.draw(t, -9.2, 6.7, 9.2, 6.7, -4.2, ph === 'active' ? 2.4 : 1.1);
      for (const c of coils) c.halo.material.opacity = ph === 'active' ? 1 : ph === 'warn' ? 0.5 + Math.random() * 0.5 : 0.35;
    });

    // Cinta transportadora central: las flechas indican hacia dónde empuja
    const belt = cachedCanvas('belt', 256, 128, (ctx) => {
      ctx.fillStyle = 'rgba(12,17,26,0.88)';
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = '#f5c518';
      ctx.lineWidth = 9;
      for (const x of [40, 168]) {
        ctx.beginPath();
        ctx.moveTo(x, 26);
        ctx.lineTo(x + 34, 64);
        ctx.lineTo(x, 102);
        ctx.stroke();
      }
    }, { repeat: true }).clone();
    belt.userData.own = true;
    const bg = new THREE.PlaneGeometry(440 * S, 2.3);
    bg.rotateX(-Math.PI / 2);
    const strip = this.mesh(bg, new THREE.MeshStandardMaterial({ map: belt, transparent: true, roughness: 0.6, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -4 }), 0, 0.022, 0);
    let scroll = 0;
    this.onTick((t, dt, match) => {
      const dir = match.hazardState?.beltDir ?? 1;
      scroll -= dt * dir * 0.75;
      belt.repeat.set(4 * dir, 1);
      belt.offset.x = scroll * dir;
      strip.visible = !match.crumbleMask?.[3];
    });
    this.drift({ count: 70, color: 0x9fd8ff, size: 0.08, box: [-15, 15, 0.2, 10, -10, 3], vel: [0.2, 0.35], opacity: 0.6 });
  }

  // -------------------------------------------------------------- Cañón

  buildCanyon() {
    const strata = [[0.86, 0.5, 0.3], [0.72, 0.36, 0.21], [0.95, 0.68, 0.45], [0.62, 0.3, 0.19], [0.88, 0.58, 0.38]];
    const tint = (x, y, z, out, k) => {
      const v = y * 0.62 + fbm((x + 60) / 120, (z + 60) / 120, 8, 3, 3) * 1.6 + 20;
      const a = strata[Math.floor(v) % 5];
      const b = strata[(Math.floor(v) + 1) % 5];
      const t = smooth(0.65, 1, v % 1);
      for (let i = 0; i < 3; i++) out[k + i] = (a[i] + (b[i] - a[i]) * t) * 1.15;
    };
    const height = (x, z) => {
      const u = (x + 60) / 120;
      const v = (z + 70) / 120;
      const n = fbm(u, v, 9, 4, 12);
      const mesa = smooth(0.5, 0.57, n) * 10 + smooth(0.6, 0.65, n) * 8;
      const gorge = 1 - smooth(5, 13, Math.abs(x + Math.sin(z * 0.16) * 3)) * 0.0;
      const wall = smooth(11, 17, Math.abs(x) - z * 0.12) * 13 * (0.7 + n * 0.7);
      return -0.15 + (mesa * gorge + wall) * smooth(-10, -19, z) + fbm(u, v, 40, 3, 4) * 1.1 * smooth(-9, -14, z);
    };
    this.terrain({ z0: -64, z1: -8, nx: 170, nz: 80, height, mat: this.mat('cliff'), uv: 8, tint });

    // Arco natural de piedra
    const arch = new THREE.TorusGeometry(6.2, 1.55, 14, 46, Math.PI);
    const p = arch.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const n = bump(p.getX(i) * 0.5, p.getY(i) * 0.5, p.getZ(i) * 0.5, 6) * 0.75;
      p.setXYZ(i, p.getX(i) * (1 + n * 0.09), p.getY(i) * 1.12 + n * 0.5, p.getZ(i) * 1.15 + n * 0.6);
    }
    arch.computeVertexNormals();
    worldUV(arch, 0, 0, 0, 5);
    this.mesh(arch, this.mat('cliff', { color: 0xd98a58 }), 0.5, 0, -15, { cast: true });

    this.ledge(12.4, -7.2, 'cliff', { color: 0xd9925f });
    this.boulders([
      [-13.6, 0.5, -4.6, 1.9, 1.1], [13.9, 0.5, -4.8, 2.1, 1.2], [-12, 0.2, -3.6, 0.8], [12.3, 0.2, -3.3, 0.7],
      [-14.4, 0.3, 3.7, 1.5], [14.6, 0.2, 3.9, 1.3], [-10.4, 0.1, -4.9, 0.55], [9.7, 0.1, -5.1, 0.5],
    ], 'cliff', { color: 0xd28a5a });

    // Matas secas
    const bush = new THREE.MeshStandardMaterial({ color: 0x9c8447, roughness: 1, side: THREE.DoubleSide });
    this.tufts([[-11, -4], [10.8, -3.9], [-7.4, -4.6], [6.6, -4.8], [-14, 2.6], [13.6, 2.8], [2.8, -5.2], [-3.4, -5.1]].flatMap(([x, z], i) =>
      Array.from({ length: 16 }, (_, k) => [x + (hash(i, k, 1) - 0.5) * 0.8, z + (hash(i, k, 2) - 0.5) * 0.5, 0.5 + hash(i, k, 3) * 0.6])), bush);
    this.glow(-22, 17, -55, 34, 0xffdca0, 0.8);
    this.drift({ count: 90, color: 0xffdcae, size: 0.11, box: [-16, 16, 0.1, 8, -10, 4], vel: [1.6, 0.05], sway: 0.6, opacity: 0.5 });
  }

  // Hojas o pastos instanciados que se mecen con el viento
  tufts(list, mat) {
    const blade = new THREE.ConeGeometry(0.035, 1, 3);
    blade.translate(0, 0.5, 0);
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = this.clock;
      sh.uniforms.uWind = this.windUniform = this.windUniform || { value: 0 };
      sh.vertexShader = `uniform float uT; uniform float uWind;\n${sh.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.x += position.y * position.y * (sin(uT * 2.2 + instanceMatrix[3].x * 0.8 + instanceMatrix[3].z) * 0.14 + uWind * 0.6);`
      );
    };
    const im = new THREE.InstancedMesh(blade, mat, list.length);
    const o = new THREE.Object3D();
    list.forEach(([x, z, h], i) => {
      o.position.set(x, 0, z);
      o.scale.set(1.2, h, 1.2);
      o.rotation.set((hash(i, 7) - 0.5) * 0.7, hash(i, 8) * 6, (hash(i, 9) - 0.5) * 0.9);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    });
    im.frustumCulled = false;
    im.receiveShadow = true;
    this.add(im);
  }

  // -------------------------------------------------------------- Pilar Celeste

  buildSkyPillar() {
    const stone = this.mat('flagstone');
    // Canto del templo flotante y su base de roca
    const rim = new THREE.BoxGeometry(31, 1.4, 1);
    worldUV(rim, 0, 0, 0, 4);
    this.mesh(rim, stone, 0, -0.71, -6.2);

    // Columnas estriadas, algunas rotas
    const column = (x, z, h, broken) => {
      const g = new THREE.CylinderGeometry(0.62, 0.74, h, 40, 10);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const a = Math.atan2(pos.getZ(i), pos.getX(i));
        const k = 1 - Math.pow(Math.abs(Math.sin(a * 10)), 2) * 0.07;
        let y = pos.getY(i);
        if (broken && y > h * 0.3) y -= Math.abs(bump(Math.cos(a) * 2, x, Math.sin(a) * 2, 5)) * 1.9;
        pos.setXYZ(i, pos.getX(i) * k, y, pos.getZ(i) * k);
      }
      g.computeVertexNormals();
      worldUV(g, x, h / 2, z, 3);
      this.mesh(g, stone, x, h / 2, z, { cast: true });
      this.mesh(new THREE.BoxGeometry(1.9, 0.4, 1.9), stone, x, 0.2, z, { cast: true });
      if (!broken) this.mesh(new THREE.BoxGeometry(1.8, 0.45, 1.8), stone, x, h + 0.2, z, { cast: true });
    };
    column(-12.4, -5.2, 8.6);
    column(-8.6, -5.2, 8.6);
    column(8.6, -5.2, 8.6);
    column(12.4, -5.2, 4.6, true);
    column(-4.6, -5.4, 3.2, true);
    column(4.8, -5.4, 2.1, true);
    const beamG = new THREE.BoxGeometry(6.2, 0.9, 1.7, 20, 3, 5);
    worldUV(beamG, 0, 0, 0, 3);
    this.mesh(beamG, stone, -10.5, 9.45, -5.2, { cast: true });
    this.boulders([[11, 0.15, -4.3, 0.75, 0.6], [3.4, 0.1, -4.6, 0.5, 0.6], [-6, 0.1, -4.4, 0.45, 0.6], [14.2, 0.2, 3.4, 0.9, 0.7]], 'flagstone');
    this.spectators([-11, -10, -7, -6.1, -2.9, -1.6, 1.6, 2.9, 6.1, 7, 10, 11].map((x) => [x, 0.66, -4.9]));

    // Pasto entre las losas
    const grass = new THREE.MeshStandardMaterial({ color: 0x5fa03c, roughness: 0.95 });
    const blades = [];
    for (let i = 0; i < (this.host.low ? 260 : 900); i++) {
      const front = hash(i, 1, 4) > 0.55;
      const x = (hash(i, 2, 4) - 0.5) * 29;
      const z = front ? 2.4 + hash(i, 3, 4) * 3.2 : -3.4 - hash(i, 3, 4) * 2.4;
      if (fbm((x + 15) / 30, (z + 7) / 14, 6, 3, 9) < 0.5) continue;
      blades.push([x, z, 0.16 + hash(i, 5, 4) * 0.34]);
    }
    this.tufts(blades, grass);

    // Picos que asoman entre un mar de nubes
    this.terrain({
      z0: -62, z1: -16, uv: 9, mat: this.mat('cliff', { color: 0x9fb09a }),
      height: (x, z) => {
        const r = 1 - Math.abs(fbm((x + 60) / 120, (z + 70) / 120, 10, 5, 31) - 0.5) * 2;
        return -17 + Math.pow(r, 3.2) * 29;
      },
    });
    const puffs = [];
    for (let i = 0; i < (this.host.low ? 14 : 34); i++) {
      const z = -10 - (i / 34) * 42;
      puffs.push([(hash(i, 1, 6) - 0.5) * 80, -3.4 + hash(i, 2, 6) * 1.8 - z * 0.012, z, 13 + hash(i, 3, 6) * 12, 5 + hash(i, 4, 6) * 3]);
    }
    const low = this.clouds(puffs, { speed: 0.35, opacity: 0.92, lit: true });
    const high = this.clouds([[-20, 15, -45, 18, 6], [8, 19, -50, 22, 7], [26, 13, -42, 14, 5]], { speed: 0.6, opacity: 0.75, lit: true });
    this.glow(17, 21, -56, 40, 0xfff0c8, 0.95);
    const pollen = this.drift({ count: 80, color: 0xfdf6d0, size: 0.09, box: [-16, 16, 0.2, 10, -8, 4], vel: [0.5, 0.1], opacity: 0.75 });
    this.onTick((t, dt, match) => {
      const hs = match.hazardState;
      const target = hs?.windActive ? hs.windDir : 0;
      this.wind = (this.wind || 0) + (target - (this.wind || 0)) * Math.min(1, dt * 3);
      low.wind = high.wind = this.wind * 5;
      pollen.boost[0] = this.wind * 16;
      if (this.windUniform) this.windUniform.value = this.wind;
    });
  }

  // -------------------------------------------------------------- Estadios al aire libre

  // Superficie de agua que ondula detrás de la cancha
  sea(color, y = -0.5, z0 = -60, z1 = -8) {
    const g = new THREE.PlaneGeometry(150, z1 - z0, 80, 40);
    g.rotateX(-Math.PI / 2);
    const m = this.mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.16, metalness: 0.35, flatShading: true }), 0, y, (z0 + z1) / 2, { receive: false });
    const pos = g.attributes.position;
    let skip = 0;
    this.onTick((t) => {
      // La mitad de las veces alcanza para que las olas se vean fluidas
      if (skip++ % 2) return;
      for (let i = 0; i < pos.count; i++) pos.setY(i, Math.sin(pos.getX(i) * 0.5 + t * 1.4) * 0.12 + Math.cos(pos.getZ(i) * 0.7 + t * 1.1) * 0.14);
      pos.needsUpdate = true;
    });
    return m;
  }

  // Cristales o témpanos facetados
  crystals(list, color, glow = 0.35) {
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.12, metalness: 0.1, flatShading: true });
    list.forEach(([x, y, z, r, h], i) => {
      const m = this.mesh(new THREE.ConeGeometry(r, h, 5 + (i % 3)), mat, x, y + h / 2, z, { cast: true });
      m.rotation.set((hash(i, 11) - 0.5) * 0.3, hash(i, 12) * 6, (hash(i, 13) - 0.5) * 0.35);
    });
  }

  buildSeafoam() {
    this.sea(0x2f86b8);
    this.crystals([
      [-14, -0.5, -10, 2.6, 7], [-9.5, -0.5, -13, 1.8, 4.5], [-18, -0.5, -18, 4, 10], [12, -0.5, -11, 2.2, 6],
      [17, -0.5, -17, 3.8, 9], [6, -0.5, -22, 2.4, 5], [-4, -0.5, -28, 3, 6.5], [-13.8, 0, -3.8, 0.8, 2.4],
      [14.2, 0, -3.6, 0.9, 2.8], [12.8, 0, -4.4, 0.55, 1.5], [-12.2, 0, -4.6, 0.5, 1.4],
    ], 0xaee6ff, 0.22);
    // Faro
    const stone = this.mat('flagstone', { color: 0xf5fbff });
    this.mesh(new THREE.CylinderGeometry(0.9, 1.4, 9, 16), stone, 9, 4, -16, { cast: true });
    this.mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.5, 16), this.mat('flagstone', { color: 0xc0392b }), 9, 8.7, -16);
    const lamp = this.glow(9, 9.4, -15, 5, 0xfff2b0, 0.9);
    this.onTick((t) => (lamp.material.opacity = 0.45 + Math.abs(Math.sin(t * 1.4)) * 0.5));
    this.spectators([-11, -8, -5, 5, 8, 11].map((x) => [x, 0.66, -4.9]));
    // Columna de agua que marca el géiser
    const jet = this.stage.updraft;
    this.drift({ count: 90, color: 0x9be8ff, size: 0.16, box: [X(jet.x), X(jet.x + jet.w), 0.05, 7, -0.6, 0.6], vel: [0, 5], sway: 0.2, opacity: 0.8 });
    this.clouds([[-24, 13, -48, 20, 6], [6, 17, -52, 24, 7], [28, 12, -44, 16, 5]], { speed: 0.5, opacity: 0.8, lit: true });
    const snow = this.drift({ count: 220, color: 0xffffff, size: 0.1, box: [-17, 17, 0, 11, -9, 5], vel: [0.4, -1.1], sway: 0.7, opacity: 0.85 });
    this.onTick((t, dt, match) => (snow.boost[0] = match.hazardState?.windActive ? match.hazardState.windDir * 14 : 0));
  }

  buildMoonlight() {
    this.terrain({
      z0: -62, z1: -8, uv: 8, mat: this.mat('cliff', { color: 0x8884b8 }),
      height: (x, z) => {
        const n = fbm((x + 60) / 120, (z + 70) / 120, 11, 4, 41);
        return -0.2 + smooth(-9, -20, z) * (smooth(0.52, 0.72, n) * 11 - smooth(0.42, 0.3, n) * 2);
      },
    });
    this.crystals([
      [-13.4, 0, -4.4, 0.55, 2.6], [-12.4, 0, -4.9, 0.4, 1.7], [-14.3, 0, -3.6, 0.35, 1.2], [13.2, 0, -4.6, 0.6, 3],
      [14.2, 0, -3.8, 0.4, 1.6], [-6.5, 0, -6, 0.3, 1.1], [7.2, 0, -6.2, 0.34, 1.3],
    ], 0xf9a8d4, 0.9);
    this.ledge(12.4, -7.4, 'cliff', { color: 0x9a96cc });
    this.glow(-14, 19, -55, 26, 0xf4f1ff, 1);
    this.glow(-14, 19, -54, 12, 0xffffff, 1);
    this.drift({ count: 110, color: 0xffd9f2, size: 0.1, box: [-16, 16, 0.1, 10, -9, 4], vel: [0.12, 0.22], sway: 0.4, opacity: 0.75 });
  }

  buildSafari() {
    // Hongos saltarines donde están los trampolines
    for (const pad of this.stage.jumpPads) {
      const x = X(pad.x + pad.w / 2);
      this.mesh(new THREE.CylinderGeometry(0.3, 0.45, 0.45, 12), new THREE.MeshStandardMaterial({ color: 0xf5ead0, roughness: 0.8 }), x, 0.22, -0.2, { cast: true });
      const cap = this.mesh(new THREE.SphereGeometry(pad.w * S * 0.55, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, roughness: 0.4 }), x, 0.4, -0.2, { cast: true });
      cap.scale.y = 0.5;
      this.onTick((t) => (cap.scale.y = 0.5 + Math.sin(t * 4 + x) * 0.04));
      this.glow(x, 0.8, 0, 1.8, 0xf9a8d4, 0.45);
    }
    this.terrain({
      z0: -62, z1: -8, uv: 9, mat: this.mat('sand', { color: 0x76a352 }),
      height: (x, z) => -0.15 + smooth(-10, -30, z) * fbm((x + 60) / 120, (z + 70) / 120, 9, 4, 7) * 9,
    });
    const bark = this.mat('bark');
    const leaf = [0x3f7d2c, 0x55983a, 0x2f6a2a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const trees = [[-14.5, -6.5], [-10.5, -11], [-6, -14], [6.5, -13], [11, -10.5], [14.8, -6], [-18, -15], [18, -16], [0.5, -20], [-12, -22], [12, -23]];
    trees.forEach(([x, z], i) => {
      const h = 4.2 + hash(i, 1, 8) * 2.4;
      this.mesh(new THREE.CylinderGeometry(0.28, 0.5, h, 9), bark, x, h / 2, z, { cast: true });
      for (let k = 0; k < 4; k++) {
        const m = this.mesh(ball, leaf[(i + k) % 3], x + (hash(i, k, 2) - 0.5) * 2.4, h + (hash(i, k, 3) - 0.3) * 1.8, z + (hash(i, k, 4) - 0.5) * 1.6, { cast: true });
        m.scale.setScalar(1.3 + hash(i, k, 5) * 0.8);
      }
    });
    const grass = new THREE.MeshStandardMaterial({ color: 0x6fae3f, roughness: 0.95 });
    const blades = [];
    for (let i = 0; i < (this.host.low ? 320 : 1100); i++) {
      const front = hash(i, 1, 9) > 0.6;
      blades.push([(hash(i, 2, 9) - 0.5) * 30, front ? 2.4 + hash(i, 3, 9) * 3.4 : -2.4 - hash(i, 3, 9) * 4.6, 0.2 + hash(i, 5, 9) * 0.45]);
    }
    this.tufts(blades, grass);
    this.spectators([-12, -9, -7.6, -3, 3, 7.6, 9, 12].map((x) => [x, 0.62, -5]));
    this.clouds([[-22, 16, -50, 18, 6], [14, 18, -52, 22, 7]], { speed: 0.4, opacity: 0.8, lit: true });
    this.glow(18, 20, -54, 30, 0xfff4b8, 0.8);
    this.drift({ count: 70, color: 0xfdff9a, size: 0.12, box: [-15, 15, 0.3, 6, -7, 4], vel: [0.25, 0.08], sway: 0.9, opacity: 0.85 });
  }

  buildBeach() {
    this.sea(0x1b7f9c, -0.3, -62, -9);
    this.ledge(12.4, -7.2, 'concrete', { color: 0xf0d8a4 });
    const bark = this.mat('bark', { color: 0xd9a878 });
    const frond = new THREE.MeshStandardMaterial({ color: 0x2f7a46, roughness: 0.85, side: THREE.DoubleSide, flatShading: true });
    [[-13.6, -4.6, 5.6, 0.2], [-11.4, -6, 4.2, 0.12], [13.2, -4.8, 6.2, -0.22], [11.2, -6.4, 4, -0.1]].forEach(([x, z, h, lean]) => {
      const trunk = this.mesh(new THREE.CylinderGeometry(0.16, 0.34, h, 8), bark, x, h / 2, z, { cast: true });
      trunk.rotation.z = lean;
      const top = new THREE.Group();
      top.position.set(x - Math.sin(lean) * h * 0.5, h, z);
      for (let k = 0; k < 7; k++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.8, 4), frond);
        leaf.scale.z = 0.18;
        leaf.position.set(Math.cos(k * 0.9) * 1.15, -0.15, Math.sin(k * 0.9) * 1.15);
        leaf.rotation.set(Math.sin(k * 0.9) * 1.9, 0, -Math.cos(k * 0.9) * 1.9);
        leaf.castShadow = true;
        top.add(leaf);
      }
      this.add(top);
      this.onTick((t) => (top.rotation.z = Math.sin(t * 0.9 + x) * 0.05));
    });
    this.boulders([[-15, 0.2, 3.6, 1.2, 0.6], [15, 0.2, 3.4, 1.4, 0.55], [-8.4, 0.05, -5.6, 0.5, 0.6]], 'cliff', { color: 0xc99a74 });
    this.glow(6, 7, -58, 40, 0xffb35c, 0.95);
    this.glow(6, 7, -57, 14, 0xfff0c0, 1);
    this.clouds([[-26, 14, -50, 22, 5], [4, 19, -54, 26, 6], [24, 11, -48, 18, 4]], { color: 0xffc4a0, speed: 0.3, opacity: 0.85, lit: true });
    this.drift({ count: 50, color: 0xffd9a0, size: 0.09, box: [-16, 16, 0.2, 7, -8, 4], vel: [0.6, 0.06], opacity: 0.6 });
  }

  // -------------------------------------------------------------- Distorsión

  buildDistortion() {
    const obs = this.mat('obsidian');
    const violet = new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x7e22ce, emissiveIntensity: 1.1, roughness: 0.08, metalness: 0.1, flatShading: true });
    const cyan = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x0e7490, emissiveIntensity: 1.2, roughness: 0.08, metalness: 0.1, flatShading: true });
    const cluster = (x, y, z, s, parent) => {
      for (let i = 0; i < 6; i++) {
        const h = (0.8 + hash(i, x | 0, 3) * 1.5) * s;
        const m = this.mesh(new THREE.CylinderGeometry(0.02, 0.2 * s, h, 6), i % 3 ? violet : cyan, x + (hash(i, 1, x | 0) - 0.5) * s, y + h * 0.4, z + (hash(i, 2, x | 0) - 0.5) * s * 0.6, { cast: true, parent });
        m.rotation.set((hash(i, 4) - 0.5) * 0.8, 0, (hash(i, 5) - 0.5) * 1.1);
      }
    };
    cluster(-11.6, 0, -4.4, 1.6);
    cluster(11.8, 0, -4.5, 1.8);
    cluster(-7.4, 0, -5.4, 0.9);
    cluster(7, 0, -5.5, 0.9);

    // Islas a la deriva
    const isles = [];
    [[-19, 7, -20, 4.2], [18, 10, -24, 5], [-8, 13.5, -28, 3.4], [9, 4, -17, 2.2], [-27, 14, -34, 6], [28, 3, -30, 5], [2, 8, -36, 4]].forEach(([x, y, z, r], i) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const geo = rockGeometry(i + 11, 0.5, 22);
      const p = geo.attributes.position;
      for (let k = 0; k < p.count; k++) if (p.getY(k) > 0.18) p.setY(k, 0.18 + (p.getY(k) - 0.18) * 0.18);
      geo.computeVertexNormals();
      const m = this.mesh(geo, obs, 0, 0, 0, { parent: g });
      m.scale.set(r, r * 0.95, r * 0.8);
      cluster(0, r * 0.2, 0, r * 0.34, g);
      this.add(g);
      isles.push({ g, y, i });
    });
    // Anillo roto que gira detrás de la arena
    const ring = new THREE.Group();
    ring.position.set(0, 8.5, -26);
    for (let i = 0; i < 9; i++) {
      const seg = new THREE.Mesh(new THREE.TorusGeometry(12, 0.85, 10, 16, 0.5), obs);
      seg.rotation.z = (i / 9) * Math.PI * 2;
      seg.position.set(Math.cos(seg.rotation.z + 0.25) * (i % 3) * 0.5, Math.sin(seg.rotation.z + 0.25) * (i % 3) * 0.5, 0);
      ring.add(seg);
    }
    this.add(ring);
    this.glow(0, 8.5, -27, 30, 0xa21caf, 0.7);
    this.glow(0, 8.5, -26.5, 9, 0xffffff, 0.8);
    this.onTick((t) => {
      for (const o of isles) {
        o.g.position.y = o.y + Math.sin(t * 0.4 + o.i * 1.4) * 0.7;
        o.g.rotation.y = t * 0.03 * (o.i % 2 ? 1 : -1);
      }
      ring.rotation.z = t * 0.06;
      ring.rotation.y = Math.sin(t * 0.12) * 0.35;
    });
    this.ledge(6.4, -5.6, 'obsidian');

    // Portales con remolino
    const swirl = cachedCanvas('swirl', 256, 256, (ctx) => {
      ctx.translate(128, 128);
      for (let a = 0; a < 5; a++) {
        for (let i = 0; i < 90; i++) {
          const k = i / 90;
          const ang = (a / 5) * Math.PI * 2 + k * 4.6;
          ctx.fillStyle = `rgba(255,255,255,${0.32 * Math.sin(k * Math.PI)})`;
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * k * 120, Math.sin(ang) * k * 120, 3 + k * 11, 0, 7);
          ctx.fill();
        }
      }
    });
    [[this.stage.wallLeft + 26, 0xe879f9, 1], [this.stage.wallRight - 26, 0x67e8f9, -1]].forEach(([px, color, dir]) => {
      const g = new THREE.Group();
      g.position.set(X(px), 1.75, 0);
      g.scale.x = 0.55;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 40), new THREE.MeshBasicMaterial({ map: swirl, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      const frame = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.13, 10, 40), new THREE.MeshStandardMaterial({ color: 0x1b1030, emissive: color, emissiveIntensity: 0.8, metalness: 0.8, roughness: 0.2 }));
      g.add(disc, frame);
      this.glow(0, 0, 0.1, 5, color, 0.45, g);
      this.add(g);
      this.pointLight(X(px), 1.8, 1, color, 12, 7);
      this.onTick((t) => (disc.rotation.z = -t * 2.4 * dir));
    });
    this.drift({ count: 130, color: 0xd8b4fe, size: 0.11, box: [-17, 17, -1, 12, -14, 4], vel: [0.1, 0.5], sway: 0.7, opacity: 0.8 });
  }

  // -------------------------------------------------------------- peligros

  buildHazards() {
    const { stage } = this;
    if (stage.hazardType === 'geysers') {
      this.geysers = [0, 1].map(() => {
        const g = new THREE.Group();
        const map = getSurface('lava', this.texSize).map.clone();
        map.userData.own = true;
        map.repeat.set(2, 1.4);
        const column = new THREE.Group();
        for (const [r, o] of [[0.62, 1], [0.95, 0.45], [1.3, 0.2]]) {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.25, r * 0.7, 6, 18, 1, true), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(2, 1.6, 1.3), transparent: true, opacity: o, blending: o < 1 ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: o === 1, side: THREE.DoubleSide }));
          m.position.y = 3;
          column.add(m);
        }
        this.glow(0, 5.6, 0, 6, 0xffa64a, 0.8, column);
        const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.05, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(2, 1.5, 1.2), transparent: true }));
        mouth.position.y = 0.04;
        const warn = this.glow(0, 0.5, 0, 3.4, 0xffb347, 0.8, g);
        g.add(column, mouth);
        g.visible = false;
        this.add(g);
        return { g, column, mouth, warn, map };
      });
      // Marea de lava
      const s = this.lavaPlane((stage.wallRight - stage.wallLeft) * S + 1.2, 19, 0, -0.6, 5.4, 7);
      this.tide = s;
      this.ticks.pop();
      const map = s.material.map;
      const front = this.mesh(new THREE.PlaneGeometry(25.6, 3), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.5, 1.2, 1) }), 0, -2.1, 14.9, { receive: false });
      this.onTick((t, dt, match) => {
        const h = (match.hazardState?.tideLevel || 0) * S;
        map.offset.set(t * 0.05, t * 0.03);
        s.visible = front.visible = h > 0.02;
        s.position.y = h + Math.sin(t * 5) * 0.03;
        front.position.y = s.position.y - 1.5;
      });
      this.onTick((t, dt, match) => {
        const list = match.hazardState?.geysers;
        this.geysers.forEach((n, i) => {
          const d = list?.[i];
          n.g.visible = Boolean(d);
          if (!d) return;
          n.g.position.x = X(d.x);
          n.map.offset.y = -t * 2.4;
          const on = d.phase === 'active';
          n.column.visible = on;
          n.column.scale.y = on ? 0.94 + Math.sin(t * 26) * 0.06 : 1;
          n.warn.material.opacity = 0.55 + Math.sin(t * 22) * 0.4;
          n.mouth.scale.setScalar(on ? 1.2 : 0.7 + Math.sin(t * 14) * 0.12);
        });
      });
    }

    if (stage.hazardType === 'rockfall') {
      const mat = this.mat('cliff', { color: 0xb8744a });
      const nodes = [0, 1, 2].map((i) => {
        const rock = this.mesh(rockGeometry(i + 21), mat, 0, 0, 0, { cast: true });
        rock.scale.setScalar(0.95);
        const ring = this.mesh(new THREE.RingGeometry(0.55, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a2f, transparent: true, depthWrite: false }), 0, 0.03, 0, { receive: false });
        return { rock, ring };
      });
      this.onTick((t, dt, match) => {
        const list = match.hazardState?.rocks;
        nodes.forEach((n, i) => {
          const d = list?.[i];
          n.ring.visible = Boolean(d);
          n.rock.visible = Boolean(d && d.y > -60 && d.y < 640);
          if (!d) return;
          n.ring.position.x = n.rock.position.x = X(d.x);
          n.ring.material.opacity = 0.6 + Math.sin(t * 18) * 0.35;
          n.rock.position.y = Y(d.y);
          n.rock.rotation.set(t * 4 + i, t * 2.4, 0);
        });
      });
    }

    if (stage.hazardType === 'tesla') {
      const bolts = [[180, 440], [840, 1105]].map(([a, b]) => ({ a: X(a), b: X(b), y: Y(445), bolt: this.bolt(0xffe14d, 0.07, 14) }));
      this.onTick((t, dt, match) => {
        const ph = match.hazardState?.teslaPhase || 'idle';
        for (const b of bolts) {
          b.bolt.visible = ph === 'active' || (ph === 'warn' && Math.sin(t * 40) > 0.1);
          b.bolt.draw(t, b.a, b.y, b.b, b.y, 0.3, ph === 'active' ? 1.1 : 0.25);
        }
      });
    }

    if (stage.hazardType === 'rift') {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.06, 8, 60), new THREE.MeshBasicMaterial({ color: 0xf0abfc, transparent: true }));
      const core = this.glow(0, 0, 0, 5, 0xd946ef, 0.6, g);
      g.add(ring);
      this.add(g);
      this.onTick((t, dt, match) => {
        const r = match.hazardState?.rift;
        g.visible = Boolean(r);
        if (!r) return;
        g.position.set(X(r.x), Y(r.y), 0.1);
        ring.scale.setScalar(0.25 + 0.75 * r.k);
        ring.material.opacity = 0.55 + Math.sin(t * 26) * 0.35;
        core.scale.setScalar(1 + r.k * 5);
      });
    }
  }

  // -------------------------------------------------------------- objetos interactivos

  buildObjects() {
    const makers = {
      ball: () => {
        const tex = cachedCanvas('pokeball', 512, 256, (ctx) => {
          ctx.fillStyle = '#d92b3a';
          ctx.fillRect(0, 0, 512, 128);
          ctx.fillStyle = '#f2f4f8';
          ctx.fillRect(0, 128, 512, 128);
          ctx.fillStyle = '#14181f';
          ctx.fillRect(0, 118, 512, 20);
          for (const x of [128, 384]) {
            ctx.fillStyle = '#14181f';
            ctx.beginPath();
            ctx.arc(x, 128, 30, 0, 7);
            ctx.fill();
            ctx.fillStyle = '#f2f4f8';
            ctx.beginPath();
            ctx.arc(x, 128, 19, 0, 7);
            ctx.fill();
          }
        });
        const g = new THREE.Group();
        const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.22, metalness: 0.15 }));
        ball.castShadow = true;
        g.add(ball);
        const trail = this.glow(0, 0, -0.2, 4, 0xffd23f, 0, g);
        return { g, tick: (o, t, dt) => {
          g.scale.setScalar(o.r * S);
          ball.rotation.z -= ((o.vx || 0) / o.r) * dt;
          trail.material.opacity = o.hot ? 0.9 : 0;
        } };
      },
      geode: () => {
        const g = new THREE.Group();
        const shell = this.mesh(rockGeometry(33, 0.3), this.mat('basalt'), 0, 0, 0, { cast: true, parent: g });
        const mat = new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff6a00, emissiveIntensity: 1.4, roughness: 0.1, flatShading: true });
        for (let i = 0; i < 7; i++) {
          const c = this.mesh(new THREE.CylinderGeometry(0.02, 0.2, 1.1, 6), mat, Math.sin(i * 0.9 - 2.7) * 0.72, 0.62 + (i % 2) * 0.12, 0.35, { parent: g });
          c.rotation.z = -Math.sin(i * 0.9 - 2.7) * 0.9;
        }
        const halo = this.glow(0, 0.3, 0.3, 4, 0xff8a2f, 0.5, g);
        return { g, tick: (o, t) => {
          const grow = o.ready ? 1 : 1 - clamp01(o.cd / 2);
          g.visible = grow > 0.02;
          g.scale.setScalar(o.r * S * grow * (1 + o.flash * 0.12));
          shell.rotation.z = Math.sin(t * 60) * o.flash * 0.1;
          mat.emissiveIntensity = 1.1 + (3 - o.hp) * 0.9 + Math.sin(t * 4) * 0.3;
          halo.material.opacity = 0.35 + (3 - o.hp) * 0.2;
        } };
      },
      generator: () => {
        const g = new THREE.Group();
        const steel = this.mat('panel', { color: 0xa9bad0 });
        this.mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.4, 20), steel, 0, -0.8, 0, { cast: true, parent: g });
        this.mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.7, 18), new THREE.MeshStandardMaterial({ color: 0x1b2432, metalness: 0.9, roughness: 0.3 }), 0, 0.1, 0, { cast: true, parent: g });
        this.mesh(new THREE.CylinderGeometry(0.75, 0.6, 0.28, 18), steel, 0, 1.0, 0, { cast: true, parent: g });
        const rings = [0, 1, 2].map((i) => this.mesh(new THREE.TorusGeometry(0.66, 0.1, 10, 26).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x25405c }), 0, -0.4 + i * 0.5, 0, { receive: false, parent: g }));
        const halo = this.glow(0, 0.2, 0.5, 4.5, 0x7fd4ff, 0.3, g);
        return { g, tick: (o, t) => {
          g.scale.setScalar(o.r * S);
          const lit = o.phase === 'fire' ? 3 : o.max - o.hp;
          rings.forEach((r, i) => r.material.color.setHex(i < lit ? (o.phase === 'fire' && Math.sin(t * 40) > 0 ? 0xffffff : 0xffe14d) : o.ready ? 0x2f7fb8 : 0x1c2a3a));
          halo.material.opacity = 0.15 + lit * 0.25;
        } };
      },
      hangrock: () => {
        const g = new THREE.Group();
        const rock = this.mesh(rockGeometry(41, 0.36), this.mat('cliff', { color: 0xc9804f }), 0, 0, 0, { cast: true, parent: g });
        const net = new THREE.Mesh(new THREE.SphereGeometry(1.13, 9, 7), new THREE.MeshBasicMaterial({ color: 0x5b4128, wireframe: true }));
        g.add(net);
        const rope = this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), this.mat('bark'), 0, 0, 0);
        return { g, tick: (o, t) => {
          const y = Y(o.y);
          g.visible = o.phase === 'fall' || o.ready || o.cd < 1.2;
          g.scale.setScalar(o.r * S);
          rock.rotation.x = o.phase === 'fall' ? t * 5 : 0;
          net.visible = o.phase !== 'fall';
          g.rotation.z = o.phase === 'fall' ? 0 : Math.sin(t * 1.4 + o.id) * 0.06 + o.flash * 0.3;
          const top = 16;
          rope.visible = o.phase !== 'fall' && g.visible;
          rope.position.set(X(o.x), (top + y) / 2, 0);
          rope.scale.y = Math.max(0.1, top - y);
        } };
      },
      bell: () => {
        const g = new THREE.Group();
        const gold = new THREE.MeshStandardMaterial({ color: 0xe9b949, metalness: 1, roughness: 0.24, side: THREE.DoubleSide });
        const swing = new THREE.Group();
        const pts = [[0.05, 0.95], [0.4, 0.9], [0.58, 0.6], [0.64, 0.05], [0.8, -0.5], [1.06, -0.78], [0.98, -0.82]].map(([x, y]) => new THREE.Vector2(x, y));
        const bell = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), gold);
        const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), gold);
        clapper.position.y = -0.85;
        bell.castShadow = true;
        swing.add(bell, clapper);
        g.add(swing);
        const rope = this.mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), this.mat('bark'), 0, 0, 0);
        const halo = this.glow(0, 0, -0.3, 4.4, 0xa7f3d0, 0.4, g);
        return { g, tick: (o, t) => {
          g.scale.setScalar(o.r * S);
          const active = o.phase === 'gust';
          swing.rotation.z = Math.sin(t * (active ? 13 : 1.6)) * (active ? 0.6 : 0.07) + o.flash * 0.3;
          gold.color.setHex(o.ready || active ? 0xe9b949 : 0x7b6b45);
          halo.material.opacity = active ? 1 : o.ready ? 0.4 : 0;
          rope.position.set(X(o.x), (16 + Y(o.y)) / 2 + 0.3, 0);
          rope.scale.y = 16 - Y(o.y);
        } };
      },
      gravity: () => {
        const g = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x7e22ce, emissiveIntensity: 1.2, roughness: 0.05, metalness: 0.2, flatShading: true });
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), mat);
        crystal.scale.y = 1.5;
        crystal.castShadow = true;
        const hole = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 18), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
        const disk = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.7, 48), new THREE.MeshBasicMaterial({ color: 0xc65cf0, transparent: true, opacity: 0.45, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
        disk.rotation.x = 1.25;
        const orbit = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.035, 6, 40), new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
        g.add(crystal, hole, disk, orbit);
        const halo = this.glow(0, 0, -0.4, 5, 0xc026d3, 0.5, g);
        return { g, tick: (o, t) => {
          const well = o.phase === 'well';
          g.visible = o.ready || well || o.cd < 1.2;
          g.scale.setScalar(o.r * S * (1 + o.flash * 0.25));
          crystal.visible = orbit.visible = !well;
          hole.visible = disk.visible = well;
          crystal.rotation.y = t * 1.2;
          orbit.rotation.set(1.1, t * 1.6, 0);
          disk.scale.setScalar(well ? 1 + Math.sin(t * 16) * 0.08 : 1);
          halo.scale.setScalar(well ? 11 : 4.6);
        } };
      },
    };

    // Flecha que señala los objetos listos para usar
    const arrow = cachedCanvas('arrow', 64, 64, (ctx) => {
      ctx.fillStyle = '#ffd23f';
      ctx.strokeStyle = '#1b1405';
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(10, 16);
      ctx.lineTo(54, 16);
      ctx.lineTo(32, 50);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    });
    const nodes = [];
    this.onTick((t, dt, match) => {
      const list = match.stageObjects || [];
      for (const o of list) {
        let n = nodes[o.id];
        if (!n) {
          n = nodes[o.id] = makers[o.kind]();
          n.mark = this.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: arrow, depthTest: false, fog: false })));
          n.mark.scale.setScalar(0.5);
          this.add(n.g);
          if (this.host.low) n.g.traverse((m) => (m.castShadow = false));
        }
        n.g.visible = !match.victory; // la pelota o la roca no tapan el festejo
        n.g.position.set(X(o.x), Y(o.y), o.kind === 'generator' ? -0.75 : -0.15);
        n.tick(o, t, dt);
        n.mark.visible = Boolean(o.ready && match.phase === 'fight' && !match.activeCutscene);
        n.mark.position.set(X(o.x), Y(o.y) + o.r * S + 0.6 + Math.abs(Math.sin(t * 4)) * 0.18, 0.3);
      }
    });

    // Rayos del generador sobre los rivales marcados
    if (this.stage.objects?.some((o) => o.kind === 'generator')) {
      const strikes = [0, 1, 2].map(() => ({
        bolt: this.bolt(0xffe14d, 0.13, 20),
        ring: this.mesh(new THREE.RingGeometry(0.5, 0.95, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, depthWrite: false }), 0, 0.03, 0, { receive: false }),
      }));
      this.onTick((t, dt, match) => {
        const gen = (match.stageObjects || []).find((o) => o.kind === 'generator');
        strikes.forEach((s, i) => {
          const px = gen?.phase === 'fire' ? gen.targets?.[i] : undefined;
          s.ring.visible = px !== undefined;
          s.bolt.visible = px !== undefined && gen.timer <= 0.22;
          if (px === undefined) return;
          s.ring.position.x = X(px);
          s.ring.material.opacity = 0.6 + Math.sin(t * 34) * 0.4;
          if (gen.timer <= 0.22) s.bolt.draw(t, X(px) + 0.6, 14, X(px), 0, 0.2, 1.3);
        });
      });
    }
  }

  // -------------------------------------------------------------- cada cuadro

  update(t, dt, match) {
    this.clock.value = t;
    const wild = match.vfx?.shakeTime > 0 || match.activeCutscene || match.phase === 'matchEnd' || match.phase === 'roundEnd';
    this.cheer.value += ((wild ? 1 : 0.06) - this.cheer.value) * Math.min(1, dt * (wild ? 9 : 1.6));
    for (const fn of this.ticks) fn(t, dt, match);
  }
}
