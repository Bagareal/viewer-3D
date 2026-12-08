// Right-click menu on the model: a ring of actions around the pointer (new group, groups, movement,
// pivot, opacity, interior light, solo, hide, show all). Items with options open them on the side as
// soon as the pointer is over them. It acts on the group of the part under the pointer or on the part
// alone (the switch in the middle), in every mode (Model, Packshot, Photo, Video).
import { ao, invalidate } from './viewer.js';
import { model, meshAt, pick, unitOf, partName, opacityOf, setOpacityOf, darkOf, setDarkOf, setVisible, isolate, resetOpacity, selectedMeshes, selectedCount, isSelected } from './model.js';
import { groups, groupOf, setKind, setHidden, addToGroup, addMeshesToGroup, removeFromGroup, KINDS } from './poses.js';
import { t } from './i18n.js';

const $ = id => document.getElementById(id);
const R = 132; // outer radius of the ring of wedges, in px
const RI = 56, LR = 94; // inner radius of the wedges, and the distance from the middle where each icon and name sit
const wedge = i => { // path of one wedge (ten, from the top), in a box of 2R x 2R whose middle is the menu's middle
  const a = (-90 + 36 * i) * Math.PI / 180, d = Math.PI / 10 - 0.035, pt = (r, t) => [R + r * Math.cos(t), R + r * Math.sin(t)].map(v => v.toFixed(1)).join(' ');
  return `M${pt(R, a - d)}A${R} ${R} 0 0 1 ${pt(R, a + d)}L${pt(RI, a + d)}A${RI} ${RI} 0 0 0 ${pt(RI, a - d)}Z`;
};
const SVG = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  groups: '<rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="13" width="8" height="7" rx="1"/><path d="M11 8h4v5"/>',
  move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  pivot: '<circle cx="12" cy="12" r="4"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  op: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16M12 4a8 8 0 010 16"/>',
  light: '<circle cx="12" cy="10" r="4"/><path d="M9 17h6M10 20h4M12 2v2M4 10H2M22 10h-2"/>',
  solo: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>',
  hide: '<path d="M3 3l18 18M10 6a9 9 0 0111 6 9 9 0 01-3 3.5M6 8a9 9 0 00-3 4 9 9 0 0011 6"/>',
  all: '<circle cx="12" cy="12" r="3"/><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/>',
  frame: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M12 9v6M9 12h6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>'
};

let ctx = null, box = null, S = null; // S: what the menu is open on
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// S.multi: the right click is on one of several chosen parts (Ctrl / Shift + click): the menu acts on all of them.
const chosen = () => [...new Set(selectedMeshes().flatMap(unitOf))];
const targetMeshes = () => S.scope === 'group' && S.g ? S.g.meshes : S.multi ? chosen() : S.mesh ? unitOf(S.mesh) : [];
const nameOf = () => S.scope === 'group' && S.g ? S.g.name : S.multi ? t('opMany').replace('{n}', selectedCount()) : partName(S.mesh);
const pct = a => Math.round(a * 100) + '%';

export function initMenu(c) {
  ctx = c;
  box = el('div'); box.id = 'rmenu'; box.hidden = true; ctx.stage.append(box);
  const cv = ctx.canvas; let down = null;
  cv.addEventListener('pointerdown', e => { down = e.button === 2 ? { x: e.clientX, y: e.clientY } : null; });
  cv.addEventListener('pointerup', e => {
    if (e.button === 2 && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) open(e.clientX, e.clientY);
    down = null;
  });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  box.addEventListener('contextmenu', e => e.preventDefault());
  // outside the ring: a left click closes it, a right click moves it there
  box.addEventListener('pointerdown', e => { if (e.target === box) down = e.button === 2 ? { x: e.clientX, y: e.clientY } : null; });
  box.addEventListener('pointerup', e => {
    if (e.target !== box) return;
    const was = down; down = null; close();
    if (e.button === 2 && was && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 5) open(e.clientX, e.clientY);
  });
  box.addEventListener('wheel', close, { passive: true });
  addEventListener('keydown', e => { if (e.key === 'Escape' && S) close(); });
}
export const menuOpen = () => !!S;
export function close() { S = null; ctx?.pivotDot?.(null); if (box) { box.hidden = true; box.innerHTML = ''; } }

function open(x, y) {
  if (!model || !ctx.canUse()) return;
  const mesh = meshAt(x, y), multi = !!mesh && selectedCount() > 1 && isSelected(mesh);
  if (mesh && !multi) pick(x, y); // the part is also chosen in the list (on one of several chosen parts the choice stays)
  const gs = multi ? new Set(selectedMeshes().map(groupOf)) : null; // several parts: a group only when they all belong to the same one
  const g = multi ? (gs.size === 1 ? [...gs][0] || null : null) : mesh ? groupOf(mesh) : null, r = ctx.stage.getBoundingClientRect(), m = R + 40;
  const clamp = (v, size) => size < 2 * m ? size / 2 : Math.max(m, Math.min(size - m, v));
  S = { mesh, multi, g, scope: g ? 'group' : 'piece', cx: clamp(x - r.left, r.width), cy: clamp(y - r.top, r.height), fly: null, mode: 'go' };
  box.hidden = false; render(true);
}

// ---------- the ring
function items() {
  const g = S.scope === 'group' ? S.g : null, any = targetMeshes().length > 0, video = ctx.panel() === 'video';
  return [
    { id: 'new', ic: 'plus', lb: t('mNew'), on: true, act: () => ctx.newGroup(S.mesh) },
    { id: 'groups', ic: 'groups', lb: t('mGroups'), on: groups.length > 0, fly: flyGroups },
    { id: 'move', ic: 'move', lb: t('mMove'), on: !!g, fly: flyMove, act: g && g.kind === 'free' ? () => ctx.handles(g, 'translate') : null, why: 'mNeedGroup' }, // a click on a free move: the arrows, menu closed
    { id: 'pivot', ic: 'pivot', lb: t('mPivot'), on: !!g, fly: flyPivot, act: () => ctx.pivot(g), why: 'mNeedGroup' }, // a click: the rings; hover: the pivot's own menu
    { id: 'op', ic: 'op', lb: t('mOpacity'), on: any, fly: flyOpacity },
    { id: 'light', ic: 'light', lb: t('mLight'), on: any, fly: flyLight },
    { id: 'solo', ic: 'solo', lb: t('mSolo'), on: any, act: () => isolate(targetMeshes()) },
    { id: 'hide', ic: 'hide', lb: t('mHide'), on: any, act: () => g ? setHidden(g, true) : setVisible(targetMeshes(), false) },
    video ? { id: 'frame', ic: 'frame', lb: t('mFrame'), on: true, act: () => ctx.newFrame() }
      : { id: 'all', ic: 'all', lb: t('mShowAll'), on: true, act: () => ctx.showAll() },
    { id: 'cancel', ic: 'x', lb: t('mCancel'), on: true, act: () => {} }
  ];
}
function render(anim) {
  const keepFly = S.fly; box.innerHTML = '';
  const wrap = el('div', 'rm-wrap'); wrap.style.left = S.cx + 'px'; wrap.style.top = S.cy + 'px';
  // Inside the fan (the hub and the space between it and the buttons) the side menu closes and the ring is back to normal.
  const calm = () => { if (!S.fly) return; S.fly = null; hideFly(); ctx.pivotDot?.(null); wrap.querySelectorAll('.rm-it.on').forEach(o => o.classList.remove('on')); wrap.classList.remove('rm-flying'); };
  const core = el('div', 'rm-core'); core.onmouseenter = calm; wrap.append(core);
  wrap.append(el('div', 'rm-ring'));
  // the middle: group or part (when the part is in a group), else its name
  const hub = el('div', 'rm-hub');
  if (S.g) {
    [['group', t('mGroup')], ['piece', t('mPiece')]].forEach(([k, lb]) => {
      const b = el('button', S.scope === k ? 'on' : '', lb); b.onclick = () => { if (S.scope !== k) { S.scope = k; S.fly = null; render(); } }; hub.append(b);
    });
  } else hub.append(el('span', '', S.mesh ? t('mPiece') : t('mNothing')));
  hub.onmouseenter = calm; wrap.append(hub);
  const tag = S.scope === 'group' && S.g ? `${S.g.name} · ${t('mPieces').replace('{n}', S.g.meshes.length)}` : S.mesh ? nameOf() : '';
  if (tag) { const tg = el('div', 'rm-tag', tag); tg.title = tag; wrap.append(tg); }
  const list = items(), pos = [];
  list.forEach((it, i) => {
    const a = (-90 + 36 * i) * Math.PI / 180, x = Math.round(R * Math.cos(a)), y = Math.round(R * Math.sin(a)); pos.push([x, y]);
    const b = el('button', 'rm-it' + (it.on ? '' : ' rm-off')), lx = Math.round(R + LR * Math.cos(a)), ly = Math.round(R + LR * Math.sin(a));
    b.innerHTML = `<svg class="rm-sh" viewBox="0 0 ${2 * R} ${2 * R}">${!it.on && it.why ? `<title>${t(it.why)}</title>` : ''}<path d="${wedge(i)}"/></svg>` +
      `<div class="rm-lb" style="left:${lx - 28}px;top:${ly - 22}px">${SVG(ICON[it.ic])}<span>${it.id === 'new' ? it.lb.replace(' ', '<br>') : it.lb}</span></div>`; // New group is on two lines
    if (anim) { b.classList.add('rm-in'); b.style.animationDelay = i * 18 + 'ms'; }
    b.onmouseenter = () => {
      ctx.pivotDot?.(it.id === 'pivot' && it.on && S.scope === 'group' ? S.g : null); // the saved pivot shows while the pointer is on Pivot
      wrap.querySelectorAll('.rm-it.on').forEach(o => o.classList.remove('on'));
      if (it.on && it.fly) { b.classList.add('on'); S.fly = it.id; showFly(it, pos[i]); } else { S.fly = null; hideFly(); }
      wrap.classList.toggle('rm-flying', !!S.fly); // the rest of the ring fades while a side menu is open
    };
    if (it.on && it.act) b.onclick = () => { it.act(); close(); ctx.refresh(); };
    else if (it.on && it.fly) b.onclick = () => { b.onmouseenter(); };
    wrap.append(b);
    if (keepFly === it.id && it.on) { b.classList.add('on'); wrap.classList.add('rm-flying'); queueMicrotask(() => S && showFly(it, pos[i])); }
  });
  box.append(wrap);
}

// ---------- the options on the side
let flyEl = null;
let stubEl = null;
function hideFly() { if (flyEl) { flyEl.remove(); flyEl = null; } if (stubEl) { stubEl.remove(); stubEl = null; } }
function showFly(it, [px, py]) {
  hideFly(); S.mode = 'go'; S.flyAt = [px, py];
  const f = el('div', 'rm-fly'); flyEl = f; box.append(f);
  it.fly(f); placeFly(f, [px, py]);
}
// The card sits just outside its button, on the line from the middle of the menu through the button: under
// Interior light it is below, centred on it; at the top right it is up and to the right. Kept inside the view.
function placeFly(f, [px, py]) {
  const W = box.clientWidth, H = box.clientHeight, w = f.offsetWidth, h = f.offsetHeight, gap = 14;
  const ux = px / R, uy = py / R, out = R + 6 + gap;
  const ax = S.cx + ux * out, ay = S.cy + uy * out; // the point just beyond the button
  const sx = Math.max(-1, Math.min(1, ux / .5)), sy = Math.max(-1, Math.min(1, uy / .5)); // 0 = centred on the button, +-1 = beside it
  let left = ax + sx * w / 2 - w / 2, top = ay + sy * h / 2 - h / 2;
  f.style.left = Math.round(Math.max(6, Math.min(W - w - 6, left))) + 'px';
  f.style.top = Math.round(Math.max(6, Math.min(H - h - 6, top))) + 'px';
  // a short line from the ring to the card, along the same radius
  if (stubEl) stubEl.remove();
  stubEl = el('div', 'rm-stub'); stubEl.style.left = S.cx + ux * (R + 6) + 'px'; stubEl.style.top = S.cy + uy * (R + 6) + 'px';
  stubEl.style.width = gap + 1 + 'px'; stubEl.style.transform = `rotate(${Math.atan2(uy, ux)}rad)`; box.append(stubEl);
}
const redoFly = () => { if (flyEl) { const it = items().find(i => i.id === S.fly); if (it) { flyEl.innerHTML = ''; it.fly(flyEl); placeFly(flyEl, S.flyAt); } } };
function row(f, text, o = {}) {
  const b = el('button', 'rm-row' + (o.on ? ' on' : '')); b.append(el('span', '', text));
  if (o.right) b.append(el('span', 'rm-r', o.right));
  if (o.off) b.disabled = true; else b.onclick = o.click; f.append(b); return b;
}
function head(f, text) { f.append(el('div', 'rm-head', text)); }
function slider(f, label, value, oninput, disabled) {
  const w = el('div', 'rm-sl'), top = el('div', 'rm-sltop'), l = el('span', '', label), v = el('span', 'rm-val', pct(value));
  top.append(l, v);
  const r = el('input'); r.type = 'range'; r.min = 0; r.max = 100; r.value = Math.round(value * 100); r.disabled = !!disabled;
  r.oninput = () => { v.textContent = r.value + '%'; oninput(r.value / 100); };
  w.append(top, r); f.append(w); return { r, v };
}

function flyMove(f) {
  const g = S.g; if (!g) return;
  head(f, g.name);
  KINDS.forEach(k => row(f, t('k_' + k), { on: g.kind === k, right: g.kind === k ? '✓' : '', click: () => { ctx.prepKind(g, k); setKind(g, k); ctx.handles(g, k === 'free' ? 'translate' : null); ctx.reapply(); ctx.refresh(); if (k === 'free') close(); else render(); } })); // the ring is drawn again: Pivot is on for a free move
  const here = ctx.frameHere();
  slider(f, here ? t('mAmountHere') : t('mAmount'), ctx.amountOf(g), a => ctx.setAmountOf(g, a), g.kind === 'none' || g.kind === 'free');
  if (g.kind === 'free') { // the 3D handle of a free move: arrows or rings around the pivot it already has, or a new pivot
    f.append(el('div', 'rm-sep'));
    row(f, t('mHandMove'), { click: () => { ctx.handles(g, 'translate'); close(); } });
    row(f, t('mHandRot'), { click: () => { ctx.handles(g, 'rotate'); close(); } });
  }
  f.append(el('div', 'rm-sep'));
  row(f, t('mBack'), { off: g.kind === 'none', click: () => { ctx.restGroup(g); close(); ctx.refresh(); } });
  if (ctx.panel() === 'video') row(f, t('mBackMove'), { click: () => { ctx.restMove(); close(); ctx.refresh(); } });
  f.append(el('div', 'rm-head', t(ctx.panel() === 'video' ? 'mBackHintV' : 'mBackHint')));
}
function flyPivot(f) {
  const g = S.g; if (!g) return;
  head(f, g.name);
  if (g.kind === 'free') {
    row(f, t('mPivotRings'), { click: () => { ctx.pivot(g); close(); } });
    row(f, t('mPivotNew'), { click: () => { ctx.pivotPick(g); close(); } });
    row(f, t('mPivotCentre'), { off: !g.free?.own, click: () => { ctx.pivotCentre(g); close(); } });
    f.append(el('div', 'rm-head', t(g.free?.own ? 'pivOwn' : 'pivCentre')));
  } else row(f, t('mPivotNew'), { click: () => { ctx.pivot(g); close(); } });
}
function flyOpacity(f) {
  const ms = targetMeshes();
  head(f, nameOf());
  slider(f, t('mOpacity'), opacityOf(ms), v => setOpacityOf(ms, v));
  row(f, t('mAllOpaque'), { click: () => { resetOpacity(); redoFly(); } });
}
function flyLight(f) {
  const ms = targetMeshes(), v = darkOf(ms);
  head(f, nameOf());
  const seg = el('div', 'rm-seg');
  [[0, t('mLightOn')], [1, t('mLightOff')]].forEach(([k, lb]) => {
    const b = el('button', (k === 0) === (v <= 0) ? 'on' : '', lb); b.onclick = () => { setDarkOf(ms, k); redoFly(); }; seg.append(b);
  });
  f.append(seg);
  slider(f, t('mDark'), v, a => setDarkOf(ms, a));
  const w = el('div', 'rm-sl'), top = el('div', 'rm-sltop'), val = el('span', 'rm-val', ao.r.toFixed(1) + '%');
  top.append(el('span', '', t('mRadius')), val);
  const r = el('input'); r.type = 'range'; r.min = 2; r.max = 100; r.value = Math.round(ao.r * 10);
  r.oninput = () => { ao.r = r.value / 10; val.textContent = ao.r.toFixed(1) + '%'; $('darkR').value = r.value; $('darkRVal').textContent = ao.r.toFixed(1) + '%'; invalidate(); };
  w.append(top, r); f.append(w);
}
function flyGroups(f) {
  const adding = S.mode === 'add' && S.mesh;
  head(f, adding ? t(S.multi ? 'mAddToMany' : 'mAddTo').replace('{n}', selectedCount()) : t('mGoGroup'));
  groups.forEach(g => {
    const here = S.g === g;
    row(f, g.name, {
      on: !adding && here, right: t('mPieces').replace('{n}', g.meshes.length), off: adding && (S.multi ? chosen().every(m => g.meshes.includes(m)) : here),
      click: () => {
        if (adding) { if (S.multi) addMeshesToGroup(g, chosen()); else addToGroup(g, S.mesh); close(); ctx.refresh(); } // the parts stay chosen
        else { S.g = g; S.scope = 'group'; S.fly = null; render(); }
      }
    });
  });
  if (S.mesh && !adding) {
    f.append(el('div', 'rm-sep')); row(f, t(S.multi ? 'mAddToMany' : 'mAddTo').replace('{n}', selectedCount()), { right: '›', click: () => { S.mode = 'add'; redoFly(); } });
    const own = groupOf(S.mesh);
    if (S.multi) { if (chosen().some(m => groupOf(m))) row(f, t('mRemoveMany'), { click: () => { chosen().forEach(m => { const o = groupOf(m); if (o) removeFromGroup(o, m); }); close(); ctx.refresh(); } }); }
    else if (own) row(f, t('mRemove').replace('{g}', own.name), { click: () => { removeFromGroup(own, S.mesh); close(); ctx.refresh(); } });
  }
}
