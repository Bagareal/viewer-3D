// The loaded model: materials, parts list, exploded view, orientation and picking.
import { THREE, AXES, view, holder, floor, sphere, place, invalidate, cam, renderer } from './viewer.js';
import { t } from './i18n.js';
import { applyPoses, loadGroups } from './poses.js';

const $ = id => document.getElementById(id);
const greyMat = new THREE.MeshStandardMaterial({ color: 0xbdbdbb, roughness: .6, metalness: 0, side: THREE.DoubleSide });
const hiMat = new THREE.MeshStandardMaterial({ color: 0xe8a030, emissive: 0x5a3000, roughness: .5, side: THREE.DoubleSide });
// While a group of moving parts is being chosen (poses.js): blue = in the group, purple = unsure (a hinge, a screw also holding a big part).
const selMat = new THREE.MeshStandardMaterial({ color: 0x3d8fe8, emissive: 0x0a2a55, roughness: .5, side: THREE.DoubleSide });
const maybeMat = new THREE.MeshStandardMaterial({ color: 0xb35ee6, emissive: 0x3a1060, roughness: .5, side: THREE.DoubleSide });
export const tint = new Map(); // mesh -> 'sel' | 'maybe'

export let model = null;
export let picked = null; // last part clicked on the model (detail aimed by the camera moves)
let rootNode = null, homeQ = null, homeP = null;
const rows = [], meshRow = new Map(), lit = new Set();

// ---------- materials
// A part's opacity (Parts panel) is kept on each of its meshes as userData.op (1 = opaque, read by
// the masks in viewer.js). A see-through mesh gets its own copies of its materials, one per source
// material, so the other parts sharing that material stay opaque.
const fades = new WeakMap();
function faded(m, base) {
  const op = m.userData.op ?? 1;
  if (op >= 1) return base;
  if (Array.isArray(base)) return base.map(b => faded(m, b));
  let own = fades.get(m); if (!own) fades.set(m, own = new Map());
  let c = own.get(base); if (!c) own.set(base, c = base.clone());
  c.transparent = true; c.opacity = base.opacity * op; c.depthWrite = false;
  return c;
}
let picks = new Set(); // the parts chosen now (several with Ctrl or Shift + click): they stay orange on the model
// Style Colors: every part has its own colour (hue steps by the golden angle, so neighbours in the list are far apart; same lightness as the grey, so the shading still shows the shape).
// The number of a part is its place in the model, so the colours are the same every time for the same model.
const partMat = m => m.userData.pm || (m.userData.pm = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(((m.userData.pn || 0) * 137.508 % 360) / 360, .6, .6), roughness: .6, metalness: 0, side: THREE.DoubleSide }));
const matOf = m => faded(m, lit.has(m) || picks.has(m) ? hiMat : tint.get(m) === 'sel' ? selMat : tint.get(m) === 'maybe' ? maybeMat : view.style === 'parts' ? partMat(m) : view.colors && m.userData.orig ? m.userData.orig : greyMat);
export function applyMaterials() { if (model) { let n = 0; model.traverse(o => { if (o.isMesh) { o.userData.pn = n++; o.material = matOf(o); } }); } invalidate(); }
function highlight(meshes, on) { meshes.forEach(m => { on ? lit.add(m) : lit.delete(m); m.material = matOf(m); }); invalidate(); }

function dispose(obj) {
  const mats = new Set();
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    [o.material, o.userData.orig].flat().forEach(m => { if (m && m !== greyMat && m !== hiMat && m !== selMat && m !== maybeMat) mats.add(m); });
    fades.get(o)?.forEach(c => mats.add(c));
  });
  mats.forEach(m => { Object.values(m).forEach(v => { if (v && v.isTexture) v.dispose(); }); m.dispose(); });
}

// ---------- placing the model on the floor
// Size of the product at rest, as stands now (file units: scene units), and a hook called when it changes (real size field).
export const restSize = new THREE.Vector3();
export const restHook = { fn: null };
function normalize() {
  holder.position.set(0, 0, 0); holder.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(holder), c = b.getCenter(new THREE.Vector3());
  holder.position.set(-c.x, -b.min.y, -c.z); holder.updateMatrixWorld(true);
  new THREE.Box3().setFromObject(holder).getBoundingSphere(sphere);
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) throw new Error(t('empty'));
  floor.scale.setScalar(sphere.radius * 1.6);
  new THREE.Box3().setFromObject(holder).getSize(restSize); restHook.fn?.();
}
const saveHome = () => { homeQ = model.quaternion.clone(); homeP = model.position.clone(); };

export function setModel(obj, tree, groups, name) {
  obj.traverse(o => {
    if (!o.isMesh) return;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    o.userData.orig = o.userData.orig === null ? null : o.material;
  });
  const old = model;
  if (old) holder.remove(old);
  holder.add(obj);
  try { normalize(); } catch (e) { holder.remove(obj); dispose(obj); if (old) { holder.add(old); normalize(); } throw e; }
  if (old) dispose(old);
  model = obj; picked = null; lit.clear(); tint.clear(); picks = new Set(); applyMaterials();
  meshList = []; obj.traverse(o => { if (o.isMesh) meshList.push(o); });
  buildParts(tree || treeFromObject(obj, groups)); saveHome();
  orientKey = name || null;
  const q = orientKey && storedOrientation(orientKey);
  if (q) orientTo(q);
  loadGroups(name || null); applyExplode();
  place(view.dir);
}
// Every mesh of the model, in file order (groups of moving parts are saved as indices in this list).
export let meshList = [];
// Parts as the list shows them (all meshes of one part, one per colour), and the part of a mesh.
export let units = [];
const unitMap = new Map();
export const unitOf = m => unitMap.get(m) || [m];

// ---------- parts tree  (node: {name, meshes:[Mesh], children:[node]}; a node's own meshes are one part)
// groups: lists of sibling meshes that form one part (see partGroups in loaders.js).
function treeFromObject(obj, groups = []) {
  const own = new Map(groups.map(g => [g[0].parent, g]));
  const walk = o => {
    const g = own.get(o), n = { name: o.name || '', meshes: g ? [...g] : o.isMesh ? [o] : [], children: [] };
    o.children.forEach(c => { if (g && g.includes(c)) return; const k = walk(c); if (k.meshes.length || k.children.length) n.children.push(k); });
    return n;
  };
  const r = walk(obj);
  while (!r.meshes.length && r.children.length === 1 && !r.children[0].meshes.length) Object.assign(r, r.children[0]);
  return r;
}
const allMeshes = n => n.all ??= [...n.meshes, ...n.children.flatMap(allMeshes)];
const countParts = n => n.nParts ??= (n.meshes.length ? 1 : 0) + n.children.reduce((s, c) => s + countParts(c), 0);

export function refreshChecks() {
  rows.forEach(({ node, cb }) => { const ms = allMeshes(node), v = ms.filter(m => m.visible).length; cb.checked = v > 0; cb.indeterminate = v > 0 && v < ms.length; });
  invalidate();
}
function buildParts(root) {
  rootNode = root; rows.length = 0; meshRow.clear(); expSet.clear(); initExplode();
  const box = $('parts'); box.innerHTML = ''; $('partFilter').value = '';
  const mkNode = (node, depth) => {
    const el = document.createElement('div'), kids = node.children.length > 0;
    el.className = 'node' + (kids ? '' : ' leaf') + (depth > 0 ? ' closed' : '');
    const line = document.createElement('div'); line.className = 'line';
    const tw = document.createElement('span'); tw.className = 'tw';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = true;
    const nm = document.createElement('span'); nm.className = 'nm';
    const name = node.name || node.meshes[0]?.name || '—';
    nm.textContent = name + (kids ? ` (${countParts(node)})` : ''); nm.title = nm.textContent;
    const so = document.createElement('button'); so.className = 'solo'; so.textContent = t('solo');
    const ex = document.createElement('button'); ex.className = 'ex'; ex.textContent = '✦'; ex.title = t('exMark');
    const op = document.createElement('span'); op.className = 'op'; op.hidden = true;
    const gb = document.createElement('button'); gb.className = 'solo gb'; gb.textContent = '⊕'; gb.title = t('grpAddTo');
    gb.onclick = e => { e.stopPropagation(); rowGroupHook.fn?.(allMeshes(node), gb); };
    line.append(tw, cb, nm, op, so, gb, ex); el.append(line);
    if (kids) {
      const k = document.createElement('div'); k.className = 'kids';
      node.children.forEach(c => k.append(mkNode(c, depth + 1))); el.append(k);
      tw.onclick = nm.ondblclick = () => el.classList.toggle('closed');
    }
    cb.onchange = () => { allMeshes(node).forEach(m => m.visible = cb.checked); refreshChecks(); };
    so.onclick = () => { const keep = new Set(allMeshes(node)); allMeshes(rootNode).forEach(m => m.visible = keep.has(m)); refreshChecks(); };
    line.onmouseenter = () => highlight(allMeshes(node), true);
    line.onmouseleave = () => highlight(allMeshes(node), false);
    ex.onclick = () => { const ms = allMeshes(node), on = !ms.every(m => expSet.has(m)); ms.forEach(m => on ? expSet.add(m) : expSet.delete(m)); refreshEx(); applyExplode(); };
    nm.onclick = e => { if (!listHook.fn?.(allMeshes(node))) selectRow(row, e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'add' : null); };
    const row = { node, el, line, cb, ex, so, op, name: name.toLowerCase() }; rows.push(row);
    node.meshes.forEach(m => meshRow.set(m, row));
    return el;
  };
  let top = root.meshes.length ? [root] : root.children;
  if (top.length === 1 && !top[0].meshes.length) top = top[0].children;
  top.forEach(n => box.append(mkNode(n, 0)));
  $('partCount').textContent = countParts(root);
  units = []; unitMap.clear();
  rows.forEach(r => { if (r.node.meshes.length) { const u = [...r.node.meshes]; units.push(u); u.forEach(m => unitMap.set(m, u)); } });
  meshList.forEach(m => { if (!unitMap.has(m)) { const u = [m]; units.push(u); unitMap.set(m, u); } });
  selRows.clear(); anchor = null; drawOpacity();
}

// While a group of moving parts is being chosen, a click on a name adds / removes it instead (poses.js).
export const listHook = { fn: null };
// The ⊕ button of a name in the list: put the part in a group (main.js shows the choice).
export const rowGroupHook = { fn: null };

// ---------- opacity of a part: the part(s) chosen in the list (click a name) or on the model (click, Ctrl + click to add)
// Ctrl (or Cmd) + click adds a part to the choice or takes it out; Shift + click on a name chooses the range from the last one.
const selRows = new Set(); let anchor = null;
const opOf = ms => ms.length ? Math.min(...ms.map(m => m.userData.op ?? 1)) : 1;
const selMeshes = () => [...new Set([...selRows].flatMap(r => allMeshes(r.node)))];
const markPicked = () => {
  rows.forEach(r => r.line.classList.toggle('picked', selRows.has(r)));
  const was = picks; picks = new Set(); selRows.forEach(r => allMeshes(r.node).forEach(m => picks.add(m)));
  new Set([...was, ...picks]).forEach(m => { if (m.isMesh) m.material = matOf(m); }); invalidate();
};
function selectRow(row, how) {
  if (how === 'range' && anchor && anchor !== row) {
    const list = rows.filter(r => r.node.meshes.length && (r.el.offsetParent !== null || r === row || r === anchor)), i = list.indexOf(anchor), j = list.indexOf(row);
    if (i >= 0 && j >= 0) { selRows.clear(); list.slice(Math.min(i, j), Math.max(i, j) + 1).forEach(r => selRows.add(r)); }
  } else if (how === 'add') { if (!selRows.delete(row)) selRows.add(row); anchor = row; }
  else { selRows.clear(); selRows.add(row); anchor = row; }
  markPicked(); drawOpacity();
}
// Nothing chosen any more (a click in the empty): the list loses its mark and the opacity / light controls go idle.
export function deselect() {
  selRows.clear(); anchor = null; markPicked(); drawOpacity();
}
// The parts chosen now (several with Ctrl + click), and whether a mesh is one of them.
export const selectedMeshes = selMeshes;
export const selectedCount = () => selRows.size;
export const isSelected = m => { const r = meshRow.get(m); return !!r && selRows.has(r); };
function drawOpacity() {
  rows.forEach(r => { const v = opOf(allMeshes(r.node)); r.op.hidden = v >= 1; r.op.textContent = Math.round(v * 100) + '%'; });
  const ms = selMeshes(), v = ms.length ? opOf(ms) : 1, one = selRows.size === 1 ? [...selRows][0] : null;
  $('opField').classList.toggle('off', !selRows.size);
  $('op').value = Math.round(v * 100); $('opVal').textContent = Math.round(v * 100) + '%';
  $('opName').textContent = one ? one.node.name || one.node.meshes[0]?.name || '—' : selRows.size ? t('opMany').replace('{n}', selRows.size) : t('opNone');
  $('opReset').hidden = !rows.some(r => !r.op.hidden);
  drawDark();
}
// ---------- interior light of a part (same part as the opacity): userData.dark, 0 = light on, 1 = fully dark inside; read by viewer.js
const darkOfMs = ms => ms.length ? Math.max(...ms.map(m => m.userData.dark ?? 0)) : 0;
function drawDark() {
  const v = selRows.size ? darkOfMs(selMeshes()) : 0;
  $('darkField').classList.toggle('off', !selRows.size);
  $('dark').value = Math.round(v * 100); $('darkVal').textContent = v > 0 ? Math.round(v * 100) + '%' : t('lightOn');
  $('lightOn').classList.toggle('on', v <= 0); $('lightOff').classList.toggle('on', v > 0);
  $('darkReset').hidden = !model || ![...allMeshesOf(model)].some(m => (m.userData.dark ?? 0) > 0);
}
const allMeshesOf = function* (obj) { const l = []; obj.traverse(o => { if (o.isMesh) l.push(o); }); yield* l; };
export function setPartDark(v) {
  if (!selRows.size) return;
  selMeshes().forEach(m => { if (v > 0) m.userData.dark = v; else delete m.userData.dark; });
  invalidate(); drawDark();
}
export function resetDark() {
  if (!model) return;
  model.traverse(o => { if (o.isMesh) delete o.userData.dark; });
  invalidate(); drawDark();
}
export function setPartOpacity(v) {
  if (!selRows.size) return;
  selMeshes().forEach(m => { m.userData.op = v; });
  applyMaterials(); drawOpacity();
}
// The same on any list of meshes (a group, or the part under the right-click menu).
export const opacityOf = opOf;
export function setOpacityOf(ms, v) { ms.forEach(m => { m.userData.op = v; }); applyMaterials(); drawOpacity(); }
export const darkOf = darkOfMs;
export function setDarkOf(ms, v) { ms.forEach(m => { if (v > 0) m.userData.dark = v; else delete m.userData.dark; }); invalidate(); drawDark(); }
export function setVisible(ms, on) { ms.forEach(m => { m.visible = on; }); refreshChecks(); }
export function isolate(ms) { if (!rootNode) return; const keep = new Set(ms); allMeshes(rootNode).forEach(m => { m.visible = keep.has(m); }); refreshChecks(); }
export const partName = m => { const r = meshRow.get(m); return r ? r.node.name || r.node.meshes[0]?.name || '—' : m?.name || '—'; };
export function resetOpacity() {
  if (!model) return;
  model.traverse(o => { if (o.isMesh) delete o.userData.op; });
  applyMaterials(); drawOpacity();
}
export function relabelParts() { rows.forEach(r => { r.so.textContent = t('solo'); r.ex.title = t('exMark'); }); drawOpacity(); }
export function showAll() { if (rootNode) { allMeshes(rootNode).forEach(m => m.visible = true); refreshChecks(); } }
export function expandAll(open) { document.querySelectorAll('#parts .node:not(.leaf)').forEach(n => n.classList.toggle('closed', !open)); }
export function filterParts(q) {
  q = q.trim().toLowerCase();
  const visit = el => {
    let hit = false;
    el.querySelectorAll(':scope>.kids>.node').forEach(k => { if (visit(k)) hit = true; });
    const row = rows.find(r => r.el === el), own = !q || row.name.includes(q);
    el.hidden = !(own || hit);
    if (q && hit) el.classList.remove('closed');
    return own || hit;
  };
  document.querySelectorAll('#parts>.node').forEach(visit);
}

// ---------- exploded view
// Like a technical exploded drawing: the largest part (the body) stays; every other part leaves
// along one of the product's own six directions (up, down, front, back, left, right): the side it
// sticks out of the body the most, so a part below goes down and a handle on top goes up. Parts
// leaving on the same side keep their order, the outer ones going further, so none goes through
// another on its way. Whole parts move: all meshes of a part (one per colour) get the same offset.
// The plan is made once per model, in the product's axes, so it holds whatever the orientation.
const expSet = new Set(); let expMode = 'all', expBase = new Map(), expBaseQ = new Map(), expUnits = [], expPlan = null;
function initExplode() {
  expBase = new Map(); expBaseQ = new Map(); expUnits = []; expPlan = null;
  if (!model) return;
  const seen = new Set();
  const add = ms => {
    const byParent = new Map();
    ms.forEach(m => { if (seen.has(m)) return; seen.add(m); const l = byParent.get(m.parent); l ? l.push(m) : byParent.set(m.parent, [m]); });
    byParent.forEach(l => expUnits.push(l));
  };
  const visit = n => { if (n.meshes.length) add(n.meshes); n.children.forEach(visit); };
  if (rootNode) visit(rootNode);
  model.traverse(o => { if (o.isMesh) { expBase.set(o, o.position.clone()); expBaseQ.set(o, o.quaternion.clone()); if (!seen.has(o)) add([o]); } });
  $('exp').value = 0; $('expVal').textContent = '0%';
}
function refreshEx() { rows.forEach(({ node, ex }) => { const ms = allMeshes(node); ex.classList.toggle('on', ms.length > 0 && ms.every(m => expSet.has(m))); }); }
const _mb = new THREE.Box3(), _m4 = new THREE.Matrix4(), _o = new THREE.Vector3(), _w = new THREE.Vector3();
const AXES3 = ['x', 'y', 'z'];
// Offset of each unit at 100 %, in the product's axes (parts at rest).
function planExplode() {
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const boxes = expUnits.map(ms => {
    const b = new THREE.Box3();
    ms.forEach(m => { _m4.multiplyMatrices(inv, m.matrixWorld); b.union(_mb.copy(m.geometry.boundingBox).applyMatrix4(_m4)); });
    return b;
  });
  const all = new THREE.Box3(); boxes.forEach(b => all.union(b));
  const diag = all.getSize(new THREE.Vector3()).length(), gap = diag * .07, tol = diag * .002;
  const vol = b => { const v = b.getSize(new THREE.Vector3()); return v.x * v.y * v.z; };
  let body = 0; boxes.forEach((b, i) => { if (vol(b) > vol(boxes[body])) body = i; });
  const B = boxes[body];
  // Do two boxes face each other along axis k (they overlap on the two other axes)?
  const facing = (a, c, k) => AXES3.every(q => q === k || Math.min(a.max[q], c.max[q]) - Math.max(a.min[q], c.min[q]) > tol);
  // Interval along the outward direction (k, s): lo = inner side, hi = outer side.
  const span = (b, k, s) => s > 0 ? [b.min[k], b.max[k]] : [-b.max[k], -b.min[k]];
  const groups = new Map();
  boxes.forEach((b, i) => {
    if (i === body || b.isEmpty()) return;
    let best = null;
    for (const k of AXES3) for (const s of [1, -1]) {
      const out = s > 0 ? b.max[k] - B.max[k] : B.min[k] - b.min[k]; // how far it sticks out of the body
      if (!best || out > best.out + tol) best = { k, s, out };
    }
    const key = best.k + best.s;
    groups.has(key) ? groups.get(key).push(i) : groups.set(key, [i]);
  });
  const plan = boxes.map(() => new THREE.Vector3());
  groups.forEach((list, key) => {
    const k = key[0], s = key.endsWith('-1') ? -1 : 1, bodyHi = span(B, k, s)[1];
    list.sort((i, j) => span(boxes[i], k, s)[0] - span(boxes[j], k, s)[0]); // inner first
    const placed = [];
    for (const i of list) {
      const [lo, hi] = span(boxes[i], k, s);
      let need = lo + gap;
      if (facing(boxes[i], B, k)) need = Math.max(need, bodyHi + gap);
      for (const p of placed) if (facing(boxes[i], boxes[p.i], k)) need = Math.max(need, p.hi + gap);
      const move = need - lo;
      placed.push({ i, hi: hi + move });
      plan[i][k] = s * move;
    }
  });
  return plan;
}
// Parts at rest: the positions of the file, before the exploded view and the moving parts.
function atFileRest() { expBase.forEach((p, m) => m.position.copy(p)); expBaseQ.forEach((q, m) => m.quaternion.copy(q)); }
// Exploded view, then the moving parts on top of it (poses.js): every change of either goes through here.
export function applyExplode() {
  if (!model) return;
  const f = $('exp').value / 100; $('expVal').textContent = $('exp').value + '%';
  atFileRest(); model.updateMatrixWorld(true); invalidate();
  if (f > 0) explode(f);
  applyPoses();
}
function explode(f) {
  expPlan ??= planExplode();
  const origin = model.localToWorld(_o.set(0, 0, 0)).clone();
  expUnits.forEach((ms, i) => {
    if (expMode === 'sel' && !ms.some(m => expSet.has(m))) return;
    const off = model.localToWorld(_w.copy(expPlan[i]).multiplyScalar(f)).sub(origin); // product axes -> scene
    if (off.lengthSq() === 0) return;
    ms.forEach(m => { const target = m.parent.localToWorld(expBase.get(m).clone()).add(off); m.position.copy(m.parent.worldToLocal(target)); });
  });
  model.updateMatrixWorld(true);
}
export function setExplodeMode(m) { expMode = m; $('parts').classList.toggle('sel', m === 'sel'); applyExplode(); }

// ---------- undo: what the person changes on the model, as plain data (and put back)
// Hidden parts, opacity and interior light per part, how the product stands, the exploded view and its chosen parts.
// The camera is not part of it. After setModelState the caller redraws with applyExplode.
export function getModelState() {
  if (!model || !homeQ) return null;
  const hid = [], op = {}, dark = {}, set = [];
  meshList.forEach((m, i) => {
    if (!m.visible) hid.push(i);
    if (m.userData.op != null) op[i] = m.userData.op;
    if (m.userData.dark != null) dark[i] = m.userData.dark;
    if (expSet.has(m)) set.push(i);
  });
  let ok = null; if (orientKey) try { ok = localStorage.getItem(OKEY + orientKey); } catch (e) {}
  return { hid, op, dark, set, q: model.quaternion.toArray(), p: model.position.toArray(), hq: homeQ.toArray(), hp: homeP.toArray(), ok, ex: +$('exp').value, mode: expMode };
}
export function setModelState(s) {
  if (!model || !s || !homeQ) return;
  const hid = new Set(s.hid);
  meshList.forEach((m, i) => {
    m.visible = !hid.has(i);
    if (s.op[i] != null) m.userData.op = s.op[i]; else delete m.userData.op;
    if (s.dark[i] != null) m.userData.dark = s.dark[i]; else delete m.userData.dark;
  });
  model.quaternion.fromArray(s.q); model.position.fromArray(s.p); homeQ.fromArray(s.hq); homeP.fromArray(s.hp);
  if (orientKey) try { if (s.ok == null) localStorage.removeItem(OKEY + orientKey); else localStorage.setItem(OKEY + orientKey, s.ok); } catch (e) {}
  $('exp').value = s.ex; expMode = s.mode; $('parts').classList.toggle('sel', expMode === 'sel');
  expSet.clear(); s.set.forEach(i => { if (meshList[i]) expSet.add(meshList[i]); });
  refreshChecks(); refreshEx(); applyMaterials(); drawOpacity(); invalidate();
}
export const explodeMode = () => expMode;

// ---------- orientation
// How the product was straightened is remembered per file name, in this browser only,
// so the same file opens upright next time.
const OKEY = 'viewer3d.orient.';
let orientKey = null;
function storedOrientation(name) {
  try {
    const a = JSON.parse(localStorage.getItem(OKEY + name));
    return Array.isArray(a) && a.length === 4 && a.every(Number.isFinite) ? new THREE.Quaternion().fromArray(a) : null;
  } catch (e) { return null; }
}
// Puts the model in orientation q (from its straightened position, any free turn is dropped),
// back on the floor, and remembers it.
function orientTo(q) {
  atFileRest();
  model.quaternion.copy(homeQ); model.position.copy(homeP);
  model.position.applyQuaternion(q.clone().multiply(homeQ.clone().invert())); model.quaternion.copy(q);
  normalize(); saveHome();
  if (orientKey) try { localStorage.setItem(OKEY + orientKey, JSON.stringify(model.quaternion.toArray())); } catch (e) {}
}
// Quarter turn around a world axis; the model is then put back on the floor and the view reframed.
export function turn90(ax) {
  if (!model) return;
  orientTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...AXES[ax]), Math.PI / 2).multiply(homeQ));
  place(view.dir); applyExplode();
}
// "This is the front": what the camera shows now becomes the front, and the top of the picture the top.
// Both are rounded to the product's own axes, so it never ends up tilted.
export function setFrontFromView() {
  if (!model) return;
  const toModel = model.quaternion.clone().invert();
  const look = cam.getWorldDirection(new THREE.Vector3()).negate().applyQuaternion(toModel); // product -> camera
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion).applyQuaternion(toModel);
  const snap = (v, not) => {
    const k = ['x', 'y', 'z'].filter(a => a !== not).reduce((b, c) => Math.abs(v[c]) > Math.abs(v[b]) ? c : b);
    const r = new THREE.Vector3(); r[k] = Math.sign(v[k]) || 1; return [r, k];
  };
  const [f, fk] = snap(look), [u] = snap(up, fk), w = new THREE.Vector3().crossVectors(u, f);
  // rotation taking the product's axes w, u, f to the scene's right, up and front
  orientTo(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(w, u, f).transpose()));
  place([0, .12, 1]); applyExplode();
}
// Back to the orientation of the file, and forget the one remembered.
export function resetOrientation() {
  if (!model) return;
  if (orientKey) try { localStorage.removeItem(OKEY + orientKey); } catch (e) {}
  const key = orientKey; orientKey = null; orientTo(new THREE.Quaternion()); orientKey = key;
  place(view.dir); applyExplode();
}
// Free turn around one axis through the middle of the product (used while dragging).
export function spin(ax, angle) {
  if (!model) return;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...AXES[ax]), angle);
  const C = holder.worldToLocal(sphere.center.clone());
  model.position.sub(C).applyQuaternion(q).add(C); model.quaternion.premultiply(q); invalidate();
}
// Turn applied on top of the product's straightened position (shown by the orientation cube).
const _sq = new THREE.Quaternion(), _hq = new THREE.Quaternion();
export const spinQuat = () => model && homeQ ? _sq.copy(model.quaternion).multiply(_hq.copy(homeQ).invert()) : _sq.identity();
export function resetSpin() { if (model) { model.quaternion.copy(homeQ); model.position.copy(homeP); invalidate(); } }

// ---------- picking: click a part on the model to find it in the list
// Clicks go through parts made see-through below 50%, to reach what is inside them.
const ray = new THREE.Raycaster(); let flash = 0;
function hitAt(clientX, clientY) {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((clientX - r.left) / r.width * 2 - 1, -(clientY - r.top) / r.height * 2 + 1), cam);
  return ray.intersectObject(model, true).find(h => h.object.isMesh && h.object.visible && (h.object.userData.op ?? 1) >= .5);
}
// The exact point of the surface under the mouse (aimed point of the camera moves), or null.
export const pointAt = (clientX, clientY) => model ? hitAt(clientX, clientY)?.point || null : null;
// The whole hit (point, face, mesh) under the mouse, or null.
export const surfaceHit = (clientX, clientY) => model ? hitAt(clientX, clientY) || null : null;
// The mesh under the mouse, or null.
export const meshAt = (clientX, clientY) => model ? hitAt(clientX, clientY)?.object || null : null;
export function pick(clientX, clientY, additive) {
  if (!model) return false;
  const hit = hitAt(clientX, clientY), row = hit && meshRow.get(hit.object);
  if (!row) return false;
  picked = hit.object; selectRow(row, additive ? 'add' : null);
  for (let p = row.el.parentElement; p && p.id !== 'parts'; p = p.parentElement) { p.classList.remove('closed'); p.hidden = false; }
  row.el.hidden = false; row.line.scrollIntoView({ block: 'nearest' });
  const ms = [...lit]; highlight(ms, false); clearTimeout(flash);
  const part = row.node.meshes.includes(hit.object) ? row.node.meshes : [hit.object];
  highlight(part, true); flash = setTimeout(() => highlight(part, false), 900);
  return true;
}
