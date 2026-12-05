// Route finding (distance fields to the assembly point) and the colleagues (NPCs) who evacuate.
import * as THREE from 'three';
import { W, H, idx, cellDef, ch } from './building.js';
import { Models, person, PEOPLE } from './models.js';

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
const AX = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _wa = new THREE.Vector3();

// Choose a realistic avatar for a person: the same name always gets the same look.
function avatarFor(def) {
  if (def.avatar) return def.avatar;
  const list = PEOPLE[def.sex] || PEOPLE.m;
  let h = 0; for (const c of def.name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

// Realistic body: Rocketbox avatar, motion-capture clips plus a procedural walk layered on top.
class RealBody {
  constructor(p, def) {
    this.p = p; this.root = p.root; this.sex = def.sex || 'm';
    this.walkW = 0; this.crouchW = 0; this.phase = Math.random() * 6;
    if (def.headphones) {
      this.hp = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.016, 8, 20, Math.PI), new THREE.MeshStandardMaterial({ color: '#15161a', roughness: 0.4 }));
      for (const sx of [-1, 1]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 16), this.hp.material); cup.rotation.z = Math.PI / 2; cup.position.set(sx * 0.105, 0, 0); this.hp.add(cup); }
    }
  }
  attach(scene) { scene.add(this.root); if (this.hp) scene.add(this.hp); }
  // the seated mocap clips are authored for a higher seat: drop them onto a 0.47 m office chair
  set(anim) { this.p.play(anim); this.seatDrop = anim === 'desk' || anim === 'chair' ? -0.36 : 0; }
  // rotate a bone by angle about the character's sideways axis (positive = swing backwards)
  swing(name, a) {
    const b = this.p.bones[name]; if (!b || !a) return;
    b.parent.getWorldQuaternion(_pq);
    _wa.copy(AX).applyQuaternion(this.root.quaternion);
    _q.setFromAxisAngle(_wa, a);
    b.quaternion.premultiply(_pq.clone().invert().multiply(_q).multiply(_pq));
  }
  update(dt, moving, speed, crouch) {
    this.p.mixer.update(dt);
    this.walkW += ((moving ? 1 : 0) - this.walkW) * Math.min(1, dt * 6);
    this.crouchW += ((crouch ? 1 : 0) - this.crouchW) * Math.min(1, dt * 3);
    this.root.updateMatrixWorld(true);
    const w = this.walkW, c = this.crouchW;
    let bob = 0;
    if (w > 0.01 || c > 0.01) {
      this.phase += dt * speed * 4.2;
      const s = Math.sin(this.phase), co = Math.cos(this.phase);
      const A = 0.42 * w;
      this.swing('Bip01 Spine', -0.32 * c);
      this.swing('Bip01 Spine1', -0.12 * c - 0.05 * w);
      this.swing('Bip01 L Thigh', -A * s - 0.55 * c);
      this.swing('Bip01 R Thigh', A * s - 0.55 * c);
      this.swing('Bip01 L Calf', (0.12 + 0.75 * Math.max(0, co) ** 1.5) * w + 0.75 * c);
      this.swing('Bip01 R Calf', (0.12 + 0.75 * Math.max(0, -co) ** 1.5) * w + 0.75 * c);
      this.swing('Bip01 L Foot', -0.2 * c);
      this.swing('Bip01 R Foot', -0.2 * c);
      this.swing('Bip01 L UpperArm', 0.38 * w * s - 0.25 * c);
      this.swing('Bip01 R UpperArm', -0.38 * w * s - 0.25 * c);
      this.swing('Bip01 L Forearm', -0.35 * w);
      this.swing('Bip01 R Forearm', -0.35 * w);
      bob = Math.abs(co) * 0.035 * w - 0.08 * c;
    }
    this.drop = (this.drop ?? this.seatDrop) + ((this.seatDrop || 0) - (this.drop ?? 0)) * Math.min(1, dt * 5);
    this.p.model.position.y = bob + this.drop;
    if (this.hp) {
      const h = this.p.bones['Bip01 Head'];
      if (h) { h.getWorldPosition(this.hp.position); this.hp.position.y += 0.1; this.hp.quaternion.copy(this.root.quaternion); }
    }
  }
  lieDown() { this.p.play('idle', 0.1); this.root.rotation.x = -Math.PI / 2; this.root.position.y = 0.18; this.walkW = 0; }
}

// Fallback body made of simple shapes (used if the 3D model files cannot be loaded).
class SimpleBody {
  constructor(def, k) {
    this.root = new THREE.Group();
    const shirt = new THREE.MeshStandardMaterial({ color: SHIRTS[k % SHIRTS.length], roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: SKIN[k % SKIN.length], roughness: 0.7 });
    const trousers = new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.9 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.5, 4, 10), shirt); torso.position.y = 1.18;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), skin); head.position.y = 1.65;
    this.legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.6, 4, 8), trousers);
    this.legL.geometry.translate(0, -0.35, 0);
    this.legR = this.legL.clone();
    this.legL.position.set(-0.09, 0.82, 0); this.legR.position.set(0.09, 0.82, 0);
    this.root.add(torso, head, this.legL, this.legR);
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.phase = 0;
  }
  attach(scene) { scene.add(this.root); }
  set() {}
  update(dt, moving, speed, crouch) {
    if (moving) { this.phase += dt * speed * 5.5; const sw = Math.sin(this.phase) * 0.6; this.legL.rotation.x = sw; this.legR.rotation.x = -sw; }
    else { this.legL.rotation.x *= 0.9; this.legR.rotation.x *= 0.9; }
    this.root.scale.y = crouch ? 0.82 : 1;
  }
  lieDown() { this.root.rotation.z = Math.PI / 2; this.root.position.y = 0.2; }
}

export class NPC {
  constructor(scene, def, k, world) {
    Object.assign(this, { name: def.name, role: def.role || '', aware: def.aware !== false, x: def.x + 0.5, z: def.y + 0.5 });
    this.state = 'working';   // working → reacting → evacuating → safe | trapped | casualty
    this.alertedByPlayer = false;
    this.reaction = def.reaction ?? 3 + Math.random() * 5;
    this.speed = 1.35 + Math.random() * 0.25;
    this.burnTime = 0; this.smokeDose = 0;
    const p = Models.ready ? person(avatarFor(def), def.sex || 'm') : null;
    this.body = p ? new RealBody(p, def) : new SimpleBody(def, k);
    this.g = this.body.root;
    this.g.rotation.y = def.face ?? Math.random() * 6.28;
    // sit on the nearest chair if this person works at a desk or meeting table
    this.seat = null;
    if (def.pose === 'desk' && world?.chairs?.length) {
      let best = null, bd = 1.2;
      for (const c of world.chairs) { const d = Math.hypot(c.x - this.x, c.z - this.z); if (d < bd && !c.taken) { bd = d; best = c; } }
      if (best) { best.taken = true; this.seat = best; this.x = best.x; this.z = best.z; this.g.rotation.y = best.rot; }
    }
    this.g.position.set(this.x, 0, this.z);
    this.idleAnim = def.pose === 'desk' && this.seat ? 'desk' : Math.random() < 0.5 ? 'idle' : 'look';
    this.body.set(this.idleAnim);
    this.body.attach(scene);
    this.moving = false;
  }

  get pos() { return new THREE.Vector3(this.x, this.seat && this.state === 'working' ? 1.0 : 1.3, this.z); }
  get cx() { return Math.floor(this.x); }
  get cy() { return Math.floor(this.z); }

  startEvacuating(delay = 0) {
    if (this.state !== 'working') return;
    this.state = 'reacting';
    this.reaction = delay;
    this.standUp();
    this.body.set(this.alertedByPlayer ? 'idle' : 'look');
  }
  standUp() {
    if (!this.seat) return;
    // step out of the chair and push it back from the desk
    const c = this.seat; this.seat = null;
    if (c.obj) { c.obj.position.x -= Math.sin(c.rot) * 0.3; c.obj.position.z -= Math.cos(c.rot) * 0.3; c.obj.rotation.y += 0.5; }
    this.x = Math.floor(this.x) + 0.5; this.z = Math.floor(this.z) + 0.5;
    this.g.position.set(this.x, 0, this.z);
  }

  update(dt, field, sim) {
    const i = idx(this.cx, this.cy);
    this.moving = false;
    if (sim.I[i] > 0.3) this.burnTime += dt;
    this.smokeDose += sim.smoke[i] > 0.7 ? (sim.smoke[i] - 0.7) * dt : 0;
    if ((this.burnTime > 4 || this.smokeDose > 25) && this.state !== 'safe' && this.state !== 'casualty') { this.state = 'casualty'; this.body.lieDown(); }
    if (this.state === 'casualty') return this.body.update(dt, false, 0, false);
    if (this.state === 'safe') return this.body.update(dt, false, 0, false);
    if (this.state === 'working') {
      // people notice fire or thick smoke close to them even without an alarm
      if (sim.maxHeatNear(this.cx, this.cy, 3) > 0.2 || sim.smoke[i] > 0.55) this.startEvacuating(1 + Math.random() * 2);
      return this.body.update(dt, false, 0, false);
    }
    if (this.state === 'reacting') { this.reaction -= dt; if (this.reaction <= 0) { this.state = 'evacuating'; this.body.set('idle'); } return this.body.update(dt, false, 0, false); }
    if (ch(this.cx, this.cy) === 'P') {
      this.state = 'safe'; this.body.set(Math.random() < 0.5 ? 'look' : 'idle');
      return this.body.update(dt, false, 0, false);
    }
    const nxt = downhill(field, this.cx, this.cy);
    if (!nxt || field[i] === Infinity) {
      if (this.state !== 'trapped') this.body.set('cough');
      this.state = 'trapped';
      return this.body.update(dt, false, 0, true);
    }
    if (this.state === 'trapped') { this.state = 'evacuating'; this.body.set('idle'); }
    const tx = nxt[0] + 0.5, tz = nxt[1] + 0.5;
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz) || 1;
    const smoky = sim.smoke[i] > 0.5;
    const sp = this.speed * (smoky ? 0.65 : 1);
    this.x += (dx / d) * sp * dt; this.z += (dz / d) * sp * dt;
    this.g.position.x = this.x; this.g.position.z = this.z;
    let dr = Math.atan2(dx, dz) - this.g.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    this.g.rotation.y += dr * Math.min(1, dt * 8);
    this.moving = true;
    this.body.update(dt, true, sp, smoky);
  }
}

// The fire warden waiting at the assembly point (scenery for the roll call).
export function makeWarden(scene, x, z, faceRot) {
  const p = Models.ready ? person(PEOPLE.warden, 'm') : null;
  if (!p) return null;
  const b = new RealBody(p, { sex: 'm' });
  b.root.position.set(x, 0, z); b.root.rotation.y = faceRot;
  b.set('look'); b.attach(scene);
  return b;
}
