// Moving parts. A group is a set of parts that move together (a door with its handle and screws, a
// shelf, a drawer), chosen on the model with clicks or a rectangle. Each group can move like a door on
// its hinge, a flap, a drawer, or freely with a 3D handle, by an amount from 0 (at rest) to 1 (fully
// moved). The amount set in the Model tab is used by everything: the view, the packshot, the photo,
// the masks. In the video each keyframe can have its own amount, and the parts move with the camera.
// Groups and moves are kept per file name, in this browser.
// Everything is computed in the model's own axes, so it holds whatever the orientation of the product.
import { THREE, renderer, scene, cam, ctr, floor, invalidate, afterDraw, lock } from './viewer.js';
import { model, units, unitOf, meshList, tint, applyMaterials, refreshChecks, applyExplode } from './model.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';

const V = THREE.Vector3, AX = ['x', 'y', 'z'];
// Directions a drawer can slide, in the model's axes.
const DIRS = [['x', 1], ['x', -1], ['y', 1], ['y', -1], ['z', 1], ['z', -1]];
export const KINDS = ['none', 'hinge', 'flap', 'slide', 'free'];

// g: { name, meshes, roots, kind, ax: { u, n, w }, side, out, angle, dist, dir, free: { p, ax, ang, off },
//      amount, keys: [amount per keyframe or null], hidden, cur (amount shown now), m (cached motion) }
export const groups = [];
const rest = new Map(); // mesh -> [position, quaternion] at rest (after the exploded view)
let fileKey = null;
const GKEY = 'viewer3d.groups.';
export const changed = []; // callbacks when the groups change (interface)
const notify = () => changed.forEach(f => f());

// ---------- boxes in the model's axes
const _m4 = new THREE.Matrix4(), _mi = new THREE.Matrix4(), _b = new THREE.Box3();
function localBox(meshes, out = new THREE.Box3()) {
  out.makeEmpty(); if (!model) return out;
  _mi.copy(model.matrixWorld).invert();
  for (const m of meshes) {
    if (!m.geometry?.boundingBox) continue;
    _m4.multiplyMatrices(_mi, m.matrixWorld); out.union(_b.copy(m.geometry.boundingBox).applyMatrix4(_m4));
  }
  return out;
}
const diagOf = b => b.isEmpty() ? 0 : b.getSize(new V()).length();
const unitVec = k => { const v = new V(); v[k] = 1; return v; };
// The scene's up and front, in the model's axes, rounded to the nearest axis.
function frameAxes() {
  const q = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const up = new V(0, 1, 0).applyQuaternion(q), fr = new V(0, 0, 1).applyQuaternion(q);
  const big = (v, not) => AX.filter(k => k !== not).reduce((b, c) => Math.abs(v[c]) > Math.abs(v[b]) ? c : b);
  const u = big(up), f = big(fr, u);
  return { u, us: Math.sign(up[u]) || 1, f, fs: Math.sign(fr[f]) || 1 };
}

// ---------- free move: one pose per keyframe (video)
// In the video the 3D handle sets the pose of the keyframe being worked on (g.fp[i]); it never changes the
// other keyframes. A pose is { ang, ax, off }: the rotation about the pivot and the shift, like g.free.
// Between two keyframes the pose goes smoothly from one to the other. A keyframe with no pose of its own
// shows the move of the Model tab at its amount.
const frameSrc = { get: () => null }; // set by main.js: { i, n } while a keyframe of the video is selected
export const setFrameSource = f => { frameSrc.get = f; };
const poseOf = (f, a) => ({ ang: f.ang * a, ax: f.ax, off: f.off.map(v => v * a) });
const clonePose = p => ({ ang: p.ang, ax: [...p.ax], off: [...p.off] });
const poseQ = p => new THREE.Quaternion().setFromAxisAngle(new V(...p.ax).normalize(), p.ang);
function mixPose(A, B, t) {
  const q = poseQ(A).slerp(poseQ(B), t); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const sn = Math.sqrt(Math.max(0, 1 - q.w * q.w));
  return { ang: sn < 1e-6 ? 0 : 2 * Math.acos(Math.min(1, q.w)), ax: sn < 1e-6 ? [0, 1, 0] : [q.x / sn, q.y / sn, q.z / sn], off: A.off.map((v, i) => v + (B.off[i] - v) * t) };
}
const hasPoses = g => g.kind === 'free' && !!g.free && !!g.fp && g.fp.some(Boolean);
const padPoses = g => { while (g.fp.length < g.keys.length) g.fp.push(null); };
// What the group shows at position s among the keyframes: an amount, or a pose when some keyframe has one.
function valueOrPose(g, s, n) {
  if (!hasPoses(g)) return valueAt(g, s, n);
  const v = g.keys, at = i => g.fp[i] || poseOf(g.free, v[i] ?? 0);
  let pi = 0, pa = at(0);
  if (s <= 0) return pa;
  for (let i = 1; i <= n; i++) {
    if (v[i] == null && !g.fp[i]) continue;
    const p = at(i); if (s <= i) return mixPose(pa, p, (s - pi) / (i - pi));
    pi = i; pa = p;
  }
  return pa;
}

// ---------- applying the amounts
const _P = new THREE.Matrix4(), _Pi = new THREE.Matrix4(), _L = new THREE.Matrix4(), _s = new V();
function roots(meshes) {
  const set = new Set(meshes);
  return meshes.filter(m => { for (let p = m.parent; p && p !== model; p = p.parent) if (set.has(p)) return false; return true; });
}
// Matrix of a group's move at amount a, in the model's axes.
function motionMatrix(g, a) {
  const m = g.m; if (!m) return null;
  const M = new THREE.Matrix4().makeTranslation(m.offset.x * a, m.offset.y * a, m.offset.z * a);
  if (m.angle) {
    M.multiply(new THREE.Matrix4().makeTranslation(m.pivot.x, m.pivot.y, m.pivot.z));
    M.multiply(new THREE.Matrix4().makeRotationAxis(m.axis, m.angle * a));
    M.multiply(new THREE.Matrix4().makeTranslation(-m.pivot.x, -m.pivot.y, -m.pivot.z));
  }
  return M;
}
function toRest(g) { g.meshes.forEach(m => { const r = rest.get(m); if (r) { m.position.copy(r[0]); m.quaternion.copy(r[1]); } }); g.roots.forEach(m => m.updateMatrixWorld(true)); }
// Sets every group at the amount given by fn(g). quiet: no redraw (used while measuring).
function setAmounts(fn, quiet) {
  if (!model || !groups.length) return;
  if (groups.some(g => g.kind !== 'none' && !g.m)) { groups.forEach(toRest); groups.forEach(g => { if (g.kind !== 'none' && !g.m) g.m = computeMotion(g); }); }
  model.updateWorldMatrix(true, false);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  for (const g of groups) {
    const raw = fn(g) ?? 0, pose = raw && typeof raw === 'object' && g.kind === 'free' && g.free ? raw : null;
    const a = pose ? 1 : Math.max(0, Math.min(1, typeof raw === 'number' ? raw : 0)); g.cur = pose || a;
    toRest(g);
    const M = g.kind !== 'none' && (pose || a > 0)
      ? motionMatrix(pose ? { m: { offset: new V(...pose.off), pivot: new V(...g.free.p), axis: new V(...pose.ax).normalize(), angle: pose.ang } } : g, a) : null;
    if (!M) continue;
    for (const m of g.roots) {
      m.parent.updateWorldMatrix(true, false);
      _P.multiplyMatrices(inv, m.parent.matrixWorld); _Pi.copy(_P).invert();
      _L.compose(m.position, m.quaternion, m.scale).premultiply(_P).premultiply(M).premultiply(_Pi);
      _L.decompose(m.position, m.quaternion, _s);
      m.updateMatrixWorld(true);
    }
  }
  if (!quiet) invalidate();
}
// Called by model.js after the exploded view: the parts are at rest, remember them, then move the groups.
export function applyPoses() {
  rest.clear();
  groups.forEach(g => g.meshes.forEach(m => rest.set(m, [m.position.clone(), m.quaternion.clone()])));
  setAmounts(g => g.amount);
  placeProxy();
}
// Runs fn with every group at rest, then puts them back as they were (to measure the product).
export function atRest(fn) {
  if (!model || !groups.length) return fn();
  const was = new Map(groups.map(g => [g, g.cur ?? g.amount]));
  setAmounts(() => 0, true);
  try { return fn(); } finally { setAmounts(g => was.get(g), true); }
}
// Amounts of the Model tab (used by the packshot, the photo and everywhere outside the video).
export function partsStatic() { setAmounts(g => g.amount); placeProxy(); }
// What is shown now, to put it back later (keyframe pictures).
export function keepParts() { const was = new Map(groups.map(g => [g, g.cur ?? g.amount])); return () => setAmounts(g => was.get(g)); }

// ---------- the video: an amount per keyframe
// Every keyframe keeps its own amount for each group, so changing one keyframe never moves the others.
// freezeKeys writes down the amount a keyframe has now (a camera move starts with every part at rest, a keyframe without
// a value of its own was in between the keyframes around it), once, when the video is
// opened or a keyframe is made; after that valueAt only reads the numbers.
// s: position among the keyframes (0 = the first, n = the last), between two keyframes the amount goes
// smoothly from one to the other.
export function valueAt(g, s, n) {
  const v = g.keys; let pi = 0, pa = v[0] ?? 0; // a camera move nobody has set starts with every part at rest
  if (s <= 0) return pa;
  for (let i = 1; i <= n; i++) {
    const a = v[i]; if (a == null) continue;
    if (s <= i) return pa + (a - pa) * (s - pi) / (i - pi);
    pi = i; pa = a;
  }
  return pa;
}
// The camera move being edited changes: every group then works on that move's own amounts.
// opt.fresh: start empty; opt.copy: start as a copy of another move's amounts.
export function useMove(key, opt = {}) {
  activeMove = key;
  groups.forEach(g => {
    if (opt.fresh) { g.mk[key] = []; g.fpm[key] = []; }
    else if (opt.copy != null && opt.copy !== key) { g.mk[key] = [...(g.mk[opt.copy] || [])]; g.fpm[key] = (g.fpm[opt.copy] || []).map(p => p && clonePose(p)); }
    else { g.mk[key] ??= []; g.fpm[key] ??= []; }
    g.keys = g.mk[key]; g.fp = g.fpm[key];
  });
  save();
}
export function dropMove(key) { groups.forEach(g => { if (g.mk[key] && g.keys !== g.mk[key]) { delete g.mk[key]; delete g.fpm[key]; } }); save(); }
export function zeroKeys(g, count) { g.keys.length = 0; g.fp.length = 0; for (let i = 0; i < count; i++) g.keys.push(0); }
// Every group at rest in every frame of the current move (the other moves are not touched).
export function zeroAllKeys(count) { groups.forEach(g => zeroKeys(g, count)); save(); }
// A group back as it was: free pose undone, at rest in the Model tab and in every camera move.
export function restGroup(g) {
  if (!g) return;
  if (g.kind === 'free' && g.free) { g.free.ang = 0; g.free.ax = [0, 1, 0]; g.free.off = [0, 0, 0]; }
  g.amount = 0; Object.values(g.mk).forEach(a => a.fill(0)); Object.values(g.fpm).forEach(a => a.fill(null));
  rebuild();
}
export const moving = () => groups.filter(g => g.kind !== 'none');
export function partsAt(s, n) { if (moving().length) setAmounts(g => valueOrPose(g, s, n)); }
// n: index of the last keyframe. Keyframes without an amount of their own get the one they show now.
export function freezeKeys(n) {
  let any = false;
  groups.forEach(g => {
    if (n < 0 || (g.keys.length > n && g.keys.slice(0, n + 1).every(k => k != null))) return;
    const vals = Array.from({ length: n + 1 }, (_, i) => valueAt(g, i, n));
    const poses = hasPoses(g) ? Array.from({ length: n + 1 }, (_, i) => valueOrPose(g, i, n)) : null; // a keyframe in between keeps the pose it shows now
    vals.forEach((a, i) => { if (poses && g.keys[i] == null && !g.fp[i] && typeof poses[i] === 'object') g.fp[i] = poses[i]; g.keys[i] = a; }); any = true;
  });
  if (any) save();
  return any;
}
export function setKey(g, i, a, n) { if (n != null) freezeKeys(n); while (g.keys.length <= i) g.keys.push(a); g.keys[i] = a; if (g.fp[i]) g.fp[i] = null; save(); } // an amount set by hand replaces the pose of that keyframe
// Keyframes added, removed or moved in the video: the amounts follow their keyframe. n: last keyframe after the change.
// A new keyframe starts with the amounts of the keyframe before it.
export function keysInsert(i, n) { freezeKeys(n - 1); groups.forEach(g => { padPoses(g); const pp = g.fp[Math.max(0, i - 1)]; g.keys.splice(i, 0, g.keys[Math.max(0, i - 1)] ?? g.amount); g.fp.splice(i, 0, pp ? clonePose(pp) : null); }); save(); }
export function keysRemove(i, n) { freezeKeys(n + 1); groups.forEach(g => { padPoses(g); g.keys.splice(i, 1); g.fp.splice(i, 1); }); save(); }
export function keysMove(from, to, n) {
  freezeKeys(n);
  groups.forEach(g => { padPoses(g); const [k] = g.keys.splice(from, 1); g.keys.splice(to, 0, k); const [p] = g.fp.splice(from, 1); g.fp.splice(to, 0, p); });
  save();
}
// What the keyframe pictures depend on.
export const partsSig = () => JSON.stringify(groups.map(g => [g.kind, g.amount, g.keys, g.fp, g.angle, g.dist, g.dir, g.side, g.out, g.free, g.hidden, g.meshes.length]));

// ---------- how each kind moves
const mainOf = g => {
  let best = null, bd = -1;
  new Set(g.meshes.map(unitOf)).forEach(u => { const d = diagOf(localBox(u)); if (d > bd) { bd = d; best = u; } });
  return best || g.meshes;
};
const bodyOf = g => { const set = new Set(g.meshes); return meshList.filter(m => m.visible && !set.has(m)); };
// First guess of the hinge side, the opening direction or the drawer's direction (model at rest).
function autoParams(g, kind) {
  const A = frameAxes(), hz = AX.filter(k => k !== A.u);
  const main = mainOf(g), Bm = localBox(main), Bg = localBox(g.meshes);
  let Bb = localBox(bodyOf(g)); if (Bb.isEmpty()) Bb = Bg.clone();
  const sm = Bm.getSize(new V()), cm = Bm.getCenter(new V()), cb = Bb.getCenter(new V()), diag = diagOf(Bm);
  const n = sm[hz[0]] <= sm[hz[1]] ? hz[0] : hz[1], w = hz.find(k => k !== n); // a door is thin along n
  const d = cm[n] - cb[n];
  const out = Math.abs(d) > diag * 1e-3 ? Math.sign(d) : n === A.f ? A.fs : 1;
  g.ax = { u: A.u, n, w };
  if (kind === 'hinge') {
    // the hinge side: where the hinges are (small parts holding the door and the body), else the
    // side away from the handle, else the outer edge of the body
    let side = 0;
    const gset = new Set(g.meshes), tol = diagOf(Bb) * .003, gb = Bg.clone().expandByScalar(tol);
    const hints = [];
    units.forEach(u => {
      if (u.some(m => gset.has(m)) || !u.some(m => m.visible)) return;
      const b = localBox(u); if (diagOf(b) > diag * .35 || !gb.intersectsBox(b)) return;
      hints.push(b.getCenter(new V())[w]);
    });
    if (hints.length) side = Math.sign(hints.reduce((a, b) => a + b, 0) / hints.length - cm[w]);
    if (!side) {
      const handle = [...new Set(g.meshes.map(unitOf))].filter(u => u !== main).map(u => localBox(u)).filter(b => diagOf(b) < diag * .5);
      if (handle.length) { const c = handle.reduce((a, b) => a + b.getCenter(new V())[w], 0) / handle.length; if (Math.abs(c - cm[w]) > sm[w] * .1) side = -Math.sign(c - cm[w]); }
    }
    if (!side) side = Bb.max[w] - Bm.max[w] < Bm.min[w] - Bb.min[w] ? 1 : -1;
    Object.assign(g, { side, out });
  } else if (kind === 'flap') {
    Object.assign(g, { side: -A.us, out }); // hinge at the bottom: falls open towards the front
  } else if (kind === 'slide') {
    // the side where the drawer is flush with the body (its front), the scene's front first
    let best = -1, gap = Infinity;
    DIRS.forEach(([k, s], i) => {
      if (k === A.u) return;
      const gp = s > 0 ? Bb.max[k] - Bg.max[k] : Bg.min[k] - Bb.min[k], pref = k === A.f && s === A.fs ? -diag * .02 : 0;
      if (gp + pref < gap) { gap = gp + pref; best = i; }
    });
    g.dir = best < 0 ? 4 : best;
  }
}
// Pivot, axis, angle (radians) and offset of the move at 100%, in the model's axes (model at rest).
function computeMotion(g) {
  const zero = { pivot: new V(), axis: new V(0, 1, 0), angle: 0, offset: new V() };
  if (g.kind === 'free') {
    const f = g.free; return { pivot: new V(...f.p), axis: new V(...f.ax).normalize(), angle: f.ang, offset: new V(...f.off) };
  }
  const Bm = localBox(mainOf(g)), Bg = localBox(g.meshes); if (Bm.isEmpty()) return zero;
  if (g.kind === 'slide') {
    const [k, s] = DIRS[g.dir] || DIRS[4], off = new V(); off[k] = s * g.dist * Bg.getSize(new V())[k];
    return { ...zero, offset: off };
  }
  const { u, n, w } = g.ax, c = Bm.getCenter(new V()), p = c.clone();
  const hinge = g.kind === 'hinge', along = hinge ? w : u; // the edge the door turns on
  p[along] = g.side > 0 ? Bm.max[along] : Bm.min[along];
  p[n] = g.out > 0 ? Bm.max[n] : Bm.min[n];
  const axis = unitVec(hinge ? u : w), r = c.clone().sub(p), sgn = Math.sign(new V().crossVectors(axis, r)[n] * g.out) || 1;
  return { pivot: p, axis, angle: sgn * g.angle * Math.PI / 180, offset: new V() };
}

// ---------- groups
const NEW = { kind: 'none', side: 1, out: 1, angle: 100, dist: .75, dir: 4, amount: 0, hidden: false };
// keys: the amounts of the current camera move; mk keeps them for every camera move, by the move's key (see useMove).
let activeMove = 'ORB-S';
function makeGroup(name, meshes) {
  const g = { ...NEW, name, meshes, roots: roots(meshes), keys: [], mk: {}, fp: [], fpm: {}, free: null, ax: null, cur: 0, m: null };
  g.mk[activeMove] = g.keys; g.fpm[activeMove] = g.fp; return g;
}
// Meshes taken by a group leave the group they were in (one mesh, one group); empty groups go away.
function claim(meshes, keep) {
  const set = new Set(meshes);
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]; if (g === keep) continue;
    if (g.meshes.some(m => set.has(m))) { g.meshes = g.meshes.filter(m => !set.has(m)); g.roots = roots(g.meshes); g.m = null; if (!g.meshes.length) groups.splice(i, 1); }
  }
}
// Recomputes after a change of meshes or move: back through the exploded view, which moves the groups again.
function rebuild() { groups.forEach(g => { g.m = null; }); applyExplode(); save(); notify(); }
export function setKind(g, kind) {
  if (kind === 'flap' && g.kind !== 'flap') g.angle = 90; // a flap falls open flat, a door opens a bit past square
  if (kind === 'hinge' && g.kind !== 'hinge') g.angle = 100;
  g.kind = 'none'; g.m = null; // measured at rest, before it moves the new way
  if (kind === 'free') g.free ??= atRest(() => ({ p: localBox(g.meshes).getCenter(new V()).toArray(), ax: [0, 1, 0], ang: 0, off: [0, 0, 0] }));
  else if (kind !== 'none') atRest(() => autoParams(g, kind));
  g.kind = kind;
  if (kind !== 'none' && g.amount === 0) g.amount = 1;
  rebuild();
}
export function setParam(g, key, v) { g[key] = v; g.m = null; rebuild(); }
export function flip(g, key) {
  if (key === 'dir') g.dir = (g.dir + 1) % DIRS.length;
  else g[key] = -g[key];
  g.m = null; rebuild();
}
export function setAmount(g, a) { g.amount = a; partsStatic(); save(); }
export function restAll() { groups.forEach(g => { g.amount = 0; }); partsStatic(); save(); notify(); }
export function removeGroup(g) { const i = groups.indexOf(g); if (i < 0) return; if (g.hidden) g.meshes.forEach(m => { m.visible = true; }); groups.splice(i, 1); if (gizmoFor === g) showGizmo(null); rebuild(); refreshChecks(); }
export function setHidden(g, h) { g.hidden = h; g.meshes.forEach(m => { m.visible = !h; }); refreshChecks(); save(); notify(); }
// A part joins a group that already exists (it leaves the group it was in).
export function addToGroup(g, mesh) {
  const add = unitOf(mesh), meshes = [...new Set([...g.meshes, ...add])];
  claim(meshes, g); g.meshes = meshes; g.roots = roots(meshes); g.m = null;
  if (g.hidden) add.forEach(m => { m.visible = false; });
  rebuild(); refreshChecks();
}
// A part leaves its group (the group goes away when it was the last one).
export function removeFromGroup(g, mesh) {
  const out = new Set(unitOf(mesh)); g.meshes = g.meshes.filter(m => !out.has(m)); out.forEach(m => { if (g.hidden) m.visible = true; });
  g.roots = roots(g.meshes); g.m = null; if (!g.meshes.length) groups.splice(groups.indexOf(g), 1);
  rebuild(); refreshChecks();
}
export function addMeshesToGroup(g, ms) {
  const meshes = [...new Set([...g.meshes, ...ms])]; claim(meshes, g); g.meshes = meshes; g.roots = roots(meshes); g.m = null;
  if (g.hidden) ms.forEach(m => { m.visible = false; });
  rebuild(); refreshChecks();
}
// Parts that belong to no group but sit inside the space of this one and are not bigger than it: probably forgotten.
export function forgottenFor(g) {
  if (!model || !g || !g.meshes.length) return [];
  return atRest(() => {
    const B = localBox(g.meshes), d = diagOf(B), big = B.clone().expandByScalar(d * .04), out = [];
    units.forEach(u => {
      if (u.some(m => groupOf(m))) return;
      const b = localBox(u); if (b.isEmpty() || diagOf(b) > d * .5) return; // small parts that touch or sit in the group's space
      if (big.intersectsBox(b)) out.push(u);
    });
    return out;
  });
}
// Marks (purple) or unmarks the parts given; only one mark at a time.
let marked = [];
export function markParts(list) {
  marked.forEach(m => { if (tint.get(m) === 'maybe') tint.delete(m); });
  marked = list.flat(); marked.forEach(m => { if (!tint.has(m)) tint.set(m, 'maybe'); });
  applyMaterials(); invalidate();
}
export const groupOf = m => groups.find(g => g.meshes.includes(m)) || null;

// ---------- choosing the parts of a group
// sel.units: parts in the group being made; sel.maybe: parts touching it that also hold on to a big
// part left out (a hinge, a screw into the side panel): purple, added only when asked.
export const sel = { on: false, tool: 'click', visibleOnly: true, attach: true, units: new Set(), maybe: new Set(), editing: null };
const showTint = () => { tint.clear(); sel.maybe.forEach(u => u.forEach(m => tint.set(m, 'maybe'))); sel.units.forEach(u => u.forEach(m => tint.set(m, 'sel'))); applyMaterials(); notify(); };
const visibleUnit = u => u.some(m => m.visible && (m.userData.op ?? 1) >= .5);
export function startSelect(g = null) {
  sel.on = true; sel.editing = g; sel.units = new Set(g ? g.meshes.map(unitOf) : []); sel.maybe = new Set();
  showTint();
}
export function endSelect() { sel.on = false; sel.editing = null; sel.units.clear(); sel.maybe.clear(); tint.clear(); applyMaterials(); notify(); }
// Small parts holding on to the chosen ones (screws, a handle on its screws), chain after chain.
// A part is taken when it is much smaller than the chosen part it touches and touches no big part
// left out of the group; when it also touches one (a hinge, a screw into the frame) it is unsure.
function attach(seeds) {
  atRest(() => {
    const info = new Map(units.map(u => { const b = localBox(u); return [u, { b, d: diagOf(b) }]; }));
    let all = new THREE.Box3(); info.forEach(i => all.union(i.b));
    const tol = diagOf(all) * .003, touch = (a, b) => a.b.min.x <= b.b.max.x + tol && a.b.max.x >= b.b.min.x - tol && a.b.min.y <= b.b.max.y + tol && a.b.max.y >= b.b.min.y - tol && a.b.min.z <= b.b.max.z + tol && a.b.max.z >= b.b.min.z - tol;
    let frontier = seeds.map(u => ({ u, ref: info.get(u).d }));
    for (let it = 0; it < 6 && frontier.length; it++) {
      const next = [];
      for (const c of units) {
        if (sel.units.has(c) || !visibleUnit(c)) continue;
        const ci = info.get(c);
        const host = frontier.find(f => ci.d <= f.ref * .35 && touch(ci, info.get(f.u)));
        if (!host) continue;
        const big = units.some(o => o !== c && !sel.units.has(o) && visibleUnit(o) && info.get(o).d > host.ref * .35 && touch(ci, info.get(o)));
        if (big) { sel.maybe.add(c); continue; }
        sel.units.add(c); sel.maybe.delete(c); next.push({ u: c, ref: host.ref });
      }
      frontier = next;
    }
  });
}
// A click on a part: in the group or out of it.
export function toggleMesh(mesh) {
  const u = unitOf(mesh);
  if (sel.units.has(u)) sel.units.delete(u);
  else { sel.units.add(u); sel.maybe.delete(u); if (sel.attach) attach([u]); }
  showTint();
}
// A name clicked in the parts list: all its meshes in or out.
export function toggleMeshes(meshes) {
  const us = [...new Set(meshes.map(unitOf))], on = !us.every(u => sel.units.has(u));
  us.forEach(u => { if (on) { sel.units.add(u); sel.maybe.delete(u); } else sel.units.delete(u); });
  if (on && sel.attach) attach(us);
  showTint();
}
export function addMaybe() { sel.maybe.forEach(u => sel.units.add(u)); sel.maybe.clear(); showTint(); }
// Rectangle on the view (client coordinates): the parts lying fully inside it; with visibleOnly, only
// those that can be seen there (not the back panel behind a door).
export function rectSelect(x0, y0, x1, y1) {
  if (!model) return;
  const r = renderer.domElement.getBoundingClientRect();
  const L = Math.min(x0, x1), R = Math.max(x0, x1), T = Math.min(y0, y1), B = Math.max(y0, y1);
  model.updateWorldMatrix(true, true);
  const inside = units.filter(u => {
    if (!visibleUnit(u) || sel.units.has(u)) return false;
    const b = localBox(u); if (b.isEmpty()) return false;
    for (let i = 0; i < 8; i++) {
      const p = new V(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(model.matrixWorld).project(cam);
      if (p.z > 1 || p.z < -1) return false;
      const x = r.left + (p.x + 1) / 2 * r.width, y = r.top + (1 - p.y) / 2 * r.height;
      if (x < L || x > R || y < T || y > B) return false;
    }
    return true;
  });
  const seen = sel.visibleOnly ? seenIn(L - r.left, T - r.top, R - r.left, B - r.top) : null;
  const got = seen ? inside.filter(u => seen.has(u)) : inside;
  got.forEach(u => { sel.units.add(u); sel.maybe.delete(u); });
  if (got.length && sel.attach) attach(got);
  showTint();
}
// Parts seen inside a rectangle of the canvas (CSS pixels): each part drawn in its own colour, off screen.
function seenIn(x0, y0, x1, y1) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()), el = renderer.domElement;
  const kx = size.x / el.clientWidth, ky = size.y / el.clientHeight;
  const px = Math.max(0, Math.floor(x0 * kx)), py = Math.max(0, Math.floor(size.y - y1 * ky));
  const w = Math.min(size.x - px, Math.ceil((x1 - x0) * kx)), h = Math.min(size.y - py, Math.ceil((y1 - y0) * ky));
  const seen = new Set(); if (w < 1 || h < 1) return seen;
  const rt = new THREE.WebGLRenderTarget(size.x, size.y), was = new Map(), mats = [], off = [];
  const bg = scene.background, wasFloor = floor.visible, ov = scene.overrideMaterial;
  units.forEach((u, i) => {
    const id = i + 1, mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { c: { value: new V((id >> 16 & 255) / 255, (id >> 8 & 255) / 255, (id & 255) / 255) } },
      vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 c;void main(){gl_FragColor=vec4(c,1.);}'
    });
    mats.push(mat);
    u.forEach(m => { was.set(m, m.material); m.material = mat; if (m.visible && (m.userData.op ?? 1) < .5) { m.visible = false; off.push(m); } });
  });
  const buf = new Uint8Array(w * h * 4);
  try {
    scene.background = null; floor.visible = false; scene.overrideMaterial = null;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, px, py, w, h, buf);
  } finally {
    renderer.setRenderTarget(null); scene.background = bg; floor.visible = wasFloor; scene.overrideMaterial = ov;
    was.forEach((m, o) => { o.material = m; }); off.forEach(m => { m.visible = true; });
    mats.forEach(m => m.dispose()); rt.dispose(); invalidate();
  }
  const count = new Map();
  for (let i = 0; i < buf.length; i += 4) if (buf[i + 3] === 255) { const id = buf[i] << 16 | buf[i + 1] << 8 | buf[i + 2]; count.set(id, (count.get(id) || 0) + 1); }
  count.forEach((c, id) => { if (c >= 2 && units[id - 1]) seen.add(units[id - 1]); });
  return seen;
}
// The chosen parts become a group (or the new parts of the group being edited).
export function finishSelect(name) {
  const meshes = [...sel.units].flat(); let g = sel.editing;
  if (!meshes.length) { endSelect(); return null; }
  claim(meshes, g);
  if (g && groups.includes(g)) { g.meshes = meshes; g.roots = roots(meshes); g.m = null; }
  else { g = makeGroup(name, meshes); groups.push(g); }
  if (g.hidden) meshes.forEach(m => { m.visible = false; });
  endSelect(); rebuild(); refreshChecks();
  return g;
}

// ---------- free move: a 3D handle (arrows to move, rings to turn) on the group
let tc = null, gizmoFor = null;
const proxy = new THREE.Object3D(), gizmoScene = new THREE.Scene();
gizmoScene.add(proxy);
function ensureTc() {
  if (tc) return;
  tc = new TransformControls(cam, renderer.domElement); tc.setSize(.85); tc.setSpace('world');
  gizmoScene.add(tc.getHelper());
  tc.addEventListener('change', invalidate);
  tc.addEventListener('dragging-changed', e => { ctr.enabled = !e.value && !lock.on; if (!e.value) { save(); notify(); onGizmoEnd.forEach(f => f(gizmoFor)); } });
  tc.addEventListener('objectChange', fromProxy);
}
// Drawn over the view only: never in the exported images.
// A small ball at the pivot of the chosen free group (drawn over the view only, like the handle).
const pivotDot = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff9a2e, depthTest: false, transparent: true, opacity: .95 }));
pivotDot.renderOrder = 999; pivotDot.visible = false; gizmoScene.add(pivotDot);
let dotFor = null;
export function showPivotDot(g) { dotFor = g && g.kind === 'free' && g.free ? g : null; if (!dotFor) pivotDot.visible = false; invalidate(); }
function placeDot() {
  if (!dotFor || !model) { pivotDot.visible = false; return; }
  const f = dotFor.free, c = dotFor.cur ?? 1, P = typeof c === 'object' ? c : poseOf(f, c);
  model.updateWorldMatrix(true, false);
  pivotDot.position.copy(new V(...f.p).add(new V(...P.off))).applyMatrix4(model.matrixWorld);
  pivotDot.scale.setScalar(Math.max(1e-6, cam.position.distanceTo(pivotDot.position) * .011)); // the same size on screen
  pivotDot.visible = true; pivotDot.updateMatrixWorld(true);
}
afterDraw.unshift(() => {
  placeDot();
  if ((!tc || !tc.object) && !pivotDot.visible) return;
  renderer.autoClear = false; renderer.clearDepth();
  try { renderer.render(gizmoScene, cam); } finally { renderer.autoClear = true; }
});
export const onGizmoEnd = []; // called with the group when its 3D handle was dragged
export const gizmoBusy = () => !!(tc && tc.object && (tc.dragging || tc.axis));
export function showGizmo(g, mode) {
  if (g && g.kind === 'free') {
    ensureTc(); gizmoFor = g;
    if (mode) tc.setMode(mode);
    if (!frameSrc.get() && g.amount !== 1) { g.amount = 1; partsStatic(); notify(); } // in the video the picture stays at its keyframe
    placeProxy(); tc.attach(proxy);
  } else { gizmoFor = null; if (tc) tc.detach(); }
  invalidate();
}
export const gizmoMode = () => tc ? tc.mode : 'translate';
function placeProxy() {
  if (!gizmoFor || !model || !tc) return;
  const f = gizmoFor.free, c = gizmoFor.cur ?? 1, P = typeof c === 'object' ? c : poseOf(f, c);
  model.updateWorldMatrix(true, false);
  proxy.position.copy(new V(...f.p).add(new V(...P.off))).applyMatrix4(model.matrixWorld);
  const mq = model.getWorldQuaternion(new THREE.Quaternion());
  proxy.quaternion.copy(mq).multiply(poseQ(P));
  proxy.updateMatrixWorld(true);
}
function fromProxy() {
  const g = gizmoFor; if (!g || !model) return;
  const f = g.free, mq = model.getWorldQuaternion(new THREE.Quaternion());
  const local = model.worldToLocal(proxy.position.clone());
  const off = local.sub(new V(...f.p)).toArray(); if (!frameSrc.get()) f.off = off;
  const q = mq.invert().multiply(proxy.quaternion).normalize();
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const ang = 2 * Math.acos(Math.min(1, q.w)), sn = Math.sqrt(Math.max(0, 1 - q.w * q.w));
  const fr = frameSrc.get(), pose = { ang: sn < 1e-6 ? 0 : ang, ax: sn < 1e-6 ? [0, 1, 0] : [q.x / sn, q.y / sn, q.z / sn], off };
  if (fr) { // a keyframe of the video: only this keyframe takes the pose
    freezeKeys(fr.n); padPoses(g);
    g.fp[fr.i] = pose; g.keys[fr.i] = f.ang > 1e-6 ? Math.max(0, Math.min(1, pose.ang / f.ang)) : 1; // the number is only what the slider shows
    setAmounts(h => h === g ? pose : h.cur ?? h.amount); return;
  }
  f.ang = pose.ang; f.ax = pose.ax;
  g.amount = 1; g.m = null; setAmounts(h => h === g ? 1 : h.cur ?? h.amount);
}
// Pivot of a free move: the point it turns around. The click is a point of space as seen now; the group keeps
// its pose, only its centre of rotation changes (the move is x -> p + R(x - p) + off, so off follows p).
function setPivot(g, q) {
  const f = g.free, d = new V(...f.p).sub(q);
  const keep = P => { const R = new THREE.Matrix4().makeRotationAxis(new V(...P.ax).normalize(), P.ang); P.off = new V(...P.off).add(d).sub(d.clone().applyMatrix4(R)).toArray(); };
  keep(f); Object.values(g.fpm).forEach(a => a.forEach(p => { if (p) keep(p); })); // every keyframe pose keeps its place
  f.p = q.toArray(); g.amount = 1; g.m = null; rebuild();
}
// hit: a raycast hit on the model. The point snaps to the nearest corner of the clicked triangle when close.
export function setPivotAt(g, hit) {
  if (!g || g.kind !== 'free' || !g.free || !model || !hit) return;
  const pw = hit.point.clone(), pos = hit.object.geometry?.attributes.position;
  if (hit.face && pos) {
    const tol = new THREE.Box3().setFromObject(model).getSize(new V()).length() * .03; let bd = tol, best = null;
    [hit.face.a, hit.face.b, hit.face.c].forEach(i => { const v = new V().fromBufferAttribute(pos, i).applyMatrix4(hit.object.matrixWorld), d = v.distanceTo(pw); if (d < bd) { bd = d; best = v; } });
    if (best) pw.copy(best);
  }
  model.updateWorldMatrix(true, false);
  g.m = computeMotion(g); g.amount = 1;
  const F = motionMatrix(g, 1); // where the group is now: bring the point back to the group at rest
  setPivot(g, model.worldToLocal(pw).applyMatrix4(F.invert()));
  g.free.own = true; save(); // a pivot chosen by hand (not the middle of the group)
}
export function resetPivot(g) {
  if (!g || g.kind !== 'free' || !g.free) return;
  setPivot(g, atRest(() => localBox(g.meshes).getCenter(new V())));
  g.free.own = false; save();
}
export function resetFree(g) { if (!g.free) return; Object.values(g.fpm).forEach(a => a.fill(null)); g.free.ang = 0; g.free.ax = [0, 1, 0]; g.free.off = [0, 0, 0]; g.m = null; rebuild(); }

// ---------- kept per file name, in this browser
// The groups as plain data (kept per file name, and read by the undo).
function groupsData() {
  const idx = new Map(meshList.map((m, i) => [m, i]));
  return groups.map(g => ({
    name: g.name, meshes: g.meshes.map(m => idx.get(m)).filter(i => i != null), kind: g.kind, ax: g.ax, side: g.side, out: g.out,
    angle: g.angle, dist: g.dist, dir: g.dir, free: g.free, amount: g.amount, mk: g.mk, fpm: g.fpm, hidden: g.hidden
  }));
}
function save() {
  if (!fileKey) return;
  const data = groupsData();
  try { if (data.length) localStorage.setItem(GKEY + fileKey, JSON.stringify({ v: 1, groups: data })); else localStorage.removeItem(GKEY + fileKey); } catch (e) {}
}
const num = (v, d) => Number.isFinite(v) ? v : d;
const vec3 = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
// The groups come back from plain data (a new model, or the undo): the same parts, moves and amounts.
// The caller then redraws the parts (applyExplode), which puts every group at its amount.
function buildGroups(list) {
  if (sel.on) { sel.on = false; sel.editing = null; sel.units.clear(); sel.maybe.clear(); }
  showGizmo(null); groups.length = 0; rest.clear();
  (Array.isArray(list) ? list : []).forEach(s => {
    const meshes = (Array.isArray(s.meshes) ? s.meshes : []).map(i => meshList[i]).filter(Boolean);
    if (!meshes.length || typeof s.name !== 'string') return;
    claim(meshes);
    const g = makeGroup(s.name.slice(0, 40), meshes);
    g.kind = KINDS.includes(s.kind) ? s.kind : 'none';
    g.ax = s.ax && AX.includes(s.ax.u) && AX.includes(s.ax.n) && AX.includes(s.ax.w) ? s.ax : null;
    if ((g.kind === 'hinge' || g.kind === 'flap') && !g.ax) g.kind = 'none';
    g.side = num(s.side, 1) < 0 ? -1 : 1; g.out = num(s.out, 1) < 0 ? -1 : 1;
    g.angle = num(s.angle, 100); g.dist = num(s.dist, .75); g.dir = Math.max(0, Math.min(5, num(s.dir, 4) | 0));
    g.free = s.free && vec3(s.free.p) && vec3(s.free.ax) && vec3(s.free.off) && Number.isFinite(s.free.ang) ? s.free : null;
    if (g.kind === 'free' && !g.free) g.kind = 'none';
    g.amount = Math.max(0, Math.min(1, num(s.amount, 0)));
    g.mk = {}; // the amounts of each camera move (older saves had one list for all moves: dropped)
    if (s.mk && typeof s.mk === 'object') Object.entries(s.mk).slice(0, 200).forEach(([k, a]) => { if (Array.isArray(a)) g.mk[k.slice(0, 80)] = a.slice(0, 200).map(v => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null); });
    g.fpm = {}; // the pose of each keyframe of each camera move (free move)
    const okPose = p => p && Number.isFinite(p.ang) && vec3(p.ax) && vec3(p.off);
    if (s.fpm && typeof s.fpm === 'object') Object.entries(s.fpm).slice(0, 200).forEach(([k, a]) => { if (Array.isArray(a)) g.fpm[k.slice(0, 80)] = a.slice(0, 200).map(p => okPose(p) ? { ang: p.ang, ax: [...p.ax], off: [...p.off] } : null); });
    g.keys = g.mk[activeMove] ??= []; g.fp = g.fpm[activeMove] ??= [];
    g.hidden = !!s.hidden; if (g.hidden) meshes.forEach(m => { m.visible = false; });
    groups.push(g);
  });
  if (groups.length) refreshChecks();
  notify();
}
// A new model: its groups, if this file name was opened before (called by model.js before the exploded view).
export function loadGroups(name) {
  fileKey = name;
  let d = null; try { d = name && JSON.parse(localStorage.getItem(GKEY + name)); } catch (e) {}
  buildGroups(d && d.groups);
}
// For the undo: the groups now, and the groups put back (the caller redraws the parts afterwards).
export const getGroupState = () => groupsData();
export function setGroupState(list) { buildGroups(JSON.parse(JSON.stringify(list))); save(); }

