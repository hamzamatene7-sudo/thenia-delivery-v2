/* هندسة طاولة جاكارو المربعة: مسار واحد حول اللوح */
window.JackBoard = {
  S: 640,
  C0: 320,
  L: 78,
  R: 562,
  T: 78,
  B: 562,
  turn(x, y, rot) {
    const dx = x - this.C0, dy = y - this.C0;
    const c = Math.cos(rot || 0), s = Math.sin(rot || 0);
    return [this.C0 + dx * c - dy * s, this.C0 + dx * s + dy * c];
  },
  raw(abs) {
    const a = ((abs % 64) + 64) % 64;
    const p = (a + 4) % 64;
    const side = Math.floor(p / 16), k = p % 16, t = (k + 0.5) / 16;
    const L = this.L, R = this.R, T = this.T, B = this.B;
    if (side === 0) return [L + t * (R - L), B];
    if (side === 1) return [R, B - t * (B - T)];
    if (side === 2) return [R - t * (R - L), T];
    return [L, T + t * (B - T)];
  },
  hole(abs, tr, rot) {
    const q = this.raw(abs);
    return this.turn(q[0], q[1], rot);
  },
  home(slot, h, rot) {
    const gate = this.raw(slot * 16 - 1);
    const side = slot % 4;
    let x = gate[0], y = gate[1];
    if (side === 0) y = this.B - 34 - h * 28;
    else if (side === 1) x = this.R - 34 - h * 28;
    else if (side === 2) y = this.T + 34 + h * 28;
    else x = this.L + 34 + h * 28;
    return this.turn(x, y, rot);
  },
  base(slot, m, rot) {
    const side = slot % 4;
    const cx = side === 0 || side === 1 ? 492 : 148;
    const cy = side === 0 || side === 3 ? 492 : 148;
    const dx = (m % 2) * 26 - 13, dy = ((m >> 1) * 26) - 13;
    return this.turn(cx + dx, cy + dy, rot);
  },
  polar(ang, r) {
    return [this.C0 + Math.cos(ang) * r, this.C0 + Math.sin(ang) * r];
  },
  ang(abs, tr, rot) {
    return Math.PI / 2 - (abs / tr) * Math.PI * 2 + (rot || 0);
  }
};
