// Wires the interface to the viewer.
import { THREE, view, renderer, ctr, cam, sphere, place, resize, setFocal, setRatio, zoomLevel, setZoom, getPose, setPose, refreshLook, ao, snapshot, invalidate, afterDraw, setCamera } from './viewer.js';
import { model, picked, setModel, applyMaterials, showAll, expandAll, filterParts, applyExplode, setExplodeMode, turn90, setFrontFromView, resetOrientation, spin, resetSpin, pick, pointAt, meshAt, surfaceHit, listHook, rowGroupHook, relabelParts, setPartOpacity, resetOpacity, setPartDark, resetDark, deselect, selectedMeshes, selectedCount, isSelected, getModelState, setModelState, explodeMode } from './model.js';
import { groups, sel as gsel, startSelect, endSelect, toggleMesh, toggleMeshes, addMaybe, rectSelect, finishSelect, setKind, setParam, flip, setAmount, restAll, removeGroup, setHidden, groupOf, showGizmo, onGizmoEnd, setPivotAt, resetPivot, gizmoBusy, gizmoMode, resetFree, changed, moving, valueAt, setKey, freezeKeys, addToGroup, keysInsert, keysRemove, keysMove, removeFromGroup, addMeshesToGroup, forgottenFor, markParts, useMove, dropMove, zeroKeys, zeroAllKeys, restGroup, partsSig, partsStatic, partsAt, keepParts, getGroupState, setGroupState, showPivotDot, setFrameSource } from './poses.js';
import { loadFile, extOf, isCad, STEP_LIMIT } from './loaders.js';
import { LANGS, t, getLang, setLang } from './i18n.js';
import { relabelCube } from './gizmo.js';
import { MOVES, goToKey, play, playing, stop, aimedPoints, keyFromCamera, toCustom, validMove } from './moves.js';
import { VIDEO_SIZES, recordMove, videoSupported } from './video.js';
import { zip } from './zip.js';
import { initScale, scaleImage } from './scale.js';
import { serverInfo, convertOnServer, explain, savedPass, savePass } from './remote.js';
import { initMenu, menuOpen } from './menu.js';
import { IMAGES, sceneActive, setSceneMode, loadPhoto, applySceneJson, bindScene, drawControls, getSceneState, setSceneState } from './scene.js';
import { initHistory, resetHistory, undo, redo, canUndo, canRedo } from './history.js';

const $ = id => document.getElementById(id), side = $('side');
let fileName = '', expanded = false, longSide = 3000, axis = 'free', videoSide = 1920;

// ---------- small helpers
// A row of buttons where exactly one is on. items: [{v, key}] (translated) or [{v, label}] (fixed text).
function seg(id, items, current, onPick) {
  const el = $(id);
  items.forEach((it, i) => {
    const b = document.createElement('button');
    if (it.key) b.dataset.t = it.key; else if (it.preset != null) b.dataset.preset = it.preset; else b.textContent = it.label;
    b.classList.toggle('on', it.v === current || i === current);
    b.onclick = () => { mark(el, b); onPick(it.v); };
    b.value = JSON.stringify(it.v); el.append(b);
  });
}
const mark = (el, b) => [...el.children].forEach(c => c.classList.toggle('on', c === b));
const markValue = (id, v) => { const el = $(id); mark(el, [...el.children].find(c => c.value === JSON.stringify(v))); };
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const baseName = () => (fileName || t('view')).replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_');

// ---------- overlays on the stage: drop zone, progress, error
function overlay(id, text) {
  ['drop', 'busy', 'fail'].forEach(k => $(k).hidden = k !== (id || (model ? '' : 'drop')));
  if (id === 'busy') $('busyText').textContent = text;
  if (id === 'fail') { $('failText').textContent = text; $('failClose').hidden = !model; }
  $('nav').hidden = $('zoom').hidden = $('hist').hidden = !model || !!id; drawZoom();
}
$('failClose').onclick = () => overlay();
function confirmBig(file) {
  return new Promise(res => {
    $('bigText').textContent = t('bigSize').replace('{mb}', Math.round(file.size / 1048576)); $('big').hidden = false;
    $('bigGo').onclick = () => { $('big').hidden = true; res(true); };
    $('bigNo').onclick = () => { $('big').hidden = true; res(false); };
  });
}

// ---------- opening files
// Big STEP: if a conversion server answers, offer to convert there. Returns 'server', 'browser' or 'cancel'.
function askServer(file, info) {
  return new Promise(res => {
    const tooBig = file.size > info.max_bytes;
    $('srvText').textContent = tooBig ? t('srvTooLarge').replace('{mb}', Math.round(info.max_bytes / 1048576))
      : t('bigSize').replace('{mb}', Math.round(file.size / 1048576)) + ' ' + t('srvAsk');
    $('srvPassRow').hidden = !info.auth_required; $('srvPass').value = savedPass(); $('srvGo').hidden = tooBig;
    $('srvErr').textContent = ''; $('srv').hidden = false;
    const done = v => { $('srv').hidden = true; res(v); };
    $('srvGo').onclick = () => { if (info.auth_required && !$('srvPass').value) { $('srvErr').textContent = t('srvNeedPass'); return; } savePass($('srvPass').value); done('server'); };
    $('srvBrowser').onclick = () => done('browser');
    $('srvNo').onclick = () => done('cancel');
  });
}
async function openFile(file) {
  const ext = extOf(file.name);
  if (isCad(ext) && file.size > STEP_LIMIT) {
    const info = await serverInfo();
    if (info) {
      const choice = await askServer(file, info);
      if (choice === 'cancel') return;
      if (choice === 'server') {
        const ctl = new AbortController();
        overlay('busy', t('srvSend')); $('busyCancel').hidden = false; $('busyCancel').onclick = () => ctl.abort();
        try {
          const glb = await convertOnServer(file, savedPass(), s => overlay('busy', s), ctl.signal);
          $('busyCancel').hidden = true;
          return openFile(glb);
        } catch (e) {
          $('busyCancel').hidden = true;
          if (e.name === 'AbortError') { overlay(); return; }
          overlay('fail', explain(e)); return;
        }
      }
    } else if (!(await confirmBig(file))) return;
  }
  overlay('busy', t('opening') + file.name + '…');
  await new Promise(r => setTimeout(r, 60)); // lets the message paint before heavy work
  const inScene = panel === 'scene'; if (inScene) setSceneMode(false);
  try {
    const { obj, tree, groups } = await loadFile(file, s => overlay('busy', s));
    setModel(obj, tree, groups, file.name); initScale(file.name, ext);
    fileName = file.name; side.classList.remove('nomodel'); expanded = false; editing = null;
    labels(); overlay(); resetHistory();
    if (panel === 'file') showPanel('model'); // next step once the file is open
  } catch (err) {
    const m = String(err.message || err), oom = /memory|allocation|abort/i.test(m) || (isCad(ext) && file.size > STEP_LIMIT);
    const text = oom ? t('oom') : m;
    overlay('fail', text.charAt(0).toUpperCase() + text.slice(1));
  } finally { if (inScene) setSceneMode(true); }
}
document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => $('file').click());
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); };
let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { dragDepth++; $('veil').hidden = false; } });
addEventListener('dragleave', e => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; $('veil').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault(); dragDepth = 0; $('veil').hidden = true;
  if (e.dataTransfer.types.includes('text/x-frame')) return; // a keyframe moved inside the panel
  const f = e.dataTransfer.files[0]; if (!f) return;
  const ext = extOf(f.name);
  if (ext === 'json') importJson(f);
  else if (IMAGES.includes(ext)) { if (!model) { overlay('fail', t('scNeedModel')); return; } showPanel('scene'); loadPhoto(f); }
  else openFile(f);
});

// ---------- framing
const presets = [[0, .12, 1], [-.8, .35, 1], [.8, .35, 1], [-1, .1, 0], [1, .1, 0], [-.3, 1.4, .8], [.3, 1.4, .8], [-.5, -.05, 1], [.5, -.05, 1], [0, .15, -1], [-.8, .35, -1], [.8, .35, -1]];
seg('presets', presets.map((v, i) => ({ v, preset: i })), 1, v => place(v, true));
seg('focals', [24, 35, 50, 85, 105].map(v => ({ v, label: v + ' mm' })), view.focal, v => { setFocal(v); queueThumbs(); });
const ratios = [['ratioFree', 0], ['1:1', 1], ['4:5', 4 / 5], ['3:2', 3 / 2], ['16:9', 16 / 9], ['9:16', 9 / 16]];
seg('ratios', ratios.map(([l, v]) => v ? { v, label: l } : { v, key: l }), view.ratio, v => { setRatio(v); queueThumbs(); });
const clearPreset = () => mark($('presets'), null);
// zoom card at the bottom of the view: - / % (click = back to 100 %) / +
function drawZoom() { $('zVal').textContent = model ? Math.round(zoomLevel() * 100) + '%' : '100%'; }
ctr.addEventListener('change', drawZoom);
const zoomBy = f => { stopMove(); setZoom(zoomLevel() * f); clearPreset(); };
$('zOut').onclick = () => zoomBy(1 / 1.25); $('zIn').onclick = () => zoomBy(1.25);
$('zVal').onclick = () => { stopMove(); setZoom(1); clearPreset(); };
renderer.domElement.addEventListener('pointerdown', clearPreset); renderer.domElement.addEventListener('wheel', clearPreset, { passive: true });

// ---------- saved views (kept in this browser; export / import to share)
const VKEY = 'viewer3d.views';
let views = []; try { views = JSON.parse(localStorage.getItem(VKEY)) || []; } catch (e) {}
const validView = v => v && typeof v.name === 'string' && [v.pos, v.target].every(a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite));
views = views.filter(validView);
function storeViews() { try { localStorage.setItem(VKEY, JSON.stringify(views)); } catch (e) {} drawViews(); }
function drawViews() {
  const box = $('views'); box.innerHTML = ''; box.dataset.empty = t('viewNone');
  views.forEach((v, i) => {
    const row = document.createElement('div'); row.className = 'viewrow';
    const go = document.createElement('button'); go.className = 'go'; go.textContent = v.name; go.title = v.name;
    go.onclick = () => { setPose(v); markValue('focals', view.focal); markValue('ratios', view.ratio); clearPreset(); };
    const del = document.createElement('button'); del.className = 'del'; del.textContent = '✕'; del.title = del.ariaLabel = t('viewDel');
    del.onclick = () => { views.splice(i, 1); storeViews(); };
    row.append(go, del); box.append(row);
  });
  $('viewExport').hidden = !views.length;
}
$('viewSave').onclick = () => {
  if (!model) return;
  let name = $('viewName').value.trim();
  if (!name) { let n = views.length + 1; while (views.some(v => v.name === `${t('viewAuto')} ${n}`)) n++; name = `${t('viewAuto')} ${n}`; }
  views = views.filter(v => v.name !== name); views.push({ name, ...getPose() }); $('viewName').value = ''; storeViews();
};
// Name of the quick view that is lit, or of the saved view the camera is on right now (same place, same lens), for the names of exported files; '' when the camera is somewhere else.
// The automatic names (Vue / View / Vista 3) become View-3 in every language; a name typed by the person stays as typed.
const PRESET_TAGS = ['Front', '3-4-left', '3-4-right', 'Side-left', 'Side-right', 'High-angle-left', 'High-angle-right', 'Low-angle-left', 'Low-angle-right', 'Back', 'Back-3-4-left', 'Back-3-4-right']; // file names of the quick views, the same in every language
function viewTag() {
  if (!model) return '';
  const on = [...$('presets').children].findIndex(b => b.classList.contains('on')); // a quick view is lit until the camera is moved by hand or zoomed
  if (on >= 0 && PRESET_TAGS[on]) return PRESET_TAGS[on];
  const p = getPose(), near = (a, b) => a.every((n, i) => Math.abs(n - b[i]) < 1e-3);
  const v = views.find(o => near(p.pos, o.pos) && near(p.target, o.target) && Math.abs(p.focal - (o.focal || 50)) < .01 && (p.ratio || 0) === (o.ratio || 0));
  return v ? v.name.replace(/^(Vue|View|Vista) (\d+)$/, 'View-$2').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') : '';
}
const withView = base => { const v = viewTag(); return v ? `${base}_${v}` : base; };
$('viewName').onkeydown = e => { if (e.key === 'Enter') $('viewSave').click(); };
$('viewExport').onclick = () => download(new Blob([JSON.stringify({ viewer3d: 1, views }, null, 1)], { type: 'application/json' }), 'viewer3d_views.json');
$('viewImport').onclick = () => $('viewFile').click();
$('viewFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importViews(f); };
async function readJson(file) { try { return JSON.parse(await file.text()); } catch (e) { return null; } }
async function importViews(file) { addViews(await readJson(file)); }
function addViews(d, quiet) {
  const list = (d ? Array.isArray(d) ? d : d.views || [] : []).filter(validView);
  $('viewMsg').textContent = list.length || quiet ? '' : t('viewBad');
  if (!list.length) return false;
  list.forEach(v => { views = views.filter(o => o.name !== v.name); views.push({ name: v.name.slice(0, 40), pos: v.pos, target: v.target, focal: +v.focal || 50, ratio: +v.ratio || 0 }); });
  storeViews(); return true;
}
// A file dropped on the window: saved views and / or moves.
async function importJson(file) {
  const d = await readJson(file);
  if (applySceneJson(d)) { if (model) showPanel('scene'); return; }
  if (!addViews(d, true) && !addMoves(d)) $('viewMsg').textContent = t('viewBad');
}

// ---------- product position
document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => turn90(b.dataset.r));
$('setFront').onclick = setFrontFromView;
$('orientReset').onclick = resetOrientation;
seg('axes', [{ v: 'free', key: 'dragOrbit' }, { v: 'x', label: 'X' }, { v: 'y', label: 'Y' }, { v: 'z', label: 'Z' }], 'free', v => { axis = v; rotateBack(); });
$('rotReset').onclick = resetSpin;
const cv = renderer.domElement; let down = null, drag = null, rect = null;
cv.addEventListener('pointerdown', e => {
  if (sceneActive()) { down = { x: e.clientX, y: e.clientY, b: e.button, giz: gizmoBusy() }; drag = null; return; } // the product is moved by scene.js
  down = { x: e.clientX, y: e.clientY, b: e.button, giz: gizmoBusy() };
  if (gsel.on && gsel.tool === 'rect' && e.button === 0 && model) { rect = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); return; }
  if (axis !== 'free' && e.button === 0 && model) { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); }
});
cv.addEventListener('pointermove', e => {
  if (rect) { drawRect(rect.x, rect.y, e.clientX, e.clientY); return; }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
  spin(axis, (axis === 'x' ? dy : dx) * .01);
});
cv.addEventListener('pointerup', e => {
  drag = null;
  if (sceneActive()) { // Photo: the product is moved by scene.js; a plain click still picks the pivot, or ends what was being done in the empty
    const tap = down && down.b === 0 && !down.giz && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5;
    if (tap && picking === 'pivot') { const h = surfaceHit(e.clientX, e.clientY); if (h) usePivot(h); else clearHandles(); }
    else if (tap && !(e.ctrlKey || e.metaKey || e.shiftKey) && !meshAt(e.clientX, e.clientY)) clearHandles();
    down = null; return;
  }
  const click = down && down.b === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5;
  if (rect) { // choosing the parts of a group: rectangle (or a plain click)
    const r = rect; rect = null; $('selRect').hidden = true; down = null;
    if (Math.hypot(e.clientX - r.x, e.clientY - r.y) >= 5) rectSelect(r.x, r.y, e.clientX, e.clientY);
    else { const m = meshAt(e.clientX, e.clientY); if (m) toggleMesh(m); }
    return;
  }
  if (down && down.giz) { down = null; return; } // the 3D handle of a free move was dragged
  if (gsel.on && click) { const m = meshAt(e.clientX, e.clientY); if (m) toggleMesh(m); down = null; return; }
  if (picking && down && down.b === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
    if (picking === 'pivot') { const h = surfaceHit(e.clientX, e.clientY); if (h) usePivot(h); else clearHandles(); down = null; return; }
    const p = pointAt(e.clientX, e.clientY); if (p) usePoint(p); else clearHandles(); down = null; return;
  }
  const more = e.ctrlKey || e.metaKey || e.shiftKey; // Ctrl (Cmd) or Shift + click on the model: add the part to the choice, or take it out
  if (click && pick(e.clientX, e.clientY, more)) {
    if (panel === 'help') showPanel('model');
    editGroup(selectedCount() === 1 ? groupOf(picked) || null : null); // a part of a group: that group; any other part: nothing stays chosen before
    drawMove();
  } else if (click && !more && !meshAt(e.clientX, e.clientY)) clearHandles();
  down = null;
});
cv.addEventListener('pointercancel', () => { drag = down = rect = null; $('selRect').hidden = true; });
function drawRect(x0, y0, x1, y1) {
  const s = $('stage').getBoundingClientRect(), el = $('selRect');
  el.hidden = Math.hypot(x1 - x0, y1 - y0) < 5;
  Object.assign(el.style, { left: Math.min(x0, x1) - s.left + 'px', top: Math.min(y0, y1) - s.top + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px' });
}

// ---------- groups of moving parts (Model tab): choose the parts, then how they move
let editing = null; // the group whose moves are shown
let handles = false, hmode = 'translate'; // the 3D handle (arrows or rings) of a free move: shown on request, gone on a click in the empty
const rotateBack = () => { ctr.enableRotate = axis === 'free' && !(gsel.on && gsel.tool === 'rect'); $('stage').classList.toggle('selecting', gsel.on); };
function editGroup(g, on) { editing = g; handles = on ?? (!!g && g.kind === 'free'); if (!handles) hmode = 'translate'; drawGroups(); } // the handle of a free move shows the same way in every tab
// A click in the empty (or Esc) takes the handle, the pivot cross and the like off the view; the group keeps its pivot.
// Like in Fusion: a click in the empty ends what was being done; nothing stays active behind it.
function clearHandles() {
  const had = handles; handles = false; stopPicking(); editing = null; deselect();
  drawGroups();
  if (had && panel === 'video' && sel >= 0 && model) { partsAt(sel, move.keys.length - 1); queueThumbs(); invalidate(); }
}
const pct = a => Math.round(a * 100) + '%';
// Parts that sit inside the space of the group being edited but are not in any group (found again when the group changes).
let left = [], leftKey = '';
function drawLeft() {
  const g = editing && !gsel.on && panel === 'model' ? editing : null;
  const key = g ? `${g.name}|${g.meshes.length}|${groups.length}|${groups.reduce((a, x) => a + x.meshes.length, 0)}` : '';
  if (key !== leftKey) { leftKey = key; left = g ? forgottenFor(g) : []; markParts([]); }
  $('grpLeftBox').hidden = !left.length;
  if (left.length) $('grpLeft').textContent = t('grpLeft').replace('{n}', left.flat().length);
}
$('grpLeftShow').onclick = () => markParts(left);
$('grpLeftAdd').onclick = () => { if (editing && left.length) { addMeshesToGroup(editing, left.flat()); } };
// ⊕ on a name of the list: the group to put the part in (or a new one).
let gpick = null;
const closePick = () => { if (gpick) { gpick.remove(); gpick = null; } };
rowGroupHook.fn = (ms, btn) => {
  closePick(); if (!model || gsel.on) return;
  gpick = document.createElement('div'); gpick.id = 'gpick';
  const add = (text, right, fn) => { const b = document.createElement('button'); b.append(text); if (right) { const r = document.createElement('span'); r.textContent = right; b.append(r); } b.onclick = () => { closePick(); fn(); }; gpick.append(b); };
  add(t('mNew'), '', () => { if (panel === 'help') showPanel('model'); editing = null; stopPicking(); startSelect(null); toggleMeshes(ms); rotateBack(); drawGroups(); $('grpName').focus(); });
  groups.forEach(g => add(g.name, '', () => addMeshesToGroup(g, ms)));
  document.body.append(gpick); const r = btn.getBoundingClientRect();
  gpick.style.left = Math.min(r.left, innerWidth - gpick.offsetWidth - 8) + 'px'; gpick.style.top = Math.min(r.bottom + 4, innerHeight - gpick.offsetHeight - 8) + 'px';
};
addEventListener('pointerdown', e => { if (gpick && !gpick.contains(e.target)) closePick(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape') closePick(); });
const EYE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg>';
function drawGroups() {
  const box = $('groups'); box.innerHTML = '';
  if (editing && !groups.includes(editing)) editing = null;
  groups.forEach(g => {
    const row = document.createElement('div'); row.className = 'grprow';
    const eye = document.createElement('button'); eye.className = 'eye' + (g.hidden ? ' shut' : ''); eye.title = eye.ariaLabel = t('grpShow'); eye.ariaPressed = String(!g.hidden);
    eye.innerHTML = g.hidden ? EYE_OFF : EYE;
    eye.onclick = () => setHidden(g, !g.hidden);
    const go = document.createElement('button'); go.className = 'go'; go.textContent = go.title = g.name; go.classList.toggle('on', g === editing); go.classList.toggle('hid', !!g.hidden);
    go.onclick = () => { if (gsel.on) return; editGroup(g === editing ? null : g); };
    const amt = document.createElement('span'); amt.className = 'amt'; amt.textContent = g.kind !== 'none' ? pct(g.amount) : '';
    const del = document.createElement('button'); del.className = 'del'; del.textContent = '✕'; del.title = del.ariaLabel = t('grpDel');
    del.onclick = () => { if (g === editing) editing = null; removeGroup(g); };
    row.append(eye, go, amt, del); box.append(row);
  });
  $('grpRest').hidden = !groups.some(g => g.kind !== 'none' && g.amount > 0);
  drawLeft();
  $('grpNew').hidden = gsel.on;
  $('grpSel').hidden = !gsel.on; $('grpBusy').hidden = !gsel.on;
  if (gsel.on) {
    $('grpSelTitle').textContent = gsel.editing ? t('grpSelEdit').replace('{g}', gsel.editing.name) : t('grpSelNew');
    $('grpCount').textContent = t('grpCount').replace('{n}', gsel.units.size).replace('{m}', gsel.maybe.size);
    $('grpMaybe').hidden = !gsel.maybe.size; $('grpMaybe').textContent = t('grpMaybe').replace('{m}', gsel.maybe.size);
    $('grpOk').textContent = t(gsel.editing ? 'grpUpdate' : 'grpCreate'); $('grpName').hidden = !!gsel.editing;
    $('grpOk').disabled = !gsel.units.size; $('grpCancel').textContent = t('grpCancel');
    markValue('grpTools', gsel.tool);
    $('grpVisible').closest('label').classList.toggle('off', gsel.tool !== 'rect');
  }
  const g = editing;
  $('grpEdit').hidden = !g || gsel.on;
  if (g && !gsel.on) {
    $('grpEditName').textContent = g.name;
    markValue('grpKinds', g.kind);
    const k = g.kind, door = k === 'hinge' || k === 'flap';
    $('grpMoveBox').hidden = k === 'none';
    $('grpAmount').value = Math.round(g.amount * 100); $('grpAmountVal').textContent = pct(g.amount);
    $('grpAmount').disabled = k === 'free'; // a free move is set with the 3D handle
    $('grpAngleBox').hidden = !door; $('grpAngle').value = g.angle; $('grpAngleVal').textContent = Math.round(g.angle) + '°';
    $('grpDistBox').hidden = k !== 'slide'; $('grpDist').value = Math.round(g.dist * 100); $('grpDistVal').textContent = pct(g.dist);
    $('grpFlips').hidden = k === 'free'; $('grpSide').hidden = $('grpOut').hidden = !door; $('grpDir').hidden = k !== 'slide';
    $('grpFreeBox').hidden = k !== 'free';
  }
  if (picking === 'pivot' && !(g && g.kind === 'free')) stopPicking();
  showGizmo(g && g.kind === 'free' && handles && !picking && !gsel.on ? g : null, hmode);
  if (g && g.kind === 'free') { markValue('grpFreeModes', gizmoMode()); $('grpAmountVal').textContent = pct(g.amount); }
  $('pivState').textContent = g && g.kind === 'free' && g.free ? t(g.free.own ? 'pivOwn' : 'pivCentre') : '';
  showPivotDot(g && g.kind === 'free' && !gsel.on ? g : null); // the ball at the pivot, whatever the tab
  drawVideoParts();
}
changed.push(drawGroups);
// In the Video, moving a group with its handle sets the pose of that group at the selected frame only; the other frames keep theirs.
const posed = new Set(); // moved with no frame selected: they take the frame added next
onGizmoEnd.push(g => {
  if (!g || panel !== 'video' || !model) return;
  if (sel < 0) { posed.add(g); return; }
  queueThumbs(); drawVideoParts(); // the pose was kept for this keyframe only (poses.js)
});
setFrameSource(() => panel === 'video' && model && sel >= 0 ? { i: sel, n: move.keys.length - 1 } : null);
seg('grpTools', [{ v: 'click', key: 'grpToolClick' }, { v: 'rect', key: 'grpToolRect' }], 'click', v => { gsel.tool = v; rotateBack(); drawGroups(); });
seg('grpKinds', ['none', 'hinge', 'flap', 'slide', 'free'].map(v => ({ v, key: 'k_' + v })), 'none', v => { if (editing) { handles = v === 'free'; hmode = 'translate'; setKind(editing, v); drawGroups(); } });
seg('grpFreeModes', [{ v: 'translate', key: 'grpFreeMove' }, { v: 'rotate', key: 'grpFreeRot' }], 'translate', v => { hmode = v; handles = true; drawGroups(); });
$('grpNew').onclick = () => { if (!model) return; editing = null; stopPicking(); startSelect(null); rotateBack(); };
$('grpParts').onclick = () => { if (editing) { startSelect(editing); rotateBack(); } };
$('grpOk').onclick = () => {
  let name = $('grpName').value.trim();
  if (!name) { let n = groups.length + 1; while (groups.some(g => g.name === `${t('grpAuto')} ${n}`)) n++; name = `${t('grpAuto')} ${n}`; }
  if (groups.some(g => g.name.trim().toLowerCase() === name.toLowerCase())) { // two groups never share a name (the choice of parts stays as it is)
    $('grpNameErr').textContent = t('grpNameTaken').replace('{g}', name); $('grpNameErr').hidden = false; $('grpName').classList.add('bad'); $('grpName').focus(); $('grpName').select(); return;
  }
  const g = finishSelect(name); $('grpName').value = ''; rotateBack(); editGroup(g);
};
$('grpName').oninput = () => { $('grpNameErr').hidden = true; $('grpName').classList.remove('bad'); };
$('grpName').onkeydown = e => { if (e.key === 'Enter') $('grpOk').click(); };
$('grpCancel').onclick = () => { endSelect(); rotateBack(); };
$('grpMaybe').onclick = addMaybe;
$('grpVisible').onchange = e => { gsel.visibleOnly = e.target.checked; };
$('grpAttach').onchange = e => { gsel.attach = e.target.checked; };
$('grpDel').onclick = () => { const g = editing; editing = null; if (g) removeGroup(g); };
$('grpClose').onclick = () => editGroup(null);
$('grpRest').onclick = restAll;
$('grpAmount').oninput = e => { if (editing) { setAmount(editing, e.target.value / 100); drawGroups(); } };
$('grpAngle').oninput = e => { if (editing) setParam(editing, 'angle', +e.target.value); };
$('grpDist').oninput = e => { if (editing) setParam(editing, 'dist', e.target.value / 100); };
$('grpSide').onclick = () => { if (editing) flip(editing, 'side'); };
$('grpOut').onclick = () => { if (editing) flip(editing, 'out'); };
$('grpDir').onclick = () => { if (editing) flip(editing, 'dir'); };
$('grpBack').onclick = () => { if (editing) { restGroup(editing); backToFrame(); } };
$('vpBack').onclick = resetMove;
$('grpFreeReset').onclick = () => { if (editing) resetFree(editing); };
$('grpPivot').onclick = () => startPicking('pivot');
$('grpPivotReset').onclick = () => { stopPicking(); if (editing) resetPivot(editing); };
listHook.fn = meshes => { if (!gsel.on) return false; toggleMeshes(meshes); return true; };
addEventListener('keydown', e => { if (e.key === 'Escape' && gsel.on && !picking) { endSelect(); rotateBack(); } });

// ---------- moving parts in the video: the amount of each group at the chosen keyframe
function drawVideoParts() {
  const list = moving(), box = $('vpParts');
  $('vpField').hidden = !list.length || !model; box.innerHTML = '';
  if (!list.length) return;
  const n = move.keys.length - 1, k = sel;
  if (panel === 'video' && freezeKeys(n)) queueThumbs(); // every keyframe keeps its own amounts
  const keyName = i => i === 0 ? t('focusStart') : i === n ? t('focusEnd') : String(i + 1);
  $('vpKey').textContent = k >= 0 ? t('vpKey').replace('{k}', keyName(k)) : t('vpNoKey');
  list.forEach(g => {
    const shown = k >= 0 ? valueAt(g, k, n) : g.amount;
    const row = document.createElement('div'); row.className = 'vprow';
    const head = document.createElement('div'); head.className = 'row nowrap between';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = nm.title = g.name;
    const val = document.createElement('span'); val.className = 'val'; val.textContent = pct(shown);
    head.append(nm, val);
    const r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = 100; r.value = Math.round(shown * 100); r.disabled = k < 0;
    r.oninput = () => { setKey(g, k, r.value / 100, n); partsAt(k, n); val.textContent = pct(r.value / 100); queueThumbs(); };
    r.onchange = drawVideoParts;
    row.append(head, r); box.append(row);
  });
}

// ---------- parts
$('showAll').onclick = () => { showAll(); groups.forEach(g => { if (g.hidden) setHidden(g, false); }); };
$('expand').onclick = () => { expanded = !expanded; expandAll(expanded); labels(); };
$('partFilter').oninput = e => filterParts(e.target.value);
$('exp').oninput = applyExplode;
$('op').oninput = e => setPartOpacity(e.target.value / 100);
$('opReset').onclick = resetOpacity;
$('dark').oninput = e => setPartDark(e.target.value / 100);
$('lightOn').onclick = () => setPartDark(0);
$('lightOff').onclick = () => setPartDark(1);
$('darkR').oninput = e => { ao.r = e.target.value / 10; $('darkRVal').textContent = ao.r.toFixed(1) + '%'; invalidate(); };
$('darkReset').onclick = resetDark;
seg('expModes', [{ v: 'all', key: 'expAll' }, { v: 'sel', key: 'expSel' }], 'all', setExplodeMode);

// ---------- look
function lookChanged() {
  queueThumbs();
  $('colorField').classList.toggle('off', view.style !== 'shaded');
  $('bgField').classList.toggle('off', view.style === 'depth');
  [...$('bgs').children].forEach(b => b.classList.toggle('off', view.style === 'lines' && b.value === '"grey"'));
  $('floorLabel').classList.toggle('off', !(view.style === 'shaded' || view.style === 'parts') || view.bg === 'none');
  refreshLook();
}
seg('styles', [{ v: 'shaded', key: 'stShaded' }, { v: 'depth', key: 'stDepth' }, { v: 'lines', key: 'stLines' }, { v: 'parts', key: 'stParts' }], view.style, v => { view.style = v; applyMaterials(); lookChanged(); });
seg('colors', [{ v: false, key: 'colGrey' }, { v: true, key: 'colOrig' }], view.colors, v => { view.colors = v; applyMaterials(); lookChanged(); });
seg('bgs', [{ v: 'grey', key: 'bgGrey' }, { v: 'white', key: 'bgWhite' }, { v: 'none', key: 'bgNone' }], view.bg, v => { view.bg = v; lookChanged(); });
$('floor').onchange = e => { view.floor = e.target.checked; lookChanged(); };

// ---------- camera moves for AI video: keyframes exported as first / last frames, with their masks
// move: a ready-made move from MOVES, or a move made by hand ({ custom, name, keys, from }) being edited:
// a copy, saved to "My moves" with Save. sel: the keyframe shown last (edited by Update / Delete).
const exportButtons = ['expFrames', 'expVideo', 'expEvery'];
let move = MOVES[0], sel = -1, picking = '';
seg('moves', MOVES.map((m, i) => ({ v: i, key: 'mv_' + m.id })), 0, i => { setMove(MOVES[i]); playMove(); });
const moveId = m => m.custom ? (m.name || 'custom').replace(/[^\w-]+/g, '_') : m.id;
const lastKey = () => move.keys.length - 1;
function setMove(m) {
  stopMove(); stopPicking(); sel = -1;
  const custom = !MOVES.includes(m);
  move = custom ? { custom, name: m.name, from: m.name, keys: m.keys.map(k => ({ ...k, t: [...k.t] })) } : m;
  if (custom) mark($('moves'), null);
  $('mvName').value = move.custom ? move.name : '';
  useMove(mkey(move), custom && !m.name ? { fresh: true } : {}); // the amounts of the parts belong to the move
  drawMove(); drawMine(); invalidate();
  if (panel === 'video' && model) { drawVideoParts(); partsAt(0, move.keys.length - 1); }
}
const mkey = m => m.custom ? (m.name ? 'c:' + m.name : 'new') : m.id;
const backToFrame = () => { drawGroups(); if (panel === 'video' && model) { partsAt(sel >= 0 ? sel : 0, move.keys.length - 1); queueThumbs(); } invalidate(); };
// Every part at rest in every frame of this camera move; the other moves keep theirs.
function resetMove() { if (!model) return; zeroAllKeys(move.keys.length); backToFrame(); }
function drawMove() {
  const n = move.keys.length, box = $('frames'); box.innerHTML = '';
  move.keys.forEach((k, i) => {
    const b = document.createElement('button'), im = document.createElement('img'), l = document.createElement('span');
    b.className = 'frame'; b.onclick = () => toKey(i); b.classList.toggle('on', i === sel);
    b.draggable = true; // drag a frame onto another to move it
    b.ondragstart = e => { e.dataTransfer.setData('text/x-frame', String(i)); e.dataTransfer.effectAllowed = 'move'; };
    b.ondragover = e => { if (e.dataTransfer.types.includes('text/x-frame')) { e.preventDefault(); b.classList.add('over'); } };
    b.ondragleave = () => b.classList.remove('over');
    b.ondrop = e => {
      b.classList.remove('over');
      const from = +e.dataTransfer.getData('text/x-frame'); if (!Number.isInteger(from) || from === i) return;
      e.preventDefault(); e.stopPropagation();
      editKeys(() => { const [k] = move.keys.splice(from, 1); move.keys.splice(i, 0, k); keysMove(from, i, lastKey()); sel = i; }, () => [0, lastKey()]);
    };
    if (thumbs[i]) im.src = thumbs[i]; im.alt = ''; im.draggable = false;
    l.textContent = i === 0 ? t('focusStart') : i === n - 1 ? t('focusEnd') : i + 1;
    b.append(im, l); box.append(b);
  });
  $('moveDesc').textContent = t(move.custom ? 'mvd_custom' : 'mvd_' + move.id);
  $('moveInfo').textContent = n < 2 ? t('keyFew') : t('moveInfo').replace('{n}', n).replace('{c}', n - 1);
  $('moveDetail').hidden = move.custom || !move.keys.some(k => k.ty === 'detail');
  $('moveDetail').textContent = t('moveDetail') + (picked ? picked.name || t('movePart') : t('moveCentre'));
  $('saveRow').hidden = !move.custom;
  markFrame();
  ['movePlay', ...exportButtons].forEach(id => $(id).disabled = n < 2);
  queueThumbs(); invalidate();
}
// Small pictures of the keyframes: the camera goes to each one, takes a snapshot and comes back.
let thumbs = [], thumbTimer = 0, thumbBusy = false, thumbAgain = false, thumbSig = '';
// What the pictures depend on: when none of it changed they are not drawn again.
const thumbKey = () => JSON.stringify([model && model.uuid, move.keys, move.keys.some(k => k.ty === 'detail') ? picked?.uuid || '' : '', view.focal, view.ratio, view.style, view.colors, view.bg, view.floor, partsSig()]);
// While they are drawn the canvas is covered by a still picture of the view, so nothing flickers.
const thumbFreeze = Object.assign(document.createElement('img'), { id: 'thumbFreeze', alt: '', hidden: true });
$('stage').append(thumbFreeze);
function queueThumbs() { clearTimeout(thumbTimer); thumbTimer = setTimeout(makeThumbs, 250); }
async function makeThumbs() {
  if (panel !== 'video' || !model) return;
  if (thumbBusy) { thumbAgain = true; return; }
  if (playing() || picking) { queueThumbs(); return; }
  const key = thumbKey(), m = move, keys = m.keys.length;
  if (key === thumbSig && thumbs.length === keys) return;
  thumbBusy = true;
  const pos = cam.position.clone(), tg = ctr.target.clone(), urls = [], back = keepParts();
  try {
    thumbFreeze.src = renderer.domElement.toDataURL('image/png'); await thumbFreeze.decode();
    thumbFreeze.hidden = false; $('stage').classList.add('thumbing');
    for (let i = 0; i < keys; i++) {
      if (playing() || m !== move || keys !== move.keys.length) break;
      goToKey(m, i);
      const { blob } = await snapshot(220);
      urls.push(URL.createObjectURL(blob));
    }
  } finally {
    if (!playing()) { setCamera(pos, tg); back(); }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    $('stage').classList.remove('thumbing'); thumbFreeze.hidden = true; thumbBusy = false;
  }
  if (urls.length === keys && m === move && keys === move.keys.length) {
    thumbs.forEach(u => URL.revokeObjectURL(u)); thumbs = urls; thumbSig = key;
    [...$('frames').querySelectorAll('.frame')].forEach((b, i) => { if (thumbs[i]) b.firstChild.src = thumbs[i]; });
  } else urls.forEach(u => URL.revokeObjectURL(u));
  if (thumbAgain) { thumbAgain = false; queueThumbs(); }
}
const markFrame = () => { [...$('frames').querySelectorAll('.frame')].forEach((b, i) => b.classList.toggle('on', i === sel)); ['keyUpdate', 'keyDel'].forEach(id => $(id).disabled = sel < 0 || (id === 'keyDel' && move.keys.length <= 2)); drawVideoParts(); };
function hideHandles() { if (handles) { handles = false; drawGroups(); } }
function toKey(i) { stopMove(); clearPreset(); sel = i; hideHandles(); markFrame(); if (model) goToKey(move, i); }
function stopMove() { stop(); $('movePlay').textContent = t('movePlay'); queueThumbs(); invalidate(); }
// Plays the clips from keyframe a to keyframe b (the whole move by default); each frame flashes as the camera reaches it.
function playRange(a = 0, b = lastKey()) {
  if (!model || move.keys.length < 2) return;
  stopMove(); clearPreset(); hideHandles(); $('movePlay').textContent = t('moveStop');
  let reached = a;
  play(move, stopMove, a, b, pos => { const k = Math.floor(pos + 1e-4); if (k > reached) { reached = k; flashFrame(k); } });
}
function flashFrame(k) { const f = $('frames').querySelectorAll('.frame')[k]; if (!f) return; f.classList.remove('flash'); void f.offsetWidth; f.classList.add('flash'); }
function playMove() { stopPicking(); sel = -1; drawMove(); playRange(); }

// Click on the model: the next click picks a point of the surface instead of a part.
function startPicking(kind) {
  if (!model) return;
  const again = picking === kind; stopPicking(); if (again) return;
  stopMove(); picking = kind; $('stage').classList.add('picking'); $('pickBar').textContent = t(kind === 'pivot' ? 'pickPivot' : 'pickAim'); $('pickBar').hidden = false; if (kind === 'pivot') { handles = false; drawGroups(); }
  $(kind === 'pivot' ? 'grpPivot' : 'aimPick').classList.add('on');
}
function stopPicking() { picking = ''; $('stage').classList.remove('picking'); $('pickBar').hidden = true; document.querySelectorAll('button.pick.on').forEach(b => b.classList.remove('on')); }
function usePivot(hit) { stopPicking(); if (editing) { setPivotAt(editing, hit); hmode = 'rotate'; handles = true; drawGroups(); } } // then the rings turn the group around that point
function usePoint(p) {
  const kind = picking; stopPicking();
  setCamera(cam.position.clone(), p); clearPreset(); // the camera turns towards the point
}
addEventListener('keydown', e => { if (e.key === 'Escape' && (picking || handles || editing) && !menuOpen() && !gsel.on) clearHandles(); });

// Moves made by hand: keyframes taken from the camera as it is in the viewer.
const unwrap = keys => keys.forEach((k, i) => { if (i) k.az += Math.round((keys[i - 1].az - k.az) / 360) * 360; });
// A ready-made move becomes a move of your own as soon as one of its frames is changed.
function ensureCustom() {
  if (move.custom) return;
  const name = t('mv_' + move.id), keys = toCustom(move), s = sel, old = mkey(move);
  setMove({ name: '', keys }); useMove('new', { copy: old }); $('mvName').value = name; sel = s; backToFrame();
}
// After an edit the clips around the changed frame are played, to see what changed.
const around = i => [Math.max(0, i - 1), Math.min(lastKey(), i + 1)];
function editKeys(change, range = () => around(sel)) {
  if (!model) return; stopMove(); stopPicking(); ensureCustom(); change(); unwrap(move.keys);
  drawMove(); playRange(...range());
}
$('mvNew').onclick = () => setMove({ name: '', keys: [] });
$('keyAdd').onclick = () => editKeys(() => {
  const i = sel >= 0 ? sel + 1 : move.keys.length;
  move.keys.splice(i, 0, keyFromCamera(move.keys[i - 1])); keysInsert(i, move.keys.length - 1); sel = i;
  posed.forEach(g => { if (groups.includes(g)) setKey(g, i, 1, move.keys.length - 1); }); posed.clear();
});
$('keyUpdate').onclick = () => editKeys(() => { if (sel >= 0) move.keys[sel] = keyFromCamera(move.keys[sel - 1]); });
$('keyDel').onclick = () => editKeys(() => { if (sel < 0 || move.keys.length <= 2) return; move.keys.splice(sel, 1); keysRemove(sel, move.keys.length - 1); sel = Math.min(sel, lastKey()); });
$('aimPick').onclick = () => startPicking('aim');

// "My moves", kept in this browser like the saved views; export / import to share.
const MKEY = 'viewer3d.moves';
let mine = []; try { mine = JSON.parse(localStorage.getItem(MKEY)) || []; } catch (e) {}
mine = mine.filter(validMove);
function storeMine() { try { localStorage.setItem(MKEY, JSON.stringify(mine)); } catch (e) {} drawMine(); }
function drawMine() {
  const box = $('myMoves'); box.innerHTML = ''; box.dataset.empty = t('mvNone');
  mine.forEach((m, i) => {
    const row = document.createElement('div'); row.className = 'viewrow';
    const go = document.createElement('button'); go.className = 'go'; go.textContent = go.title = m.name;
    go.classList.toggle('on', move.custom && move.from === m.name);
    go.onclick = () => { setMove(m); playMove(); };
    const del = document.createElement('button'); del.className = 'del'; del.textContent = '✕'; del.title = del.ariaLabel = t('viewDel');
    del.onclick = () => { mine.splice(i, 1); dropMove('c:' + m.name); if (move.from === m.name) move.from = null; storeMine(); };
    row.append(go, del); box.append(row);
  });
  $('mvExport').hidden = !mine.length;
}
$('mvSave').onclick = () => {
  if (!move.custom) return;
  if (move.keys.length < 2) { $('mvMsg').textContent = t('keyFew'); return; }
  let name = $('mvName').value.trim();
  if (!name) { let n = mine.length + 1; while (mine.some(m => m.name === `${t('mvAuto')} ${n}`)) n++; name = `${t('mvAuto')} ${n}`; }
  const old = mkey(move); move.name = move.from = name; $('mvName').value = name; $('mvMsg').textContent = ''; useMove('c:' + name, { copy: old });
  mine = mine.filter(m => m.name !== name); mine.push({ name, keys: move.keys.map(k => ({ ...k, t: [...k.t] })) }); storeMine();
};
$('mvName').onkeydown = e => { if (e.key === 'Enter') $('mvSave').click(); };
$('mvExport').onclick = () => download(new Blob([JSON.stringify({ viewer3d: 1, moves: mine }, null, 1)], { type: 'application/json' }), 'viewer3d_moves.json');
$('mvImport').onclick = () => $('mvFile').click();
$('mvFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) addMoves(await readJson(f)); };
// Adds the moves found in an exported file; true when there were some.
function addMoves(d) {
  const list = (d && (Array.isArray(d.moves) ? d.moves : [])).filter(validMove);
  $('mvMsg').textContent = list.length ? '' : t('mvBad');
  list.forEach(m => { const name = m.name.trim().slice(0, 40); mine = mine.filter(o => o.name !== name); mine.push({ name, keys: m.keys.map(({ az, el, d, t }) => ({ az, el, d, t })) }); });
  if (list.length) storeMine();
  return list.length > 0;
}

// Markers on the stage: where the camera aims at each keyframe (never in the exported images).
function drawMarks() {
  const box = $('marks'), show = model && panel === 'video' && !playing() && move.keys.length;
  box.hidden = !show; if (!show) return;
  const W = $('stage').clientWidth, H = $('stage').clientHeight, pts = aimedPoints(move);
  while (box.children.length > pts.length) box.lastChild.remove();
  while (box.children.length < pts.length) box.append(document.createElement('b'));
  pts.forEach((p, i) => {
    const b = box.children[i], v = p.project(cam);
    b.hidden = v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2;
    b.textContent = i + 1; b.className = i === 0 ? 'first' : i === pts.length - 1 ? 'last' : '';
    b.style.left = (v.x + 1) / 2 * W + 'px'; b.style.top = (1 - v.y) / 2 * H + 'px';
  });
}
afterDraw.push(drawMarks);
$('movePlay').onclick = () => { if (playing()) stopMove(); else playMove(); };
renderer.domElement.addEventListener('pointerdown', () => { if (playing()) stopMove(); });
renderer.domElement.addEventListener('wheel', () => { if (playing()) stopMove(); }, { passive: true });
// Three buttons: the keyframes (with their masks), the reference video alone, or everything; always in one .zip.
seg('videoSizes', VIDEO_SIZES, videoSide, v => { videoSide = v; });
async function exportMove(wantFrames, wantVideo) {
  if (!model || move.keys.length < 2) return;
  stopMove(); exportButtons.forEach(id => $(id).disabled = true);
  try {
    const names = [], files = [], base = `${baseName()}_${moveId(move)}`;
    const sc = await scaleImage(longSide); if (sc) files.push({ name: `${baseName()}_scale.jpg`, blob: sc });
    if (wantFrames) for (let i = 0; i < move.keys.length; i++) {
      toKey(i);
      const { blob, mask, bw, alpha } = await snapshot(longSide, true);
      const stem = `${base}_${i + 1}`, name = `${stem}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;
      files.push({ name, blob }, { name: `${stem}_mask.png`, blob: mask }, { name: `${stem}_mask_bw.png`, blob: bw }); names.push(name);
      const col = await coloredShot(longSide); if (col) files.push({ name: `${stem}_colors.${col.type === 'image/png' ? 'png' : 'jpg'}`, blob: col });
      if (alpha) files.push({ name: `${stem}_mask_alpha.png`, blob: alpha });
    }
    let video = null;
    if (wantVideo && videoSupported()) {
      const msg = p => { $('moveMsg').textContent = t('moveVideo').replace('{p}', Math.round(p * 100)); };
      msg(0);
      try {
        const r = await recordMove(move, videoSide, msg);
        if (r) { video = { ...r, name: `${base}_video.mp4` }; files.push({ name: video.name, blob: r.blob }); }
      } catch (e) { console.error(e); }
    }
    let archive = '';
    if (files.length) { archive = `${base}_${wantFrames ? wantVideo ? 'all' : 'frames' : 'video'}.zip`; download(await zip(files), archive); }
    const key = !wantFrames ? (video ? 'xVideoDone' : 'xNoVideo') : !wantVideo ? 'xFramesDone' : video ? 'moveDone' : 'moveNoVideo';
    $('moveMsg').textContent = t(key).replace('{n}', names.length) + (archive ? ` (${archive})` : '');
  } finally { exportButtons.forEach(id => $(id).disabled = false); sel = -1; drawMove(); }
}
$('expFrames').onclick = () => exportMove(true, false);
$('expVideo').onclick = () => exportMove(false, true);
$('expEvery').onclick = () => exportMove(true, true);

// ---------- saving the image
// Option: with the Render style, the exports also hold the same image with a colour for every part (for whoever has to understand the parts; the grey one is the one for the generator).
let withColors = false;
['expColors', 'expColorsV'].forEach(id => { $(id).onchange = e => { withColors = e.target.checked; $('expColors').checked = $('expColorsV').checked = withColors; }; });
async function coloredShot(side) {
  if (!withColors || view.style !== 'shaded') return null;
  view.style = 'parts'; applyMaterials();
  try { return (await snapshot(side, false)).blob; } finally { view.style = 'shaded'; applyMaterials(); }
}
seg('sizes', [2000, 3000, 4000].map(v => ({ v, label: v + ' px' })), longSide, v => { longSide = v; });
$('save').onclick = async () => {
  if (!model) return;
  $('save').disabled = true;
  try {
    const { blob, mask, bw, alpha, W, H } = await snapshot(longSide, true);
    const tag = { shaded: 'POV', depth: 'depth', lines: 'lines', parts: 'colors' }[view.style], stem = `${withView(baseName())}_${tag}`;
    const files = [{ name: `${stem}.${blob.type === 'image/png' ? 'png' : 'jpg'}`, blob }, { name: `${stem}_mask.png`, blob: mask }, { name: `${stem}_mask_bw.png`, blob: bw }];
    if (alpha) files.push({ name: `${stem}_mask_alpha.png`, blob: alpha });
    const col = await coloredShot(longSide); if (col) files.push({ name: `${stem}_colors.${col.type === 'image/png' ? 'png' : 'jpg'}`, blob: col });
    const sc = await scaleImage(longSide); if (sc) files.push({ name: `${baseName()}_scale.jpg`, blob: sc });
    download(await zip(files), `${stem}.zip`);
    $('savemsg').textContent = `${t('savedMsg')}${stem}.zip (${W} × ${H} px)`;
  } finally { $('save').disabled = false; }
};

// ---------- tabs: Model (look, position, parts) and Create (image, video, in a photo); help on the side
let panel = 'file'; // 'file' (no model yet), 'model', 'photo' | 'video' | 'scene' (the Create modes) or 'help'
let mode = 'photo'; // the Create mode last used
const TAB = { file: '', model: 'model', photo: 'create', video: 'create', scene: 'create', help: 'help' };
const tabButtons = [...document.querySelectorAll('[data-tab]')], modeButtons = [...document.querySelectorAll('#modes button')];
function showPanel(id) {
  if (id === 'create') id = mode;
  if (['photo', 'video', 'scene'].includes(id)) mode = id;
  if (panel === 'video' && id !== 'video') { stopMove(); partsStatic(); } // outside the video: the amounts of the Model tab
  if (id !== 'model' && gsel.on) { endSelect(); rotateBack(); }
  if (id !== panel) { editing = null; handles = false; stopPicking(); deselect(); } // leaving a tab leaves nothing chosen
  panel = id; setSceneMode(id === 'scene');
  const shown = id === 'model' ? ['look', 'product', 'parts'] : [id];
  document.querySelectorAll('#scroll .pane').forEach(p => p.hidden = !shown.includes(p.id.slice(2)));
  if (id === 'photo' || id === 'video') $('p-' + id).prepend($('framing')); // the framing block is shared by both modes
  tabButtons.forEach(b => b.classList.toggle('on', b.dataset.tab === TAB[id]));
  modeButtons.forEach(b => b.classList.toggle('on', b.dataset.mode === id));
  $('modes').hidden = TAB[id] !== 'create';
  side.dataset.tab = TAB[id]; side.dataset.mode = id; if (id === 'video') queueThumbs(); $('scroll').scrollTop = 0;
  drawGroups(); invalidate();
}
tabButtons.forEach(b => b.onclick = () => showPanel(b.dataset.tab === 'help' && panel === 'help' ? (model ? 'model' : 'file') : b.dataset.tab));
modeButtons.forEach(b => b.onclick = () => showPanel(b.dataset.mode));
Object.entries(LANGS).forEach(([k, n]) => $('lang').add(new Option(n, k)));
$('lang').onchange = e => { setLang(e.target.value); labels(); };
function labels() {
  document.documentElement.lang = getLang(); $('lang').value = getLang();
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = t(e.dataset.t));
  document.querySelectorAll('[data-tp]').forEach(e => e.placeholder = t(e.dataset.tp));
  document.querySelectorAll('[data-ttl]').forEach(e => e.title = t(e.dataset.ttl));
  document.querySelectorAll('[data-preset]').forEach(b => b.textContent = t('presets')[b.dataset.preset]);
  $('name').textContent = fileName || t('noModel');
  $('load').textContent = t(model ? 'loadOther' : 'load');
  $('expand').textContent = t(expanded ? 'collapse' : 'expand');
  $('parts').dataset.empty = t('partsEmpty');
  buildHelp();
  $('savemsg').textContent = t('saveHint'); $('viewMsg').textContent = '';
  $('moveMsg').textContent = t('moveHint'); $('mvMsg').textContent = '';
  $('helpBtn').title = t('tabHelp');
  relabelParts(); drawViews(); drawMine(); relabelCube(); drawMove(); drawControls(); showPanel(panel);
}

// ---------- help page: Basics / Model / Create / Menu, sections that open one at a time
let helpTab = 'base';
function buildHelp() {
  const h = $('help'); h.innerHTML = t('help');
  const part = d => { const n = (d.querySelector('h3')?.textContent.match(/^(\d+)/) || [])[1]; return !n || n === '1' || n === '2' ? 'base' : n === '10' ? 'menu' : n === '11' ? 'keys' : ['4', '5', '6'].includes(n) ? 'model' : 'create'; };
  const secs = [...h.children]; h.innerHTML = '';
  const tabs = document.createElement('div'); tabs.className = 'seg'; h.append(tabs);
  const wrap = document.createElement('div'); wrap.className = 'helplist'; h.append(wrap);
  secs.forEach((d, i) => {
    const det = document.createElement('details'); det.dataset.part = part(d); det.name = 'help';
    const sum = document.createElement('summary'); sum.textContent = d.querySelector('h3').textContent; d.querySelector('h3').remove();
    det.append(sum, ...d.childNodes); wrap.append(det);
  });
  const show = k => {
    helpTab = k; [...tabs.children].forEach(b => b.classList.toggle('on', b.dataset.k === k));
    let first = true; wrap.querySelectorAll('details').forEach(d => { d.hidden = d.dataset.part !== k; d.open = false; if (!d.hidden && first) { d.open = true; first = false; } });
  };
  [['base', 'hBase'], ['model', 'hModel'], ['create', 'hCreate'], ['menu', 'hMenu'], ['keys', 'hKeys']].forEach(([k, key]) => {
    const b = document.createElement('button'); b.textContent = t(key); b.dataset.k = k; b.onclick = () => show(k); tabs.append(b);
  });
  show(helpTab);
}

// ---------- start
bindScene({ base: () => withView(baseName()), file: () => fileName, download });
labels(); lookChanged(); overlay(); resize();
new THREE.Box3(new THREE.Vector3(-.1, 0, -.1), new THREE.Vector3(.1, .3, .1)).getBoundingSphere(sphere);
place(view.dir);

// ---------- right-click menu on the model (menu.js): what it does in this program
initMenu({
  stage: $('stage'), canvas: renderer.domElement,
  canUse: () => !!model && !gsel.on && !picking && panel !== 'file',
  panel: () => panel,
  frameHere: () => panel === 'video' && sel >= 0 && moving().length > 0,
  newGroup: mesh => { if (!model) return; if (panel === 'help') showPanel('model'); editing = null; stopPicking(); startSelect(null); if (mesh) { if (selectedCount() > 1 && isSelected(mesh)) toggleMeshes(selectedMeshes()); else toggleMesh(mesh); } rotateBack(); drawGroups(); $('grpName').focus(); },
  // Pivot works on any group: a still one becomes a free move at once; a door, flap or drawer asks first.
  // A free move keeps its pivot: the rings come back around it at once (Movement > Change the pivot to choose another point).
  pivot: g => {
    if (!g) return;
    if (g.kind === 'free') { hmode = 'rotate'; editGroup(g, true); return; }
    if (panel === 'video' && g.kind === 'none') zeroKeys(g, move.keys.length);
    setKind(g, 'free');
    editGroup(g, false); startPicking('pivot');
  },
  pivotPick: g => { if (g && g.kind === 'free') { editGroup(g, false); startPicking('pivot'); } },
  pivotCentre: g => { if (g && g.kind === 'free') { resetPivot(g); hmode = 'rotate'; editGroup(g, true); } },
  pivotDot: g => showPivotDot(g && g.kind === 'free' ? g : editing && editing.kind === 'free' && !gsel.on ? editing : null), // the ball while the pointer is on Pivot in the menu
  handles: (g, mode) => { if (!g) return; if (mode) hmode = mode; editGroup(g, !!mode); }, // the arrows of a free move, from the menu
  newFrame: () => $('keyAdd').click(),
  // In the Video a group that starts to move begins at rest in every frame; the frame you work on is then set by hand.
  prepKind: (g, k) => { if (panel === 'video' && g.kind === 'none' && k !== 'none') zeroKeys(g, move.keys.length); },
  restGroup: g => { restGroup(g); backToFrame(); },
  restMove: () => resetMove(),
  showAll: () => { showAll(); groups.forEach(g => { if (g.hidden) setHidden(g, false); }); },
  amountOf: g => panel === 'video' && sel >= 0 ? valueAt(g, sel, move.keys.length - 1) : g.amount,
  setAmountOf: (g, a) => {
    if (panel === 'video' && sel >= 0) { const n = move.keys.length - 1; setKey(g, sel, a, n); partsAt(sel, n); queueThumbs(); drawVideoParts(); }
    else { setAmount(g, a); drawGroups(); }
  },
  reapply: () => { if (panel === 'video' && sel >= 0) partsAt(sel, move.keys.length - 1); }, // the video shows the amounts of its keyframe
  refresh: () => { drawGroups(); if (panel === 'video') queueThumbs(); invalidate(); }
});

// ---------- undo / redo (history.js): the state is everything the person changes except the camera
const moveState = () => move.custom ? { c: 1, name: move.name, from: move.from, keys: move.keys } : { id: move.id };
function docRead() {
  if (!model) return '';
  return JSON.stringify({ m: getModelState(), g: getGroupState(), v: views, mv: mine, mo: moveState(), sc: getSceneState() });
}
function docWrite(str) {
  const d = str ? JSON.parse(str) : null; if (!d || !model) return;
  stopMove(); stopPicking(); editing = null; handles = false; deselect();
  if (gsel.on) { endSelect(); rotateBack(); }
  setModelState(d.m);
  setGroupState(d.g);
  views = d.v; mine = d.mv;
  if (d.mo.c) { move = { custom: true, name: d.mo.name, from: d.mo.from, keys: d.mo.keys }; mark($('moves'), null); }
  else { move = MOVES.find(m => m.id === d.mo.id) || MOVES[0]; markValue('moves', MOVES.indexOf(move)); }
  $('mvName').value = move.custom ? move.name : '';
  useMove(mkey(move)); // the parts' amounts of this camera move
  if (sel > lastKey()) sel = lastKey();
  setSceneState(d.sc);
  markValue('expModes', explodeMode());
  storeViews(); storeMine();
  applyExplode(); drawMove(); backToFrame(); invalidate();
}
function drawHist() { $('undoBtn').disabled = !canUndo(); $('redoBtn').disabled = !canRedo(); }
$('undoBtn').onclick = () => { undo(); };
$('redoBtn').onclick = () => { redo(); };
initHistory({ read: docRead, write: docWrite, redraw: drawHist });
