// Grid-based fire & smoke model. Each cell tracks fuel, flame intensity, heat and smoke.
// Fire spreads to neighbouring combustible cells, closed doors hold it back, smoke
// fills rooms from the ceiling down and leaks slowly past closed doors.
import { W, H, idx, cellDef, zoneAt, ch } from './building.js';

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class FireSim {
  constructor(params, doorState) {
    this.p = Object.assign({ growth: 0.08, spread: 0.06, smoke: 0.35, burnRate: 0.0017, maxCells: 9999 }, params); // burnRate: ~1 unit of fuel per 60 s at full intensity
    this.doorState = doorState; // (i) => true if door cell is closed
    const n = W * H;
    this.fuel = new Float32Array(n);
    this.fuel0 = new Float32Array(n);
    this.I = new Float32Array(n);       // flame intensity 0..1
    this.smoke = new Float32Array(n);   // smoke layer depth 0..1 (1 = down to the floor)
    this.cool = new Float32Array(n);    // seconds the cell is protected from (re)ignition
    this.cls = new Array(n).fill('A');
    this.outdoor = new Uint8Array(n);
    this.blocked = new Uint8Array(n);   // walls
    this.everBurnt = new Uint8Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y), d = cellDef(x, y), z = zoneAt(x, y);
      this.fuel[i] = this.fuel0[i] = d.fuel * (z?.fuelMul ?? 1);
      this.cls[i] = d.fireClass || z?.fireClass || 'A';
      if (z?.fireClass === 'E' && !d.solid) this.cls[i] = 'A'; // floor in server room is ordinary
      if (d.fireClass) this.cls[i] = d.fireClass;
      this.outdoor[i] = d.outdoor ? 1 : 0;
      this.blocked[i] = d.wall ? 1 : 0;
    }
    if (params.serverRoomElectrical !== false) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ch(x, y) === 'R') this.cls[idx(x, y)] = 'E';
    }
    this.tmp = new Float32Array(n);
    this.burning = 0;
    this.area = 0;
  }

  ignite(x, y, I = 0.4, fuel = 0) {
    const i = idx(x, y);
    if (fuel) this.fuel[i] = this.fuel0[i] = Math.max(this.fuel[i], fuel); // the burning item itself
    if (this.fuel[i] <= 0) return false;
    this.I[i] = Math.max(this.I[i], I);
    this.cool[i] = 0;
    this.everBurnt[i] = 1;
    return true;
  }

  // flow factor between two adjacent cells for smoke/fire: 0 = sealed
  link(a, b) {
    if (this.blocked[a] || this.blocked[b]) return 0;
    const ca = this.doorState(a), cb = this.doorState(b);
    if (ca || cb) return 0.04; // closed doors leak a little smoke and hold fire back
    return 1;
  }

  step(dt) {
    const { growth, spread, smoke, burnRate } = this.p;
    const I = this.I, fuel = this.fuel;
    let burning = 0, area = 0;
    // combustion
    for (let i = 0; i < I.length; i++) {
      if (this.cool[i] > 0) this.cool[i] -= dt;
      if (I[i] <= 0) continue;
      if (fuel[i] > 0) {
        const cap = Math.min(1, 0.3 + this.fuel0[i] * 0.5); // thin fuels (carpet) never burn as hard as furniture
        I[i] = Math.min(cap, I[i] + growth * dt * (1.2 - I[i]) * Math.min(1, fuel[i] + 0.3));
        fuel[i] -= I[i] * burnRate * dt * 10;
      } else {
        I[i] -= 0.15 * dt;
      }
      if (I[i] <= 0.01) { I[i] = 0; continue; }
      burning++; area += I[i];
      this.smoke[i] = Math.min(1, this.smoke[i] + I[i] * smoke * dt);
    }
    // spread
    if (burning < this.p.maxCells) {
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = idx(x, y);
        if (I[i] < 0.25) continue;
        for (const [dx, dy] of N4) {
          const j = idx(x + dx, y + dy);
          if (I[j] > 0 || fuel[j] <= 0 || this.cool[j] > 0) continue;
          const l = this.link(i, j);
          if (!l) continue;
          const chance = spread * I[i] * I[i] * (l < 1 ? 0.03 : 1) * Math.min(1.6, fuel[j]) * dt;
          if (Math.random() < chance) { I[j] = 0.12; this.everBurnt[j] = 1; }
        }
      }
    }
    this.burning = burning; this.area = area;
    this.diffuseSmoke(dt);
  }

  diffuseSmoke(dt) {
    const s = this.smoke, t = this.tmp;
    t.set(s);
    const k = Math.min(0.24, 1.6 * dt);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = idx(x, y);
      if (this.blocked[i]) continue;
      let acc = 0;
      for (const [dx, dy] of N4) {
        const j = idx(x + dx, y + dy);
        const l = this.link(i, j);
        if (!l) continue;
        acc += (s[j] - s[i]) * l;
      }
      t[i] = s[i] + acc * k * 0.25;
    }
    for (let i = 0; i < s.length; i++) {
      if (this.blocked[i]) { s[i] = 0; continue; }
      // outdoors smoke disperses; indoors it accumulates (layer slowly descends)
      s[i] = this.outdoor[i] ? t[i] * (1 - Math.min(1, 3 * dt)) : Math.max(0, t[i] - 0.0015 * dt);
    }
  }

  // Apply extinguishing agent to a cell. power already includes effectiveness.
  suppress(i, power, dt, coolTime) {
    if (this.I[i] <= 0) { if (power > 0) this.cool[i] = Math.max(this.cool[i], coolTime * 0.5); return 0; }
    const before = this.I[i];
    this.I[i] = Math.max(0, this.I[i] - power * dt);
    if (this.I[i] < 0.02) { this.I[i] = 0; this.cool[i] = Math.max(this.cool[i], coolTime); }
    return before - this.I[i];
  }

  flare(x, y, radius = 2) {
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius + 1) continue;
      const i = idx(x + dx, y + dy);
      if (this.fuel[i] > 0 && !this.blocked[i]) { this.I[i] = Math.max(this.I[i], 0.9); this.cool[i] = 0; this.everBurnt[i] = 1; this.smoke[i] = Math.min(1, this.smoke[i] + 0.4); }
    }
  }

  // smoke layer bottom height (m above floor) at cell i
  layerBottom(i, ceil) { return ceil - this.smoke[i] * (ceil - 0.25); }

  maxHeatNear(x, y, r) {
    let m = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      m = Math.max(m, this.I[idx(xx, yy)]);
    }
    return m;
  }
}
