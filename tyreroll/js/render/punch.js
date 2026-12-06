// Tyre Roll: Awhitu — a damped spring for the camera's anticipation (the dip on a hard landing, the kick on the throw).
// Pure arithmetic, no three.js. Each update solves the spring exactly for the time given, so it comes out the same at
// any frame rate (no "move a share of the way" per frame), and it allocates nothing.
//
//   new Spring(omega, zeta, max)   omega: stiffness (radians a second), zeta: damping (under 1: a little past rest)
//   s.kick(v)                      add speed (units a second)
//   s.punch(peak)                  a kick that, from rest, swings out to about `peak`
//   s.update(dt)                   advance dt seconds
//   s.x                            where it is (never past ±max)
//   s.reset()                      at rest

export class Spring {
  constructor(omega, zeta, max) {
    this.omega = omega; this.zeta = Math.min(0.99, Math.max(0.05, zeta)); this.max = max;
    this.x = 0; this.v = 0;
  }
  kick(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return;
    this.v += v;
  }
  punch(peak) {
    if (typeof peak !== 'number' || !Number.isFinite(peak)) return;
    // from rest, x(t) = v / wd * exp(-a t) * sin(wd t), largest at t = atan(wd / a) / wd
    const w = this.omega, z = this.zeta, a = z * w, wd = w * Math.sqrt(1 - z * z), tp = Math.atan2(wd, a) / wd;
    this.kick(peak / (Math.exp(-a * tp) * Math.sin(wd * tp) / wd));
  }
  reset() { this.x = 0; this.v = 0; }
  update(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    if (this.x === 0 && this.v === 0) return;
    const w = this.omega, z = this.zeta, a = z * w, wd = w * Math.sqrt(1 - z * z);
    const e = Math.exp(-a * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt);
    const A = this.x, B = (this.v + a * A) / wd;
    this.x = e * (A * c + B * s);
    this.v = e * (this.v * c - (a * B + A * wd) * s);
    if (this.x > this.max) { this.x = this.max; if (this.v > 0) this.v = 0; }
    else if (this.x < -this.max) { this.x = -this.max; if (this.v < 0) this.v = 0; }
    if (Math.abs(this.x) < 1e-7 && Math.abs(this.v) < 1e-6) { this.x = 0; this.v = 0; }
  }
}
