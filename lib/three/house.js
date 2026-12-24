// =============================================================
// lib/three/house.js
// =============================================================
// The house on the homepage that opens while the page scrolls.
// Each room is one trade, and each trade finishes its job: the bath
// fills, the lamp comes on, the wall gets its colour, the mirror
// lights up, the garden grows. At the end it closes and night falls.
//
// Draws only when the scroll position changes. See OpeningHouse.tsx.
// =============================================================

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  createRenderer,
  mat,
  metal,
  mesh,
  cyl,
  round,
  slab,
  makeObject,
  studio,
  applyPalette,
} from "./objects";
import { dress, SNOW } from "./seasons";

const box = (w, h, d, r = 0.04) =>
  new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const clamp = (x) => Math.min(1, Math.max(0, x)),
  ease = (x) => {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  };
const between = (p, a, b) => ease((p - a) / (b - a));
const soft = { roughness: 0.75, clearcoat: 0 };
const put = (id, size, p, ry = 0) => {
  // one of the hero objects, scaled to a height and standing on a point
  const m = makeObject(id),
    g = new THREE.Group(),
    b = new THREE.Box3().setFromObject(m, true),
    z = b.getSize(new THREE.Vector3()),
    c = b.getCenter(new THREE.Vector3());
  m.position.sub(new THREE.Vector3(c.x, b.min.y, c.z));
  g.add(m);
  g.scale.setScalar(size / z.y);
  g.position.set(...p);
  g.rotation.y = ry;
  return g;
};

const W = 5.4,
  H = 2.2,
  D = 2.3,
  X = W / 2; // house width, storey height, depth

function facade(side) {
  // one half of the front, hinged on the outer wall
  const w = W / 2,
    g = new THREE.Group(),
    s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(w, 0);
  s.lineTo(w, 2 * H);
  s.lineTo(0, 2 * H);
  s.closePath();
  const hole = (x, y, a, b) => {
    const h = new THREE.Path();
    h.moveTo(x - a / 2, y);
    h.lineTo(x - a / 2, y + b);
    h.lineTo(x + a / 2, y + b);
    h.lineTo(x + a / 2, y);
    h.closePath();
    s.holes.push(h);
  };
  const glass = [],
    dir = -side,
    at = (x) => dir * x;
  const pane = (x, y, a, b) => {
    hole(x, y, a, b);
    const m = mesh(box(a, b, 0.03, 0.01), lamp());
    m.position.set(at(x), y + b / 2, 0);
    glass.push(m);
    g.add(m);
    for (const [dx, dy, pw, ph] of [
      [-a / 2, 0, 0.07, b + 0.07],
      [a / 2, 0, 0.07, b + 0.07],
      [0, -b / 2, a + 0.07, 0.07],
      [0, b / 2, a + 0.07, 0.07],
      [0, 0, 0.045, b],
    ])
      g.add(mesh(box(pw, ph, 0.17, 0.02), mat("white"), [at(x + dx), y + b / 2 + dy, 0.02]));
  };
  const shutters = (x, y, a, b) => {
    for (const k of [-1, 1]) {
      const q = new THREE.Group();
      q.position.set(at(x) + k * (a / 2 + 0.27), y + b / 2, 0.1);
      q.add(mesh(box(0.42, b + 0.06, 0.06, 0.02), mat("teal")));
      for (let i = 0; i < 8; i++)
        q.add(
          mesh(
            box(0.32, 0.05, 0.04, 0.015),
            mat("teal"),
            [0, -b / 2 + 0.1 + (i * (b - 0.2)) / 7, 0.04],
            [0.5, 0, 0],
          ),
        );
      g.add(q);
    }
  };
  if (side < 0) {
    // left: a window on each floor
    pane(1.35, 0.75, 0.95, 1);
    shutters(1.35, 0.75, 0.95, 1);
    g.add(mesh(box(1.25, 0.09, 0.26, 0.03), mat("white"), [at(1.35), 0.68, 0.14]));
    pane(1.35, H + 0.65, 0.95, 1.05);
    shutters(1.35, H + 0.65, 0.95, 1.05);
    g.add(mesh(box(1.25, 0.09, 0.26, 0.03), mat("white"), [at(1.35), H + 0.58, 0.14]));
    const crate = mesh(box(1, 0.2, 0.22, 0.04), mat("coral", soft), [at(1.35), H + 0.5, 0.3]);
    g.add(crate);
    for (let i = 0; i < 9; i++)
      g.add(
        mesh(new THREE.SphereGeometry(0.085 + (i % 3) * 0.015, 16, 12), mat(i % 2 ? "leaf" : "gold", soft), [
          at(0.93 + i * 0.105),
          H + 0.65 + (i % 2) * 0.05,
          0.32,
        ]),
      );
  } else {
    // right: the door, with a balcony over it
    const x = 1.35,
      d = new THREE.Group();
    hole(x, 0, 1, 1.72);
    d.position.set(at(x), 0, 0);
    d.add(mesh(box(0.94, 1.68, 0.08, 0.03), mat("gold"), [0, 0.85, 0]));
    for (const [px, py, pw, ph] of [
      [-0.21, 0.48, 0.28, 0.56],
      [0.21, 0.48, 0.28, 0.56],
      [-0.21, 1.2, 0.28, 0.66],
      [0.21, 1.2, 0.28, 0.66],
    ])
      d.add(mesh(box(pw, ph, 0.05, 0.03), mat("gold"), [px, py, 0.045]));
    d.add(mesh(new THREE.SphereGeometry(0.05, 24, 16), metal(), [-0.38, 0.84, 0.1]));
    for (const [px, py, pw, ph] of [
      [-0.54, 0.86, 0.1, 1.78],
      [0.54, 0.86, 0.1, 1.78],
      [0, 1.76, 1.18, 0.1],
    ])
      d.add(mesh(box(pw, ph, 0.19, 0.02), mat("white"), [px, py, 0.02]));
    g.add(d);
    g.add(mesh(box(1.3, 0.12, 0.5, 0.04), mat("white"), [at(x), 0.02, 0.3]));
    pane(x, H + 0.22, 0.95, 1.5);
    shutters(x, H + 0.22, 0.95, 1.5);
    g.add(mesh(box(1.75, 0.11, 0.62, 0.03), mat("white"), [at(x), H + 0.06, 0.34]));
    const rail = (a, b, c, len) =>
      g.add(mesh(box(c ? 0.045 : len, 0.055, c ? len : 0.045, 0.02), mat("deep"), [a, H + 0.72, b]));
    rail(at(x), 0.6, 0, 1.7);
    rail(at(x) - 0.83, 0.33, 1, 0.56);
    rail(at(x) + 0.83, 0.33, 1, 0.56);
    for (let i = 0; i <= 14; i++)
      g.add(
        mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.62, 8), mat("deep"), [
          at(x) - 0.83 + (i * 1.66) / 14,
          H + 0.41,
          0.6,
        ]),
      );
    g.add(put("gardener", 0.62, [at(x) + 0.55, H + 0.11, 0.36]));
  }
  const wall = new THREE.Mesh(slab(s, 0.12, 0.015), mat("white", soft));
  if (dir < 0) {
    wall.geometry.scale(-1, 1, 1);
    const ix = wall.geometry;
    for (const n of ["position", "normal"]) {
      const a = ix.attributes[n].array;
      for (let i = 0; i < a.length; i += 9)
        for (let k = 0; k < 3; k++) {
          const t = a[i + 3 + k];
          a[i + 3 + k] = a[i + 6 + k];
          a[i + 6 + k] = t;
        }
    }
  }
  g.add(wall);
  g.add(mesh(box(w, 0.32, 0.17, 0.03), mat("tint", soft), [(dir * w) / 2, 0.16, 0]));
  if (side > 0) g.children.at(-1).geometry = box(0.0001, 0.0001, 0.0001); // the door needs the plinth out of its way
  g.position.set(side * X, 0, 0.07);
  g.userData = { glass };
  return g;
}
const lamps = []; // window panes: pale by day, warm at the end
function lamp() {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xbfd9e4,
    roughness: 0.08,
    clearcoat: 1,
    emissive: 0xffb84d,
    emissiveIntensity: 0,
  });
  lamps.push(m);
  return m;
}

/**
 * p runs 0..6: 0 closed, 1 bathroom, 2 living room, 3 bedroom, 4 beauty corner, 5 garden, 6 closed at night
 * @param {HTMLCanvasElement} canvas
 * @param {{ palette?: object, season?: "none" | "christmas" | "easter" }} [options]
 */
export function createHouse(canvas, { palette, season = "none" } = {}) {
  lamps.length = 0;
  const small = matchMedia("(max-width: 820px)").matches; // phones: fewer pixels and a smaller shadow map
  applyPalette(palette);
  const renderer = createRenderer({ canvas });
  const scene = studio(renderer, 6.2),
    cam = new THREE.PerspectiveCamera(28, 1, 0.1, 80),
    home = new THREE.Group();
  scene.add(home);
  const key = scene.children.find((o) => o.isDirectionalLight);
  if (small) key.shadow.mapSize.set(1024, 1024);
  const add = (...k) => {
    home.add(...k);
    return k[0];
  };

  // ground, shell and roof
  const winter = season === "christmas";
  add(mesh(cyl(6.1, 6.2, 0.3, 0.12), winter ? mat("snow", SNOW) : mat("leaf", soft), [0, -0.2, 0.3]));
  for (let i = 0; i < 4; i++)
    add(
      mesh(box(1.05, 0.06, 0.5, 0.03), mat(winter ? "wood" : "white", soft), [1.35, -0.04, 0.85 + i * 0.66]),
    );
  const floor = (y, m) => add(mesh(box(W, 0.12, D, 0.02), m, [0, y, -D / 2]));
  floor(0, mat("wood", soft));
  floor(H, mat("wood", soft));
  floor(2 * H, mat("white", soft));
  add(mesh(box(W, 2 * H, 0.1, 0.02), mat("white", soft), [0, H, -D]));
  // the walls end a little behind the floors: two faces in the same plane flicker on a graphics card
  for (const x of [-X, 0, X])
    add(mesh(box(0.12, 2 * H, D - 0.03, 0.02), mat("white", soft), [x, H, -D / 2 - 0.015]));
  const gable = new THREE.Shape();
  gable.moveTo(-X, 0);
  gable.lineTo(X, 0);
  gable.lineTo(0, 1.75);
  gable.closePath();
  const eye = new THREE.Path();
  eye.absarc(0, 0.72, 0.3, 0, Math.PI * 2);
  gable.holes.push(eye);
  add(mesh(slab(gable, 0.12, 0.015), mat("white", soft), [0, 2 * H, 0.07]));
  add(mesh(slab(gable, 0.1, 0.015), mat("white", soft), [0, 2 * H, -D]));
  add(mesh(new THREE.TorusGeometry(0.31, 0.05, 16, 60), mat("teal"), [0, 2 * H + 0.72, 0.13]));
  add(mesh(new THREE.CircleGeometry(0.3, 40), lamp(), [0, 2 * H + 0.72, 0.06]));
  const slope = Math.atan2(1.75, X),
    len = Math.hypot(1.75, X) + 0.5;
  const roofs = [];
  for (const k of [-1, 1]) {
    const r = new THREE.Group();
    roofs.push(r);
    r.position.set(0, 2 * H + 1.87, -D / 2 + 0.1);
    r.rotation.z = -k * slope;
    r.add(mesh(box(len, 0.16, D + 0.75, 0.06), mat("teal", { roughness: 0.5 }), [(k * len) / 2, 0, 0]));
    for (let i = 0; i < 9; i++)
      r.add(
        mesh(box(0.05, 0.05, D + 0.75, 0.02), mat("deep", { roughness: 0.5 }), [
          k * (0.3 + (i * (len - 0.5)) / 8),
          0.09,
          0,
        ]),
      );
    add(r);
  }
  add(mesh(box(0.55, 1.15, 0.55, 0.05), mat("white", soft), [1.65, 2 * H + 1.45, -D / 2]));
  add(mesh(box(0.7, 0.16, 0.7, 0.05), mat("teal"), [1.65, 2 * H + 2.05, -D / 2]));
  const doors = [facade(-1), facade(1)];
  add(...doors);

  // 1 bathroom, bottom left: the leak stops and the bath fills
  const bath = new THREE.Group();
  bath.position.set(-X / 2, 0.06, -D / 2);
  add(bath);
  const tile = new THREE.InstancedMesh(box(0.302, 0.302, 0.05, 0.02), mat("tint", { roughness: 0.25 }), 48),
    q = new THREE.Object3D();
  for (let i = 0; i < 48; i++) {
    q.position.set(-1.127 + (i % 8) * 0.322, 0.22 + Math.floor(i / 8) * 0.322, -D / 2 + 0.08);
    q.updateMatrix();
    tile.setMatrixAt(i, q.matrix);
  }
  bath.add(tile);
  const tub = new THREE.Shape(round(1.75, 0.85, 0.4).getPoints(24));
  tub.holes.push(new THREE.Path(round(1.55, 0.65, 0.31).getPoints(24)));
  const rim = mesh(
    slab(tub, 0.62, 0.04),
    mat("white", { roughness: 0.15 }),
    [-0.2, 0.42, -0.35],
    [-Math.PI / 2, 0, 0],
  );
  bath.add(
    rim,
    mesh(slab(round(1.6, 0.7, 0.33), 0.08, 0.02), mat("white"), [-0.2, 0.16, -0.35], [-Math.PI / 2, 0, 0]),
  );
  for (const x of [-0.8, 0.4])
    for (const z of [-0.6, -0.1])
      bath.add(
        mesh(new THREE.SphereGeometry(0.07, 20, 14), mat("gold", { metalness: 0.6, roughness: 0.25 }), [
          x,
          0.06,
          z,
        ]),
      );
  const water = mesh(
    slab(round(1.56, 0.66, 0.31), 0.04, 0.01),
    mat("water", { roughness: 0.05 }),
    [-0.2, 0.2, -0.35],
    [-Math.PI / 2, 0, 0],
  );
  bath.add(water);
  const foam = new THREE.Group();
  for (let i = 0; i < 16; i++)
    foam.add(
      mesh(new THREE.SphereGeometry(0.07 + ((i * 7) % 5) * 0.018, 20, 14), mat("white", { roughness: 0.3 }), [
        -0.2 + Math.cos(i * 2.4) * 0.6 * Math.sqrt(i / 16),
        0,
        -0.35 + Math.sin(i * 2.4) * 0.22 * Math.sqrt(i / 16),
      ]),
    );
  bath.add(foam);
  const tap = put("plumber", 0.72, [-0.95, 0.66, -0.42], 0);
  bath.add(tap);
  bath.add(mesh(cyl(0.2, 0.16, 0.5), mat("coral", soft), [0.92, 0.25, -0.55]));
  for (let i = 0; i < 2; i++)
    bath.add(
      mesh(
        new THREE.CapsuleGeometry(0.07, 0.4, 8, 20),
        mat(i ? "gold" : "white", soft),
        [0.86 + i * 0.13, 0.55, -0.55],
        [0, 0, i ? -0.15 : 0.12],
      ),
    );
  bath.add(mesh(box(0.9, 0.02, 0.55, 0.01), mat("gold", soft), [0.1, 0.012, 0.5]));

  // 2 living room, bottom right: the lamp comes on
  const live = new THREE.Group();
  live.position.set(X / 2, 0.06, -D / 2);
  add(live);
  const cloth = mat("teal", { roughness: 0.8, clearcoat: 0 });
  live.add(
    mesh(box(1.65, 0.3, 0.75, 0.1), cloth, [-0.3, 0.3, -0.5]),
    mesh(box(1.65, 0.62, 0.26, 0.1), cloth, [-0.3, 0.62, -0.82]),
    mesh(box(0.24, 0.5, 0.78, 0.1), cloth, [-1.1, 0.42, -0.5]),
    mesh(box(0.24, 0.5, 0.78, 0.1), cloth, [0.5, 0.42, -0.5]),
  );
  live.add(
    mesh(box(0.42, 0.4, 0.16, 0.08), mat("gold", soft), [-0.75, 0.62, -0.55], [-0.25, 0.2, 0.1]),
    mesh(box(0.42, 0.4, 0.16, 0.08), mat("coral", soft), [0.1, 0.62, -0.55], [-0.25, -0.2, -0.1]),
  );
  for (const x of [-1.05, 0.45]) live.add(mesh(cyl(0.04, 0.03, 0.16, 0.01), mat("wood"), [x, 0.08, -0.25]));
  live.add(
    mesh(cyl(0.75, 0.75, 0.03, 0.01), mat("tint", soft), [-0.25, 0.02, 0.45]),
    mesh(cyl(0.36, 0.36, 0.06, 0.025), mat("wood", soft), [-0.25, 0.4, 0.4]),
    mesh(cyl(0.05, 0.16, 0.38, 0.02), mat("wood", soft), [-0.25, 0.2, 0.4]),
  );
  if (season === "none") live.add(put("gardener", 0.42, [-0.25, 0.43, 0.4])); // at Christmas and Easter the table is set
  live.add(
    mesh(cyl(0.2, 0.22, 0.05, 0.02), mat("deep"), [0.95, 0.03, -0.55]),
    mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.15, 16), mat("deep"), [0.95, 0.6, -0.55]),
  );
  const shadeM = new THREE.MeshPhysicalMaterial({
    color: 0xfff3dc,
    roughness: 0.8,
    emissive: 0xffb53d,
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
  });
  live.add(mesh(new THREE.CylinderGeometry(0.2, 0.33, 0.42, 48, 1, true), shadeM, [0.95, 1.32, -0.55]));
  const glow = new THREE.PointLight(0xffb35a, 0, 5, 1.6);
  glow.position.set(0.95, 1.3, -0.3);
  live.add(glow);
  const bulb = put("electrician", 0.62, [0.95, 1.62, 0.1]);
  live.add(bulb);
  for (const [x, y, w, h, c] of [
    [-0.65, 1.5, 0.5, 0.62, "gold"],
    [0.02, 1.58, 0.42, 0.42, "teal"],
  ])
    live.add(
      mesh(box(w, h, 0.05, 0.02), mat("wood", soft), [x, y, -D / 2 + 0.09]),
      mesh(box(w - 0.1, h - 0.1, 0.05, 0.01), mat("white", soft), [x, y, -D / 2 + 0.1]),
      mesh(new THREE.CircleGeometry(0.12, 40), mat(c, soft), [x, y, -D / 2 + 0.13]),
    );

  // 3 bedroom, top right: the wall gets its colour behind the roller
  const bed = new THREE.Group();
  bed.position.set(X / 2, H + 0.06, -D / 2);
  add(bed);
  const PW = W / 2 - 0.14,
    paint = mesh(new THREE.BoxGeometry(1, 1.96, 0.03), mat("coral", soft), [0, 1.02, -D / 2 + 0.07]);
  bed.add(paint);
  const roller = put("painter", 0.95, [0, 0.55, -D / 2 + 0.32]);
  bed.add(roller);
  const linen = mat("white", { roughness: 0.85, clearcoat: 0 });
  bed.add(
    mesh(box(1.5, 0.22, 1.25, 0.05), mat("wood", soft), [0.3, 0.18, -0.1]),
    mesh(box(1.42, 0.24, 1.2, 0.1), linen, [0.3, 0.38, -0.1]),
    mesh(box(0.1, 0.85, 1.3, 0.05), mat("wood", soft), [1.06, 0.45, -0.1]),
    mesh(box(0.95, 0.16, 1.26, 0.08), mat("teal", { roughness: 0.85, clearcoat: 0 }), [0.03, 0.47, -0.1]),
    mesh(box(0.32, 0.16, 0.5, 0.08), linen, [0.82, 0.56, -0.38], [0, 0, 0.25]),
    mesh(box(0.32, 0.16, 0.5, 0.08), linen, [0.82, 0.56, 0.2], [0, 0, 0.25]),
  );
  bed.add(
    mesh(cyl(0.17, 0.15, 0.28, 0.02), metal(), [-0.95, 0.16, 0.35]),
    mesh(cyl(0.155, 0.155, 0.02, 0.005), mat("coral"), [-0.95, 0.29, 0.35]),
  );

  // 4 beauty corner, top left: the mirror lights up
  const beauty = new THREE.Group();
  beauty.position.set(-X / 2, H + 0.06, -D / 2);
  add(beauty);
  beauty.add(mesh(box(PW, 1.96, 0.03, 0.01), mat("tint", soft), [0, 1.02, -D / 2 + 0.07]));
  beauty.add(mesh(box(1.7, 0.09, 0.6, 0.03), mat("white"), [0, 0.74, -0.6]));
  for (const x of [-0.6, 0.6]) {
    beauty.add(mesh(box(0.44, 0.62, 0.54, 0.04), mat("white"), [x, 0.4, -0.6]));
    for (const y of [0.28, 0.54])
      beauty.add(
        mesh(box(0.36, 0.22, 0.03, 0.02), mat("tint"), [x, y, -0.32]),
        mesh(new THREE.SphereGeometry(0.03, 20, 14), mat("gold", { metalness: 0.6, roughness: 0.25 }), [
          x,
          y,
          -0.29,
        ]),
      );
  }
  beauty.add(
    mesh(slab(round(1.15, 0.95, 0.2), 0.07, 0.02), mat("gold", { roughness: 0.3 }), [0, 1.36, -0.88]),
  );
  const glassM = new THREE.MeshPhysicalMaterial({ color: 0xdfeef2, metalness: 0.5, roughness: 0.55 });
  beauty.add(mesh(new THREE.ShapeGeometry(round(0.93, 0.73, 0.14), 24), glassM, [0, 1.36, -0.83]));
  const spotM = new THREE.MeshPhysicalMaterial({
    color: 0xfffaf0,
    roughness: 0.3,
    emissive: 0xffc861,
    emissiveIntensity: 0,
  });
  for (let i = 0; i < 5; i++)
    for (const k of [-1, 1])
      beauty.add(mesh(new THREE.SphereGeometry(0.045, 24, 16), spotM, [k * 0.52, 1.04 + i * 0.16, -0.81]));
  const shine = new THREE.PointLight(0xffd9a0, 0, 3.5, 1.6);
  shine.position.set(0, 1.4, -0.2);
  beauty.add(shine);
  beauty.add(
    mesh(cyl(0.27, 0.27, 0.13, 0.05), mat("teal", soft), [0, 0.5, 0.1]),
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 16), metal(), [0, 0.24, 0.1]),
    mesh(cyl(0.2, 0.22, 0.04, 0.015), metal(), [0, 0.02, 0.1]),
  );
  const brush = put("makeup", 0.62, [-0.62, 0.8, -0.45]),
    cut = put("hairdresser", 0.6, [0.62, 0.8, -0.45]);
  beauty.add(brush, cut);
  for (const [x, c, h] of [
    [-0.3, "coral", 0.13],
    [-0.14, "gold", 0.17],
    [0.3, "teal", 0.15],
  ])
    beauty.add(mesh(cyl(0.055, 0.055, h, 0.02), mat(c), [x, 0.79 + h / 2, -0.42]));

  // 5 garden: it grows in front of the house
  const plants = [
    [-3.1, 1.7, 1.05],
    [-2.2, 2.35, 0.85],
    [-1.15, 2.7, 1.15],
    [-0.1, 2.45, 0.8],
    [2.7, 2.2, 0.95],
    [3.5, 1.5, 1.15],
  ]
    .filter(([x]) => season === "none" || Math.abs(x) > 1.5) // the tree of the season stands in the middle
    .map(([x, z, s], i) => {
      const g = put("gardener", s, [x, -0.05, z], i);
      g.userData.s = g.scale.x;
      add(g);
      return g;
    });
  const decorate = dress(season, { add, doors, roofs, live, H, D, slope, len });
  home.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
    }
  });

  // where the camera looks at each stop: target, how much must fit (width, height), and from which side
  const STOPS = [
    [0, 2.9, 0, 7.4, 7.2, -0.42, 0.1],
    [-X / 2, 1.02, -1, 2.95, 2.5, -0.08, 0.34],
    [X / 2, 1.08, -1, 2.95, 2.4, 0.1, 0.1],
    [X / 2, H + 1.08, -1, 2.95, 2.4, 0.1, 0.04],
    [-X / 2, H + 1.08, -1, 2.95, 2.4, -0.1, 0.04],
    [0, 2.55, 0, 10.6, 7, 0.12, 0.2],
    [0, 2.9, 0, 7.4, 7.2, 0.4, 0.1],
  ];
  if (decorate) {
    // from further away, so that the yard and its tree fit too
    STOPS[0] = [0.1, 2.75, 0.8, 9.2, 8.3, -0.36, 0.13];
    STOPS[6] = [0.1, 2.95, 0.8, 9.2, 8.7, 0.3, 0.13];
  }
  let cur = 0,
    goal = 0,
    raf = 0,
    w = 0,
    h = 0,
    time = 0;
  renderer.shadowMap.autoUpdate = false; // falling snow casts no shadow, so shadows follow the scroll only
  function draw(moved = true) {
    renderer.shadowMap.needsUpdate = moved;
    const p = cur,
      i = Math.min(5, Math.floor(p)),
      k = between(p - i, 0.22, 0.78),
      a = STOPS[i],
      b = STOPS[i + 1],
      v = a.map((x, n) => x + (b[n] - x) * k);
    const open = between(p, 0.1, 0.62) * (1 - between(p, 5.35, 5.85));
    doors[0].rotation.y = -open * 2.45;
    doors[1].rotation.y = open * 2.45;
    const done = [0, 1, 2, 3, 4, 5].map((n) => between(p, n - 0.22, n + 0.3)),
      // Christmas is seen at dusk, so that the string lights show; the rooms keep their full light
      dusk = winter ? 0.34 * Math.max(1 - between(p, 0.2, 0.8), between(p, 4.2, 4.8)) : 0,
      night = Math.max(dusk, between(p, 5.6, 6));
    decorate?.(p, time);
    water.position.y = 0.2 + done[1] * 0.34;
    foam.position.y = water.position.y + 0.03;
    foam.scale.setScalar(0.001 + between(p, 0.95, 1.3));
    tap.rotation.z = Math.sin(done[1] * Math.PI * 3) * 0.05 * (1 - done[1]);
    shadeM.emissiveIntensity = done[2] * 0.75;
    glow.intensity = done[2] * 5;
    bulb.position.y = 1.72 - 0.3 * done[2];
    bulb.scale.setScalar(bulb.userData.s * (1 - done[2] * 0.999));
    bulb.visible = done[2] < 0.99;
    const r = 0.06 + 0.94 * done[3];
    paint.scale.x = PW * r;
    paint.position.x = -PW / 2 + (PW * r) / 2;
    roller.position.x = Math.min(PW / 2 - 0.25, -PW / 2 + PW * r);
    roller.position.y = 0.62 + Math.sin(done[3] * Math.PI * 5) * 0.32;
    spotM.emissiveIntensity = done[4] * 1.1;
    shine.intensity = done[4] * 2.4;
    brush.rotation.y = done[4] * 1.4;
    cut.rotation.y = -done[4] * 1.4;
    plants.forEach((g, n) => {
      const s = between(p, 4.45 + n * 0.06, 4.85 + n * 0.06);
      g.scale.setScalar(g.userData.s * Math.max(0.001, s));
      g.visible = s > 0.002;
    });
    for (const m of lamps) m.emissiveIntensity = night * 1.5;
    key.intensity = 1.7 - 1.25 * night;
    key.color.setRGB(1 - 0.45 * night, 0.92 - 0.25 * night, 0.82 + 0.18 * night);
    scene.environmentIntensity = 0.95 - 0.67 * night;
    // fit the subject into the free part of the canvas: right of the text on wide screens, above it on phones
    const wide = w > 820,
      fw = wide ? 0.64 : 1,
      fh = wide ? 1 : 0.64,
      t = Math.tan((cam.fov * Math.PI) / 360),
      dist = Math.max(v[4] / (2 * t * fh), v[3] / (2 * t * (w / h) * fw)) * 1.04;
    cam.position.set(
      v[0] + Math.sin(v[5]) * dist,
      v[1] + Math.sin(v[6]) * dist,
      v[2] + Math.cos(v[5]) * Math.cos(v[6]) * dist,
    );
    cam.lookAt(v[0], v[1], v[2]);
    cam.setViewOffset(w, h, wide ? -w * 0.17 : 0, wide ? 0 : h * 0.17, w, h);
    renderer.render(scene, cam);
  }
  function step() {
    raf = 0;
    const d = goal - cur;
    cur = Math.abs(d) < 0.002 ? goal : cur + d * 0.14;
    draw();
    if (cur !== goal) raf = requestAnimationFrame(step);
  }
  // Snow, lights and butterflies move on their own, but only while the house is on
  // screen from the outside. A device that cannot keep up gets them standing still.
  let alive = 0,
    before = 0,
    frames = 0,
    spent = 0;
  function breathe(now) {
    alive = requestAnimationFrame(breathe);
    if (!w || raf || now - before < 30) return;
    if (cur > 0.4 && cur < 4.5) {
      before = 0;
      return;
    }
    if (before) {
      const gap = now - before;
      time += Math.min(gap, 100) / 1000;
      if (gap < 1000) {
        spent += gap;
        if (++frames === 40) {
          if (spent / frames > 75) {
            cancelAnimationFrame(alive);
            alive = 0;
            seen.disconnect();
            return;
          }
          frames = spent = 0;
        }
      }
    }
    before = now;
    draw(false);
  }
  const seen = new IntersectionObserver(([e]) => {
    cancelAnimationFrame(alive);
    alive = before = 0;
    if (e.isIntersecting) alive = requestAnimationFrame(breathe);
  });
  if (decorate) seen.observe(canvas);
  bulb.userData.s = bulb.scale.x;
  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || (r.width === w && r.height === h)) return;
    w = r.width;
    h = r.height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    draw();
  }
  const sized = new ResizeObserver(resize);
  sized.observe(canvas);
  return {
    set(p, jump) {
      goal = Math.min(6, Math.max(0, p));
      if (!w) resize();
      if (!w) return;
      if (jump) {
        cur = goal;
        draw();
      } else if (!raf) raf = requestAnimationFrame(step);
    },
    setPalette(p) {
      applyPalette(p);
      if (w) draw();
    },
    dispose() {
      cancelAnimationFrame(raf);
      raf = 1;
      cancelAnimationFrame(alive);
      seen.disconnect();
      sized.disconnect();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
