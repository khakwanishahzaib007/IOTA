// Realistic 3D assets: scanned furniture (Amazon Berkeley Objects, CC BY 4.0) and rigged people
// with motion-capture animation (Microsoft Rocketbox, MIT). See assets/CREDITS.md.
// Everything is optional: if a file fails to load, the simulator falls back to simple shapes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import ASSET_MAP from './asset-map.js';

const BASE = new URL('../assets/', import.meta.url).href;

export const FURNITURE = ['office_chair', 'exec_chair', 'visitor_chair', 'dining_chair', 'sofa', 'bookcase', 'pedestal', 'coffee_table', 'bin', 'file_cabinet'];
export const PEOPLE = {
  f: ['business-female-01', 'business-female-02', 'business-female-03', 'business-female-04', 'female-adult-05', 'female-adult-09'],
  m: ['business-male-01', 'business-male-02', 'business-male-03', 'business-male-04', 'business-male-05', 'business-male-06', 'business-male-07'],
  security: 'security-male-01', warden: 'construction-male-08',
};
const CLIPS = ['idle-neutral-02', 'idle-look-around-01', 'idle-cough-01', 'sit-table-idle-neutral-01', 'sit-chair-idle-neutral-01', 'wave-01'];
export const CLIP = { idle: 'idle-neutral-02', look: 'idle-look-around-01', cough: 'idle-cough-01', desk: 'sit-table-idle-neutral-01', chair: 'sit-chair-idle-neutral-01', wave: 'wave-01' };

export const Models = { ready: false, furniture: {}, people: {}, clips: { f: {}, m: {} }, failed: [] };

export async function loadModels(onProgress) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const jobs = [];
  for (const f of FURNITURE) jobs.push(['furniture/' + f + '.glb', (g) => (Models.furniture[f] = prepFurniture(g.scene))]);
  for (const id of [...PEOPLE.f, ...PEOPLE.m, PEOPLE.security, PEOPLE.warden]) jobs.push(['people/' + id + '.glb', (g) => (Models.people[id] = prepPerson(g.scene))]);
  for (const s of 'fm') for (const c of CLIPS) jobs.push([`motions/${s}-${c}.glb`, (g) => { const clip = g.animations[0]; if (clip) { clip.name = c; Models.clips[s][c] = clip; } }]);
  let done = 0;
  await Promise.all(jobs.map(([p, use]) => loader.loadAsync(ASSET_MAP[p] || BASE + p)
    .then((g) => use(g))
    .catch((e) => { Models.failed.push(p); console.warn('Model failed to load:', p, e?.message || e); })
    .finally(() => onProgress?.(++done / jobs.length))));
  Models.ready = Object.keys(Models.furniture).length > 0 || Object.keys(Models.people).length > 0;
  return Models;
}

// Furniture: stand on y = 0, centred on x/z, front facing +z.
function prepFurniture(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  const wrap = new THREE.Group();
  root.position.set(-c.x, -box.min.y, -c.z);
  wrap.add(root);
  wrap.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.shared = true; } });
  wrap.userData.size = box.getSize(new THREE.Vector3());
  return wrap;
}
export function furniture(name) {
  const m = Models.furniture[name];
  return m ? m.clone() : null;
}

function prepPerson(root) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.userData.shared = true;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) { if (m.alphaTest > 0) m.alphaTest = 0.4; m.envMapIntensity = 0.6; }
    }
  });
  return root;
}

// A posable copy of a person. Returns { root, mixer, bones, play(name, fade) }.
export function person(id, sex) {
  const src = Models.people[id];
  if (!src) return null;
  const model = cloneSkinned(src);
  const root = new THREE.Group();
  root.add(model);
  const bones = {};
  model.traverse((o) => { if (o.isBone || o.type === 'Object3D' || o.isObject3D) if (o.name && o.name.startsWith('Bip01')) bones[o.name.replace(/[\s_]+/g, ' ')] = o; });
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  let current = null;
  const play = (name, fade = 0.4) => {
    const clip = Models.clips[sex][CLIP[name] || name];
    if (!clip) return;
    let a = actions[name];
    if (!a) { a = actions[name] = mixer.clipAction(clip); }
    if (current === a) return;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    a.time = Math.random() * clip.duration;
    if (current) current.fadeOut(fade);
    current = a;
  };
  return { root, model, mixer, bones, play, get current() { return current; } };
}
