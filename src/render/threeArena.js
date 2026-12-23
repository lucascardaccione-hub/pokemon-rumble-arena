// Escenario 2.5D con planos reales de profundidad en cámara (primer plano, plano de pelea, medio fondo y horizonte)
// + Sprites 2D Pixel-Art tipo GBA nítidos y cámara estable sin giros ni carteles molestos.

import * as THREE from 'three';
import {
  FighterSpriteAnimator,
  getSpriteManifest,
} from './spriteAnimator.js';
import { Scenery } from './scenery.js';

const SCALE = 1 / 48;
const GROUND_PX = 615;

// Geometrías compartidas por todos los efectos: solo se crean una vez
const GEO = {
  chip: new THREE.BoxGeometry(0.16, 0.16, 0.16),
  wave: new THREE.TorusGeometry(1, 0.08, 8, 28),
  tubeOuter: new THREE.CylinderGeometry(1, 1, 1, 16, 1, true),
  tubeCore: new THREE.CylinderGeometry(0.45, 0.45, 1, 12),
  orb: new THREE.SphereGeometry(1, 14, 14),
  gem: new THREE.OctahedronGeometry(0.62, 1),
  tail: new THREE.ConeGeometry(0.7, 2.1, 10),
  item: new THREE.SphereGeometry(0.4, 16, 16),
};

// Libera la memoria de la placa de video de todo lo que cuelga de un grupo
function disposeTree(rootObj) {
  rootObj.traverse((o) => {
    if (o.geometry && !o.isSprite) o.geometry.dispose();
    if (o.isInstancedMesh || o.isLight) o.dispose?.();
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      // El material no se descarta: así sus shaders quedan compilados y volver a un estadio es inmediato
      if (m.map?.userData?.own) m.map.dispose();
    }
  });
}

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
    this.texLoader = new THREE.TextureLoader();
    this.scenery = new Scenery(this);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Precargar manifiesto ligero; los atlas de cada Pokémon se cargan bajo demanda al instante (ideal para 4G móvil)
    getSpriteManifest();
  }

  // 'auto' usa gráficos livianos en pantallas táctiles y altos en el resto
  setQuality(mode, isTouch) {
    const wasLow = Boolean(this.low);
    this.low = mode === 'low' || (mode === 'auto' && isTouch);
    this.adaptive = mode === 'auto';
    this.setResolution(this.low ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.low;
    if (this.stage && wasLow !== this.low) {
      const moon = this.bloodmoonMode;
      this.buildStage(this.stage);
      this.setBloodmoonMode(moon);
    }
  }

  setResolution(ratio) {
    this.pixelRatio = ratio;
    this.slowFrames = 0;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(1280, 720, false);
  }

  // En automático baja la resolución por pasos si el equipo no llega a 40 cuadros por segundo
  watchFrameRate() {
    const now = performance.now();
    const ms = now - (this.lastFrameAt || now);
    this.lastFrameAt = now;
    if (!this.adaptive || ms > 200) return;
    this.slowFrames = Math.max(0, (this.slowFrames || 0) + (ms > 25 ? 1 : -1));
    if (this.slowFrames > 90 && this.pixelRatio > 0.7) this.setResolution(this.pixelRatio * 0.8);
  }

  clearCombatVfx() {
    for (const group of [this.vfxGroup, this.dynamicGroup]) {
      const nodes = new Set(this.fighterNodes.flatMap((n) => [n.root, n.shadowMesh]));
      for (const o of [...group.children]) {
        if (nodes.has(o)) continue;
        group.remove(o);
        o.traverse((m) => m.material?.dispose());
      }
    }

    this.particles3D = [];
    this.shockwaves3D = [];
    this.beams3D = [];
    this.projectilePool = [];
    this.itemMeshes = [];
  }

  setBloodmoonMode(active = false) {
    this.bloodmoonMode = Boolean(active);
    const { sky, look } = this.scenery;
    if (!sky) return;
    const fog = this.bloodmoonMode ? 0x450a14 : look.fog[0];
    this.scene.background.setHex(fog);
    this.scene.fog.color.setHex(fog);
    sky.material.color.setHex(this.bloodmoonMode ? 0xff4a4a : 0xffffff);
    this.scenery.key.color.setHex(this.bloodmoonMode ? 0xff6b6b : look.sun[0]);
  }

  // Prepara estadios de a pasos cortos en los momentos libres. canRun() evita molestar durante un combate
  async warmup(stages, canRun) {
    const idle = () =>
      new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1200 }) : setTimeout(r, 60)));
    for (const stage of stages) {
      for (const task of this.scenery.warmupTasks(stage)) {
        await idle();
        while (!canRun()) await new Promise((r) => setTimeout(r, 1000));
        task();
      }
    }
  }

  buildStage(stage) {
    this.stage = stage;
    this.bloodmoonMode = false;
    this.clearCombatVfx();
    disposeTree(this.stageGroup);
    this.stageGroup.clear();
    this.platformMeshes = [];
    this.stageProps = {};
    this.scenery.build(stage);

    // Trampolines luminosos
    this.stageProps.jumpPads = [];
    for (const jp of stage.jumpPads || []) {
      const cx = to3DX(jp.x + jp.w * 0.5);
      const pw = jp.w * SCALE;
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(pw + 0.2, 0.1, 1.9),
        new THREE.MeshStandardMaterial({ color: 0x1c2433, metalness: 0.9, roughness: 0.3 })
      );
      base.position.set(cx, 0.05, 0);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(pw, 0.08, 1.7),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.3, roughness: 0.2 })
      );
      pad.position.set(cx, 0.12, 0);
      const chevron = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.05, 8, 24).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 })
      );
      chevron.position.set(cx, 0.2, 0);
      this.stageGroup.add(base, pad, chevron);
      this.stageProps.jumpPads.push(chevron);
    }

    // Corriente ascendente del Pilar Celeste: cintas de viento + hojas en remolino
    if (stage.updraft) {
      this.stageProps.updraftStreams = [];
      this.stageProps.updraftLeaves = [];
      const ux = to3DX(stage.updraft.x + stage.updraft.w * 0.5);
      for (let i = 0; i < 8; i++) {
        const stream = new THREE.Mesh(
          new THREE.PlaneGeometry(0.07, 2.2 + (i % 3) * 0.6),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        stream.userData = { baseX: ux + (i / 7 - 0.5) * 2.1, speed: 3.8 + (i % 3) * 0.9, phase: i * 1.15, swayAmp: 0.16 + (i % 2) * 0.08 };
        stream.position.z = ((i % 3) - 1) * 0.35;
        this.stageGroup.add(stream);
        this.stageProps.updraftStreams.push(stream);
      }
      for (let i = 0; i < 12; i++) {
        const leaf = new THREE.Mesh(
          new THREE.PlaneGeometry(0.24, 0.12),
          new THREE.MeshStandardMaterial({ color: i % 3 === 0 ? 0x7cc04a : 0x3f8f3a, side: THREE.DoubleSide, roughness: 0.8 })
        );
        leaf.userData = { cx: ux, rad: 0.45 + (i % 4) * 0.25, speedY: 2.4 + (i % 3) * 0.7, angSpeed: 3.2 + (i % 4) * 0.6, phase: i * 0.85 };
        this.stageGroup.add(leaf);
        this.stageProps.updraftLeaves.push(leaf);
      }
    }

    this.initFighterNodes();
  }

  initFighterNodes() {
    if (this.fighterNodes.length) {
      for (const n of this.fighterNodes) n.animator = new FighterSpriteAnimator();
      return;
    }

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
        GEO.chip,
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
      GEO.wave,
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

    const outerCyl = new THREE.Mesh(GEO.tubeOuter, outerMat);
    const coreCyl = new THREE.Mesh(GEO.tubeCore, coreMat);
    outerCyl.scale.set(radius, len, radius);
    coreCyl.scale.set(radius, len, radius);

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

    this.updateStageProps(t, dt, match);
    this.watchFrameRate();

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

  updateStageProps(t, dt, match) {
    this.scenery.update(t, dt, match);
    const { jumpPads, updraftStreams, updraftLeaves, crumbleSegments } = this.stageProps;

    jumpPads?.forEach((ch, idx) => {
      ch.position.y = 0.24 + Math.sin(t * 6 + idx) * 0.08;
    });

    updraftStreams?.forEach((st) => {
      const y = 0.6 + ((t * st.userData.speed + st.userData.phase) % 8.2);
      st.position.y = y;
      st.position.x = st.userData.baseX + Math.sin(t * 5 + st.userData.phase) * st.userData.swayAmp;
      st.material.opacity = Math.sin((y / 8.8) * Math.PI) * 0.42;
    });

    updraftLeaves?.forEach((lf) => {
      const u = lf.userData;
      const ang = t * u.angSpeed + u.phase;
      lf.position.set(u.cx + Math.cos(ang) * u.rad, 0.4 + ((t * u.speedY + u.phase) % 8), Math.sin(ang) * u.rad * 0.55);
      lf.rotation.set(ang * 1.4, ang, Math.sin(t * 6 + u.phase));
    });

    crumbleSegments?.forEach((seg, idx) => {
      const { mesh, mat } = seg;
      if (match.crumbleMask?.[idx]) {
        // Cae al foso acelerando y girando
        seg.fall = (seg.fall || 0) + dt * 22;
        mesh.position.y = Math.max(-12, mesh.position.y - seg.fall * dt);
        mesh.rotation.z += dt * (idx < 5 ? 0.7 : -0.7);
        mesh.visible = mesh.position.y > -9;
        mat.color.setHex(0xffffff);
        return;
      }
      seg.fall = 0;
      mesh.visible = true;
      mesh.rotation.z = 0;
      const warning = Boolean(match.crumbleWarn?.[idx]);
      mesh.position.y = seg.baseY + (warning ? Math.sin(t * 48 + idx) * 0.035 : 0);
      mat.color.setHex(warning ? (Math.sin(t * 24) > 0 ? 0xff5a4a : 0xffc04a) : 0xffffff);
    });
  }

  syncProjectiles3D(projectiles, t) {
    while (this.projectilePool.length > projectiles.length) {
      const g = this.projectilePool.pop();
      this.dynamicGroup.remove(g);
      g.traverse((m) => m.material?.dispose());
    }
    while (this.projectilePool.length < projectiles.length) {
      const g = new THREE.Group();
      const outer = new THREE.Mesh(
        GEO.orb,
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending })
      );
      const core = new THREE.Mesh(GEO.gem, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const tail = new THREE.Mesh(
        GEO.tail,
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
      const m = this.itemMeshes.pop();
      this.dynamicGroup.remove(m);
      m.material.dispose();
    }
    while (this.itemMeshes.length < items.length) {
      const mesh = new THREE.Mesh(
        GEO.item,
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
        p.mesh.material.dispose();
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
        s.mesh.material.dispose();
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
        b.outerMat.dispose();
        b.coreMat.dispose();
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

    // Festejo del ganador: el mismo tipo de plano que la presentación, con un paneo suave
    if (match.victory?.winners.length) {
      const team = match.victory.winners.length;
      const sway = Math.cos(match.victory.t * 0.55) * (team > 1 ? 1.1 : 1.8);
      const fy = to3DY(match.victory.winners[0].centerY);
      const targetPos = new THREE.Vector3(sway, Math.max(1.3, fy + 0.65), team === 1 ? 6.4 : team === 2 ? 7.8 : 9);
      this.camPos.lerp(targetPos, Math.min(1, dt * 4));
      this.camLook.lerp(new THREE.Vector3(0, Math.max(0.85, fy + 0.22), 0), Math.min(1, dt * 6));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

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
    const midY = THREE.MathUtils.clamp((minY + maxY) * 0.5 + 0.5, 2.7, 5.6);
    const sepX = Math.max(2.0, maxX - minX);
    const sepY = Math.max(0.5, maxY - minY);

    // La distancia alcanza siempre para ver al de arriba (sin que lo tape el marcador) y al de abajo
    const forHeight = (sepY * 0.5 + 2.9) / Math.tan(THREE.MathUtils.degToRad(18));
    const desiredZ = THREE.MathUtils.clamp(Math.max(11.6 + sepX * 0.65 + sepY * 0.4, forHeight), 12.4, 22.0);
    const desiredY = midY + 0.6;

    this.camPos.lerp(new THREE.Vector3(midX, desiredY, desiredZ), Math.min(1, dt * 8.5));
    this.camLook.lerp(new THREE.Vector3(midX, midY + 0.1, 0), Math.min(1, dt * 10));

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }
}
