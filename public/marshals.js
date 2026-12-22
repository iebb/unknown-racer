// What race control looks like from the road: the safety car with its lights, light panels round the lap, and marshals waving yellow
// flags before a car that has stopped. control.js decides, this draws.
import * as THREE from 'three';
import { merge } from './props.js';
import { buildCoupe } from './coupe.js';
import { nightify } from './night.js';
import { groundAt } from './scene.js';
import { stand } from './rivals.js';

const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), INK = 0x14191a, SIGNS = { dark: ['', '#15201c', '#15201c'], yellow: ['', '#ffd21f', '#14211d'], sc: ['SC', '#14211d', '#ffd21f'], vsc: ['VSC', '#14211d', '#ffd21f'], green: ['', '#1fc466', '#14211d'] };

/** One picture with a cell for each message of the panels. */
function sheet() {
  const names = Object.keys(SIGNS), cv = document.createElement('canvas'); cv.width = 256; cv.height = 128 * names.length; const g = cv.getContext('2d'); names.forEach((k, i) => { const [text, bg, fg] = SIGNS[k], y = i * 128; g.fillStyle = bg; g.fillRect(0, y, 256, 128); g.fillStyle = 'rgba(0,0,0,.16)'; for (let a = 0; a < 256; a += 8) g.fillRect(a, y, 1.5, 128); for (let b = 0; b < 128; b += 8) g.fillRect(0, y + b, 256, 1.5); if (text) { g.strokeStyle = fg; g.lineWidth = 9; g.strokeRect(8, y + 8, 240, 112); g.fillStyle = fg; g.font = `900 ${text.length > 2 ? 88 : 100}px "Big Shoulders", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, y + 69); } });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1, 1 / names.length); return { t, show: k => { t.offset.y = 1 - (names.indexOf(k) + 1) / names.length; } };
}
const marshalKit = () => merge([...[1, -1].map(s => [B(.17, .8, .17), 0x1f3a5c, 0, .44, s * .12]), [B(.28, .62, .46), 0xf07d1a, 0, 1.13, 0], [B(.29, .07, .47), 0xf6f6f2, 0, 1.05, 0], [B(.12, .55, .12), 0xf07d1a, 0, 1.15, -.29], [B(.12, .12, .5), 0xf07d1a, .1, 1.42, .42], [new THREE.SphereGeometry(.15, 12, 9), 0xc99873, 0, 1.6, 0], [new THREE.SphereGeometry(.165, 12, 6, 0, 6.3, 0, 1.5), 0xf6f6f2, 0, 1.63, 0], [B(.04, 1, .04), 0xd9dcdc, .18, 1.75, .68]]);

export function createMarshals(scene) {
  const group = new THREE.Group(), coupe = buildCoupe(), sc = coupe.car, at = new THREE.Object3D(), pose = new THREE.Object3D();
  sc.visible = false; group.add(sc);
  const signs = sheet(), panel = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: signs.t }), 40), box = new THREE.InstancedMesh(merge([[B(.16, 1.16, 1.86), INK, .1, 0, 0], [B(.09, 2.2, .09), 0x59646a, .14, -1.6, 0]]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), 40); panel.frustumCulled = box.frustumCulled = false; box.castShadow = true; group.add(panel, box);
  const people = new THREE.InstancedMesh(marshalKit(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), 12), flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(.95, .7, 8, 1).translate(.475, -.35, 0), new THREE.MeshStandardMaterial({ color: 0xffd21f, side: THREE.DoubleSide, roughness: .8 }), 12), wave = { value: 0 }; people.count = flags.count = 0; people.frustumCulled = flags.frustumCulled = false; people.castShadow = true;
  flags.material.onBeforeCompile = s => { s.uniforms.uWave = wave; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWave;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += sin(position.x * 7. - uWave * 13.) * .11 * position.x; transformed.y += cos(position.x * 5. - uWave * 13.) * .05 * position.x;'); }; group.add(people, flags); nightify(group); group.visible = false; scene.add(group);

  let clock = 0, of = null, was = '', until = 0, posts = '';
  const put = (mesh, k, c, i, off, up, turn = 0) => { const p = c.points[i], x = p.x - Math.sin(p.h) * off, y = p.y + Math.cos(p.h) * off; at.position.set(x, groundAt(c, i, x, y) + up, -y); at.rotation.set(0, p.h + turn, 0); at.updateMatrix(); mesh.setMatrixAt(k, at.matrix); };
  /** Light panels about every 350 m, on the outside of the road where drivers look, just behind the barrier. */
  function build(c) {
    of = c; const P = c.points, n = P.length, step = Math.max(60, Math.ceil(n / 38)); let k = 0; for (let i = 20; i < n && k < 40; i += Math.min(step, 88)) { let j = i; for (let t = 0; t < 14 && (P[j].tunnel || P[j].pit || P[j].bridge); t++) j = (j + 1) % n; const p = P[j]; if (p.tunnel || p.pit) continue; const s = (P[(j + 20) % n].k || 0) > 0 ? -1 : 1, off = s * ((s > 0 ? p.wl : p.wr) || p.e + 7) + s * .5; put(panel, k, c, j, off, 2.6, s * .16); put(box, k++, c, j, off, 2.6, s * .16); }
    panel.count = box.count = k; panel.instanceMatrix.needsUpdate = box.instanceMatrix.needsUpdate = true;
  }
  return {
    clear() { group.visible = false; of = null; was = ''; },
    update(c, dt, race) {
      group.visible = !!race; if (!race) return; if (of !== c) build(c); clock += dt; wave.value = clock; const K = race.control, blink = clock % .5 < .25;
      if (K.phase !== was) { if (K.phase === 'green' && was) until = clock + 6; was = K.phase; } signs.show(K.phase === 'green' ? (clock < until ? 'green' : 'dark') : !blink && K.phase !== 'yellow' ? 'yellow' : K.phase === 'in' ? 'sc' : K.phase === 'yellow' ? (blink ? 'yellow' : 'dark') : K.phase);
      const s = K.car; sc.visible = !!s; if (s) { stand(c, pose, s.i, s.x, s.y, s.h + s.yaw * .4); sc.position.copy(pose.position); sc.rotation.copy(pose.rotation); coupe.lights(K.lit, blink); }
      // three marshals on the way to every car that stands there
      let k = 0; const now = K.wrecks.map(w => w.q.car.i).join(); for (const w of K.wrecks) { const P = c.points, n = P.length, side = -Math.sign(w.q.car.lat) || 1; for (const back of [52, 30, 10]) { if (k >= 12) break; const i = (w.q.car.i - back + n) % n, p = P[i], room = ((side > 0 ? p.wl : p.wr) || 99) - p.e, off = side * (p.e + (room < 4.5 ? room - .7 : room < 26 ? room + .9 : 8)); if (Math.abs(off) < p.e + .5) continue;      // behind the barrier where there is room, else in front of it
          put(people, k, c, i, off, 0, Math.PI); at.position.y += 2.22; at.position.x += Math.cos(p.h + Math.PI) * .18; at.rotation.set(Math.sin(clock * 6 + k) * .5, p.h + Math.PI + Math.PI / 2 * side + Math.sin(clock * 6 + k) * .7, 0); at.updateMatrix(); flags.setMatrixAt(k++, at.matrix); } }
      people.count = flags.count = k; if (k) { flags.instanceMatrix.needsUpdate = true; if (now !== posts) people.instanceMatrix.needsUpdate = true; } posts = now;
    }
  };
}
