// Positive angles look right in both views.
export class FreeLook {
  constructor(tune) {
    this.tune = tune;
    this.reset();
  }

  reset() {
    this.side = 1;
    this.angle = this.target = 0;
    this.clear();
  }

  clear() {
    this.held = 0;
    this.left = this.right = this.down = false;
  }

  key(code, held) {
    if (code === 'ArrowDown') {
      if (this.down === held) return true;
      this.down = held;
    } else if (code === 'ArrowLeft' || code === 'ArrowRight') {
      const side = code === 'ArrowLeft' ? -1 : 1;
      const key = side < 0 ? 'left' : 'right';
      if (this[key] === held) return true;
      this[key] = held;
      if (!held && this.side !== side) return true;
      if (held) this.side = side;
      else if (this.left !== this.right) this.side = this.left ? -1 : 1;
    } else return false;
    this.held = 0;
    return true;
  }

  update(dt, inside = false) {
    const t = this.tune;
    const sideways = this.left || this.right;
    // Cockpit Down cuts to a separate plate camera. Never swing the
    // driver's head through the seat on entry or release.
    if (inside && this.down) {
      this.angle = this.target = 0;
      return;
    }
    if (this.down) return this.snap(sideways ? t.diagonalDeg : 180, dt, inside);
    if (!sideways) return this.snap(0, dt, inside);

    // Split the step at the hold threshold so a slow frame spends only
    // the remaining time turning toward the side window.
    if (inside && this.held < t.holdToSide) {
      const glance = Math.min(dt, t.holdToSide - this.held);
      this.snap(t.headDeg, glance, inside);
      this.held += glance;
      dt -= glance;
      if (dt <= 0) return;
    }
    this.snap(t.sideDeg, dt, inside);
  }

  snap(degrees, dt, inside) {
    const target = degrees > 0 ? this.side * Math.min(180, degrees) : 0;
    if (target !== this.target || inside !== this.inside) {
      this.target = target;
      this.inside = inside;
      this.elapsed = 0;
      this.start = this.angle;
      // Changing shoulders while looking back crosses the rear, not the hood.
      if (this.down && Math.abs(target - this.start) > 180) this.start += this.side * 360;
    }
    if (this.angle === target) return;
    this.elapsed += dt;
    const duration = target ? this.tune.snapTime : this.tune.returnTime;
    if (this.elapsed + 1e-9 >= duration) {
      this.angle = target;
      return;
    }
    const u = this.elapsed / duration;
    const eased = inside ? u * u * (3 - 2 * u) : u * (2 - u);
    this.angle = this.start + (target - this.start) * eased;
    if (Math.abs(this.angle) > 180) this.angle -= Math.sign(this.angle) * 360;
  }
}
