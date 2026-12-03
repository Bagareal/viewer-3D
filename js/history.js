// Undo / redo (Ctrl + Z, Ctrl + Y). Nothing has to be told about each action: after anything the person did
// (a click, a slider let go, a typed value), the state is read again, and when it is not the same as before,
// the one before goes on the undo list. One drag of a slider is therefore one step.
// The state is a plain string made by main.js (parts, opacity, groups, moves...); the camera is not part of it.
const LIMIT = 100;
let read = () => '', write = () => {}, redraw = () => {};
let cur = null, timer = 0, busy = false;
const undoList = [], redoList = [];

export const canUndo = () => undoList.length > 0;
export const canRedo = () => redoList.length > 0;

// A new model (or nothing yet): start again from what is there now.
export function resetHistory() {
  clearTimeout(timer); undoList.length = 0; redoList.length = 0;
  cur = read(); redraw();
}
function check() {
  clearTimeout(timer); timer = 0;
  if (busy) return;
  const s = read();
  if (cur == null) { cur = s; return; }
  if (s === cur) return;
  undoList.push(cur); if (undoList.length > LIMIT) undoList.shift();
  redoList.length = 0; cur = s; redraw();
}
function go(from, to) {
  check(); // what was just done counts first
  if (!from.length || cur == null) return false;
  busy = true;
  try { to.push(cur); const s = from.pop(); write(s); cur = read(); }
  finally { busy = false; }
  redraw(); return true;
}
export const undo = () => go(undoList, redoList);
export const redo = () => go(redoList, undoList);

const typing = el => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'file'].includes(el.type)));

// io: { read(): string, write(string), redraw() } - redraw is called when the lists change (buttons).
export function initHistory(io) {
  ({ read, write, redraw } = io);
  const later = () => { clearTimeout(timer); timer = setTimeout(check, 40); };
  ['pointerup', 'click', 'change', 'keyup'].forEach(ev => addEventListener(ev, later, true));
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || typing(document.activeElement)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
  });
}
