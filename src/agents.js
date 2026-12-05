// Route finding (distance fields to the assembly point) and the colleagues (NPCs) who evacuate.
import * as THREE from 'three';
import { W, H, idx, cellDef, ch } from './building.js';

const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

export const walkable = (x, y) => { const d = cellDef(x, y); return !d.solid; };

// Dijkstra over the grid. cost(i) returns extra cost of entering cell i (Infinity = blocked).
export function distanceField(targets, cost) {
  const n = W * H;
  const dist = new Float64Array(n).fill(Infinity); // float64: float32 rounding would wrongly discard queue entries
  const heap = [];
  const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  for (const [x, y] of targets) { dist[idx(x, y)] = 0; push(0, idx(x, y)); }
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy, c] of N8) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || !walkable(nx, ny)) continue;
      if (dx && dy && (!walkable(x + dx, y) || !walkable(x, y + dy))) continue; // no corner cutting
      const j = idx(nx, ny);
      const extra = cost ? cost(j) : 0;
      if (extra === Infinity) continue;
      const nd = d + c + extra;
      if (nd < dist[j]) { dist[j] = nd; push(nd, j); }
    }
  }
  return dist;
}

// best next cell (downhill) from cell (x,y)
export function downhill(dist, x, y) {
  let best = null, bd = dist[idx(x, y)];
  for (const [dx, dy] of N8) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H || !walkable(nx, ny)) continue;
    if (dx && dy && (!walkable(x + dx, y) || !walkable(x, y + dy))) continue;
    const d = dist[idx(nx, ny)];
    if (d < bd) { bd = d; best = [nx, ny]; }
  }
  return best;
}

const SHIRTS = ['#3a6ea5', '#a54a3a', '#3f8f5a', '#8a5aa5', '#c08a2a', '#4a4f5a', '#2a8a8a'];
const SKIN = ['#8d5a3b', '#c68a62', '#e0b08c', '#6b442b'];

export class NPC {
  constructor(scene, def, k) {
    Object.assign(this, { name: def.name, role: def.role || '', aware: def.aware !== false, x: def.x + 0.5, z: def.y + 0.5 });
    this.state = 'working';   // working → evacuating → outside → safe | trapped | casualty
    this.alertedByPlayer = false;
    this.reaction = def.reaction ?? 3 + Math.random() * 5;
    this.speed = 1.35 + Math.random() * 0.25;
    this.burnTime = 0; this.smokeDose = 0;
    this.g = new THREE.Group();
    const shirt = new THREE.MeshStandardMaterial({ color: SHIRTS[k % SHIRTS.length], roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: SKIN[k % SKIN.length], roughness: 0.7 });
    const trousers = new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.9 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.5, 4, 10), shirt); torso.position.y = 1.18;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), skin); head.position.y = 1.65;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#1b1410' })); hair.position.y = 1.67;
    this.legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.6, 4, 8), trousers);
    this.legR = this.legL.clone();
    this.legL.geometry.translate(0, -0.35, 0);
    this.legL.position.set(-0.09, 0.82, 0); this.legR.position.set(0.09, 0.82, 0);
    this.armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.5, 4, 8), shirt);
    this.armL.geometry.translate(0, -0.28, 0);
    this.armR = this.armL.clone();
    this.armL.position.set(-0.25, 1.42, 0); this.armR.position.set(0.25, 1.42, 0);
    this.g.add(torso, head, hair, this.legL, this.legR, this.armL, this.armR);
    if (def.headphones) {
      const hp = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 6, 16, Math.PI), new THREE.MeshStandardMaterial({ color: '#111' }));
      hp.position.y = 1.67; hp.rotation.y = Math.PI / 2; this.g.add(hp);
    }
    this.g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.g.position.set(this.x, 0, this.z);
    this.g.rotation.y = def.face ?? Math.random() * 6.28;
    this.phase = Math.random() * 6;
    scene.add(this.g);
  }

  get pos() { return new THREE.Vector3(this.x, 1.3, this.z); }
  get cx() { return Math.floor(this.x); }
  get cy() { return Math.floor(this.z); }

  startEvacuating(delay = 0) {
    if (this.state !== 'working') return;
    this.state = 'reacting';
    this.reaction = delay;
  }

  update(dt, field, sim) {
    const i = idx(this.cx, this.cy);
    // hazards
    if (sim.I[i] > 0.3) { this.burnTime += dt; }
    this.smokeDose += sim.smoke[i] > 0.7 ? (sim.smoke[i] - 0.7) * dt : 0;
    if ((this.burnTime > 4 || this.smokeDose > 25) && this.state !== 'safe') { this.state = 'casualty'; this.g.rotation.z = Math.PI / 2; this.g.position.y = 0.2; return; }
    if (this.state === 'casualty' || this.state === 'safe') { this.idleAnim(dt); return; }
    if (this.state === 'working') {
      // people notice fire or thick smoke close to them even without an alarm
      if (sim.maxHeatNear(this.cx, this.cy, 3) > 0.2 || sim.smoke[i] > 0.55) this.startEvacuating(1 + Math.random() * 2);
      this.idleAnim(dt); return;
    }
    if (this.state === 'reacting') { this.reaction -= dt; this.idleAnim(dt); if (this.reaction <= 0) this.state = 'evacuating'; return; }
    // moving
    if (ch(this.cx, this.cy) === 'P') { this.state = 'safe'; this.idleAnim(dt); return; }
    const nxt = downhill(field, this.cx, this.cy);
    if (!nxt || field[i] === Infinity) { this.state = 'trapped'; this.idleAnim(dt); return; }
    if (this.state === 'trapped') this.state = 'evacuating';
    const tx = nxt[0] + 0.5, tz = nxt[1] + 0.5;
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz) || 1;
    const sp = this.speed * (sim.smoke[i] > 0.6 ? 0.7 : 1);
    this.x += (dx / d) * sp * dt; this.z += (dz / d) * sp * dt;
    this.g.position.set(this.x, 0, this.z);
    const target = Math.atan2(dx, dz);
    let dr = target - this.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    this.g.rotation.y += dr * Math.min(1, dt * 8);
    this.phase += dt * sp * 5.5;
    const sw = Math.sin(this.phase) * 0.6;
    this.legL.rotation.x = sw; this.legR.rotation.x = -sw; this.armL.rotation.x = -sw * 0.8; this.armR.rotation.x = sw * 0.8;
    this.g.position.y = Math.abs(Math.cos(this.phase)) * 0.04;
    // stoop in smoke
    this.g.scale.y = sim.smoke[i] > 0.5 ? 0.82 : 1;
  }

  idleAnim(dt) {
    this.legL.rotation.x *= 0.9; this.legR.rotation.x *= 0.9; this.armL.rotation.x *= 0.9; this.armR.rotation.x *= 0.9;
  }
}
