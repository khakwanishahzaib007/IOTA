// First-person trainee: movement with collisions, crouching, look controls, health.
import * as THREE from 'three';
import { W, H, idx, cellDef } from './building.js';

export class Player {
  constructor(camera, world) {
    this.cam = camera; this.world = world;
    this.pos = new THREE.Vector3(); this.yaw = 0; this.pitch = 0;
    this.r = 0.28; this.crouch = false; this.eye = 1.65;
    this.keys = new Set();
    this.health = 100; this.sens = 1;
    this.bob = 0; this.moving = false;
  }
  place(x, y, yaw = 0) { this.pos.set(x + 0.5, 0, y + 0.5); this.yaw = yaw; this.pitch = 0; this.health = 100; this.crouch = false; this.eye = 1.65; }
  get cx() { return Math.floor(this.pos.x); }
  get cy() { return Math.floor(this.pos.z); }
  get headY() { return this.eye; }

  solidAt(x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    const d = cellDef(x, y);
    if (d.solid) return true;
    if (d.door && this.world.isClosed(idx(x, y))) return true;
    return false;
  }
  collides(px, pz) {
    const r = this.r;
    for (let y = Math.floor(pz - r); y <= Math.floor(pz + r); y++) for (let x = Math.floor(px - r); x <= Math.floor(px + r); x++) {
      if (!this.solidAt(x, y)) continue;
      const nx = Math.max(x, Math.min(px, x + 1)), nz = Math.max(y, Math.min(pz, y + 1));
      if ((px - nx) ** 2 + (pz - nz) ** 2 < r * r) return true;
    }
    return false;
  }
  look(dx, dy) {
    this.yaw -= dx * 0.0022 * this.sens;
    this.pitch = Math.max(-1.45, Math.min(1.35, this.pitch - dy * 0.0022 * this.sens));
  }
  update(dt) {
    const k = this.keys;
    if (k.has('ArrowLeft')) this.yaw += 1.8 * dt;
    if (k.has('ArrowRight')) this.yaw -= 1.8 * dt;
    if (k.has('PageUp')) this.pitch = Math.min(1.35, this.pitch + 1.2 * dt);
    if (k.has('PageDown')) this.pitch = Math.max(-1.45, this.pitch - 1.2 * dt);
    let f = 0, s = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyA')) s -= 1;
    if (k.has('KeyD')) s += 1;
    const targetEye = this.crouch ? 0.95 : 1.65;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 10);
    this.running = k.has('ShiftLeft') || k.has('ShiftRight');
    const speed = this.crouch ? 1.15 : this.running ? 3.6 : 2.1;
    this.moving = !!(f || s);
    if (this.moving) {
      const l = Math.hypot(f, s); f /= l; s /= l;
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      const vx = (-sin * f + cos * s) * speed * dt, vz = (-cos * f - sin * s) * speed * dt;
      if (!this.collides(this.pos.x + vx, this.pos.z)) this.pos.x += vx;
      if (!this.collides(this.pos.x, this.pos.z + vz)) this.pos.z += vz;
      this.bob += dt * speed * 3.2;
    }
    const by = this.moving ? Math.sin(this.bob * 2) * 0.025 : 0;
    this.cam.position.set(this.pos.x, this.eye + by, this.pos.z);
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
  forward() { return new THREE.Vector3(0, 0, -1).applyEuler(this.cam.rotation); }
}
