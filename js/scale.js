// Scale reference: a grey mannequin 175 cm tall next to the product, seen from the front, with a line at the
// mannequin's height and one at the product's. It is one more picture (_scale.jpg) in every export and never
// appears in the other images, the masks, the video or the photo scene.
// The real size of the product is not in the file: the page guesses the unit of the file (STEP: mm, GLB: m)
// and the person can correct the height; what is kept (per file name, in this browser) is the factor.
import { THREE, view, renderer, scene, holder, stand, floor, resize, invalidate } from './viewer.js';
import { model, applyMaterials, restSize, restHook } from './model.js';

const $ = id => document.getElementById(id);
export const PERSON_CM = 175;
const KEY = 'viewer3d.scale.';
let cmPerUnit = 0, fileKey = null; // centimetres per scene unit

// ---------- the real size of the product
function guess(ext) {
  const h = restSize.y, first = ['glb', 'gltf', 'obj'].includes(ext) ? 100 : 0.1; // GLB in metres, CAD and STL in millimetres
  for (const k of [first, first === 100 ? 0.1 : 100, 1, 2.54]) { const cm = h * k; if (cm >= 2 && cm <= 400) return k; }
  return first;
}
function drawField() {
  const el = $('realH'); if (!el || !(cmPerUnit > 0)) return;
  if (document.activeElement !== el) el.value = +(restSize.y * cmPerUnit).toFixed(1);
}
// Called when a file is opened.
export function initScale(name, ext) {
  fileKey = name || null; cmPerUnit = 0;
  let k = 0; if (fileKey) try { k = parseFloat(localStorage.getItem(KEY + fileKey)); } catch (e) {}
  cmPerUnit = k > 0 ? k : guess(ext);
  drawField();
}
// The person types the real height of the product as it stands now (parts at rest).
function setHeight(cm) {
  if (!(cm > 0) || !(restSize.y > 0)) return;
  cmPerUnit = cm / restSize.y;
  if (fileKey) try { localStorage.setItem(KEY + fileKey, String(cmPerUnit)); } catch (e) {}
}
restHook.fn = drawField; // the product was turned: its height in cm changes
$('realH')?.addEventListener('change', e => { setHeight(parseFloat(e.target.value)); drawField(); });
$('realH')?.addEventListener('blur', drawField);

// ---------- the mannequin: simple grey shapes, built in cm (feet on y = 0, facing +Z)
function mannequin() {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0xaeb4ba, roughness: .7, metalness: 0 });
  const add = m => { g.add(m); return m; };
  const ball = (x, y, z, rx, ry = rx, rz = rx) => { const m = add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat)); m.position.set(x, y, z); m.scale.set(rx, ry, rz); return m; };
  const limb = (a, b, ra, rb) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    const m = add(new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, d.length(), 20, 1), mat));
    m.position.copy(A).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  ball(0, 164, 0, 9, 11, 10); // head: top at 175
  limb([0, 150, 0], [0, 157, 0], 4.6, 4.2); // neck
  const torso = add(new THREE.Mesh(new THREE.CylinderGeometry(19, 15, 54, 28), mat)); torso.position.set(0, 121, 0); torso.scale.z = .55;
  ball(0, 96, 0, 16, 11, 10); // pelvis
  for (const s of [-1, 1]) {
    ball(s * 19.5, 143, 0, 6.5); // shoulder
    limb([s * 20, 143, 0], [s * 27, 115, 0], 4.6, 3.8); ball(s * 27, 115, 0, 3.9);
    limb([s * 27, 115, 0], [s * 33, 90, 0], 3.8, 3); ball(s * 33, 90, 0, 3.1);
    ball(s * 34.5, 83, 0, 3.2, 7, 2); // hand
    limb([s * 8.5, 92, 0], [s * 9.5, 50, 0], 7.4, 5.2); ball(s * 8.5, 92, 0, 7.6); ball(s * 9.5, 50, 0, 5.2); // thigh, hip, knee
    limb([s * 9.5, 50, 0], [s * 10, 9, 0], 5.2, 3.6); // shin
    ball(s * 10, 4.4, 4, 4.6, 4.4, 11.5); // foot
  }
  return g;
}

// ---------- the picture
const GREY = 0xe9e9e7, WHITE = 0xffffff, LINE = '#d6402a';
// Front view (orthographic) of the product (as it stands: parts, hidden parts, exploded view) and the mannequin side by side.
// Always the neutral grey render, whatever the Look panel says; the camera and the view of the page are put back afterwards.
export async function scaleImage(longSide) {
  if (!model || !(cmPerUnit > 0)) return null;
  const u = 1 / cmPerUnit; // scene units per cm
  const was = {
    pr: renderer.getPixelRatio(), bg: scene.background, env: scene.environmentIntensity, floorOn: floor.visible,
    style: view.style, colors: view.colors, sp: stand.position.clone(), sq: stand.quaternion.clone(), ss: stand.scale.clone()
  };
  const man = mannequin();
  try {
    stand.position.set(0, 0, 0); stand.quaternion.identity(); stand.scale.setScalar(1);
    view.style = 'shaded'; view.colors = false; applyMaterials();
    scene.environmentIntensity = 0; floor.visible = false;
    scene.background = new THREE.Color(view.bg === 'grey' ? GREY : WHITE);
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3(), b = new THREE.Box3();
    holder.traverseVisible(o => { if (o.isMesh && o.geometry.boundingBox) box.union(b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); });
    if (box.isEmpty()) return null;
    // the mannequin stands to the right of the product, 25 cm away from it
    const half = 38 * u, mx = box.max.x + 25 * u + half;
    man.scale.setScalar(u); man.position.set(mx, 0, 0); scene.add(man);
    // framing: everything with a margin, in a picture whose proportions follow the content (between 3:5 and 11:5)
    const x0 = box.min.x, x1 = mx + half, ph = PERSON_CM * u, top = Math.max(box.max.y, ph);
    let vw = (x1 - x0) * 1.3, vh = top * 1.16;
    const aspect = Math.min(2.2, Math.max(.6, vw / vh));
    if (vw / vh < aspect) vw = vh * aspect; else vh = vw / aspect;
    const max = Math.min(renderer.capabilities.maxTextureSize, 8192), N = Math.min(longSide, max);
    const W = Math.round(aspect >= 1 ? N : N * aspect), H = Math.round(aspect >= 1 ? N / aspect : N);
    // orthographic camera: no perspective, so the lines are exact whatever the depth of the product
    const dist = Math.max(vw, vh) * 10, oc = new THREE.OrthographicCamera(-vw / 2, vw / 2, vh / 2, -vh / 2, dist * .01, dist * 2);
    oc.position.set((x0 + x1) / 2, top / 2, dist); oc.lookAt((x0 + x1) / 2, top / 2, 0); oc.updateMatrixWorld(true);
    renderer.setPixelRatio(1); renderer.setSize(W, H, false);
    renderer.setRenderTarget(null); renderer.render(scene, oc);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.drawImage(renderer.domElement, 0, 0);
    // lines at the height of the mannequin and of the product, on the ground line
    const yPx = y => H / 2 - (y - top / 2) / vh * H;
    const s = Math.min(W, H), lw = Math.max(2, Math.round(s / 700)), fs = Math.round(s * .024), pad = Math.round(s * .015);
    g.font = `600 ${fs}px sans-serif`; g.textBaseline = 'bottom';
    const hline = (y, color, dash) => { g.strokeStyle = color; g.lineWidth = lw; g.setLineDash(dash ? [lw * 6, lw * 4] : []); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); };
    hline(yPx(0), '#555555', false);
    g.fillStyle = LINE;
    hline(yPx(ph), LINE, true); g.textAlign = 'right'; g.fillText(`${PERSON_CM} cm`, W - pad, yPx(ph) - lw * 2);
    hline(yPx(box.max.y), LINE, true); g.textAlign = 'left'; g.fillText(`${Math.round(box.max.y * cmPerUnit)} cm`, pad, yPx(box.max.y) - lw * 2);
    return await new Promise(res => c.toBlob(res, 'image/jpeg', .95));
  } catch (e) { console.error(e); return null; }
  finally {
    scene.remove(man); man.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } });
    stand.position.copy(was.sp); stand.quaternion.copy(was.sq); stand.scale.copy(was.ss);
    view.style = was.style; view.colors = was.colors; applyMaterials();
    scene.background = was.bg; scene.environmentIntensity = was.env; floor.visible = was.floorOn;
    renderer.setPixelRatio(was.pr);
    resize(); // size and proportions of the page's own view (its camera was not touched)
    invalidate();
  }
}
