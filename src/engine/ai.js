// IA adaptada con bloqueo (Cubrirse), Físico (X), Especial (Z) y Ultimate a 1/4 de vida.

export class AIController {
  constructor(difficulty = 'normal') {
    this.setDifficulty(difficulty);
    this.decisionTimer = 0;
    this.currentPlan = 'chase';
  }

  setDifficulty(difficulty) {
    this.difficulty = difficulty;
    if (difficulty === 'easy') {
      this.reactionInterval = 0.28;
      this.aggression = 0.42;
      this.guardChance = 0.15;
    } else if (difficulty === 'hard') {
      this.reactionInterval = 0.09;
      this.aggression = 0.88;
      this.guardChance = 0.52;
    } else {
      this.reactionInterval = 0.16;
      this.aggression = 0.68;
      this.guardChance = 0.32;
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
      downPressed: false,
      jumpBuffered: false,
      physicalBuffered: false,
      specialBuffered: false,
      ultimateBuffered: false,
      dashDir: 0,
      consume: () => true,
    };

    if (!rival || !match.canControl) return out;

    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = this.reactionInterval * (0.8 + Math.random() * 0.4);
      this.choosePlan(self, match);
    }

    if (self.ultimateUnlocked && !self.ultimateUsed) {
      const dist = Math.hypot(rival.x - self.x, rival.centerY - self.centerY);
      if (dist < 420 && Math.random() < this.aggression * 0.45) {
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

    if (rivalAbsDx < 85 && rivalAbsDy < 68) {
      if (rival.attackAnimTimer > 0 && self.onGround && Math.random() < this.guardChance * 0.5) {
        out.guardDown = true;
        return out;
      }
      if (self.physicalCooldown <= 0 && Math.random() < this.aggression * 0.48) {
        if (rival.y < self.y - 45) out.up = true;
        out.physicalBuffered = true;
      }
    } else if (rivalAbsDx >= 105 && rivalAbsDy < 90) {
      if (self.specialCooldown <= 0 && Math.random() < this.aggression * 0.24) {
        out.specialBuffered = true;
      }
    }

    return out;
  }

  choosePlan(self, match) {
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
