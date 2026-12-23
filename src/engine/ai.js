// IA adaptada con bloqueo (Cubrirse), Físico (X), Especial (Z) y Ultimate a 1/4 de vida.

// Niveles del modo Entrenamiento.
// reaction: cada cuánto decide; aggression/guard: ganas de atacar y cubrirse; lazy: fracción del tiempo en que no ataca;
// power/armor: daño que hace y daño que recibe (solo los niveles más altos hacen trampa con los números).
export const TRAINING_LEVELS = {
  dummy: { name: 'Inmóvil', reaction: 1, aggression: 0, guard: 0, wiggle: 9, lazy: 1, combo: 0 },
  beginner: { name: 'Principiante', reaction: 0.6, aggression: 0.16, guard: 0.02, wiggle: 0.6, lazy: 0.7, combo: 0 },
  easy: { name: 'Fácil', reaction: 0.34, aggression: 0.38, guard: 0.12, wiggle: 0.4, lazy: 0.35, combo: 1 },
  medium: { name: 'Intermedio', reaction: 0.19, aggression: 0.64, guard: 0.32, wiggle: 0.28, lazy: 0.08, combo: 1 },
  hard: { name: 'Difícil', reaction: 0.11, aggression: 0.84, guard: 0.5, wiggle: 0.2, lazy: 0, combo: 2 },
  veryhard: { name: 'Muy difícil', reaction: 0.07, aggression: 1, guard: 0.65, wiggle: 0.14, lazy: 0, combo: 2 },
  legend: { name: 'Leyenda', reaction: 0.045, aggression: 1.25, guard: 0.8, wiggle: 0.09, lazy: 0, combo: 3, power: 1.2, armor: 0.85 },
  sabroson: { name: 'Mega Sabrosón Legendario', reaction: 0.016, aggression: 1.7, guard: 0.94, wiggle: 0.05, lazy: 0, combo: 3, power: 1.5, armor: 0.65 },
};

export class AIController {
  constructor(difficulty = 'normal') {
    this.setDifficulty(difficulty);
    this.decisionTimer = 0;
    this.currentPlan = 'chase';
    this.wiggleTimer = 0;
    this.wiggleSide = 1;
    this.grabReleaseTimer = 0;
    this.comboChainLeft = 0;
    this.chargeHoldTimer = 0;
    this.chargeHoldKind = null;
  }

  setDifficulty(difficulty) {
    this.difficulty = difficulty;
    this.lazy = 0;
    this.canCharge = difficulty !== 'easy';
    this.comboBase = difficulty === 'hard' ? 2 : 1;
    const level = TRAINING_LEVELS[String(difficulty).replace(/^train_/, '')];
    if (String(difficulty).startsWith('train_') && level) {
      this.reactionInterval = level.reaction;
      this.aggression = level.aggression;
      this.guardChance = level.guard;
      this.wiggleInterval = level.wiggle;
      this.lazy = level.lazy;
      this.canCharge = level.combo > 0;
      this.comboBase = Math.max(1, level.combo);
    } else if (difficulty === 'easy') {
      this.reactionInterval = 0.32;
      this.aggression = 0.4;
      this.guardChance = 0.15;
      this.wiggleInterval = 0.38;
    } else if (difficulty === 'hard') {
      this.reactionInterval = 0.11;
      this.aggression = 0.84;
      this.guardChance = 0.5;
      this.wiggleInterval = 0.2;
    } else {
      this.reactionInterval = 0.19;
      this.aggression = 0.64;
      this.guardChance = 0.32;
      this.wiggleInterval = 0.28;
    }
  }

  computeInput(dt, self, rival, match) {
    const out = {
      left: false,
      right: false,
      up: false,
      down: false,
      guardDown: false,
      physicalDown: false,
      specialDown: false,
      grabDown: false,
      downPressed: false,
      jumpBuffered: false,
      physicalBuffered: false,
      specialBuffered: false,
      signatureBuffered: false,
      grabBuffered: false,
      transformBuffered: false,
      ultimateBuffered: false,
      dashDir: 0,
      consume: () => true,
    };

    if (!rival || !match.canControl || this.difficulty === 'train_dummy') return out;

    // Si la IA fue agarrada con B, mueve Izquierda-Derecha-Izquierda-Derecha para intentar soltarse
    if (!self.grabbedBy) this.clashTried = false;
    if (self.grabbedBy) {
      // Algunas veces responde al agarre a tiempo y provoca el choque (más seguido cuanto más difícil)
      if (!this.clashTried && self.grabbedBy.grabHoldTimer <= 0.18) {
        this.clashTried = true;
        if (Math.random() < Math.min(0.6, this.aggression * 0.35)) {
          out.grabBuffered = true;
          return out;
        }
      }
      this.wiggleTimer -= dt;
      if (this.wiggleTimer <= 0) {
        this.wiggleTimer = this.wiggleInterval * (0.85 + Math.random() * 0.35);
        this.wiggleSide = -this.wiggleSide;
      }
      if (this.wiggleSide > 0) out.right = true;
      else out.left = true;
      return out;
    }

    // Si la IA agarró al jugador, se mueve libremente cargando daño un instante y luego lo suelta
    if (self.grabbingTarget) {
      this.grabReleaseTimer -= dt;
      if (self.x > 640) out.right = true;
      else out.left = true;
      if (Math.random() < 0.25) out.up = true;
      out.grabDown = this.grabReleaseTimer > 0;
      return out;
    }

    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      // Los lentos también tardan más en decidir
      this.decisionTimer = this.reactionInterval * (self.data.hitRecovery || 1) ** 2 * (0.8 + Math.random() * 0.4);
      this.choosePlan(self, match);
      this.idle = Math.random() < this.lazy;
    }
    // Los niveles bajos se quedan un rato sin atacar: solo caminan hacia el rival
    if (this.idle) {
      const gap = rival.x - self.x;
      if (Math.abs(gap) > 90) out[gap > 0 ? 'right' : 'left'] = true;
      return out;
    }

    if (self.transformReady && !self.transformedMode && Math.random() < this.aggression * 0.55) {
      out.transformBuffered = true;
      return out;
    }

    if (self.ultimateUnlocked && !self.ultimateUsed) {
      const isMeleeUlt = self.data.moves?.ultimate?.style === 'melee';
      const absDx = Math.abs(rival.x - self.x);
      const absDy = Math.abs(rival.centerY - self.centerY);
      if (isMeleeUlt) {
        if (absDx < 74 && absDy < 54 && Math.random() < this.aggression * 0.48) {
          out.ultimateBuffered = true;
          return out;
        }
      } else if (absDx < 440 && absDy < 64 && Math.random() < this.aggression * 0.42) {
        out.ultimateBuffered = true;
        return out;
      }
    }

    if (match.stage.lavaZones) {
      if (self.x < 255) {
        out.right = true;
        if (!self.onGround && self.jumpsLeft > 0) out.jumpBuffered = true;
        return out;
      }
      if (self.x > 1025) {
        out.left = true;
        if (!self.onGround && self.jumpsLeft > 0) out.jumpBuffered = true;
        return out;
      }
    }

    const escape = this.dodgeHazard(self, match);
    if (escape) {
      const gap = escape.x - self.x;
      if (Math.abs(gap) > 22) out[gap > 0 ? 'right' : 'left'] = true;
      if (escape.climb) {
        if (self.jumpsLeft > 0 && (self.onGround || self.vy > -60) && Math.abs(gap) < 190) out.jumpBuffered = true;
      }
      return out;
    }

    // Cubrirse o saltar ante proyectiles cercanos
    for (const proj of match.projectiles) {
      if (proj.owner !== self) {
        const dx = self.x - proj.x;
        const approaching = (dx > 0 && proj.vx > 0) || (dx < 0 && proj.vx < 0);
        if (approaching && Math.abs(dx) < 120 && Math.abs(self.centerY - proj.y) < 48) {
          if (self.onGround && Math.random() < this.guardChance) {
            out.guardDown = true;
            return out;
          } else if (self.jumpsLeft > 0 && Math.random() < this.aggression * 0.3) {
            out.jumpBuffered = true;
          }
        }
      }
    }

    let targetX = rival.x;
    let targetY = rival.y;

    if (this.currentPlan === 'item' && match.items.length > 0) {
      targetX = match.items[0].x;
      targetY = match.items[0].y;
    } else if (this.currentPlan === 'zone') {
      const side = self.x < rival.x ? -1 : 1;
      targetX = rival.x + side * 250;
    } else if (this.currentPlan === 'object') {
      const o = this.targetObject;
      if (!o?.ready) {
        this.currentPlan = 'chase';
      } else {
        // Se ubica del lado opuesto al rival para mandarle el golpe
        const side = rival.x >= o.x ? -1 : 1;
        targetX = o.x + side * (o.r + 14);
        targetY = o.y + self.height * 0.5;
        const near = Math.abs(o.x - self.x) < o.r + 62 && Math.abs(o.y - self.centerY) < o.r + 46;
        if (near && self.physicalCooldown <= 0) {
          out[o.x > self.x ? 'right' : 'left'] = true;
          out.physicalBuffered = true;
          return out;
        }
      }
    }

    const dx = targetX - self.x;
    const dy = targetY - self.y;
    const absDx = Math.abs(dx);

    if (absDx > 42) {
      if (dx > 0) out.right = true;
      else out.left = true;
    }

    if (dy < -75 && self.jumpsLeft > 0 && Math.random() < 0.14) {
      out.jumpBuffered = true;
    }
    if (dy > 85 && self.onGround && Math.random() < 0.14) {
      out.down = true;
      out.downPressed = true;
    }

    const rivalAbsDx = Math.abs(rival.x - self.x);
    const rivalAbsDy = Math.abs(rival.centerY - self.centerY);

    // Mantener ataque cargado breve si la IA inició una carga
    if (this.chargeHoldTimer > 0 && this.chargeHoldKind) {
      this.chargeHoldTimer -= dt;
      if (rival.x >= self.x) out.right = rivalAbsDx > 64;
      else out.left = rivalAbsDx > 64;
      if (this.chargeHoldTimer > 0) {
        if (this.chargeHoldKind === 'physical') out.physicalDown = true;
        else out.specialDown = true;
        return out;
      }
      this.chargeHoldKind = null;
      return out;
    }

    if (self.signatureCooldown <= 0 && rivalAbsDx < 300 && rivalAbsDy < 90 && Math.random() < this.aggression * 0.24) {
      out.signatureBuffered = true;
      return out;
    }

    if (rivalAbsDx < 86 && rivalAbsDy < 68) {
      if (rival.guarding && rivalAbsDx < 60 && self.grabCooldown <= 0 && Math.random() < this.aggression * 0.36) {
        out.grabDown = true;
        out.grabBuffered = true;
        this.grabReleaseTimer = 0.72 + Math.random() * 0.45;
        return out;
      }
      if (rival.attackAnimTimer > 0 && self.onGround && Math.random() < this.guardChance * 0.5) {
        out.guardDown = true;
        return out;
      }
      if (self.physicalCooldown <= 0) {
        if (this.comboChainLeft > 0) {
          this.comboChainLeft--;
          out.physicalBuffered = true;
        } else if (Math.random() < this.aggression * 0.14 && this.canCharge) {
          this.chargeHoldKind = 'physical';
          this.chargeHoldTimer = 0.42 + Math.random() * 0.26;
          out.physicalDown = true;
        } else if (Math.random() < this.aggression * 0.46) {
          if (rival.y < self.y - 48) {
            out.up = true;
          } else {
            this.comboChainLeft = this.comboBase + Math.floor(Math.random() * 2);
          }
          out.physicalBuffered = true;
        }
      }
    } else if (rivalAbsDx >= 110 && rivalAbsDy < 90) {
      this.comboChainLeft = 0;
      if (self.specialCooldown <= 0 && Math.random() < this.aggression * 0.22) {
        if (rivalAbsDx > 210 && Math.random() < 0.22 && this.canCharge) {
          this.chargeHoldKind = 'special';
          this.chargeHoldTimer = 0.45 + Math.random() * 0.28;
          out.specialDown = true;
        } else {
          out.specialBuffered = true;
        }
      }
    }

    return out;
  }

  // Peligro inminente en su posición: hacia dónde escapar (o null)
  dodgeHazard(self, match) {
    const hs = match.hazardState || {};
    if (!this.alert || match.stage.immuneTypes?.some((t) => t === self.data.type || t === self.data.secondaryType)) return null;
    if (hs.tideLevel > 0 && self.y > match.stage.groundY - 70) {
      const best = match.platforms.reduce((a, p) => {
        const d = Math.abs(p.x + p.w / 2 - self.x);
        return !a || d < a.d ? { d, x: p.x + p.w / 2 } : a;
      }, null);
      return best && { x: best.x, climb: true };
    }
    const spots = [
      ...(hs.geysers || []),
      ...(hs.rocks || []),
      ...(hs.rift && Math.abs(hs.rift.y - self.centerY) < 170 ? [{ x: hs.rift.x, wide: 165 }] : []),
      ...(match.stageObjects || []).flatMap((o) =>
        o.owner && o.owner.team !== self.team && o.phase === 'fire' && o.targets ? o.targets.map((x) => ({ x })) : []
      ),
    ];
    for (const s of spots) {
      const gap = self.x - s.x;
      const reach = s.wide || 74;
      if (Math.abs(gap) < reach) {
        const dir = self.x < 330 ? 1 : self.x > 950 ? -1 : gap >= 0 ? 1 : -1;
        return { x: s.x + dir * (reach + 40) };
      }
    }
    return null;
  }

  choosePlan(self, match) {
    this.alert = Math.random() < 0.25 + this.aggression * 0.75;
    // Mantiene el objetivo un rato para que llegue a golpear el objeto
    if (this.currentPlan === 'object' && this.targetObject?.ready && --this.objectPatience > 0) return;
    const obj = (match.stageObjects || []).find((o) => o.ready && Math.abs(o.x - self.x) < 420);
    if (obj && Math.random() < 0.035 + this.aggression * 0.05) {
      this.currentPlan = 'object';
      this.targetObject = obj;
      this.objectPatience = 16;
      return;
    }
    if (match.items.length > 0 && Math.random() < 0.5) {
      this.currentPlan = 'item';
      return;
    }
    const bs = self.data.baseStats;
    const prefersSpecial = bs && bs.spa >= bs.atk + 18;
    if (prefersSpecial && self.specialCooldown <= 0.25 && Math.random() < 0.52) {
      this.currentPlan = 'zone';
    } else {
      this.currentPlan = 'chase';
    }
  }
}
