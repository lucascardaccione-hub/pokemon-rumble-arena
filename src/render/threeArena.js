// Escenario 2.5D con planos reales de profundidad en cámara (primer plano, plano de pelea, medio fondo y horizonte)
// + Sprites 2D Pixel-Art tipo GBA nítidos y cámara estable sin giros ni carteles molestos.

import * as THREE from 'three';
import {
  FighterSpriteAnimator,
  getSpriteManifest,
} from './spriteAnimator.js';

const SCALE = 1 / 48;
const GROUND_PX = 615;

export function to3DX(px) {
  return (px - 640) * SCALE;
}

export function to3DY(py) {
  return (GROUND_PX - py) * SCALE;
}

export class ThreeArenaRenderer {
  constructor(webglCanvas) {
    this.canvas = webglCanvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas: webglCanvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(1280, 720, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 240);
    this.camera.position.set(0, 3.0, 14.5);

    this.stageGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();
    this.scene.add(this.stageGroup);
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.vfxGroup);

    this.camPos = new THREE.Vector3(0, 2.9, 14.2);
    this.camLook = new THREE.Vector3(0, 2.1, 0);

    // Textura placeholder 1x1 para que Three.js compile siempre USE_MAP desde el frame 0
    const px = new Uint8Array([0, 0, 0, 0]);
    this.emptyTex = new THREE.DataTexture(px, 1, 1, THREE.RGBAFormat);
    this.emptyTex.needsUpdate = true;

    this.platformMeshes = [];
    this.stageProps = {};
    this.fighterNodes = [];
    this.projectilePool = [];
    this.itemMeshes = [];
    this.particles3D = [];
    this.shockwaves3D = [];
    this.beams3D = [];
    this.spectatorTexCache = new Map();
    this.stageTexCache = new Map();
    this.texLoader = new THREE.TextureLoader();

    // Precargar manifiesto ligero; los atlas de cada Pokémon se cargan bajo demanda al instante (ideal para 4G móvil)
    getSpriteManifest();
  }

  clearCombatVfx() {
    for (const p of this.particles3D) this.vfxGroup.remove(p.mesh);
    for (const s of this.shockwaves3D) this.vfxGroup.remove(s.mesh);
    for (const b of this.beams3D) this.vfxGroup.remove(b.group);
    for (const pm of this.projectilePool) this.dynamicGroup.remove(pm);
    for (const im of this.itemMeshes) this.dynamicGroup.remove(im);

    this.particles3D = [];
    this.shockwaves3D = [];
    this.beams3D = [];
    this.projectilePool = [];
    this.itemMeshes = [];
  }

  setBloodmoonMode(active = false) {
    this.bloodmoonMode = Boolean(active);
    if (this.bloodmoonMode) {
      if (!this.savedBgColor && this.scene.background) {
        this.savedBgColor = this.scene.background.clone();
      }
      if (!this.savedFogColor && this.scene.fog) {
        this.savedFogColor = this.scene.fog.color.clone();
      }
      this.scene.background = new THREE.Color(0x2b050d);
      if (this.scene.fog) this.scene.fog.color.setHex(0x450a14);
    } else if (this.savedBgColor) {
      this.scene.background = this.savedBgColor.clone();
      if (this.scene.fog && this.savedFogColor) this.scene.fog.color.copy(this.savedFogColor);
      this.savedBgColor = null;
      this.savedFogColor = null;
    }
  }

  buildStage(stage) {
    this.bloodmoonMode = false;
    this.savedBgColor = null;
    this.savedFogColor = null;
    this.clearCombatVfx();
    while (this.stageGroup.children.length > 0) {
      this.stageGroup.remove(this.stageGroup.children[0]);
    }
    this.platformMeshes = [];
    this.stageProps = {};

    const ambient = new THREE.AmbientLight(0xffffff, 0.95);
    this.stageGroup.add(ambient);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.15);
    this.stageGroup.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.75);
    dirLight.position.set(6, 18, 14);
    this.stageGroup.add(dirLight);

    switch (stage.id) {
      case 'volcano':
        this.buildVolcano25D(stage);
        break;
      case 'powerplant':
        this.buildPowerPlant25D(stage);
        break;
      case 'rockcanyon':
        this.buildRockCanyon25D(stage);
        break;
      case 'skypillar':
        this.buildSkyPillar25D(stage);
        break;
      case 'distortion':
        this.buildDistortion25D(stage);
        break;
      case 'indigo':
      default:
        this.buildIndigoStadium25D(stage);
        break;
    }

    // Bloques segmentados de suelo para el colapso de los últimos 15 segundos
    this.buildCrumbleFloorSegments(stage);

    // Panorama artístico estilo Pokémon en el horizonte + Marcaciones oficiales de Cancha + Tribunas y Espectadores
    this.buildStagePanoramaBackdrop(stage);
    this.buildOfficialPokemonCourt(stage);
    this.buildDynamicStadiumBackdrop(stage);
    this.buildStadiumStandsAndSpectators(stage);

    // Elementos de PRIMER PLANO (z = +3.3) en los extremos inferiores para dar sensación real de planos 2.5D al moverse la cámara
    this.buildForegroundParallaxProps(stage);

    // Trampolines interactivos luminosos en Liga Índigo
    this.stageProps.jumpPads = [];
    if (stage.jumpPads) {
      for (const jp of stage.jumpPads) {
        const cx = to3DX(jp.x + jp.w * 0.5);
        const pw = jp.w * SCALE;
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(pw, 0.14, 1.8),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
        );
        pad.position.set(cx, 0.06, 0);
        this.stageGroup.add(pad);

        const chevron = new THREE.Mesh(
          new THREE.TorusGeometry(0.55, 0.07, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 })
        );
        chevron.rotation.x = Math.PI / 2;
        chevron.position.set(cx, 0.18, 0);
        this.stageGroup.add(chevron);
        this.stageProps.jumpPads.push(chevron);
      }
    }

    // Corriente ascendente central en Pilar Celeste: cintas de viento verticales + hojas remolineando
    if (stage.updraft) {
      this.stageProps.updraftStreams = [];
      this.stageProps.updraftLeaves = [];
      const ux = to3DX(stage.updraft.x + stage.updraft.w * 0.5);

      for (let i = 0; i < 8; i++) {
        const stream = new THREE.Mesh(
          new THREE.PlaneGeometry(0.1, 2.2 + (i % 3) * 0.6),
          new THREE.MeshBasicMaterial({
            color: i % 2 === 0 ? 0xa7f3d0 : 0xffffff,
            transparent: true,
            opacity: 0.42,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        stream.userData = {
          baseX: ux + ((i / 7) - 0.5) * 2.1,
          speed: 3.8 + (i % 3) * 0.9,
          phase: i * 1.15,
          swayAmp: 0.16 + (i % 2) * 0.08,
        };
        stream.position.set(stream.userData.baseX, 1.0 + i * 0.9, (i % 3 - 1) * 0.35);
        this.stageGroup.add(stream);
        this.stageProps.updraftStreams.push(stream);
      }

      for (let i = 0; i < 12; i++) {
        const leaf = new THREE.Mesh(
          new THREE.PlaneGeometry(0.24, 0.12),
          new THREE.MeshBasicMaterial({
            color: i % 3 === 0 ? 0x4ade80 : 0x22c55e,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.88,
          })
        );
        leaf.userData = {
          cx: ux,
          rad: 0.45 + (i % 4) * 0.25,
          speedY: 2.4 + (i % 3) * 0.7,
          angSpeed: 3.2 + (i % 4) * 0.6,
          phase: i * 0.85,
        };
        this.stageGroup.add(leaf);
        this.stageProps.updraftLeaves.push(leaf);
      }
    }

    // Barreras laterales sutiles en el plano z = 0
    const wallGeo = new THREE.CylinderGeometry(0.1, 0.1, 12, 10);
    const wallMat = new THREE.MeshBasicMaterial({
      color: stage.accent,
      transparent: true,
      opacity: 0.42,
    });
    [to3DX(stage.wallLeft), to3DX(stage.wallRight)].forEach((wx) => {
      const post = new THREE.Mesh(wallGeo, wallMat);
      post.position.set(wx, 6.0, 0);
      this.stageGroup.add(post);
    });

    // Plataformas flotantes 3D en el plano de combate (z = 0)
    for (const p of stage.platforms) {
      const pw = p.w * SCALE;
      const ph = 0.34;
      const group = new THREE.Group();

      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(pw, ph, 2.2),
        new THREE.MeshStandardMaterial({
          color: p.bouncy ? 0x86198f : 0x26334d,
          metalness: 0.5,
          roughness: 0.35,
        })
      );
      group.add(slab);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(pw + 0.06, 0.08, 2.26),
        new THREE.MeshBasicMaterial({ color: p.bouncy ? 0xf472b6 : stage.accent })
      );
      trim.position.y = ph * 0.45;
      group.add(trim);

      this.stageGroup.add(group);
      this.platformMeshes.push(group);
    }

    this.initFighterNodes();
  }

  // Plano cercano frente a la cámara (z = +3.4, debajo del suelo) para paralaje 2.5D auténtico
  buildForegroundParallaxProps(stage) {
    const fgMat = new THREE.MeshStandardMaterial({
      color:
        stage.id === 'volcano'
          ? 0x292524
          : stage.id === 'rockcanyon'
            ? 0x451a03
            : stage.id === 'skypillar'
              ? 0x115e59
              : 0x0f172a,
      roughness: 0.7,
      metalness: 0.3,
    });

    [-11.5, -5.5, 5.5, 11.5].forEach((fx, i) => {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 0.9), fgMat);
      pylon.position.set(fx, -0.58, 3.4 + (i % 2) * 0.35);
      this.stageGroup.add(pylon);

      const lightStrip = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.08, 0.94),
        new THREE.MeshBasicMaterial({ color: stage.accent })
      );
      lightStrip.position.set(fx, -0.14, 3.4 + (i % 2) * 0.35);
      this.stageGroup.add(lightStrip);
    });
  }

  getStageFloorTexture(stage) {
    const key = `floor_${stage.id}`;
    if (this.stageTexCache.has(key)) return this.stageTexCache.get(key);

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');

    if (stage.id === 'indigo') {
      // Césped/pista oficial de Estadio Liga Pokémon con franjas alternadas
      for (let x = 0; x < 512; x += 64) {
        ctx.fillStyle = (x / 64) % 2 === 0 ? '#1e3a5f' : '#244775';
        ctx.fillRect(x, 0, 64, 256);
      }
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.22)';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, 504, 248);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.strokeRect(12, 12, 488, 232);
    } else if (stage.id === 'volcano') {
      // Roca basáltica volcánica con grietas de magma incandescente
      ctx.fillStyle = '#292220';
      ctx.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 18; i++) {
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(249, 115, 22, 0.55)' : 'rgba(250, 204, 21, 0.35)';
        ctx.lineWidth = 2 + (i % 3);
        ctx.beginPath();
        const sx = (i * 53) % 512;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx + ((i % 2) * 40 - 20), 128);
        ctx.lineTo(sx + ((i % 3) * 35 - 35), 256);
        ctx.stroke();
      }
    } else if (stage.id === 'powerplant') {
      // Placas metálicas industriales con circuitos eléctricos y franjas de peligro
      ctx.fillStyle = '#152033';
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 2;
      for (let x = 0; x <= 512; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(250, 204, 21, 0.48)';
      for (let x = 0; x < 512; x += 32) {
        ctx.fillRect(x, 6, 16, 8);
        ctx.fillRect(x, 242, 16, 8);
      }
    } else if (stage.id === 'rockcanyon') {
      // Lajas de piedra tallada de gimnasio de Roca con vetas ámbar
      ctx.fillStyle = '#4a3525';
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.55)';
      ctx.lineWidth = 3;
      for (let y = 0; y < 256; y += 64) {
        for (let x = 0; x < 512; x += 96) {
          const ox = (y / 64) % 2 === 0 ? 0 : 48;
          ctx.strokeRect(x + ox - 48, y, 96, 64);
        }
      }
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      for (let i = 0; i < 20; i++) {
        ctx.fillRect((i * 79) % 500, (i * 41) % 240, 10, 6);
      }
    } else if (stage.id === 'skypillar') {
      // Césped oficial de Estadio Planta / Pilar Celeste con franjas segadas y briznas de pasto
      for (let x = 0; x < 512; x += 64) {
        ctx.fillStyle = (x / 64) % 2 === 0 ? '#166534' : '#15803d';
        ctx.fillRect(x, 0, 64, 256);
      }
      for (let i = 0; i < 420; i++) {
        const gx = (i * 73) % 512;
        const gy = (i * 41) % 256;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(74, 222, 128, 0.48)' : 'rgba(22, 101, 52, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + (i % 2 === 0 ? -3 : 3), gy - 7);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(167, 243, 208, 0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, 504, 248);
    } else {
      // Baldosas dimensionales de obsidiana con grilla violeta/cian
      ctx.fillStyle = '#2e1065';
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = 'rgba(217, 70, 239, 0.45)';
      ctx.lineWidth = 2;
      for (let x = 0; x < 512; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 36, 256);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      for (let y = 0; y < 256; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    this.stageTexCache.set(key, tex);
    return tex;
  }

  getStagePanoramaTexture(stage) {
    const key = `pano_${stage.id}`;
    if (this.stageTexCache.has(key)) return this.stageTexCache.get(key);

    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d');

    if (stage.id === 'indigo') {
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#07132b');
      sky.addColorStop(0.55, '#1d4ed8');
      sky.addColorStop(0.85, '#f59e0b');
      sky.addColorStop(1, '#0f172a');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1024, 512);

      // Silueta de montañas de Meseta Añil + cúpula del estadio
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.moveTo(0, 512);
      for (let x = 0; x <= 1024; x += 64) {
        ctx.lineTo(x, 300 - Math.sin(x * 0.012) * 55 - (x % 128 === 0 ? 30 : 0));
      }
      ctx.lineTo(1024, 512);
      ctx.closePath();
      ctx.fill();

      // Emblema gigante de Liga Pokémon en el cielo nocturno
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.22)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(512, 175, 115, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(397, 175);
      ctx.lineTo(476, 175);
      ctx.moveTo(548, 175);
      ctx.lineTo(627, 175);
      ctx.stroke();
    } else if (stage.id === 'volcano') {
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#180503');
      sky.addColorStop(0.5, '#7c2d12');
      sky.addColorStop(0.85, '#ea580c');
      sky.addColorStop(1, '#290c05');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1024, 512);

      // Picos volcánicos con ríos de magma
      ctx.fillStyle = '#1c100d';
      ctx.beginPath();
      ctx.moveTo(0, 512);
      ctx.lineTo(180, 220);
      ctx.lineTo(360, 320);
      ctx.lineTo(512, 140);
      ctx.lineTo(680, 310);
      ctx.lineTo(860, 200);
      ctx.lineTo(1024, 512);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(512, 155);
      ctx.quadraticCurveTo(470, 270, 535, 380);
      ctx.lineTo(495, 512);
      ctx.stroke();
    } else if (stage.id === 'powerplant') {
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#04091a');
      sky.addColorStop(0.65, '#0f294a');
      sky.addColorStop(1, '#081126');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1024, 512);

      // Relámpagos lejanos en el cielo tormentoso
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 4;
      [210, 810].forEach((lx) => {
        ctx.beginPath();
        ctx.moveTo(lx, 20);
        ctx.lineTo(lx - 26, 120);
        ctx.lineTo(lx + 18, 130);
        ctx.lineTo(lx - 15, 250);
        ctx.stroke();
      });

      // Silueta industrial de turbinas y torres de Kanto
      ctx.fillStyle = '#091224';
      for (let x = 40; x < 1000; x += 120) {
        const h = 150 + ((x * 7) % 110);
        ctx.fillRect(x, 512 - h, 72, h);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.fillRect(x + 12, 512 - h + 18, 48, 8);
        ctx.fillStyle = '#091224';
      }
    } else if (stage.id === 'rockcanyon') {
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#120a05');
      sky.addColorStop(0.6, '#3b2112');
      sky.addColorStop(1, '#1c110a');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1024, 512);

      // Estalactitas en el techo de la caverna y vetas de cristal
      ctx.fillStyle = '#1f120b';
      for (let x = 0; x < 1024; x += 56) {
        const sh = 65 + ((x * 13) % 95);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 28, sh);
        ctx.lineTo(x + 56, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
      [180, 512, 840].forEach((cx) => {
        ctx.beginPath();
        ctx.arc(cx, 310, 48, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (stage.id === 'skypillar') {
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#064e3b');
      sky.addColorStop(0.55, '#0d9488');
      sky.addColorStop(0.88, '#fef08a');
      sky.addColorStop(1, '#a7f3d0');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1024, 512);

      // Mar de nubes luminosas en el horizonte
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      for (let x = 0; x <= 1024; x += 85) {
        ctx.beginPath();
        ctx.arc(x, 420 + Math.sin(x * 0.02) * 18, 72, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const sky = ctx.createLinearGradient(0, 0, 1024, 512);
      sky.addColorStop(0, '#090318');
      sky.addColorStop(0.5, '#3b0764');
      sky.addColorStop(1, '#0c183d');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1024, 512);

      // Nebulosa cósmica y cintas de aurora
      ctx.strokeStyle = 'rgba(217, 70, 239, 0.35)';
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.moveTo(0, 190);
      ctx.bezierCurveTo(320, 90, 680, 310, 1024, 150);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(0, 260);
      ctx.bezierCurveTo(380, 360, 650, 120, 1024, 240);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.stageTexCache.set(key, tex);
    return tex;
  }

  buildStagePanoramaBackdrop(stage) {
    const tex = this.getStagePanoramaTexture(stage);
    const pano = new THREE.Mesh(
      new THREE.PlaneGeometry(66, 30),
      new THREE.MeshBasicMaterial({ map: tex, fog: false })
    );
    pano.position.set(0, 10.5, -26);
    this.stageGroup.add(pano);
  }

  buildCrumbleFloorSegments(stage) {
    this.stageProps.crumbleSegments = [];
    const totalW = (stage.wallRight - stage.wallLeft) * SCALE;
    const segW = totalW / 10;
    const startX = to3DX(stage.wallLeft);
    const floorTex = this.getStageFloorTexture(stage);
    const baseColor =
      stage.id === 'volcano'
        ? 0xa8a29e
        : stage.id === 'rockcanyon'
          ? 0xd6d3d1
          : stage.id === 'powerplant'
            ? 0xe2e8f0
            : stage.id === 'skypillar'
              ? 0xffffff
              : stage.id === 'distortion'
                ? 0xe9d5ff
                : 0xe2e8f0;

    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        map: floorTex,
        roughness: 0.42,
        metalness: 0.28,
        emissive: 0x000000,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(segW * 0.96, 0.36, 2.7), mat);
      mesh.position.set(startX + (i + 0.5) * segW, -0.17, 0);
      this.stageGroup.add(mesh);
      this.stageProps.crumbleSegments.push({ mesh, mat, baseY: -0.17 });
    }
  }

  buildOfficialPokemonCourt(stage) {
    const accentCol = new THREE.Color(stage.accent || '#38bdf8');
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.72,
    });
    const accentMat = new THREE.MeshBasicMaterial({
      color: accentCol,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });

    // Anillo luminoso elemental rodeando toda la cancha (estilo Pokémon Championship Arena)
    const courtBorder = new THREE.Mesh(
      new THREE.RingGeometry(10.6, 10.95, 64),
      new THREE.MeshBasicMaterial({
        color: accentCol,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    courtBorder.rotation.x = -Math.PI / 2;
    courtBorder.scale.set(1.06, 0.24, 1);
    courtBorder.position.set(0, 0.02, 0);
    this.stageGroup.add(courtBorder);

    // Líneas perimetrales de cancha Pokémon oficial
    const topLine = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 0.1), lineMat);
    topLine.rotation.x = -Math.PI / 2;
    topLine.position.set(0, 0.022, -1.26);
    this.stageGroup.add(topLine);

    const botLine = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 0.1), lineMat);
    botLine.rotation.x = -Math.PI / 2;
    botLine.position.set(0, 0.022, 1.26);
    this.stageGroup.add(botLine);

    const midLine = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 2.52), lineMat);
    midLine.rotation.x = -Math.PI / 2;
    midLine.position.set(0, 0.022, 0);
    this.stageGroup.add(midLine);

    // Emblema Pokébola bicolor central (mitad superior elemental, mitad inferior blanca)
    const upperFill = new THREE.Mesh(
      new THREE.CircleGeometry(1.46, 36, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: accentCol, transparent: true, opacity: 0.58 })
    );
    upperFill.rotation.x = -Math.PI / 2;
    upperFill.position.set(0, 0.023, 0);
    this.stageGroup.add(upperFill);

    const lowerFill = new THREE.Mesh(
      new THREE.CircleGeometry(1.46, 36, Math.PI, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.48 })
    );
    lowerFill.rotation.x = -Math.PI / 2;
    lowerFill.position.set(0, 0.023, 0);
    this.stageGroup.add(lowerFill);

    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.56, 36), lineMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.set(0, 0.025, 0);
    this.stageGroup.add(outerRing);

    const centerBtn = new THREE.Mesh(new THREE.CircleGeometry(0.36, 24), lineMat);
    centerBtn.rotation.x = -Math.PI / 2;
    centerBtn.position.set(0, 0.026, 0);
    this.stageGroup.add(centerBtn);

    // Podios 3D de Entrenador en los extremos izquierdo y derecho
    [-11.3, 11.3].forEach((px, idx) => {
      const podium = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.45, 2.2),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.3 })
      );
      podium.position.set(px, 0.22, -0.4);
      this.stageGroup.add(podium);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(1.46, 0.1, 2.26),
        new THREE.MeshBasicMaterial({ color: idx === 0 ? 0x38bdf8 : 0xf43f5e })
      );
      trim.position.set(px, 0.45, -0.4);
      this.stageGroup.add(trim);
    });
  }

  getJumbotronScreenTexture(stage) {
    const key = `jumbo_${stage.id}`;
    if (this.stageTexCache.has(key)) return this.stageTexCache.get(key);

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, '#0b1d45');
    grad.addColorStop(0.5, '#090d1f');
    grad.addColorStop(1, '#3b0c24');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = stage.accent || '#38bdf8';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 240);

    // Dos Pokébolas laterales
    [82, 430].forEach((bx, idx) => {
      ctx.fillStyle = idx === 0 ? '#38bdf8' : '#f43f5e';
      ctx.beginPath();
      ctx.arc(bx, 118, 42, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(bx, 118, 42, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#090d1a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(bx - 42, 118);
      ctx.lineTo(bx + 42, 118);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, 118, 12, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.textAlign = 'center';
    ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText('POKE-BATTLEARENA', 256, 56);

    ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(stage.name.toUpperCase(), 256, 94);

    ctx.font = '900 42px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = stage.accent || '#38bdf8';
    ctx.fillText('VS', 256, 152);

    ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(stage.badge || 'LIGA OFICIAL', 256, 205);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.stageTexCache.set(key, tex);
    return tex;
  }

  getCrowdTexture(stage) {
    const key = `crowd_${stage.id}`;
    if (this.stageTexCache.has(key)) return this.stageTexCache.get(key);

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#0c1428';
    ctx.fillRect(0, 0, 512, 256);

    const palette = ['#38bdf8', '#facc15', '#f43f5e', '#e2e8f0', stage.accent || '#38bdf8', '#a855f7'];
    for (let row = 0; row < 12; row++) {
      const y = 14 + row * 20;
      ctx.fillStyle = row % 2 === 0 ? 'rgba(30, 41, 59, 0.7)' : 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(0, y - 6, 512, 16);
      for (let x = 8; x < 508; x += 14) {
        if (x % 126 < 14) continue; // pasillos de escalera en las gradas
        ctx.fillStyle = palette[(row * 7 + x) % palette.length];
        ctx.beginPath();
        ctx.arc(x + (row % 2) * 4, y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    this.stageTexCache.set(key, tex);
    return tex;
  }

  buildDynamicStadiumBackdrop(stage) {
    const accentCol = new THREE.Color(stage.accent || '#38bdf8');

    // Jumbotron Central Suspendido estilo Pokémon Championship Arena
    const jumboGroup = new THREE.Group();
    jumboGroup.position.set(0, 8.9, -7.2);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 3.2, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x090d1a, metalness: 0.82, roughness: 0.25 })
    );
    jumboGroup.add(frame);

    const screenMat = new THREE.MeshBasicMaterial({ map: this.getJumbotronScreenTexture(stage) });
    const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(7.35, 2.85), screenMat);
    screenPlane.position.z = 0.25;
    jumboGroup.add(screenPlane);

    const borderTrim = new THREE.Mesh(
      new THREE.BoxGeometry(8.05, 3.42, 0.26),
      new THREE.MeshBasicMaterial({ color: accentCol, transparent: true, opacity: 0.72 })
    );
    borderTrim.position.z = -0.06;
    jumboGroup.add(borderTrim);

    // Cables / soportes superiores del Jumbotron
    [-2.8, 2.8].forEach((sx) => {
      const strut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 5.5, 8),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8 })
      );
      strut.position.set(sx, 4.1, 0);
      jumboGroup.add(strut);
    });
    this.stageGroup.add(jumboGroup);

    // Emblemas Pokébola luminosos gigantes en los arcos del techo (como el Estadio Oficial)
    this.stageProps.roofCrests = [];
    [-10.5, 10.5].forEach((rx) => {
      const crest = new THREE.Group();
      crest.position.set(rx, 9.8, -13.2);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.85, 0.18, 12, 32),
        new THREE.MeshBasicMaterial({ color: accentCol, transparent: true, opacity: 0.82 })
      );
      crest.add(ring);

      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 0.22, 0.15),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 })
      );
      crest.add(bar);

      const center = new THREE.Mesh(
        new THREE.CircleGeometry(0.55, 20),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      center.position.z = 0.08;
      crest.add(center);

      this.stageGroup.add(crest);
      this.stageProps.roofCrests.push(crest);
    });

    // Túnel central de entrada de Entrenadores al fondo de la pista
    const tunnelArch = new THREE.Mesh(
      new THREE.TorusGeometry(1.6, 0.26, 12, 24, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
    );
    tunnelArch.position.set(0, 0.2, -10.8);
    this.stageGroup.add(tunnelArch);

    const tunnelGlow = new THREE.Mesh(
      new THREE.CircleGeometry(1.45, 24, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: accentCol, transparent: true, opacity: 0.42 })
    );
    tunnelGlow.position.set(0, 0.2, -10.85);
    this.stageGroup.add(tunnelGlow);

    // Barras LED ecualizadoras sobre el borde del estadio
    this.stageProps.jumboBars = [];
    for (let side = -1; side <= 1; side += 2) {
      for (let b = 0; b < 4; b++) {
        const barMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 1.1, 0.12),
          new THREE.MeshBasicMaterial({
            color: b % 2 === 0 ? accentCol : new THREE.Color(0xfde047),
            transparent: true,
            opacity: 0.85,
          })
        );
        barMesh.position.set(side * (4.6 + b * 0.52), 8.9, -7.1);
        this.stageGroup.add(barMesh);
        this.stageProps.jumboBars.push(barMesh);
      }
    }

    // Torres de iluminación del techo con reflectores hacia la cancha
    [-12.8, 12.8].forEach((tx, idx) => {
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.34, 11.5, 10),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
      );
      mast.position.set(tx, 5.2, -8.5);
      this.stageGroup.add(mast);

      const lampHead = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.55, 0.7),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      lampHead.position.set(tx, 10.9, -8.3);
      this.stageGroup.add(lampHead);

      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 4.2),
        new THREE.MeshBasicMaterial({
          color: idx === 0 ? 0x38bdf8 : 0xf43f5e,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
        })
      );
      banner.position.set(tx * 0.93, 6.2, -8.2);
      this.stageGroup.add(banner);
    });

    // Partículas ambientales 3D flotando continuamente en distintos planos de profundidad
    this.stageProps.ambientMotes = [];
    for (let i = 0; i < 34; i++) {
      const mote = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.09 + (i % 3) * 0.04, 0),
        new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? 0xffffff : accentCol,
          transparent: true,
          opacity: 0.45 + (i % 4) * 0.12,
          blending: THREE.AdditiveBlending,
        })
      );
      mote.position.set(
        (Math.random() - 0.5) * 28,
        0.5 + Math.random() * 9.5,
        2.2 - Math.random() * 13
      );
      mote.userData = {
        speedY: 0.35 + Math.random() * 0.85,
        swayAmp: 0.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        baseX: mote.position.x,
      };
      this.stageGroup.add(mote);
      this.stageProps.ambientMotes.push(mote);
    }
  }

  getSpectatorTexture(pokeId) {
    if (this.spectatorTexCache.has(pokeId)) {
      return this.spectatorTexCache.get(pokeId);
    }
    const tex = this.texLoader.load(`./assets/pmd/${pokeId}_idle.png`);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    this.spectatorTexCache.set(pokeId, tex);
    return tex;
  }

  buildStadiumStandsAndSpectators(stage) {
    const accentCol = new THREE.Color(stage.accent || '#38bdf8');
    const crowdTex = this.getCrowdTexture(stage);

    // Anfiteatro curvo de 2 niveles con público y cintas LED luminosas (estilo Estadio Campeonato)
    [
      { rad: 19.5, y: 2.1, h: 2.4 },
      { rad: 23.0, y: 4.9, h: 2.8 },
    ].forEach((tier) => {
      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(tier.rad + 1.2, tier.rad, tier.h, 40, 1, true, Math.PI * 0.68, Math.PI * 0.64),
        new THREE.MeshBasicMaterial({ map: crowdTex, side: THREE.DoubleSide })
      );
      bowl.position.set(0, tier.y, 8.2);
      this.stageGroup.add(bowl);

      const ledRing = new THREE.Mesh(
        new THREE.CylinderGeometry(tier.rad - 0.1, tier.rad - 0.1, 0.22, 40, 1, true, Math.PI * 0.68, Math.PI * 0.64),
        new THREE.MeshBasicMaterial({ color: accentCol, side: THREE.DoubleSide })
      );
      ledRing.position.set(0, tier.y - tier.h * 0.5, 8.2);
      this.stageGroup.add(ledRing);
    });

    // Baranda frontal de primera fila donde se sientan los Pokémon espectadores
    const frontWall = new THREE.Mesh(
      new THREE.BoxGeometry(30, 1.35, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.3 })
    );
    frontWall.position.set(0, 0.68, -5.4);
    this.stageGroup.add(frontWall);

    const frontRail = new THREE.Mesh(
      new THREE.BoxGeometry(30.2, 0.14, 0.18),
      new THREE.MeshBasicMaterial({ color: accentCol })
    );
    frontRail.position.set(0, 1.42, -4.75);
    this.stageGroup.add(frontRail);

    // Pokémon de todo tipo observando el combate desde las tribunas
    const spectatorRoster = [
      'pikachu',
      'charmander',
      'bulbasaur',
      'squirtle',
      'abra',
      'machop',
      'gastly',
      'dratini',
      'scyther',
      'treecko',
      'torchic',
      'ralts',
      'gible',
      'riolu',
      'froakie',
      'gengar',
    ];

    this.stageProps.spectators = [];
    const positions = [
      { x: -11.4, y: 1.95, z: -5.2 },
      { x: -8.6, y: 1.95, z: -5.2 },
      { x: -5.8, y: 1.95, z: -5.2 },
      { x: -3.2, y: 1.95, z: -5.2 },
      { x: 3.2, y: 1.95, z: -5.2 },
      { x: 5.8, y: 1.95, z: -5.2 },
      { x: 8.6, y: 1.95, z: -5.2 },
      { x: 11.4, y: 1.95, z: -5.2 },
      { x: -12.6, y: 3.35, z: -7.6 },
      { x: -9.8, y: 3.35, z: -7.6 },
      { x: -6.8, y: 3.35, z: -7.6 },
      { x: -4.1, y: 3.35, z: -7.6 },
      { x: 4.1, y: 3.35, z: -7.6 },
      { x: 6.8, y: 3.35, z: -7.6 },
      { x: 9.8, y: 3.35, z: -7.6 },
      { x: 12.6, y: 3.35, z: -7.6 },
    ];

    positions.forEach((pos, idx) => {
      const pokeId = spectatorRoster[idx % spectatorRoster.length];
      const tex = this.getSpectatorTexture(pokeId);
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.1,
      });
      const sprite = new THREE.Sprite(mat);
      const faceDir = pos.x > 0 ? -1 : 1;
      sprite.scale.set(1.25 * faceDir, 1.25, 1);
      sprite.position.set(pos.x, pos.y, pos.z);
      sprite.userData = {
        baseY: pos.y,
        phase: idx * 0.72 + Math.random() * 0.8,
        speed: 3.4 + (idx % 4) * 0.65,
      };
      this.stageGroup.add(sprite);
      this.stageProps.spectators.push(sprite);
    });
  }

  buildRockCanyon25D(stage) {
    this.scene.background = new THREE.Color(0x23140b);
    this.scene.fog = new THREE.FogExp2(0x2e1a0f, 0.015);

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(30, 1.4, 15),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.getStageFloorTexture(stage),
        roughness: 0.82,
      })
    );
    floor.position.set(0, -0.74, -2);
    this.stageGroup.add(floor);

    // Anillo Pokébola tallado en piedra del estadio Roca
    const pokeballRing = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 2.95, 40),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
    );
    pokeballRing.rotation.x = -Math.PI / 2;
    pokeballRing.position.y = 0.03;
    this.stageGroup.add(pokeballRing);

    // Arco rocoso y pilares monolíticos de gimnasio tipo Roca + cristales minerales animados
    this.stageProps.crystals = [];
    [-11, -5.5, 5.5, 11].forEach((px, idx) => {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.55, 10 + (idx % 2) * 2.5, 7),
        new THREE.MeshStandardMaterial({ color: 0x57534e, flatShading: true, roughness: 0.85 })
      );
      pillar.position.set(px, 4.5, -8.5);
      this.stageGroup.add(pillar);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95, 0),
        new THREE.MeshStandardMaterial({
          color: idx % 2 === 0 ? 0xf59e0b : 0xfbbf24,
          emissive: 0x78350f,
          flatShading: true,
        })
      );
      crystal.scale.y = 1.75;
      crystal.position.set(px + (idx % 2 === 0 ? 1.15 : -1.15), 1.9 + (idx % 2) * 0.8, -5.8);
      this.stageGroup.add(crystal);
      this.stageProps.crystals.push(crystal);
    });

    // Dintel de roca tallado conectando los pilares centrales
    const archBeam = new THREE.Mesh(
      new THREE.BoxGeometry(13.5, 1.5, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x44403c, flatShading: true, roughness: 0.9 })
    );
    archBeam.position.set(0, 9.6, -8.5);
    this.stageGroup.add(archBeam);

    // Cúmulos de rocas y gemas ámbar en los bordes de la cancha
    [-11.8, 11.8].forEach((rx, idx) => {
      const boulder = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.05, 0),
        new THREE.MeshStandardMaterial({ color: 0x78716c, flatShading: true, roughness: 0.9 })
      );
      boulder.position.set(rx, 0.55, -3.9);
      this.stageGroup.add(boulder);

      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({
          color: idx === 0 ? 0xfbbf24 : 0xf59e0b,
          emissive: 0x92400e,
          flatShading: true,
        })
      );
      gem.position.set(rx * 0.9, 1.2, -3.7);
      this.stageGroup.add(gem);
      this.stageProps.crystals.push(gem);
    });

    [
      { x: -16, z: -18, r: 7, h: 18 },
      { x: 0, z: -22, r: 10, h: 24 },
      { x: 16, z: -18, r: 7, h: 17 },
    ].forEach((m) => {
      const peak = new THREE.Mesh(
        new THREE.ConeGeometry(m.r, m.h, 6),
        new THREE.MeshStandardMaterial({ color: 0x292524, flatShading: true })
      );
      peak.position.set(m.x, m.h * 0.42, m.z);
      this.stageGroup.add(peak);
    });

    this.stageProps.rockGroup = new THREE.Group();
    this.stageGroup.add(this.stageProps.rockGroup);
  }

  buildIndigoStadium25D(stage) {
    this.scene.background = new THREE.Color(0x0b1936);
    this.scene.fog = new THREE.FogExp2(0x0d1f42, 0.013);

    // Plano del suelo con textura oficial de Liga Pokémon
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(30, 1.4, 15),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.getStageFloorTexture(stage),
        metalness: 0.25,
        roughness: 0.45,
      })
    );
    floor.position.set(0, -0.7, -2);
    this.stageGroup.add(floor);

    const ringOuter = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 3.55, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    ringOuter.rotation.x = -Math.PI / 2;
    ringOuter.position.y = 0.02;
    this.stageGroup.add(ringOuter);

    const ringInner = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.12, 32),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    ringInner.rotation.x = -Math.PI / 2;
    ringInner.position.y = 0.025;
    this.stageGroup.add(ringInner);

    // Esculturas 3D de Pokébola Oficial en pedestales en las esquinas de Liga Índigo
    this.stageProps.trophyBalls = [];
    [-10.6, 10.6].forEach((px) => {
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 0.95, 1.5, 16),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.25 })
      );
      ped.position.set(px, 0.75, -4.4);
      this.stageGroup.add(ped);

      const ballGroup = new THREE.Group();
      const topHalf = new THREE.Mesh(
        new THREE.SphereGeometry(0.78, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.25, metalness: 0.3 })
      );
      const botHalf = new THREE.Mesh(
        new THREE.SphereGeometry(0.78, 20, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
      );
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.79, 0.08, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0x0f172a })
      );
      band.rotation.x = Math.PI / 2;
      const btn = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xfde047 })
      );
      btn.position.z = 0.76;
      ballGroup.add(topHalf, botHalf, band, btn);
      ballGroup.position.set(px, 2.35, -4.4);
      this.stageGroup.add(ballGroup);
      this.stageProps.trophyBalls.push(ballGroup);
    });

    // Segundo plano (z = -7): muro bajo del estadio y pilastras
    const barrier = new THREE.Mesh(
      new THREE.BoxGeometry(36, 1.6, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5 })
    );
    barrier.position.set(0, 0.8, -6.5);
    this.stageGroup.add(barrier);

    // Tercer plano (z = -12 a -20): gradas del coliseo y luces
    for (let tier = 0; tier < 4; tier++) {
      const radius = 21 + tier * 3.0;
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius - 1.2, 2.2, 36, 1, true, Math.PI * 0.8, Math.PI * 0.4),
        new THREE.MeshStandardMaterial({
          color: tier % 2 === 0 ? 0x172554 : 0x1e40af,
          side: THREE.DoubleSide,
          roughness: 0.6,
        })
      );
      stand.position.set(0, 2.4 + tier * 2.1, 5);
      this.stageGroup.add(stand);
    }

    const crowdCount = 280;
    const crowdPos = new Float32Array(crowdCount * 3);
    const crowdCol = new Float32Array(crowdCount * 3);
    for (let i = 0; i < crowdCount; i++) {
      const ang = Math.PI + (Math.random() - 0.5) * 1.2;
      const rad = 20 + Math.random() * 9;
      crowdPos[i * 3] = Math.sin(ang) * rad * 1.4;
      crowdPos[i * 3 + 1] = 2.2 + Math.random() * 7.5;
      crowdPos[i * 3 + 2] = Math.cos(ang) * rad + 4;
      const c = Math.random() > 0.5 ? new THREE.Color(0x38bdf8) : new THREE.Color(0xfde047);
      crowdCol[i * 3] = c.r;
      crowdCol[i * 3 + 1] = c.g;
      crowdCol[i * 3 + 2] = c.b;
    }
    const crowdGeo = new THREE.BufferGeometry();
    crowdGeo.setAttribute('position', new THREE.BufferAttribute(crowdPos, 3));
    crowdGeo.setAttribute('color', new THREE.BufferAttribute(crowdCol, 3));
    this.stageGroup.add(
      new THREE.Points(crowdGeo, new THREE.PointsMaterial({ size: 0.28, vertexColors: true }))
    );

    // Antorchas ceremoniales de Liga Pokémon en las esquinas
    this.stageProps.torchFlames = [];
    [-11.8, 11.8].forEach((fx) => {
      const brazier = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.45, 2.2, 12),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.25 })
      );
      brazier.position.set(fx, 1.1, -3.2);
      this.stageGroup.add(brazier);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.52, 1.3, 8),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
      );
      flame.position.set(fx, 2.65, -3.2);
      this.stageGroup.add(flame);
      this.stageProps.torchFlames.push(flame);
    });

    // Reflectores 3D en movimiento barriendo el estadio
    this.stageProps.spotlights = [];
    [-11, -3.5, 3.5, 11].forEach((sx, i) => {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.8, 16, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x38bdf8 : 0xfde047,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      cone.position.set(sx, 7.5, -7);
      this.stageGroup.add(cone);
      this.stageProps.spotlights.push(cone);
    });
  }

  buildVolcano25D(stage) {
    this.scene.background = new THREE.Color(0x240905);
    this.scene.fog = new THREE.FogExp2(0x360d07, 0.016);

    const lavaSea = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 60),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    lavaSea.rotation.x = -Math.PI / 2;
    lavaSea.position.set(0, -0.35, -8);
    this.stageGroup.add(lavaSea);
    this.stageProps.lavaSea = lavaSea;

    const rockBridge = new THREE.Mesh(
      new THREE.BoxGeometry(17.1, 1.6, 7.5),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.getStageFloorTexture(stage),
        roughness: 0.78,
      })
    );
    rockBridge.position.set(0, -0.8, 0);
    this.stageGroup.add(rockBridge);

    // Cráteres volcánicos con magma incandescente y cristales ígneos en los bordes
    this.stageProps.torchFlames = this.stageProps.torchFlames || [];
    [-10.8, 10.8].forEach((vx) => {
      const crater = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.55, 1.1, 10),
        new THREE.MeshStandardMaterial({ color: 0x292524, flatShading: true })
      );
      crater.position.set(vx, 0.45, -4.1);
      this.stageGroup.add(crater);

      const magmaPool = new THREE.Mesh(
        new THREE.CircleGeometry(0.95, 16),
        new THREE.MeshBasicMaterial({ color: 0xfb923c })
      );
      magmaPool.rotation.x = -Math.PI / 2;
      magmaPool.position.set(vx, 1.02, -4.1);
      this.stageGroup.add(magmaPool);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.68, 1.7, 8),
        new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 })
      );
      flame.position.set(vx, 1.85, -4.1);
      this.stageGroup.add(flame);
      this.stageProps.torchFlames.push(flame);
    });

    // Rocas de plano intermedio (z = -7) con vetas de lava y volcanes lejanos (z = -20)
    [-9, 0, 9].forEach((rx, i) => {
      const midRock = new THREE.Mesh(
        new THREE.ConeGeometry(3.2, 6.5 + (i % 2) * 2, 6),
        new THREE.MeshStandardMaterial({ color: 0x292524, flatShading: true })
      );
      midRock.position.set(rx, 2.4, -7.5);
      this.stageGroup.add(midRock);

      const lavaVein = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 5.2, 0.45),
        new THREE.MeshBasicMaterial({ color: 0xf97316 })
      );
      lavaVein.position.set(rx, 2.2, -5.8);
      this.stageGroup.add(lavaVein);
    });

    [
      { x: -16, z: -18, r: 8, h: 20 },
      { x: 1, z: -23, r: 12, h: 26 },
      { x: 17, z: -17, r: 8.5, h: 19 },
    ].forEach((m) => {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(m.r, m.h, 7),
        new THREE.MeshStandardMaterial({ color: 0x1c1917, flatShading: true })
      );
      cone.position.set(m.x, m.h * 0.42, m.z);
      this.stageGroup.add(cone);
    });

    this.stageProps.geyserGroup = new THREE.Group();
    this.stageGroup.add(this.stageProps.geyserGroup);

    // Brasas 3D flotando desde el volcán
    this.stageProps.embers = [];
    for (let i = 0; i < 28; i++) {
      const emb = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.16, 0.16),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfde047 : 0xf97316 })
      );
      emb.position.set((Math.random() - 0.5) * 26, Math.random() * 10, -2 - Math.random() * 10);
      this.stageGroup.add(emb);
      this.stageProps.embers.push(emb);
    }
  }

  buildPowerPlant25D(stage) {
    this.scene.background = new THREE.Color(0x071024);
    this.scene.fog = new THREE.FogExp2(0x0a1631, 0.016);

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(30, 1.4, 16),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.getStageFloorTexture(stage),
        metalness: 0.65,
        roughness: 0.28,
      })
    );
    floor.position.set(0, -0.7, -2);
    this.stageGroup.add(floor);

    const grid = new THREE.GridHelper(36, 28, 0xfacc15, 0x0284c7);
    grid.position.y = 0.02;
    this.stageGroup.add(grid);

    // Turbinas generadoras giratorias de la Central Eléctrica de Kanto
    this.stageProps.turbines = [];
    [-5.2, 5.2].forEach((tx) => {
      const frame = new THREE.Mesh(
        new THREE.TorusGeometry(1.75, 0.22, 10, 24),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.2 })
      );
      frame.position.set(tx, 2.3, -5.8);
      this.stageGroup.add(frame);

      const rotor = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 3.0, 0.12),
          new THREE.MeshBasicMaterial({ color: 0xfacc15 })
        );
        blade.rotation.z = (b * Math.PI) / 3;
        rotor.add(blade);
      }
      rotor.position.set(tx, 2.3, -5.8);
      this.stageGroup.add(rotor);
      this.stageProps.turbines.push(rotor);
    });

    this.stageProps.teslaOrbs = [];
    [-9.5, 9.5].forEach((tx) => {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 1.4, 9.0, 16),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8 })
      );
      base.position.set(tx, 4.5, -5.5);
      this.stageGroup.add(base);

      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(1.1, 20, 20),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      orb.position.set(tx, 9.6, -5.5);
      this.stageGroup.add(orb);
      this.stageProps.teslaOrbs.push(orb);
    });

    // Arco eléctrico aéreo conectando ambas bobinas Tesla
    const arcBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 19.0, 8),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.72 })
    );
    arcBar.rotation.z = Math.PI / 2;
    arcBar.position.set(0, 9.6, -5.5);
    this.stageGroup.add(arcBar);
    this.stageProps.lightningArc = arcBar;

    // Edificios reactores en plano lejano (z = -16)
    [-14, -4, 4, 14].forEach((bx, idx) => {
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 14 + (idx % 2) * 4, 3),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
      );
      tower.position.set(bx, 6, -15);
      this.stageGroup.add(tower);
    });
  }

  buildSkyPillar25D(stage) {
    this.scene.background = new THREE.Color(0x0e4d54);
    this.scene.fog = new THREE.FogExp2(0x134e4a, 0.013);

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(28, 1.4, 12),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.getStageFloorTexture(stage),
        roughness: 0.72,
      })
    );
    floor.position.set(0, -0.78, -1.2);
    this.stageGroup.add(floor);

    // Arbustos y follaje frondoso en los bordes del estadio Planta
    [-11.6, -8.2, 8.2, 11.6].forEach((bx, idx) => {
      const bush = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.85 + (idx % 2) * 0.25, 1),
        new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0x16a34a : 0x15803d, roughness: 0.8 })
      );
      bush.position.set(bx, 0.5, -4.3);
      this.stageGroup.add(bush);
    });

    [-10.5, -5, 5, 10.5].forEach((px, idx) => {
      const h = idx % 2 === 0 ? 11.5 : 9;
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.8, 0.9, h, 14),
        new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.5 })
      );
      col.position.set(px, h * 0.5 - 0.5, -6.2);
      this.stageGroup.add(col);

      // Banda de runas esmeralda luminosas en cada pilar
      const rune = new THREE.Mesh(
        new THREE.CylinderGeometry(0.86, 0.86, 0.35, 14),
        new THREE.MeshBasicMaterial({ color: 0x34d399 })
      );
      rune.position.set(px, h * 0.65, -6.2);
      this.stageGroup.add(rune);
    });

    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.8 })
    );
    sun.position.set(0, 9.5, -26);
    this.stageGroup.add(sun);

    this.stageProps.clouds = [];
    for (let i = 0; i < 14; i++) {
      const cloud = new THREE.Mesh(
        new THREE.SphereGeometry(2.3 + (i % 3) * 0.8, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 })
      );
      cloud.scale.set(1.9, 0.55, 1.0);
      cloud.position.set(-22 + i * 3.4, -1.0 + (i % 3) * 2.5, -9 - (i % 4) * 3.5);
      this.stageGroup.add(cloud);
      this.stageProps.clouds.push(cloud);
    }
  }

  buildDistortion25D(stage) {
    this.scene.background = new THREE.Color(0x110726);
    this.scene.fog = new THREE.FogExp2(0x1b0a3a, 0.015);

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(26, 1.4, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.getStageFloorTexture(stage),
        metalness: 0.55,
        roughness: 0.25,
      })
    );
    floor.position.set(0, -0.7, -0.5);
    this.stageGroup.add(floor);

    // Orbes espectrales / energía psíquica flotando alrededor de la arena Distorsión
    this.stageProps.spiritOrbs = [];
    for (let i = 0; i < 10; i++) {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.32 + (i % 3) * 0.1, 14, 12),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xd946ef : 0x38bdf8,
          transparent: true,
          opacity: 0.78,
        })
      );
      orb.userData = {
        baseX: -10 + i * 2.2,
        baseY: 1.5 + (i % 3) * 1.4,
        baseZ: -2.2 - (i % 4) * 1.2,
        phase: i * 0.9,
      };
      orb.position.set(orb.userData.baseX, orb.userData.baseY, orb.userData.baseZ);
      this.stageGroup.add(orb);
      this.stageProps.spiritOrbs.push(orb);
    }

    this.stageProps.gyroRings = [];
    [8.5, 12.5, 16.5].forEach((rad, idx) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(rad, 0.14, 10, 56),
        new THREE.MeshBasicMaterial({ color: idx % 2 === 0 ? 0xd946ef : 0x38bdf8 })
      );
      ring.position.set(0, 5.5, -15);
      this.stageGroup.add(ring);
      this.stageProps.gyroRings.push(ring);
    });

    this.stageProps.crystals = [];
    for (let i = 0; i < 10; i++) {
      const crys = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.0 + (i % 2) * 0.55, 0),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xc084fc : 0x38bdf8,
          emissive: i % 2 === 0 ? 0x581c87 : 0x0369a1,
        })
      );
      crys.scale.y = 1.8;
      crys.position.set(-16 + i * 3.6, 2.5 + (i % 3) * 2.8, -7 - (i % 3) * 3.5);
      this.stageGroup.add(crys);
      this.stageProps.crystals.push(crys);
    }

    this.stageProps.portals = [];
    [
      { x: to3DX(stage.wallLeft + 26), col: 0xd946ef },
      { x: to3DX(stage.wallRight - 26), col: 0x38bdf8 },
    ].forEach((pt) => {
      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(1.2, 0.13, 12, 32),
        new THREE.MeshBasicMaterial({ color: pt.col })
      );
      torus.scale.x = 0.55;
      torus.position.set(pt.x, 1.7, 0);
      this.stageGroup.add(torus);

      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(1.12, 24),
        new THREE.MeshBasicMaterial({
          color: pt.col,
          transparent: true,
          opacity: 0.32,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        })
      );
      disc.scale.x = 0.55;
      disc.position.set(pt.x, 1.7, 0);
      this.stageGroup.add(disc);
      this.stageProps.portals.push(torus);
    });
  }

  initFighterNodes() {
    for (const fn of this.fighterNodes) {
      this.dynamicGroup.remove(fn.root);
      this.dynamicGroup.remove(fn.shadowMesh);
    }
    this.fighterNodes = [];

    // Hasta 6 luchadores simultáneos para combates 1v1, 2v2 y 3v3
    for (let i = 0; i < 6; i++) {
      const root = new THREE.Group();
      const animator = new FighterSpriteAnimator();

      // Escudo semitransparente al cubrirse (C)
      const guardSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.85, 18, 16),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
        })
      );
      guardSphere.position.y = 0.65;
      root.add(guardSphere);

      // Sombra proyectada en el piso 3D
      const shadowMesh = new THREE.Mesh(
        new THREE.CircleGeometry(0.68, 22),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45 })
      );
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.y = 0.03;
      this.dynamicGroup.add(shadowMesh);

      // Anillo luminoso en el suelo cuando la Ultimate está lista (<= 1/4 vida)
      const ultRing = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 0.92, 28),
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        })
      );
      ultRing.rotation.x = -Math.PI / 2;
      ultRing.position.y = 0.04;
      root.add(ultRing);

      // Columna de brillo 3D suave cuando la Pasiva del Pokémon está activa (<= 50% HP)
      const passiveHalo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.88, 2.1, 18, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      passiveHalo.position.y = 1.05;
      root.add(passiveHalo);

      this.dynamicGroup.add(root);
      this.fighterNodes.push({
        root,
        guardSphere,
        shadowMesh,
        ultRing,
        passiveHalo,
        animator,
      });
    }
  }

  spawnBurst3D(px, py, count, colorHex = '#facc15', speedScale = 1) {
    const col = new THREE.Color(colorHex);
    const x = to3DX(px);
    const y = to3DY(py);

    for (let i = 0; i < Math.min(count, 20); i++) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.16, 0.16),
        new THREE.MeshBasicMaterial({ color: col, transparent: true })
      );
      mesh.position.set(x, y, (Math.random() - 0.5) * 0.9);
      const ang = Math.random() * Math.PI * 2;
      const spd = (3.2 + Math.random() * 7.5) * speedScale;
      this.vfxGroup.add(mesh);
      this.particles3D.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + 1.2,
        vz: (Math.random() - 0.5) * 3.5,
        life: 0.3 + Math.random() * 0.2,
        maxLife: 0.5,
      });
    }
  }

  spawnShockwave3D(px, py, maxRadiusPx, colorHex = '#ffffff', duration = 0.26) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.08, 8, 28),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        blending: THREE.AdditiveBlending,
      })
    );
    mesh.position.set(to3DX(px), to3DY(py), 0.15);
    this.vfxGroup.add(mesh);
    this.shockwaves3D.push({
      mesh,
      maxR: Math.max(1.0, maxRadiusPx * SCALE),
      life: duration,
      maxLife: duration,
    });
  }

  spawnBeam3D(x1Px, y1Px, x2Px, y2Px, widthPx, colorHex = '#38bdf8', duration = 0.45) {
    const p1 = new THREE.Vector3(to3DX(x1Px), to3DY(y1Px), 0.1);
    const p2 = new THREE.Vector3(to3DX(x2Px), to3DY(y2Px), 0.1);
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = Math.max(0.5, dir.length());
    const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);

    const group = new THREE.Group();
    const radius = Math.max(0.32, widthPx * SCALE * 0.5);

    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    });

    const outerCyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 16, 1, true), outerMat);
    const coreCyl = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, len, 12), coreMat);

    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    outerCyl.quaternion.copy(quat);
    coreCyl.quaternion.copy(quat);
    outerCyl.position.copy(mid);
    coreCyl.position.copy(mid);
    group.add(outerCyl);
    group.add(coreCyl);

    this.vfxGroup.add(group);
    this.beams3D.push({ group, outerMat, coreMat, life: duration, maxLife: duration });
  }

  updateAndRender(dt, match) {
    const t = match.elapsedTime;

    match.platforms.forEach((p, idx) => {
      const mesh = this.platformMeshes[idx];
      if (mesh) {
        mesh.position.set(to3DX(p.x + p.w * 0.5), to3DY(p.y) - 0.17, 0);
      }
    });

    this.updateStageProps(t, match);

    this.fighterNodes.forEach((node, idx) => {
      const f = match.fighters[idx];
      if (!f) {
        node.root.visible = false;
        node.shadowMesh.visible = false;
        return;
      }
      node.root.visible = true;
      node.shadowMesh.visible = true;

      const spriteId = f.activeSpriteId || f.data.id;
      const wantedAtlas = f.isShiny ? `${spriteId}_shiny` : spriteId;
      if (node.animator.atlasKey !== wantedAtlas) {
        node.animator.loadPokemon(spriteId, f.isShiny);
      }

      const fx = to3DX(f.x);
      const fy = to3DY(f.y);
      const zOff = ((idx % 3) - 1) * 0.08 + (f.team === 0 ? 0.03 : -0.03);
      node.root.position.set(fx, fy, zOff);

      // Burbuja de escudo al cubrirse (C)
      if (f.guarding) {
        node.guardSphere.material.opacity = 0.34 + Math.sin(t * 16) * 0.06;
        node.guardSphere.scale.setScalar(0.95 + Math.sin(t * 12) * 0.04);
      } else {
        node.guardSphere.material.opacity = 0.0;
      }

      const ultReady = f.ultimateUnlocked && !f.ultimateUsed && !f.isFainted;
      node.ultRing.material.color.set(ultReady ? '#fde047' : f.data.color);
      node.ultRing.material.opacity = ultReady
        ? 0.72 + Math.sin(t * 14) * 0.25
        : f.passiveActive && !f.isFainted
          ? 0.54 + Math.sin(t * 10) * 0.16
          : 0.0;
      const rScale = 1 + Math.sin(t * 10) * 0.12;
      node.ultRing.scale.set(rScale, rScale, 1);

      if (node.passiveHalo) {
        if (f.passiveActive && !f.isFainted) {
          node.passiveHalo.material.color.set(f.data.color);
          node.passiveHalo.material.opacity = 0.2 + Math.sin(t * 9 + idx) * 0.08;
          node.passiveHalo.rotation.y = t * 2.4;
          const hScale = 0.94 + Math.sin(t * 8 + idx) * 0.08;
          node.passiveHalo.scale.set(hScale, 1, hScale);
        } else {
          node.passiveHalo.material.opacity = 0.0;
        }
      }

      // Destellos de estrella ocasionales para Pokémon Shiny
      if (f.isShiny && Math.random() < 0.06) {
        this.spawnBurst3D(f.x + (Math.random() - 0.5) * 28, f.y - Math.random() * f.height, 1, '#fef08a', 0.45);
      }

      let groundHeight3D = 0;
      const segIdx = match.getCrumbleSegmentIndex ? match.getCrumbleSegmentIndex(f.x) : -1;
      const groundBroken = segIdx >= 0 && match.crumbleMask?.[segIdx];
      if (groundBroken) groundHeight3D = -8;
      for (const p of match.platforms) {
        if (f.x >= p.x && f.x <= p.x + p.w && f.y <= p.y + 10) {
          groundHeight3D = Math.max(groundHeight3D, to3DY(p.y));
        }
      }
      const distToFloor = Math.max(0, fy - groundHeight3D);
      node.shadowMesh.position.set(fx, groundHeight3D + 0.03, 0);
      const shScale = Math.max(0.35, 1.0 - distToFloor * 0.1);
      node.shadowMesh.scale.set(shScale, shScale * 0.5, 1);
      node.shadowMesh.material.opacity = groundBroken && groundHeight3D < -1 ? 0.0 : Math.max(0.1, 0.44 - distToFloor * 0.05);
    });

    this.syncProjectiles3D(match.projectiles, t);
    this.syncItems3D(match.items, t);
    this.updateVfx3D(dt);

    // Cámara 2.5D limpia y estable (sin cortes bruscos, mostrando el paralaje multicapa de fondo y primer plano)
    this.updateSteady25DCamera(dt, match);

    this.renderer.render(this.scene, this.camera);
  }

  updateStageProps(t, match) {
    const hs = match.hazardState;

    if (this.stageProps.lavaSea) {
      this.stageProps.lavaSea.position.y = -0.35 + Math.sin(t * 3) * 0.07;
    }

    if (this.stageProps.jumboCrest) {
      this.stageProps.jumboCrest.rotation.z = t * 1.1;
      const s = 1 + Math.sin(t * 4.5) * 0.06;
      this.stageProps.jumboCrest.scale.set(s, s, 1);
    }

    if (this.stageProps.jumboBars) {
      const anyAwakened = match.fighters.some((f) => f.passiveActive && !f.isFainted);
      const spd = anyAwakened ? 11 : 5.5;
      this.stageProps.jumboBars.forEach((bar, idx) => {
        const h = 0.35 + Math.abs(Math.sin(t * spd + idx * 0.9)) * (anyAwakened ? 1.15 : 0.72);
        bar.scale.y = h;
      });
    }

    if (this.stageProps.ambientMotes) {
      for (const m of this.stageProps.ambientMotes) {
        m.position.y += m.userData.speedY * 0.022;
        m.position.x = m.userData.baseX + Math.sin(t * 1.5 + m.userData.phase) * m.userData.swayAmp;
        m.rotation.y = t * 2 + m.userData.phase;
        if (m.position.y > 10.5) m.position.y = 0.3;
      }
    }

    if (this.stageProps.spotlights) {
      this.stageProps.spotlights.forEach((cone, idx) => {
        cone.rotation.z = Math.sin(t * 1.3 + idx * 1.5) * 0.28;
      });
    }

    if (this.stageProps.torchFlames) {
      this.stageProps.torchFlames.forEach((fl, idx) => {
        const s = 0.88 + Math.sin(t * 14 + idx * 2) * 0.16;
        fl.scale.set(s, 1 + Math.cos(t * 11 + idx) * 0.22, s);
      });
    }

    if (this.stageProps.spectators) {
      const excited = match.vfx.shakeTime > 0 || Boolean(match.activeCutscene);
      const cheerAmp = excited ? 0.34 : 0.11;
      const cheerSpeedMult = excited ? 2.2 : 1.0;
      for (const sp of this.stageProps.spectators) {
        const bounce = Math.abs(Math.sin(t * sp.userData.speed * cheerSpeedMult + sp.userData.phase)) * cheerAmp;
        sp.position.y = sp.userData.baseY + bounce;
      }
    }

    if (this.stageProps.jumpPads) {
      this.stageProps.jumpPads.forEach((ch, idx) => {
        ch.position.y = 0.2 + Math.sin(t * 6 + idx) * 0.08;
      });
    }

    if (this.stageProps.updraftStreams) {
      this.stageProps.updraftStreams.forEach((st) => {
        const y = 0.6 + ((t * st.userData.speed + st.userData.phase) % 8.2);
        const prog = y / 8.8;
        st.position.y = y;
        st.position.x = st.userData.baseX + Math.sin(t * 5 + st.userData.phase) * st.userData.swayAmp;
        st.material.opacity = Math.sin(prog * Math.PI) * 0.52;
      });
    }

    if (this.stageProps.updraftLeaves) {
      this.stageProps.updraftLeaves.forEach((lf) => {
        const y = 0.4 + ((t * lf.userData.speedY + lf.userData.phase) % 8.0);
        const ang = t * lf.userData.angSpeed + lf.userData.phase;
        lf.position.set(
          lf.userData.cx + Math.cos(ang) * lf.userData.rad,
          y,
          Math.sin(ang) * lf.userData.rad * 0.55
        );
        lf.rotation.set(ang * 1.4, ang, Math.sin(t * 6 + lf.userData.phase));
      });
    }

    if (this.stageProps.embers) {
      this.stageProps.embers.forEach((e, idx) => {
        e.position.y += 0.04 + (idx % 3) * 0.015;
        if (e.position.y > 11) e.position.y = 0.2;
      });
    }

    if (this.stageProps.geyserGroup) {
      while (this.stageProps.geyserGroup.children.length > 0) {
        this.stageProps.geyserGroup.remove(this.stageProps.geyserGroup.children[0]);
      }
      if (hs.geysers) {
        for (const g of hs.geysers) {
          const gx = to3DX(g.x);
          if (g.phase === 'warn') {
            const ring = new THREE.Mesh(
              new THREE.RingGeometry(0.4, 1.05, 24),
              new THREE.MeshBasicMaterial({
                color: 0xfde047,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.7 + Math.sin(t * 24) * 0.25,
              })
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(gx, 0.05, 0);
            this.stageProps.geyserGroup.add(ring);
          } else if (g.phase === 'active') {
            const col = new THREE.Mesh(
              new THREE.CylinderGeometry(0.9, 1.2, 6.0, 14),
              new THREE.MeshBasicMaterial({
                color: 0xf97316,
                transparent: true,
                opacity: 0.86,
                blending: THREE.AdditiveBlending,
              })
            );
            col.position.set(gx, 3.0, 0);
            this.stageProps.geyserGroup.add(col);
          }
        }
      }
    }

    if (this.stageProps.teslaOrbs) {
      const charging = hs.teslaPhase === 'warn' || hs.teslaPhase === 'active';
      this.stageProps.teslaOrbs.forEach((orb) => {
        orb.material.color.setHex(charging ? 0xfde047 : 0x38bdf8);
      });
    }

    if (this.stageProps.turbines) {
      this.stageProps.turbines.forEach((rot, idx) => {
        rot.rotation.z = t * (idx % 2 === 0 ? 5.5 : -5.5);
      });
    }

    if (this.stageProps.lightningArc) {
      const activeArc = hs.teslaPhase === 'active';
      this.stageProps.lightningArc.material.opacity = activeArc ? 0.95 : 0.28 + Math.abs(Math.sin(t * 14)) * 0.35;
      const sy = activeArc ? 1.8 + Math.sin(t * 45) * 0.5 : 0.7;
      this.stageProps.lightningArc.scale.set(1, sy, sy);
    }

    if (this.stageProps.trophyBalls) {
      this.stageProps.trophyBalls.forEach((tb, idx) => {
        tb.rotation.y = t * (idx === 0 ? 1.1 : -1.1);
        tb.position.y = 2.35 + Math.sin(t * 2.5 + idx) * 0.14;
      });
    }

    if (this.stageProps.spiritOrbs) {
      this.stageProps.spiritOrbs.forEach((orb) => {
        orb.position.y = orb.userData.baseY + Math.sin(t * 2.2 + orb.userData.phase) * 0.55;
        orb.position.x = orb.userData.baseX + Math.cos(t * 1.4 + orb.userData.phase) * 0.45;
      });
    }

    if (this.stageProps.clouds) {
      const windPush = hs.windActive ? hs.windDir * 0.11 : 0.012;
      for (const c of this.stageProps.clouds) {
        c.position.x += windPush;
        if (c.position.x > 26) c.position.x = -26;
        if (c.position.x < -26) c.position.x = 26;
      }
    }

    if (this.stageProps.gyroRings) {
      this.stageProps.gyroRings.forEach((r, idx) => {
        r.rotation.x = t * 0.3 * (idx + 1) * 0.5;
        r.rotation.y = t * 0.25 * (idx % 2 === 0 ? 1 : -1);
      });
    }

    if (this.stageProps.crystals) {
      this.stageProps.crystals.forEach((cr, idx) => {
        cr.rotation.y = t * 0.5 + idx;
      });
    }

    if (this.stageProps.portals) {
      this.stageProps.portals.forEach((pt, idx) => {
        pt.rotation.z = t * 3 * (idx === 0 ? 1 : -1);
      });
    }

    if (this.stageProps.rockGroup) {
      while (this.stageProps.rockGroup.children.length > 0) {
        this.stageProps.rockGroup.remove(this.stageProps.rockGroup.children[0]);
      }
      if (hs.rocks) {
        for (const rk of hs.rocks) {
          const rx = to3DX(rk.x);
          const warnRing = new THREE.Mesh(
            new THREE.RingGeometry(0.45, 0.95, 20),
            new THREE.MeshBasicMaterial({
              color: 0xf59e0b,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.65 + Math.sin(t * 20) * 0.25,
            })
          );
          warnRing.rotation.x = -Math.PI / 2;
          warnRing.position.set(rx, 0.04, 0);
          this.stageProps.rockGroup.add(warnRing);

          if (rk.y > 0) {
            const boulder = new THREE.Mesh(
              new THREE.DodecahedronGeometry(0.75, 0),
              new THREE.MeshStandardMaterial({ color: 0x78350f, flatShading: true })
            );
            boulder.position.set(rx, to3DY(rk.y), 0);
            boulder.rotation.set(t * 5, t * 3, 0);
            this.stageProps.rockGroup.add(boulder);
          }
        }
      }
    }

    if (this.stageProps.crumbleSegments && match.crumbleMask) {
      this.stageProps.crumbleSegments.forEach((seg, idx) => {
        const broken = Boolean(match.crumbleMask[idx]);
        const warning = Boolean(match.crumbleWarn?.[idx]);
        if (broken) {
          seg.mesh.position.y = Math.max(-9, seg.mesh.position.y - 0.35);
          seg.mat.emissive.setHex(0x991b1b);
        } else if (warning) {
          seg.mesh.position.y = seg.baseY + Math.sin(t * 48) * 0.04;
          seg.mat.emissive.setHex(Math.sin(t * 24) > 0 ? 0xdc2626 : 0xf59e0b);
        } else {
          seg.mesh.position.y = seg.baseY;
          seg.mat.emissive.setHex(0x000000);
        }
      });
    }
  }

  syncProjectiles3D(projectiles, t) {
    while (this.projectilePool.length > projectiles.length) {
      this.dynamicGroup.remove(this.projectilePool.pop());
    }
    while (this.projectilePool.length < projectiles.length) {
      const g = new THREE.Group();
      const outer = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 14),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending })
      );
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const tail = new THREE.Mesh(
        new THREE.ConeGeometry(0.7, 2.1, 10),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
      );
      tail.rotation.z = Math.PI / 2;
      tail.position.x = -1.1;
      g.add(outer);
      g.add(core);
      g.add(tail);
      g.userData = { outer, core, tail };
      this.dynamicGroup.add(g);
      this.projectilePool.push(g);
    }

    projectiles.forEach((p, idx) => {
      const g = this.projectilePool[idx];
      const r3d = Math.max(0.28, p.radius * SCALE * 1.05);
      g.position.set(to3DX(p.x), to3DY(p.y), 0.18);
      g.scale.set(r3d, r3d, p.shuriken ? 0.25 : r3d);
      g.userData.outer.material.color.set(p.color);
      g.userData.core.material.color.set(p.coreColor);
      g.userData.tail.material.color.set(p.color);
      g.userData.tail.visible = p.kind === 'fireball' || p.kind === 'electric' || p.kind === 'aura';
      g.userData.tail.position.x = p.vx >= 0 ? -1.15 : 1.15;
      g.userData.tail.rotation.z = p.vx >= 0 ? Math.PI / 2 : -Math.PI / 2;
      if (p.shuriken) {
        g.rotation.z = t * 20;
      } else {
        g.rotation.z = 0;
      }
    });
  }

  syncItems3D(items, t) {
    while (this.itemMeshes.length > items.length) {
      this.dynamicGroup.remove(this.itemMeshes.pop());
    }
    while (this.itemMeshes.length < items.length) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 16, 16),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x331111, metalness: 0.3, roughness: 0.3 })
      );
      this.dynamicGroup.add(mesh);
      this.itemMeshes.push(mesh);
    }
    items.forEach((it, idx) => {
      const m = this.itemMeshes[idx];
      m.position.set(to3DX(it.x), to3DY(it.y) + Math.sin(t * 5 + it.idNum) * 0.14, 0.1);
      m.rotation.y = t * 3;
      m.material.color.set(it.type.color);
      m.material.emissive.set(it.type.color).multiplyScalar(0.35);
    });
  }

  updateVfx3D(dt) {
    for (let i = this.particles3D.length - 1; i >= 0; i--) {
      const p = this.particles3D[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.vfxGroup.remove(p.mesh);
        this.particles3D.splice(i, 1);
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      p.mesh.material.opacity = ratio;
      p.mesh.scale.setScalar(Math.max(0.1, ratio));
    }

    for (let i = this.shockwaves3D.length - 1; i >= 0; i--) {
      const s = this.shockwaves3D[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.vfxGroup.remove(s.mesh);
        this.shockwaves3D.splice(i, 1);
        continue;
      }
      const prog = 1 - s.life / s.maxLife;
      const rad = 0.4 + (s.maxR - 0.4) * (1 - Math.pow(1 - prog, 3));
      s.mesh.scale.setScalar(rad);
      s.mesh.material.opacity = 1 - prog;
    }

    for (let i = this.beams3D.length - 1; i >= 0; i--) {
      const b = this.beams3D[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.vfxGroup.remove(b.group);
        this.beams3D.splice(i, 1);
        continue;
      }
      const ratio = b.life / b.maxLife;
      b.outerMat.opacity = Math.min(0.9, ratio * 1.4);
      b.coreMat.opacity = Math.min(1.0, ratio * 1.6);
    }
  }

  updateSteady25DCamera(dt, match) {
    if (!match.fighters || match.fighters.length === 0) return;

    const active = match.fighters.filter((f) => !f.isFainted && f.hp > 0);
    const pool = active.length > 0 ? active : match.fighters;

    const shake = match.vfx.getShakeOffset();
    const shakeX = shake.x * SCALE * 0.55;
    const shakeY = shake.y * SCALE * 0.55;

    // Primer plano 3D dinámico durante la cinemática de presentación
    if (match.phase === 'intro' && match.introSlot >= 0 && match.fighters[match.introSlot]) {
      const focusF = match.fighters[match.introSlot];
      const fx = to3DX(focusF.x);
      const fy = to3DY(focusF.centerY);
      const targetPos = new THREE.Vector3(fx + (focusF.facing || 1) * 2.15, Math.max(1.3, fy + 0.65), 6.2);
      const targetLook = new THREE.Vector3(fx, Math.max(0.85, fy + 0.22), 0);
      this.camPos.lerp(targetPos, Math.min(1, dt * 7.5));
      this.camLook.lerp(targetLook, Math.min(1, dt * 9.0));
      this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
      this.camera.lookAt(this.camLook);
      return;
    }

    // Cámara 2.5D cinematográfica estilo DBFZ durante el despertar y el impacto de la Ultimate
    if (match.activeCutscene) {
      const cs = match.activeCutscene;
      const prog = Math.max(0, Math.min(1, 1 - cs.timer / Math.max(0.01, cs.maxTimer)));
      if (cs.kind === 'transform' && cs.fighter) {
        // Primer plano 3D idéntico a la cinemática de presentación para Mega Evolución y Dinamax/Gigamax
        const fx = to3DX(cs.fighter.x);
        const fy = to3DY(cs.fighter.centerY);
        const zoomDist = cs.transformKind === 'gigamax' ? 8.2 : 6.4;
        const targetPos = new THREE.Vector3(fx + (cs.fighter.facing || 1) * 1.9, Math.max(1.35, fy + 0.6), zoomDist);
        const targetLook = new THREE.Vector3(fx, Math.max(0.9, fy + 0.28), 0);
        this.camPos.lerp(targetPos, Math.min(1, dt * 11));
        this.camLook.lerp(targetLook, Math.min(1, dt * 13));
        this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
        this.camera.lookAt(this.camLook);
        return;
      }
      if (cs.kind === 'battleEvo' && cs.fighter) {
        const fx = to3DX(cs.fighter.x);
        const fy = to3DY(cs.fighter.centerY);
        const targetPos = new THREE.Vector3(fx + (cs.fighter.facing || 1) * 1.4, Math.max(1.35, fy + 0.55), 7.4);
        const targetLook = new THREE.Vector3(fx, Math.max(0.88, fy + 0.24), 0);
        this.camPos.lerp(targetPos, Math.min(1, dt * 11));
        this.camLook.lerp(targetLook, Math.min(1, dt * 13));
        this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
        this.camera.lookAt(this.camLook);
        return;
      }
      if (cs.kind === 'ultReady' && cs.fighter) {
        const fx = to3DX(cs.fighter.x);
        const fy = to3DY(cs.fighter.centerY);
        const targetPos = new THREE.Vector3(fx, Math.max(1.4, fy + 0.5), 9.4);
        this.camLook.lerp(new THREE.Vector3(fx, Math.max(0.9, fy + 0.2), 0), Math.min(1, dt * 12));
        this.camPos.lerp(targetPos, Math.min(1, dt * 10));
        this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
        this.camera.lookAt(this.camLook);
        return;
      }
      if (cs.kind === 'ultHit' && cs.attacker) {
        // Encuadre 2.5D en vivo dentro del estadio que mantiene SIEMPRE visibles los sprites originales del atacante y del rival
        const atkX = to3DX(cs.attacker.x);
        const atkY = to3DY(cs.attacker.centerY);
        const defX = cs.defender ? to3DX(cs.defender.x) : atkX + (cs.attacker.facing || 1) * 3;
        const defY = cs.defender ? to3DY(cs.defender.centerY) : atkY;
        const sepX = Math.abs(defX - atkX);
        const sepY = Math.abs(defY - atkY);
        const biasToAtk = prog < 0.22 ? 0.34 : 0.5;
        const focusX = THREE.MathUtils.clamp(THREE.MathUtils.lerp(atkX, defX, biasToAtk), -6.2, 6.2);
        const focusY = THREE.MathUtils.clamp(THREE.MathUtils.lerp(atkY, defY, biasToAtk), 1.3, 5.4);
        const zoomZ = THREE.MathUtils.clamp(9.2 + sepX * 0.72 + sepY * 0.4, 9.6, 17.2);
        this.camPos.lerp(new THREE.Vector3(focusX, Math.max(1.5, focusY + 0.55), zoomZ), Math.min(1, dt * 10));
        this.camLook.lerp(new THREE.Vector3(focusX, Math.max(0.95, focusY + 0.18), 0), Math.min(1, dt * 12));
        this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
        this.camera.lookAt(this.camLook);
        return;
      }
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const f of pool) {
      const fx = to3DX(f.x);
      const fy = to3DY(f.centerY);
      if (fx < minX) minX = fx;
      if (fx > maxX) maxX = fx;
      if (fy < minY) minY = fy;
      if (fy > maxY) maxY = fy;
    }

    const midX = THREE.MathUtils.clamp((minX + maxX) * 0.5, -5.5, 5.5);
    const midY = THREE.MathUtils.clamp((minY + maxY) * 0.5, 1.8, 5.6);
    const sepX = Math.max(2.0, maxX - minX);
    const sepY = Math.max(0.5, maxY - minY);

    const desiredZ = THREE.MathUtils.clamp(11.6 + sepX * 0.65 + sepY * 0.4, 12.4, 22.0);
    const desiredY = midY + 0.6;

    this.camPos.lerp(new THREE.Vector3(midX, desiredY, desiredZ), Math.min(1, dt * 8.5));
    this.camLook.lerp(new THREE.Vector3(midX, midY + 0.1, 0), Math.min(1, dt * 10));

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }
}
