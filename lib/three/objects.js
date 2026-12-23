// =============================================================
// lib/three/objects.js
// =============================================================
// The 3D objects of the site: one per trade, plus a few for bookings
// and reviews. All are built from code (no model files), share one set
// of materials and one light, and take their colours from the palette.
//
// Used by lens.js (homepage hero), house.js (the opening house) and
// ObjectPicture, which turns an object into a still picture.
//
// Plain JavaScript on purpose: it is geometry, and three.js types
// would add noise without catching mistakes. Callers are TypeScript.
// =============================================================

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// what each material is called -> its colour; the page passes the same shape for other palettes
const PAL = { teal: 0x2a8f8f, deep: 0x1a6e6e, gold: 0xdfa638, coral: 0xec7f5c, tint: 0xc9e6e5 };
const FIXED = {
  wood: 0xd8b088,
  white: 0xffffff,
  steel: 0xe6eef0,
  bulb: 0xffd45e,
  leaf: 0x5fa36b,
  water: 0x4db3dc,
  soil: 0x5a4030,
  // seasons: the same at every palette, because a red egg is red
  red: 0xc9242c,
  pine: 0x2c7a4b,
  snow: 0xf3f8fc,
  ice: 0xd6eefa,
  coal: 0x2b2f36,
  carrot: 0xf08a34,
  blossom: 0xf6c3cd,
};
let C = { ...FIXED, ...PAL };
const TAU = Math.PI * 2;
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

// ---------- materials: one per colour, so a palette switch only recolours them ----------
const mats = {};
export function mat(name, o = {}) {
  const key = name + JSON.stringify(o);
  if (!mats[key]) {
    const m = new THREE.MeshPhysicalMaterial({
      color: C[name],
      roughness: 0.3,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
      ...o,
    });
    m.userData.name = name;
    mats[key] = m;
  }
  return mats[key];
}
export const metal = () => mat("steel", { metalness: 0.55, roughness: 0.25 });
export const mesh = (g, m, p, r) => {
  const x = new THREE.Mesh(g, m);
  if (p) x.position.set(...p);
  if (r) x.rotation.set(...r);
  return x;
};
export const group = (...k) => {
  const g = new THREE.Group();
  g.add(...k);
  return g;
};
// turned shapes from exact curves: draw(path) traces the outline from the axis at the bottom to the axis at the top
export const turn = (draw, n = 64) => {
  const p = new THREE.Path();
  draw(p);
  return new THREE.LatheGeometry(
    p
      .getPoints(12)
      .filter((q, i, a) => !i || q.distanceTo(a[i - 1]) > 1e-5)
      .map((q) => new THREE.Vector2(Math.max(0, q.x), q.y)),
    n,
  );
};
// a cylinder or cone whose edges are rounded by f: r1 at the bottom, r2 at the top
export const cyl = (r2, r1, h, f = Math.min(r1, r2, h / 2) * 0.35) =>
  turn((p) => {
    p.moveTo(0, -h / 2);
    p.lineTo(r1 - f, -h / 2);
    p.quadraticCurveTo(r1, -h / 2, r1, -h / 2 + f);
    p.lineTo(r2, h / 2 - f);
    p.quadraticCurveTo(r2, h / 2, r2 - f, h / 2);
    p.lineTo(0, h / 2);
  });
export const round = (w, h, k) => {
  const p = new THREE.Shape(),
    x = w / 2,
    y = h / 2;
  p.moveTo(-x + k, -y);
  p.lineTo(x - k, -y);
  p.absarc(x - k, -y + k, k, -Math.PI / 2, 0);
  p.lineTo(x, y - k);
  p.absarc(x - k, y - k, k, 0, Math.PI / 2);
  p.lineTo(-x + k, y);
  p.absarc(-x + k, y - k, k, Math.PI / 2, Math.PI);
  p.lineTo(-x, -y + k);
  p.absarc(-x + k, -y + k, k, Math.PI, Math.PI * 1.5);
  return p;
};
// a flat outline given thickness d and a soft bevel b, centred front to back
export const slab = (shape, d, b = 0.04) =>
  new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * b,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 4,
    curveSegments: 20,
  }).translate(0, 0, -d / 2 + b);
export const line = (pts, rad, n = 120) => {
  const c = new THREE.CurvePath();
  for (const q of pts) c.add(q);
  return new THREE.TubeGeometry(
    {
      getPointAt: (t) => c.getPoint(t),
      getPoint: (t) => c.getPoint(t),
      computeFrenetFrames: THREE.Curve.prototype.computeFrenetFrames,
      getTangentAt: (t) => {
        const a = c.getPoint(Math.max(0, t - 0.002)),
          b = c.getPoint(Math.min(1, t + 0.002));
        return b.sub(a).normalize();
      },
    },
    n,
    rad,
    32,
  );
};
export const tube = (pts, r, n = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, 24);
export const ball = (r, s = [1, 1, 1]) => new THREE.SphereGeometry(r, 40, 28).scale(...s);
export const box = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 4, r);

// ---------- the objects, each about 2 units tall and centred ----------
export const make = {
  electrician() {
    const glass = mat("bulb", { emissive: 0xffb52e, emissiveIntensity: 0.18, roughness: 0.12 });
    const g = group(
      mesh(
        turn((p) => {
          p.moveTo(0.3, -0.5);
          p.bezierCurveTo(0.3, -0.16, 0.66, 0.0, 0.66, 0.4);
          p.bezierCurveTo(0.66, 0.765, 0.365, 1.06, 0, 1.06);
        }),
        glass,
      ),
      mesh(cyl(0.32, 0.32, 0.12), mat("white"), [0, -0.5, 0]),
    );
    for (let i = 0; i < 4; i++)
      g.add(
        mesh(
          new THREE.TorusGeometry(0.262, 0.056, 20, 72),
          metal(),
          [0, -0.61 - i * 0.1, 0],
          [Math.PI / 2 + 0.07, 0, 0],
        ),
      );
    g.add(
      mesh(cyl(0.25, 0.25, 0.4, 0.02), metal(), [0, -0.75, 0]),
      mesh(cyl(0.22, 0.1, 0.12), mat("deep"), [0, -1, 0]),
    );
    g.rotation.z = -0.2;
    return g;
  },
  plumber() {
    const m = mat("teal"),
      L = (a, b) => new THREE.LineCurve3(a, b);
    const arc = new THREE.Curve();
    arc.getPoint = (t) => {
      const a = Math.PI * (1 - t);
      return V(0.12 + Math.cos(a) * 0.47, 0.28 + Math.sin(a) * 0.47, 0);
    };
    return group(
      mesh(line([L(V(-0.35, -0.8), V(-0.35, 0.28)), arc, L(V(0.59, 0.28), V(0.59, 0.06))], 0.165, 160), m),
      mesh(cyl(0.215, 0.215, 0.2), mat("gold"), [0.59, 0.02, 0]),
      mesh(cyl(0.3, 0.42, 0.2), mat("gold"), [-0.35, -0.84, 0]),
      mesh(cyl(0.225, 0.225, 0.14), mat("gold"), [-0.35, -0.42, 0]),
      mesh(cyl(0.09, 0.09, 0.34), metal(), [-0.62, -0.42, 0], [0, 0, Math.PI / 2]),
      mesh(new THREE.CapsuleGeometry(0.09, 0.5, 12, 32), mat("coral"), [-0.8, -0.42, 0]),
      mesh(ball(0.13), mat("coral"), [-0.8, -0.42, 0]),
      mesh(
        turn((p) => {
          p.moveTo(0, -0.22);
          p.bezierCurveTo(0.1, -0.22, 0.165, -0.15, 0.165, -0.06);
          p.bezierCurveTo(0.165, 0.05, 0.05, 0.14, 0, 0.28);
        }),
        mat("water", { roughness: 0.05 }),
        [0.59, -0.42, 0],
      ),
    );
  },
  hairdresser() {
    const half = (s) => {
      const b = new THREE.Shape();
      b.moveTo(-0.1, -0.14);
      b.lineTo(0.12, -0.14);
      b.bezierCurveTo(0.14, 0.3, 0.09, 0.8, -0.05, 1.14);
      b.bezierCurveTo(-0.11, 0.8, -0.1, 0.3, -0.1, -0.14);
      const g = group(
        mesh(slab(b, 0.09, 0.03), metal(), [0, 0, s * 0.05]),
        mesh(tube([V(0.0, -0.04), V(-0.02, -0.28), V(-0.1, -0.46)], 0.085, 40), mat("coral")),
        mesh(
          new THREE.TorusGeometry(0.27, 0.085, 28, 96).scale(0.92, 1.12, 1),
          mat("coral"),
          [-0.22, -0.72, 0],
        ),
      );
      if (s < 0) g.scale.x = -1;
      g.rotation.z = s * -0.3;
      return g;
    };
    const g = group(
      half(1),
      half(-1),
      mesh(cyl(0.1, 0.1, 0.25), mat("gold"), [0, 0, 0], [Math.PI / 2, 0, 0]),
      mesh(box(0.12, 0.025, 0.02, 0.008), mat("deep"), [0, 0, 0.125], [0, 0, 0.6]),
    );
    g.rotation.z = -0.25;
    return g;
  },
  painter() {
    const g = group(
      mesh(
        cyl(0.33, 0.33, 1.3, 0.1),
        mat("gold", { roughness: 0.8, clearcoat: 0 }),
        [-0.05, 0.62, 0],
        [0, 0, Math.PI / 2],
      ),
      mesh(cyl(0.2, 0.2, 1.4, 0.04), mat("white"), [-0.05, 0.62, 0], [0, 0, Math.PI / 2]),
      mesh(
        tube(
          [
            V(0.6, 0.62),
            V(0.84, 0.61),
            V(0.92, 0.5),
            V(0.92, 0.28),
            V(0.82, 0.16),
            V(0.2, 0.1),
            V(0.04, 0.04),
            V(0, -0.1),
            V(0, -0.4),
          ],
          0.05,
          160,
        ),
        metal(),
      ),
      mesh(cyl(0.1, 0.12, 0.12), mat("gold"), [0, -0.3, 0]),
      mesh(
        turn((p) => {
          p.moveTo(0, -1.16);
          p.bezierCurveTo(0.12, -1.16, 0.19, -1.08, 0.19, -0.94);
          p.bezierCurveTo(0.19, -0.72, 0.12, -0.62, 0.13, -0.44);
          p.quadraticCurveTo(0.13, -0.35, 0.05, -0.35);
          p.lineTo(0, -0.35);
        }),
        mat("teal"),
      ),
    );
    g.rotation.z = 0.16;
    return g;
  },
  gardener() {
    const leaf = new THREE.Shape();
    leaf.moveTo(0, 0);
    leaf.bezierCurveTo(0.18, 0.2, 0.5, 0.2, 0.68, 0);
    leaf.bezierCurveTo(0.5, -0.2, 0.18, -0.2, 0, 0);
    const g = group(
      mesh(cyl(0.52, 0.38, 0.66, 0.05), mat("teal"), [0, -0.72, 0]),
      mesh(cyl(0.6, 0.58, 0.2, 0.06), mat("teal"), [0, -0.36, 0]),
      mesh(cyl(0.5, 0.5, 0.04, 0.01), mat("soil", { roughness: 0.95, clearcoat: 0 }), [0, -0.25, 0]),
      mesh(tube([V(0, -0.35), V(0.04, 0), V(0, 0.4)], 0.05, 40), mat("leaf")),
      mesh(slab(leaf, 0.1, 0.045), mat("leaf"), [0.02, -0.16, 0.04], [-0.25, -0.2, 0.5]),
      mesh(slab(leaf, 0.1, 0.045), mat("leaf"), [0, -0.18, 0.04], [0.25, 0.2, 2.7]),
    );
    const f = group(mesh(ball(0.2, [1, 1, 0.62]), mat("bulb", { roughness: 0.5 }), [0, 0, 0.12]));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      f.add(
        mesh(
          ball(0.21, [1.18, 0.7, 0.34]),
          mat("coral"),
          [Math.cos(a) * 0.33, Math.sin(a) * 0.33, (i % 2) * 0.03],
          [0, 0, a],
        ),
      );
    }
    f.position.set(0, 0.56, 0.1);
    f.rotation.x = -0.1;
    g.add(f);
    return g;
  },
  cleaning() {
    const head = new THREE.Shape();
    head.moveTo(-0.36, 0.02);
    head.quadraticCurveTo(-0.36, -0.02, -0.3, -0.02);
    head.lineTo(0.36, -0.02);
    head.quadraticCurveTo(0.42, -0.02, 0.42, 0.04);
    head.lineTo(0.42, 0.16);
    head.bezierCurveTo(0.25, 0.32, 0.0, 0.38, -0.28, 0.37);
    head.quadraticCurveTo(-0.36, 0.36, -0.36, 0.28);
    head.closePath();
    const trig = new THREE.Shape();
    trig.moveTo(0, 0.04);
    trig.lineTo(0.14, 0.04);
    trig.bezierCurveTo(0.15, -0.15, 0.24, -0.3, 0.33, -0.4);
    trig.quadraticCurveTo(0.3, -0.48, 0.2, -0.45);
    trig.bezierCurveTo(0.08, -0.3, 0.02, -0.15, 0, 0.04);
    const R1 = 0.5,
      label = new THREE.CylinderGeometry(R1 + 0.006, R1 + 0.006, 0.46, 72, 1, true, -0.8, 1.6);
    const g = group(
      mesh(
        turn((p) => {
          p.moveTo(0, -1);
          p.lineTo(R1 - 0.1, -1);
          p.quadraticCurveTo(R1, -1, R1, -0.88);
          p.lineTo(R1, -0.36);
          p.bezierCurveTo(R1, 0.02, 0.18, 0.02, 0.18, 0.3);
          p.lineTo(0, 0.3);
        }),
        mat("teal", { roughness: 0.14 }),
      ),
      mesh(label, mat("white", { side: THREE.DoubleSide, clearcoat: 0.2 }), [0, -0.63, 0]),
      mesh(
        turn((p) => {
          p.moveTo(0, -0.13);
          p.bezierCurveTo(0.07, -0.13, 0.1, -0.09, 0.1, -0.03);
          p.bezierCurveTo(0.1, 0.04, 0.03, 0.08, 0, 0.17);
        }).scale(1.15, 1.15, 0.22),
        mat("water"),
        [0, -0.65, R1 + 0.01],
      ),
      mesh(cyl(0.215, 0.215, 0.2), mat("white"), [0, 0.4, 0]),
      mesh(slab(head, 0.32, 0.06), mat("coral"), [0, 0.55, 0]),
      mesh(slab(trig, 0.16, 0.04), mat("gold"), [0.17, 0.5, 0]),
      mesh(cyl(0.07, 0.11, 0.16), mat("white"), [0.54, 0.64, 0], [0, 0, -Math.PI / 2]),
    );
    g.rotation.z = -0.08;
    return g;
  },
  makeup() {
    const g = group(
      mesh(
        turn((p) => {
          p.moveTo(0, -1.2);
          p.bezierCurveTo(0.06, -1.2, 0.09, -1.12, 0.1, -0.98);
          p.bezierCurveTo(0.13, -0.6, 0.19, -0.4, 0.165, 0.02);
          p.lineTo(0, 0.02);
        }),
        mat("deep", { roughness: 0.12 }),
      ),
      mesh(cyl(0.26, 0.175, 0.4, 0.03), mat("gold", { metalness: 0.7, roughness: 0.2 }), [0, 0.18, 0]),
      mesh(new THREE.TorusGeometry(0.222, 0.018, 16, 72), mat("white"), [0, 0.22, 0], [Math.PI / 2, 0, 0]),
      mesh(
        turn((p) => {
          p.moveTo(0.23, 0.36);
          p.bezierCurveTo(0.3, 0.5, 0.42, 0.6, 0.42, 0.8);
          p.bezierCurveTo(0.42, 1.03, 0.22, 1.2, 0, 1.2);
        }),
        mat("coral", { roughness: 0.85, clearcoat: 0 }),
      ),
    );
    g.rotation.z = -0.5;
    return g;
  },
  // the logo's house: lintel and door draw a T, and the door opens when the lens finds it
  home() {
    const wall = mat("teal", { roughness: 0.55, clearcoat: 0, specularIntensity: 0.35 }),
      tile = mat("deep", { roughness: 0.55, clearcoat: 0, specularIntensity: 0.35 }); // matt, so flat sides stay green
    const gable = new THREE.Shape();
    gable.moveTo(-0.78, 0);
    gable.lineTo(0.78, 0);
    gable.lineTo(0, 0.66);
    gable.closePath();
    const roof = new THREE.Shape();
    roof.moveTo(0, 0.84);
    roof.lineTo(1.02, -0.02);
    roof.lineTo(1.02, -0.16);
    roof.lineTo(0.96, -0.16);
    roof.lineTo(0, 0.65);
    roof.lineTo(-0.96, -0.16);
    roof.lineTo(-1.02, -0.16);
    roof.lineTo(-1.02, -0.02);
    roof.closePath();
    const g = group(
      mesh(box(1.6, 1.0, 1.0, 0.05), wall, [0, -0.48, 0]),
      mesh(slab(gable, 0.98, 0.02), wall, [0, -0.02, 0]),
      mesh(slab(roof, 1.26, 0.035), tile, [0, 0.08, 0]),
      mesh(box(0.26, 0.56, 0.28, 0.03), wall, [0.56, 0.66, 0]),
      mesh(box(0.34, 0.1, 0.36, 0.035), mat("deep"), [0.56, 0.95, 0]),
      mesh(box(1.2, 0.22, 0.16, 0.04), mat("white"), [0, -0.07, 0.5]),
      mesh(
        box(0.56, 0.8, 0.04, 0.01),
        mat("gold", { emissive: 0xffb52e, emissiveIntensity: 0.12 }),
        [0, -0.58, 0.5],
      ),
      mesh(box(0.8, 0.08, 0.22, 0.03), mat("white"), [0, -0.96, 0.56]),
    );
    const hinge = new THREE.Group();
    hinge.position.set(-0.27, -0.555, 0.54);
    hinge.add(
      mesh(box(0.54, 0.74, 0.06, 0.02), mat("white"), [0.27, 0, 0]),
      mesh(ball(0.042), mat("deep"), [0.45, 0, 0.05]),
    );
    g.rotation.y = -0.3;
    g.rotation.x = 0.08;
    g.userData.hinge = hinge;
    return g;
  },

  renovation() {
    // a builder's helmet
    const m = mat("gold", { roughness: 0.22 });
    const brim = new THREE.Shape();
    brim.absellipse(0, 0.14, 1.06, 1.16, 0, TAU);
    const g = group(
      mesh(
        turn((p) => {
          p.moveTo(0.86, 0);
          p.bezierCurveTo(0.88, 0.5, 0.56, 0.86, 0, 0.86);
        }).scale(1, 1, 1.12),
        m,
      ),
      mesh(slab(brim, 0.1, 0.045), m, [0, 0, 0], [Math.PI / 2, 0, 0]),
    );
    for (const [x, w] of [
      [-0.34, 0.1],
      [0, 0.17],
      [0.34, 0.1],
    ]) {
      const h = Math.sqrt(1 - (x / 0.88) ** 2),
        pts = [];
      for (let i = 0; i <= 24; i++) {
        const a = 0.16 + (i / 24) * (Math.PI - 0.32);
        pts.push(V(x, Math.sin(a) * 0.86 * h, Math.cos(a) * 0.97 * h));
      }
      g.add(mesh(tube(pts, w * 0.55, 60), m));
    }
    g.add(mesh(cyl(0.17, 0.17, 0.06, 0.02), mat("white"), [0, 0.42, 0.93], [Math.PI / 2 - 0.5, 0, 0]));
    g.rotation.x = 0.34;
    g.rotation.y = -0.55;
    return group(g);
  },
  hvac() {
    // air conditioner blowing cool air
    const g = group(
      mesh(box(2.1, 0.78, 0.56, 0.16), mat("white", { roughness: 0.22 }), [0, 0.42, 0]),
      mesh(box(1.8, 0.09, 0.1, 0.04), mat("deep"), [0, 0.13, 0.27]),
      mesh(box(1.78, 0.05, 0.22, 0.02), mat("steel"), [0, 0.08, 0.34], [0.5, 0, 0]),
      mesh(box(0.34, 0.1, 0.03, 0.012), mat("teal"), [0.72, 0.56, 0.28]),
      mesh(ball(0.035), mat("leaf"), [0.44, 0.56, 0.28]),
    );
    for (let i = 0; i < 3; i++) {
      const x = -0.6 + i * 0.6,
        pts = [];
      for (let k = 0; k <= 16; k++)
        pts.push(V(x + Math.sin((k / 16) * TAU) * 0.12, -0.12 - (k / 16) * 0.82, 0.3));
      g.add(
        mesh(tube(pts, 0.062, 70), mat("water", { roughness: 0.1 })),
        mesh(ball(0.062), mat("water", { roughness: 0.1 }), pts[0].toArray()),
        mesh(ball(0.062), mat("water", { roughness: 0.1 }), pts[16].toArray()),
      );
    }
    g.rotation.y = -0.32;
    g.rotation.x = 0.06;
    return g;
  },
  nails() {
    // nail polish
    const g = group(
      mesh(slab(round(0.98, 0.92, 0.24), 0.62, 0.12), mat("coral", { roughness: 0.1 }), [0, -0.55, 0]),
      mesh(slab(round(0.5, 0.3, 0.05), 0.02, 0.008), mat("white"), [0, -0.55, 0.32]),
      mesh(cyl(0.24, 0.27, 0.16, 0.03), metal(), [0, 0, 0]),
      mesh(
        turn((p) => {
          p.moveTo(0, 0.06);
          p.lineTo(0.22, 0.06);
          p.quadraticCurveTo(0.27, 0.06, 0.265, 0.14);
          p.lineTo(0.19, 1.06);
          p.quadraticCurveTo(0.18, 1.16, 0.1, 1.16);
          p.lineTo(0, 1.16);
        }),
        mat("deep", { roughness: 0.14 }),
      ),
      mesh(
        new THREE.TorusGeometry(0.262, 0.026, 16, 64),
        mat("gold", { metalness: 0.7, roughness: 0.2 }),
        [0, 0.15, 0],
        [Math.PI / 2, 0, 0],
      ),
    );
    g.rotation.y = -0.42;
    g.rotation.z = -0.14;
    return g;
  },
  handyman() {
    // hammer
    const claw = new THREE.Shape();
    claw.moveTo(0.1, 0.2);
    claw.bezierCurveTo(0.45, 0.24, 0.7, 0.1, 0.86, -0.2);
    claw.bezierCurveTo(0.62, -0.02, 0.4, -0.1, 0.1, -0.16);
    claw.closePath();
    const g = group(
      mesh(
        turn((p) => {
          p.moveTo(0, -1.15);
          p.bezierCurveTo(0.1, -1.15, 0.17, -1.1, 0.17, -0.96);
          p.bezierCurveTo(0.17, -0.5, 0.1, -0.3, 0.1, 0.62);
          p.lineTo(0, 0.62);
        }),
        mat("coral"),
      ),
      mesh(cyl(0.105, 0.105, 0.5, 0.02), mat("wood", { roughness: 0.5 }), [0, 0.34, 0]),
      mesh(box(0.42, 0.4, 0.36, 0.08), metal(), [0, 0.74, 0]),
      mesh(cyl(0.13, 0.15, 0.3, 0.03), metal(), [-0.3, 0.74, 0], [0, 0, Math.PI / 2]),
      mesh(cyl(0.21, 0.21, 0.2, 0.05), metal(), [-0.52, 0.74, 0], [0, 0, Math.PI / 2]),
      mesh(slab(claw, 0.28, 0.05), metal(), [0.08, 0.74, 0]),
    );
    g.rotation.z = -0.42;
    g.rotation.y = 0.25;
    return g;
  },
  moving() {
    // removal van
    const g = group(
      mesh(box(1.4, 1.04, 0.94, 0.08), mat("white", { roughness: 0.3 }), [-0.36, 0.16, 0]),
      mesh(box(1.41, 0.2, 0.95, 0.04), mat("gold"), [-0.36, -0.02, 0]),
    );
    const cab = new THREE.Shape();
    cab.moveTo(0, -0.36);
    cab.lineTo(0.68, -0.36);
    cab.quadraticCurveTo(0.76, -0.36, 0.76, -0.28);
    cab.lineTo(0.76, -0.02);
    cab.quadraticCurveTo(0.75, 0.06, 0.66, 0.1);
    cab.lineTo(0.44, 0.48);
    cab.quadraticCurveTo(0.4, 0.54, 0.32, 0.54);
    cab.lineTo(0, 0.54);
    cab.closePath();
    const win = new THREE.Shape();
    win.moveTo(0.12, 0.1);
    win.lineTo(0.54, 0.1);
    win.lineTo(0.36, 0.42);
    win.lineTo(0.12, 0.42);
    win.closePath();
    g.add(mesh(slab(cab, 0.88, 0.06), mat("teal"), [0.38, 0, 0]));
    for (const z of [-1, 1])
      g.add(mesh(slab(win, 0.03, 0.01), mat("water", { roughness: 0.06 }), [0.38, 0, z * 0.445]));
    g.add(
      mesh(box(2.2, 0.12, 0.8, 0.03), mat("deep"), [0.04, -0.42, 0]),
      mesh(box(0.05, 0.1, 0.2, 0.02), mat("bulb"), [1.14, -0.2, 0.26]),
    );
    for (const x of [-0.62, 0.72])
      for (const z of [-0.4, 0.4])
        g.add(
          mesh(
            cyl(0.25, 0.25, 0.2, 0.06),
            mat("soil", { roughness: 0.7, clearcoat: 0.1 }),
            [x, -0.5, z],
            [Math.PI / 2, 0, 0],
          ),
          mesh(cyl(0.12, 0.12, 0.22, 0.03), metal(), [x, -0.5, z], [Math.PI / 2, 0, 0]),
        );
    g.rotation.y = -0.5;
    g.rotation.x = 0.1;
    return g;
  },
  pest() {
    // a beetle under a stop ring
    const red = mat("coral", { roughness: 0.25 }),
      dark = mat("deep", { roughness: 0.25 });
    const g = group(
      mesh(ball(0.42, [0.86, 1.12, 0.55]), dark, [0, -0.16, 0]),
      mesh(ball(0.27, [1, 0.8, 0.7]), dark, [0, 0.4, 0]),
      mesh(box(0.03, 0.82, 0.02, 0.008), mat("gold"), [0, -0.18, 0.235]),
    );
    for (const k of [-1, 1]) {
      g.add(
        mesh(tube([V(k * 0.08, 0.58), V(k * 0.14, 0.74), V(k * 0.28, 0.8)], 0.03, 24), dark),
        mesh(ball(0.06), mat("white"), [k * 0.12, 0.46, 0.16]),
      );
      for (let i = 0; i < 3; i++)
        g.add(
          mesh(
            tube(
              [V(k * 0.28, 0.14 - i * 0.28), V(k * 0.52, 0.2 - i * 0.3), V(k * 0.62, 0.02 - i * 0.3)],
              0.036,
              24,
            ),
            dark,
          ),
        );
    }
    g.add(
      mesh(new THREE.TorusGeometry(0.98, 0.11, 24, 120), red, [0, 0, 0.1]),
      mesh(cyl(0.1, 0.1, 1.9, 0.02), red, [0, 0, 0.3], [0, 0, Math.PI / 4]),
    );
    g.rotation.y = -0.3;
    return g;
  },
  solar() {
    // panel and sun
    const p = group(
      mesh(box(1.8, 1.16, 0.1, 0.04), mat("white")),
      mesh(box(1.68, 1.04, 0.06, 0.02), mat("deep", { roughness: 0.12 }), [0, 0, 0.04]),
    );
    for (let x = 0; x < 4; x++)
      for (let y = 0; y < 3; y++)
        p.add(
          mesh(box(0.375, 0.305, 0.03, 0.012), mat("teal", { roughness: 0.08 }), [
            -0.615 + x * 0.41,
            -0.34 + y * 0.34,
            0.07,
          ]),
        );
    p.rotation.x = -0.62;
    p.position.y = -0.3;
    const sun = group(
      mesh(ball(0.3), mat("bulb", { emissive: 0xffb52e, emissiveIntensity: 0.18, roughness: 0.2 })),
    );
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      sun.add(
        mesh(
          new THREE.CapsuleGeometry(0.042, 0.12, 8, 18),
          mat("bulb", { emissive: 0xffb52e, emissiveIntensity: 0.18, roughness: 0.2 }),
          [Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0],
          [0, 0, a + Math.PI / 2],
        ),
      );
    }
    sun.position.set(0.62, 0.62, -0.2);
    const g = group(
      p,
      sun,
      mesh(cyl(0.07, 0.07, 0.7, 0.02), metal(), [0, -0.72, -0.2]),
      mesh(cyl(0.4, 0.44, 0.1, 0.03), mat("deep"), [0, -1.02, -0.2]),
    );
    g.rotation.y = -0.38;
    g.rotation.x = 0.08;
    return g;
  },

  // ---- more pictures from the same set, for the rest of the site
  phone() {
    const g = group(
      mesh(slab(round(1.12, 2.1, 0.2), 0.2, 0.06), mat("deep")),
      mesh(slab(round(0.98, 1.94, 0.13), 0.03, 0.01), mat("white"), [0, 0, 0.1]),
      mesh(slab(round(0.3, 0.07, 0.034), 0.02, 0.006), mat("deep"), [0, 0.85, 0.12]),
      mesh(cyl(0.3, 0.3, 0.08, 0.03), mat("teal"), [0, -0.42, 0.14], [Math.PI / 2, 0, 0]),
      mesh(slab(round(0.62, 0.11, 0.05), 0.03, 0.01), mat("steel"), [0, 0.3, 0.12]),
      mesh(slab(round(0.42, 0.09, 0.044), 0.03, 0.01), mat("steel"), [0, 0.12, 0.12]),
    );
    const h = group(
      mesh(new THREE.TorusGeometry(0.14, 0.038, 16, 40, 2.1), mat("white"), [0, 0, 0], [0, 0, 2.6]),
      mesh(ball(0.058), mat("white"), [-0.12, 0.075, 0]),
      mesh(ball(0.058), mat("white"), [0.0, -0.14, 0]),
    );
    h.position.set(0.02, -0.4, 0.2);
    g.add(h);
    g.rotation.y = -0.35;
    g.rotation.z = 0.08;
    g.rotation.x = -0.05;
    return g;
  },
  calendar() {
    const g = group(
      mesh(slab(round(1.8, 1.7, 0.18), 0.26, 0.06), mat("white"), [0, -0.1, 0]),
      mesh(slab(round(1.8, 0.5, 0.16), 0.32, 0.06), mat("coral"), [0, 0.55, 0]),
    );
    for (const x of [-0.45, 0.45])
      g.add(mesh(new THREE.CapsuleGeometry(0.07, 0.3, 10, 24), metal(), [x, 0.8, 0.06]));
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 4; x++)
        if (!(y === 1 && x === 2))
          g.add(
            mesh(slab(round(0.24, 0.2, 0.05), 0.04, 0.015), mat("steel"), [
              -0.57 + x * 0.38,
              0.1 - y * 0.33,
              0.14,
            ]),
          );
    g.add(mesh(slab(round(0.4, 0.36, 0.09), 0.12, 0.04), mat("teal"), [0.19, -0.23, 0.17]));

    g.add(
      mesh(tube([V(0.08, -0.23), V(0.155, -0.31), V(0.31, -0.14)], 0.028, 40), mat("white"), [0, 0, 0.25]),
    );
    g.rotation.y = -0.32;
    g.rotation.x = 0.1;
    return g;
  },
  clock() {
    const g = group(
      mesh(cyl(1, 1, 0.3, 0.1), mat("teal"), [0, 0, 0], [Math.PI / 2, 0, 0]),
      mesh(cyl(0.82, 0.82, 0.06, 0.02), mat("white"), [0, 0, 0.14], [Math.PI / 2, 0, 0]),
    );
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.add(
        mesh(
          new THREE.CapsuleGeometry(i % 3 ? 0.016 : 0.028, i % 3 ? 0.05 : 0.1, 6, 14),
          mat("deep"),
          [Math.sin(a) * 0.68, Math.cos(a) * 0.68, 0.18],
          [0, 0, -a],
        ),
      );
    }
    g.add(
      mesh(new THREE.CapsuleGeometry(0.042, 0.36, 10, 20), mat("deep"), [-0.13, 0.12, 0.21], [0, 0, 0.82]),
      mesh(new THREE.CapsuleGeometry(0.034, 0.54, 10, 20), mat("coral"), [0.17, 0.19, 0.24], [0, 0, -0.72]),
      mesh(cyl(0.075, 0.075, 0.1), mat("coral"), [0, 0, 0.24], [Math.PI / 2, 0, 0]),
    );
    g.rotation.y = -0.35;
    g.rotation.x = 0.08;
    return g;
  },
  star() {
    const p = new THREE.Shape(),
      P = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + Math.PI / 2,
        k = i % 2 ? 0.5 : 1;
      P.push([Math.cos(a) * k, Math.sin(a) * k]);
    }
    for (let i = 0; i < 10; i++) {
      const a = P[i],
        b = P[(i + 1) % 10],
        z = P[(i + 9) % 10],
        t = i % 2 ? 0.1 : 0.2,
        s = [a[0] + (z[0] - a[0]) * t, a[1] + (z[1] - a[1]) * t],
        e = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (i) p.lineTo(...s);
      else p.moveTo(...s);
      p.quadraticCurveTo(a[0], a[1], ...e);
    }
    p.closePath();
    const g = group(mesh(slab(p, 0.5, 0.16), mat("bulb")));
    g.rotation.y = -0.3;
    g.rotation.z = 0.08;
    return g;
  },
  pin() {
    const g = group(
      mesh(
        turn((p) => {
          p.moveTo(0, -1.05);
          p.bezierCurveTo(0.06, -1.05, 0.09, -1, 0.12, -0.92);
          p.bezierCurveTo(0.3, -0.45, 0.7, -0.2, 0.7, 0.35);
          p.bezierCurveTo(0.7, 0.74, 0.39, 1.05, 0, 1.05);
        }).scale(1, 1, 0.62),
        mat("coral"),
      ),
      mesh(cyl(0.31, 0.31, 0.3, 0.05), mat("white"), [0, 0.35, 0.34], [Math.PI / 2, 0, 0]),
    );
    g.rotation.y = -0.3;
    return g;
  },
  toolbox() {
    const g = group(
      mesh(box(1.9, 0.86, 0.9, 0.1), mat("teal"), [0, -0.46, 0]),
      mesh(box(1.98, 0.2, 0.98, 0.07), mat("deep"), [0, 0.02, 0]),
      mesh(box(0.3, 0.3, 0.1, 0.04), mat("gold"), [0, -0.12, 0.5]),
      mesh(
        tube(
          [V(-0.42, 0.1), V(-0.42, 0.42), V(-0.3, 0.54), V(0.3, 0.54), V(0.42, 0.42), V(0.42, 0.1)],
          0.065,
          120,
        ),
        mat("coral"),
      ),
      mesh(box(0.42, 0.22, 0.2, 0.05), metal(), [-0.74, 0.62, -0.12]),
      mesh(cyl(0.06, 0.06, 0.8), mat("gold"), [-0.74, 0.3, -0.12]),
      mesh(cyl(0.1, 0.12, 0.4), mat("coral"), [0.76, 0.56, -0.12]),
      mesh(cyl(0.04, 0.04, 0.5, 0.01), metal(), [0.76, 0.3, -0.12]),
    );
    g.rotation.y = -0.42;
    g.rotation.x = 0.14;
    return g;
  },
  key() {
    const g = group(
      mesh(
        new THREE.TorusGeometry(0.36, 0.13, 28, 96),
        mat("gold", { metalness: 0.55, roughness: 0.2 }),
        [0, 0.62, 0],
      ),
      mesh(cyl(0.11, 0.11, 1.3), mat("gold", { metalness: 0.55, roughness: 0.2 }), [0, -0.4, 0]),
      mesh(cyl(0.16, 0.16, 0.12), mat("gold", { metalness: 0.55, roughness: 0.2 }), [0, 0.16, 0]),
      mesh(box(0.36, 0.16, 0.14, 0.035), mat("gold", { metalness: 0.55, roughness: 0.2 }), [0.2, -0.92, 0]),
      mesh(box(0.28, 0.14, 0.14, 0.035), mat("gold", { metalness: 0.55, roughness: 0.2 }), [0.16, -0.66, 0]),
    );
    g.rotation.z = -0.6;
    g.rotation.y = -0.3;
    return g;
  },
};

// ---------- merges every object's meshes per material: fewer draw calls, same look ----------
function flatten(obj) {
  obj.updateMatrixWorld(true);
  const by = new Map();
  obj.traverse((o) => {
    if (o.isMesh) {
      let g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      if (g.index) g = g.toNonIndexed();
      if (o.matrixWorld.determinant() < 0) flip(g);
      (by.get(o.material) || by.set(o.material, []).get(o.material)).push(g);
    }
  });
  const out = new THREE.Group();
  for (const [m, gs] of by) {
    const g = new THREE.BufferGeometry();
    for (const [n, s] of [
      ["position", 3],
      ["normal", 3],
    ]) {
      const a = new Float32Array(gs.reduce((t, x) => t + x.attributes[n].count * s, 0));
      let i = 0;
      for (const x of gs) {
        a.set(x.attributes[n].array, i);
        i += x.attributes[n].count * s;
      }
      g.setAttribute(n, new THREE.BufferAttribute(a, s));
    }
    const x = new THREE.Mesh(g, m);
    x.castShadow = x.receiveShadow = true;
    out.add(x);
  }
  return out;
}
// a mirrored mesh has its triangles inside out: swap two corners of each
function flip(g) {
  for (const n of ["position", "normal"]) {
    const a = g.attributes[n].array;
    for (let i = 0; i < a.length; i += 9)
      for (let k = 0; k < 3; k++) {
        const t = a[i + 3 + k];
        a[i + 3 + k] = a[i + 6 + k];
        a[i + 6 + k] = t;
      }
  }
}

/** Builds one object, about 2 units tall and centred */
export function makeObject(id) {
  const g = make[id](),
    o = flatten(g),
    h = g.userData.hinge;
  if (h) {
    const w = new THREE.Group();
    w.rotation.copy(g.rotation);
    w.add(h);
    h.traverse((x) => {
      x.castShadow = x.receiveShadow = true;
    });
    o.add(w);
    o.userData.hinge = h;
    h.rotation.y = -0.15;
  }
  return o;
}
export const colors = () => C;
/** Recolours every object; without an argument it goes back to teal and gold */
export function applyPalette(p = PAL) {
  C = { ...FIXED, ...p };
  for (const m of Object.values(mats)) {
    m.color.setHex(C[m.userData.name]);
    if (m.emissiveIntensity && m.userData.name !== "snow")
      m.emissive.setHex(m.emissiveIntensity === 1 ? 0 : 0xffb52e);
  }
}
/**
 * Every 3D view starts here. Throws when the browser would draw without a
 * graphics card: that blocks the page for seconds, so the caller shows its
 * still version instead.
 */
export function createRenderer(options = {}) {
  const r = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: true,
    ...options,
  });
  // Browsers do not always honour the option above, but they do name the renderer
  const gl = r.getContext(),
    info = gl.getExtension("WEBGL_debug_renderer_info"),
    name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) {
    r.dispose();
    r.forceContextLoss();
    throw new Error(`no graphics card (${name})`);
  }
  return r;
}
// light and reflections, shared by the hero and the still pictures: a white studio with three soft boxes
export function studio(renderer, span = 5.2) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(),
    room = new THREE.Scene(),
    pm = new THREE.PMREMGenerator(renderer);
  const lit = (v, side = THREE.DoubleSide) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side });
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), lit(0.5, THREE.BackSide)));
  const soft = (w, h, v, p) => {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(round(w, h, Math.min(w, h) * 0.3), 24), lit(v));
    m.position.set(...p);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  soft(9, 13, 5.5, [-11, 6, 9]);
  soft(3, 12, 1.5, [13, 4, 1]);
  soft(14, 8, 3, [0, 14, 0]);
  soft(22, 9, 0.16, [0, -13, 3]);
  soft(17, 14, 0.1, [15, 0, -5]);
  soft(26, 12, 0.12, [0, 9, -15]);
  scene.environment = pm.fromScene(room, 0.008, 0.1, 60).texture;
  scene.environmentIntensity = 0.95;
  pm.dispose();
  const key = new THREE.DirectionalLight(0xfff6ea, 1.7);
  key.position.set(-5, 8, 10);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 26 });
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.normalBias = 0.025;
  key.shadow.bias = -0.0003;
  key.shadow.intensity = 0.55;
  scene.add(key);
  return scene;
}

// ---------- the same objects as transparent pictures, in whatever colours are active ----------
let shop;
/** Resolves to a blob: URL of the object in the active colours */
export function picture(id, size = 480) {
  if (!shop) {
    const r = createRenderer({ preserveDrawingBuffer: true });
    r.setSize(size, size, false);
    r.setClearColor(0, 0);
    const cam = new THREE.PerspectiveCamera(24, 1, 1, 40);
    cam.position.set(0, 0.15, 6.4);
    cam.lookAt(0, -0.02, 0);
    shop = { r, cam, scene: studio(r, 2), made: {} };
  }
  if (!shop.made[id]) {
    const m = makeObject(id),
      g = new THREE.Group();
    if (m.userData.hinge) m.userData.hinge.rotation.y = -0.74;
    const b = new THREE.Box3().setFromObject(m, true),
      z = b.getSize(new THREE.Vector3());
    m.position.sub(b.getCenter(new THREE.Vector3()));
    g.add(m);
    g.scale.setScalar(2.35 / Math.max(z.x, z.y));
    shop.made[id] = g;
  }
  shop.scene.add(shop.made[id]);
  shop.r.render(shop.scene, shop.cam);
  shop.scene.remove(shop.made[id]);
  return new Promise((ok) => shop.r.domElement.toBlob((b) => ok(URL.createObjectURL(b)), "image/webp", 0.9));
}
