// IA adaptada con bloqueo (Cubrirse), Físico (X), Especial (Z) y Ultimate a 1/4 de vida.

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
    if (difficulty === 'easy') {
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

    if (!rival || !match.canControl) return out;

    // Si la IA fue agarrada con B, mueve Izquierda-Derecha-Izquierda-Derecha para intentar soltarse
    if (self.grabbedBy) {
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
      this.decisionTimer = this.reactionInterval * (0.8 + Math.random() * 0.4);
      this.choosePlan(self, match);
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
        if (self.canFlyNow) out.up = self.y > match.stage.groundY - 90;
        else if (!self.onGround && self.jumpsLeft > 0) out.jumpBuffered = true;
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
        if (self.canFlyNow) out.up = true;
        else if (self.jumpsLeft > 0 && (self.onGround || self.vy > -60) && Math.abs(gap) < 190) out.jumpBuffered = true;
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

    if (self.canFlyNow) {
      // Despega para alcanzar al rival o para variar la altura de ataque, y luego se sostiene en el aire
      this.flightTimer = (this.flightTimer ?? 2) - dt;
      if (this.flightTimer <= 0) {
        this.flightTimer = 2.5 + Math.random() * 3;
        this.hoverHeight = Math.random() < 0.45 ? 50 + Math.random() * 40 : 0;
      }
      const wantY = targetY - (this.hoverHeight || 0);
      if (self.y - wantY > 26) {
        out.up = true;
      } else if (self.isFlying && wantY - self.y > 42) {
        out.down = true;
        out.downPressed = true;
      }
    } else {
      if (dy < -75 && self.jumpsLeft > 0 && Math.random() < 0.14) {
        out.jumpBuffered = true;
      }
      if (dy > 85 && self.onGround && Math.random() < 0.14) {
        out.down = true;
        out.downPressed = true;
      }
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
        } else if (Math.random() < this.aggression * 0.14 && this.difficulty !== 'easy') {
          this.chargeHoldKind = 'physical';
          this.chargeHoldTimer = 0.42 + Math.random() * 0.26;
          out.physicalDown = true;
        } else if (Math.random() < this.aggression * 0.46) {
          if (rival.y < self.y - 48) {
            out.up = true;
          } else {
            this.comboChainLeft = this.difficulty === 'hard' ? 2 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 2);
          }
          out.physicalBuffered = true;
        }
      }
    } else if (rivalAbsDx >= 110 && rivalAbsDy < 90) {
      this.comboChainLeft = 0;
      if (self.specialCooldown <= 0 && Math.random() < this.aggression * 0.22) {
        if (rivalAbsDx > 210 && Math.random() < 0.22 && this.difficulty !== 'easy') {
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
