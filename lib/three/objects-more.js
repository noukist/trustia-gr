// =============================================================
// lib/three/objects-more.js
// =============================================================
// The objects of the categories that objects.js does not cover, so
// that every category has its own. Kept apart because the homepage
// does not need them: importing this file adds them to `make`.
// Same rules: about 2 units tall, centred, colours from the palette.
// =============================================================

import * as THREE from "three";
import { make, mat, metal, mesh, group, turn, cyl, round, slab, tube, ball, box } from "./objects";

const TAU = Math.PI * 2;
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const matt = { roughness: 0.8, clearcoat: 0 };
const flat = [Math.PI / 2, 0, 0]; // lays a cylinder on its side, facing the visitor
const turned = (g, y = -0.35, x = 0.1, z = 0) => {
  g.rotation.set(x, y, z);
  return g;
};
const poly = (pts) => {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
};
/** A picture-frame shape: w x h outside, bars of width b */
const frame = (w, h, b, k = 0.05) => {
  const s = round(w, h, k),
    o = new THREE.Path();
  const x = w / 2 - b,
    y = h / 2 - b;
  o.moveTo(-x, -y);
  o.lineTo(-x, y);
  o.lineTo(x, y);
  o.lineTo(x, -y);
  o.closePath();
  s.holes.push(o);
  return s;
};
const flame = (size, name = "coral") =>
  mesh(
    turn((p) => {
      p.moveTo(0, 0);
      p.bezierCurveTo(0.42, 0.02, 0.5, 0.42, 0.24, 0.78);
      p.bezierCurveTo(0.14, 0.95, 0.06, 1.05, 0, 1.25);
    }).scale(size, size, size * 0.6),
    mat(name, { roughness: 0.25 }),
  );
const glass = () => mat("water", { roughness: 0.05 });
const at = (o, x, y, z = 0) => {
  o.position.set(x, y, z);
  return o;
};

/** A small car seen from its side, 2.1 long; several objects are built around it */
function carOf(colour = "teal") {
  const paint = mat(colour),
    dark = mat("coal", { roughness: 0.6 });
  const low = new THREE.Shape();
  low.moveTo(-0.98, -0.34);
  low.lineTo(0.98, -0.34);
  low.quadraticCurveTo(1.05, -0.3, 1.04, -0.12);
  low.quadraticCurveTo(1.02, 0.04, 0.86, 0.08);
  low.lineTo(0.42, 0.14);
  low.lineTo(-0.9, 0.14);
  low.quadraticCurveTo(-1.05, 0.1, -1.05, -0.12);
  low.quadraticCurveTo(-1.05, -0.32, -0.98, -0.34);
  const roof = new THREE.Shape();
  roof.moveTo(-0.84, 0.1);
  roof.lineTo(0.5, 0.1);
  roof.lineTo(0.22, 0.46);
  roof.quadraticCurveTo(0.17, 0.53, 0.06, 0.53);
  roof.lineTo(-0.5, 0.53);
  roof.quadraticCurveTo(-0.62, 0.53, -0.67, 0.46);
  roof.closePath();
  const g = group(
    mesh(slab(low, 0.92, 0.07), paint),
    mesh(slab(roof, 0.78, 0.06), paint),
    // windscreens front and back, a little proud of the roof's slope
    at(turnedZ(mesh(box(0.035, 0.36, 0.62, 0.012), glass()), 0.66), 0.412, 0.31),
    at(turnedZ(mesh(box(0.035, 0.3, 0.6, 0.012), glass()), -0.46), -0.81, 0.31),
    mesh(box(0.04, 0.08, 0.9, 0.015), metal(), [1.1, -0.26, 0]),
    mesh(box(0.04, 0.08, 0.9, 0.015), metal(), [-1.11, -0.26, 0]),
  );
  for (const z of [-1, 1]) {
    g.add(
      mesh(slab(poly([[-0.66, 0.14], [-0.2, 0.14], [-0.2, 0.44], [-0.55, 0.44]]), 0.03, 0.01), glass(), [0, 0, z * 0.395]),
      mesh(slab(poly([[-0.11, 0.14], [0.36, 0.14], [0.14, 0.44], [-0.11, 0.44]]), 0.03, 0.01), glass(), [0, 0, z * 0.395]),
      mesh(ball(0.11, [0.5, 0.85, 1]), mat("bulb"), [1.09, -0.08, z * 0.28]),
      mesh(ball(0.08, [0.4, 0.8, 1]), mat("coral"), [-1.1, -0.05, z * 0.3]),
      mesh(box(0.14, 0.035, 0.03, 0.012), metal(), [-0.24, 0.02, z * 0.465]),
    );
    for (const x of [-0.62, 0.62])
      g.add(
        mesh(cyl(0.25, 0.25, 0.2, 0.05), dark, [x, -0.36, z * 0.4], flat),
        mesh(cyl(0.14, 0.14, 0.22, 0.03), metal(), [x, -0.36, z * 0.4], flat),
      );
  }
  return g;
}
const turnedZ = (o, z) => {
  o.rotation.z = z;
  return o;
};

/** A stylised window: frame, two sashes, glass */
function windowOf(w, h, bar = "white") {
  const g = group(mesh(slab(frame(w, h, 0.13), 0.24, 0.03), mat(bar)));
  for (const k of [-1, 1]) {
    const x = (k * (w - 0.26)) / 4;
    g.add(
      mesh(slab(frame((w - 0.26) / 2, h - 0.26, 0.09, 0.03), 0.14, 0.025), mat(bar), [x, 0, 0.05]),
      mesh(box((w - 0.26) / 2 - 0.12, h - 0.4, 0.03, 0.01), glass(), [x, 0, 0.05]),
    );
  }
  g.add(mesh(box(0.05, 0.24, 0.07, 0.02), metal(), [0.07, -0.02, 0.16]));
  return g;
}

const more = {
  ironing() {
    const sole = new THREE.Shape();
    sole.moveTo(-0.95, -0.42);
    sole.lineTo(0.1, -0.46);
    sole.bezierCurveTo(0.6, -0.42, 0.95, -0.2, 1.1, 0);
    sole.bezierCurveTo(0.95, 0.2, 0.6, 0.42, 0.1, 0.46);
    sole.lineTo(-0.95, 0.42);
    sole.closePath();
    const body = slab(sole, 0.5, 0.12);
    const a = body.attributes.position;
    // the body narrows towards the handle
    for (let i = 0; i < a.count; i++) {
      const k = 1 - Math.max(0, a.getZ(i) + 0.1) * 0.75;
      a.setXY(i, a.getX(i) * k - (1 - k) * 0.3, a.getY(i) * k);
    }
    body.computeVertexNormals();
    const g = group(
      mesh(slab(sole, 0.1, 0.035), metal(), [0, -0.5, 0], [-Math.PI / 2, 0, 0]),
      mesh(body, mat("teal"), [0, -0.2, 0], [-Math.PI / 2, 0, 0]),
      mesh(
        tube(
          [V(-0.72, 0), V(-0.78, 0.34), V(-0.5, 0.56), V(0.02, 0.56), V(0.28, 0.36), V(0.36, 0.0)],
          0.1,
          120,
        ),
        mat("deep"),
      ),
      mesh(cyl(0.13, 0.13, 0.07, 0.02), mat("gold"), [-0.18, 0.09, 0]),
    );
    for (const [x, y] of [
      [0.8, 0.35],
      [1.05, 0.12],
    ])
      g.add(
        mesh(
          tube([V(x, y), V(x + 0.09, y + 0.18), V(x - 0.03, y + 0.36), V(x + 0.07, y + 0.55)], 0.045, 60),
          mat("tint"),
        ),
      );
    return turned(g, 0.45, 0.22);
  },
  pet() {
    const fur = mat("wood", matt),
      dark = mat("soil", matt);
    const g = group(
      mesh(ball(0.5, [0.95, 1.2, 0.9]), fur, [0, -0.5, 0]),
      mesh(ball(0.32, [0.9, 1.2, 0.5]), mat("white", matt), [0, -0.45, 0.3]),
      mesh(ball(0.47, [1.05, 0.95, 0.95]), fur, [0, 0.38, 0.1]),
      mesh(ball(0.22, [1.15, 0.85, 1]), mat("white", matt), [0, 0.25, 0.5]),
      mesh(ball(0.085, [1.3, 0.9, 1]), mat("coal"), [0, 0.35, 0.7]),
      mesh(ball(0.09, [0.9, 0.5, 1.2]), mat("coral"), [0, 0.12, 0.62]),
      mesh(
        new THREE.TorusGeometry(0.33, 0.055, 16, 60),
        mat("coral"),
        [0, 0.0, 0.05],
        [Math.PI / 2 + 0.15, 0, 0],
      ),
      mesh(cyl(0.1, 0.1, 0.04, 0.015), mat("gold"), [0, -0.12, 0.42], flat),
      mesh(tube([V(0.35, -0.8, -0.3), V(0.65, -0.7, -0.35), V(0.78, -0.4, -0.3)], 0.085, 40), fur),
      mesh(ball(0.085), fur, [0.78, -0.4, -0.3]),
    );
    for (const k of [-1, 1])
      g.add(
        mesh(ball(0.2, [0.6, 1.5, 0.45]), dark, [k * 0.47, 0.36, 0.1], [0, 0, k * 0.22]),
        mesh(ball(0.062), mat("coal"), [k * 0.18, 0.47, 0.5]),
        mesh(ball(0.02), mat("white"), [k * 0.18 + 0.02, 0.495, 0.555]),
        mesh(ball(0.17, [0.95, 0.7, 1.4]), fur, [k * 0.24, -1.0, 0.36]),
        mesh(ball(0.26, [0.8, 0.9, 1]), fur, [k * 0.4, -0.84, 0.05]),
      );
    return turned(g, -0.3, 0.06);
  },
  baby() {
    // a teddy bear
    const fur = mat("wood", matt),
      pale = mat("white", matt);
    const g = group(
      mesh(ball(0.52, [1, 1.05, 0.88]), fur, [0, -0.45, 0]),
      mesh(ball(0.33, [1, 1.05, 0.5]), pale, [0, -0.45, 0.31]),
      mesh(ball(0.47, [1.08, 0.95, 0.95]), fur, [0, 0.45, 0]),
      mesh(ball(0.2, [1.1, 0.8, 0.8]), pale, [0, 0.33, 0.38]),
      mesh(ball(0.065, [1.3, 0.9, 1]), mat("coal"), [0, 0.41, 0.54]),
    );
    const bow = [-1, 1].map((k) =>
      mesh(ball(0.13, [1.35, 0.85, 0.6]), mat("coral"), [k * 0.15, 0.0, 0.4], [0, 0, k * 0.3]),
    );
    g.add(...bow, mesh(ball(0.07), mat("coral"), [0, 0, 0.45]));
    for (const k of [-1, 1])
      g.add(
        mesh(ball(0.18, [1, 1, 0.65]), fur, [k * 0.38, 0.83, -0.02]),
        mesh(ball(0.105, [1, 1, 0.5]), pale, [k * 0.38, 0.83, 0.09]),
        mesh(ball(0.052), mat("coal"), [k * 0.17, 0.54, 0.39]),
        mesh(ball(0.18, [0.85, 1.55, 0.9]), fur, [k * 0.56, -0.3, 0.12], [0, 0, k * 0.55]),
        mesh(ball(0.23, [0.95, 0.95, 1.25]), fur, [k * 0.38, -0.88, 0.32]),
        mesh(ball(0.14, [1, 1, 0.35]), pale, [k * 0.39, -0.87, 0.58]),
      );
    return turned(g, -0.28, 0.06);
  },
  care() {
    // a heart leaning on a walking stick
    const h = new THREE.Shape();
    h.moveTo(0, -0.72);
    h.bezierCurveTo(-0.3, -0.42, -0.82, -0.12, -0.82, 0.28);
    h.bezierCurveTo(-0.82, 0.72, -0.24, 0.84, 0, 0.42);
    h.bezierCurveTo(0.24, 0.84, 0.82, 0.72, 0.82, 0.28);
    h.bezierCurveTo(0.82, -0.12, 0.3, -0.42, 0, -0.72);
    const g = group(
      mesh(slab(h, 0.5, 0.17), mat("coral"), [-0.25, 0.02, 0]),
      mesh(
        tube([V(0.72, -1), V(0.72, 0), V(0.72, 0.62), V(0.62, 0.92), V(0.36, 0.98), V(0.16, 0.8)], 0.09, 160),
        mat("wood", { roughness: 0.4 }),
        [0.05, 0, 0.12],
      ),
      mesh(ball(0.09), mat("wood", { roughness: 0.4 }), [0.21, 0.8, 0.12]),
      mesh(cyl(0.12, 0.14, 0.18, 0.04), mat("deep"), [0.77, -1.02, 0.12]),
      mesh(cyl(0.105, 0.105, 0.08, 0.02), mat("gold"), [0.77, 0.4, 0.12]),
    );
    return turned(g, -0.3, 0.06);
  },
  books() {
    const book = (y, c, w, r) => {
      const g = group(
        mesh(box(w, 0.09, 1.0, 0.035), mat(c), [0, 0.15, 0]),
        mesh(box(w, 0.09, 1.0, 0.035), mat(c), [0, -0.15, 0]),
        mesh(box(0.09, 0.38, 1.0, 0.04), mat(c), [-w / 2 + 0.045, 0, 0]),
        mesh(box(w - 0.12, 0.24, 0.9, 0.02), mat("white", matt), [0.02, 0, 0]),
      );
      g.position.y = y;
      g.rotation.y = r;
      return g;
    };
    const cap = group(
      mesh(cyl(0.34, 0.38, 0.28, 0.05), mat("coal", { roughness: 0.5 }), [0, 0.46, 0]),
      mesh(box(1.12, 0.07, 1.12, 0.025), mat("coal", { roughness: 0.5 }), [0, 0.64, 0], [0, 0.7, 0]),
      mesh(cyl(0.06, 0.06, 0.05, 0.02), mat("gold"), [0, 0.7, 0]),
      mesh(
        tube([V(0, 0.71, 0), V(0.4, 0.71, 0.3), V(0.58, 0.62, 0.42), V(0.6, 0.3, 0.44)], 0.022, 60),
        mat("gold"),
      ),
      mesh(cyl(0.035, 0.07, 0.2, 0.01), mat("gold"), [0.6, 0.22, 0.44]),
    );
    return turned(
      group(
        book(-0.8, "teal", 1.55, 0.1),
        book(-0.42, "coral", 1.4, -0.16),
        book(-0.04, "gold", 1.45, 0.12),
        cap,
      ),
      -0.45,
      0.28,
    );
  },
  washer() {
    const g = group(
      mesh(box(1.5, 1.8, 1.1, 0.12), mat("white"), [0, -0.05, 0]),
      mesh(box(1.4, 0.3, 0.04, 0.015), mat("tint"), [0, 0.63, 0.55]),
      mesh(cyl(0.1, 0.1, 0.12, 0.03), mat("teal"), [0.48, 0.63, 0.6], flat),
      mesh(box(0.36, 0.12, 0.03, 0.012), mat("deep"), [-0.42, 0.63, 0.575]),
      mesh(new THREE.TorusGeometry(0.47, 0.085, 24, 96), metal(), [0, -0.18, 0.56]),
      mesh(ball(0.42, [1, 1, 0.38]), glass(), [0, -0.18, 0.54]),
      mesh(ball(0.05), mat("coral"), [0.1, 0.63, 0.575]),
      mesh(ball(0.05), mat("leaf"), [0.25, 0.63, 0.575]),
    );
    for (const [x, y, s] of [
      [-0.14, -0.08, 0.09],
      [0.08, -0.26, 0.12],
      [0.17, -0.04, 0.06],
      [-0.1, -0.33, 0.06],
    ])
      g.add(mesh(ball(s), mat("white", { roughness: 0.1 }), [x, y, 0.68]));
    return turned(g, -0.4, 0.12);
  },
  window() {
    const g = windowOf(1.75, 1.75);
    g.add(mesh(box(2, 0.12, 0.44, 0.04), mat("teal"), [0, -0.93, 0.1]));
    return turned(g, -0.4, 0.08);
  },
  glazing() {
    // a sheet of glass carried by a suction handle
    const g = group(
      mesh(box(1.35, 1.75, 0.09, 0.03), mat("ice", { roughness: 0.04 }), [0.12, 0, -0.14]),
      mesh(box(1.35, 1.75, 0.09, 0.03), glass(), [-0.12, -0.08, 0.1]),
    );
    for (const [x, y, l] of [
      [-0.45, 0.42, 0.55],
      [-0.28, 0.36, 0.3],
    ])
      g.add(mesh(box(0.055, l, 0.012, 0.005), mat("white"), [x, y, 0.15], [0, 0, -0.6]));
    for (const y of [-0.42, 0.16])
      g.add(
        mesh(cyl(0.12, 0.22, 0.1, 0.03), mat("coal"), [0.18, y, 0.2], flat),
        mesh(cyl(0.07, 0.07, 0.2, 0.02), mat("coral"), [0.18, y, 0.3], flat),
      );
    g.add(mesh(new THREE.CapsuleGeometry(0.09, 0.68, 12, 28), mat("coral"), [0.18, -0.13, 0.42]));
    return turned(g, -0.42, 0.06);
  },
  awning() {
    const g = new THREE.Group(),
      n = 7,
      w = 2 / n;
    for (let i = 0; i < n; i++) {
      const c = i % 2 ? "white" : "teal",
        x = -1 + w / 2 + i * w,
        drop = new THREE.Shape();
      drop.moveTo(-w / 2, 0);
      drop.lineTo(w / 2, 0);
      drop.lineTo(w / 2, -0.16);
      drop.absarc(0, -0.16, w / 2, 0, -Math.PI, true);
      drop.closePath();
      g.add(
        mesh(box(w, 0.07, 1.15, 0.012), mat(c, { roughness: 0.5 }), [x, 0.52, 0.02], [0.52, 0, 0]),
        mesh(slab(drop, 0.06, 0.015), mat(c, { roughness: 0.5 }), [x, 0.26, 0.52]),
      );
    }
    g.add(
      mesh(box(2.08, 0.16, 0.16, 0.05), mat("white"), [0, 0.86, -0.5]),
      mesh(cyl(0.42, 0.42, 0.06, 0.02), mat("wood", { roughness: 0.5 }), [0.28, -0.42, 0.15]),
      mesh(cyl(0.045, 0.045, 0.6, 0.01), metal(), [0.28, -0.7, 0.15]),
      mesh(cyl(0.24, 0.28, 0.06, 0.02), metal(), [0.28, -1.0, 0.15]),
      mesh(box(0.46, 0.08, 0.42, 0.03), mat("coral"), [-0.48, -0.62, 0.1]),
      mesh(box(0.46, 0.5, 0.07, 0.03), mat("coral"), [-0.48, -0.34, -0.1], [-0.12, 0, 0]),
    );
    for (const x of [-0.66, -0.3])
      for (const z of [-0.06, 0.26]) g.add(mesh(cyl(0.03, 0.03, 0.4, 0.008), metal(), [x, -0.82, z]));
    return turned(g, -0.42, 0.14);
  },
  safedoor() {
    const shield = new THREE.Shape();
    shield.moveTo(0, 0.42);
    shield.bezierCurveTo(0.12, 0.34, 0.24, 0.3, 0.36, 0.3);
    shield.bezierCurveTo(0.38, -0.08, 0.24, -0.32, 0, -0.44);
    shield.bezierCurveTo(-0.24, -0.32, -0.38, -0.08, -0.36, 0.3);
    shield.bezierCurveTo(-0.24, 0.3, -0.12, 0.34, 0, 0.42);
    const g = group(
      mesh(slab(frame(1.42, 2.2, 0.13), 0.3, 0.03), mat("white")),
      mesh(box(1.16, 1.98, 0.16, 0.03), mat("deep", { roughness: 0.45 }), [0, -0.02, 0]),
      mesh(slab(round(0.86, 0.6, 0.05), 0.05, 0.02), mat("teal"), [0, -0.56, 0.09]),
      mesh(slab(shield, 0.14, 0.045), mat("gold"), [0, 0.32, 0.12]),
      mesh(tube([V(-0.15, 0.32), V(-0.03, 0.2), V(0.17, 0.44)], 0.04, 40), mat("white"), [0, 0, 0.21]),
      mesh(box(0.1, 0.36, 0.05, 0.02), metal(), [0.42, -0.1, 0.1]),
      mesh(new THREE.CapsuleGeometry(0.035, 0.2, 8, 18), metal(), [0.34, -0.04, 0.17], [0, 0, Math.PI / 2]),
    );
    for (const y of [0.7, 0, -0.75]) g.add(mesh(cyl(0.045, 0.045, 0.2, 0.012), metal(), [-0.6, y, 0.14]));
    return turned(g, -0.42, 0.06);
  },
  drywall() {
    const g = group(
      mesh(box(1.25, 1.95, 0.12, 0.02), mat("white", matt), [0.18, 0.02, -0.18], [0, 0, -0.05]),
      mesh(box(1.25, 1.95, 0.12, 0.02), mat("tint", matt), [-0.16, -0.03, 0.05], [0, 0, 0.04]),
    );
    for (const x of [-0.66, 0.34])
      for (let i = 0; i < 4; i++)
        g.add(mesh(cyl(0.04, 0.04, 0.03, 0.01), metal(), [x - i * 0.012, -0.8 + i * 0.52, 0.115], flat));
    // a cordless screwdriver in front
    const d = group(
      mesh(cyl(0.17, 0.17, 0.62, 0.05), mat("gold"), [0, 0.2, 0], [0, 0, Math.PI / 2]),
      mesh(cyl(0.07, 0.13, 0.2, 0.02), mat("coal"), [-0.4, 0.2, 0], [0, 0, Math.PI / 2]),
      mesh(cyl(0.025, 0.025, 0.26, 0.006), metal(), [-0.6, 0.2, 0], [0, 0, Math.PI / 2]),
      mesh(box(0.22, 0.62, 0.22, 0.08), mat("coal"), [0.16, -0.14, 0], [0, 0, 0.12]),
      mesh(box(0.42, 0.2, 0.3, 0.05), mat("gold"), [0.16, -0.5, 0]),
      mesh(box(0.07, 0.14, 0.1, 0.03), mat("coral"), [0.02, -0.02, 0]),
    );
    d.position.set(0.42, -0.42, 0.45);
    g.add(d);
    return turned(g, -0.36, 0.08);
  },
  flooring() {
    const g = new THREE.Group(),
      tones = [
        mat("wood", { roughness: 0.45 }),
        mat("gold", { roughness: 0.45 }),
        mat("carrot", { roughness: 0.45 }),
      ];
    g.add(mesh(box(2.1, 0.12, 1.7, 0.03), mat("tint", matt), [0, -0.42, 0]));
    for (let r = 0; r < 5; r++) {
      const cut = [0.75, 1.3, 0.55, 1.1, 0.9][r],
        z = -0.68 + r * 0.34;
      const plank = (a, b, m, up = 0) =>
        mesh(box(b - a - 0.015, 0.1, 0.325, 0.018), m, [(a + b) / 2, -0.31 + up, z]);
      g.add(plank(-1.05, -1.05 + cut, tones[r % 3]));
      if (r < 4) g.add(plank(-1.05 + cut, 1.05, tones[(r + 1) % 3]));
    }
    const last = mesh(box(1.18, 0.1, 0.325, 0.018), tones[0], [0.5, 0.12, 0.72], [0.1, 0, 0.32]);
    const mallet = group(
      mesh(cyl(0.055, 0.07, 1.05, 0.02), mat("wood", { roughness: 0.5 }), [0, -0.2, 0]),
      mesh(cyl(0.19, 0.19, 0.55, 0.05), mat("teal"), [0, 0.42, 0], [0, 0, Math.PI / 2]),
    );
    mallet.position.set(-0.42, 0.42, 0.1);
    mallet.rotation.set(0.15, 0.3, 0.45);
    g.add(last, mallet);
    return turned(g, -0.5, 0.5);
  },
  tiles() {
    const g = group(mesh(box(1.9, 1.9, 0.1, 0.03), mat("steel", matt), [0, 0, -0.1]));
    const c = ["teal", "white", "gold", "white", "coral", "white", "gold", "white", "teal"];
    c.forEach((n, i) => {
      const x = -0.61 + (i % 3) * 0.61,
        y = 0.61 - Math.floor(i / 3) * 0.61,
        lift = i === 8;
      g.add(
        mesh(
          slab(round(0.57, 0.57, 0.05), 0.11, 0.03),
          mat(n, { roughness: 0.1 }),
          [x + (lift ? 0.18 : 0), y - (lift ? 0.12 : 0), lift ? 0.38 : 0],
          lift ? [0.25, 0.3, -0.18] : [0, 0, 0],
        ),
      );
      if (!lift && n === "white")
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * TAU + Math.PI / 4;
          g.add(
            mesh(
              ball(0.085, [1.4, 0.7, 0.18]),
              mat("teal"),
              [x + Math.cos(a) * 0.12, y + Math.sin(a) * 0.12, 0.055],
              [0, 0, a],
            ),
          );
        }
    });
    return turned(g, -0.45, 0.12);
  },
  plastering() {
    // a trowel with fresh plaster
    const blade = poly([
      [-0.8, -0.42],
      [0.8, -0.42],
      [0.8, 0.42],
      [-0.8, 0.42],
    ]);
    const g = group(
      mesh(slab(blade, 0.06, 0.02), metal(), [0, 0, 0]),
      mesh(ball(0.5, [1.25, 0.62, 0.42]), mat("white", matt), [-0.1, 0.02, -0.12]),
      mesh(ball(0.26, [1.3, 0.8, 0.6]), mat("white", matt), [0.42, -0.1, -0.12]),
      mesh(tube([V(-0.2, 0, 0.04), V(-0.2, 0, 0.3), V(0.2, 0, 0.3), V(0.2, 0, 0.04)], 0.045, 60), metal()),
      mesh(new THREE.CapsuleGeometry(0.12, 0.72, 12, 32), mat("coral"), [0, 0, 0.42], [0, 0, Math.PI / 2]),
    );
    g.rotation.set(-0.5, 0.75, 0.55);
    return group(g);
  },
  carpentry() {
    const blade = new THREE.Shape();
    blade.moveTo(-1.05, 0.1);
    blade.lineTo(0.42, 0.28);
    blade.lineTo(0.42, -0.3);
    for (let i = 0; i < 18; i++) {
      const x = 0.42 - (i * 1.47) / 18,
        y = -0.3 + i * 0.012;
      blade.lineTo(x - 0.041, y - 0.075);
      blade.lineTo(x - 0.0817, y + 0.012);
    }
    blade.closePath();
    const saw = group(
      mesh(slab(blade, 0.05, 0.012), metal()),
      mesh(slab(frame(0.62, 0.66, 0.17, 0.2), 0.2, 0.06), mat("coral"), [0.62, 0, 0], [0, 0, 0.1]),
      mesh(cyl(0.045, 0.045, 0.22, 0.01), mat("gold"), [0.4, 0.14, 0], flat),
      mesh(cyl(0.045, 0.045, 0.22, 0.01), mat("gold"), [0.4, -0.14, 0], flat),
    );
    saw.rotation.z = -0.42;
    saw.position.set(0.05, 0.42, 0.05);
    const log = group(
      mesh(cyl(0.34, 0.34, 1.85, 0.04), mat("soil", matt), [0, 0, 0], [0, 0, Math.PI / 2]),
      ...[-1, 1].map((k) =>
        mesh(cyl(0.3, 0.3, 0.05, 0.015), mat("wood", matt), [k * 0.92, 0, 0], [0, 0, Math.PI / 2]),
      ),
      ...[0.1, 0.19].map((r) =>
        mesh(
          new THREE.TorusGeometry(r, 0.014, 10, 48),
          mat("carrot", matt),
          [0.948, 0, 0],
          [0, Math.PI / 2, 0],
        ),
      ),
    );
    log.position.y = -0.62;
    return turned(group(saw, log), -0.5, 0.14);
  },
  railing() {
    const iron = mat("deep", { roughness: 0.35 }),
      g = group(
        mesh(
          new THREE.CapsuleGeometry(0.075, 2.0, 12, 28),
          mat("gold", { metalness: 0.5, roughness: 0.25 }),
          [0, 0.72, 0],
          [0, 0, Math.PI / 2],
        ),
        mesh(box(1.96, 0.08, 0.09, 0.02), iron, [0, -0.72, 0]),
        mesh(box(1.96, 0.06, 0.07, 0.02), iron, [0, 0.48, 0]),
      );
    for (const x of [-0.94, 0.94])
      g.add(
        mesh(box(0.15, 1.72, 0.15, 0.03), iron, [x, -0.14, 0]),
        mesh(ball(0.13), mat("gold", { metalness: 0.5, roughness: 0.25 }), [x, 0.87, 0]),
        mesh(box(0.34, 0.08, 0.34, 0.03), iron, [x, -1.0, 0]),
      );
    for (const x of [-0.7, -0.24, 0.24, 0.7]) g.add(mesh(cyl(0.032, 0.032, 1.2, 0.008), iron, [x, -0.12, 0]));
    for (const x of [-0.47, 0, 0.47])
      g.add(
        mesh(new THREE.TorusGeometry(0.15, 0.03, 14, 48), iron, [x, 0.12, 0]),
        mesh(new THREE.TorusGeometry(0.15, 0.03, 14, 48), iron, [x, -0.36, 0]),
        mesh(ball(0.055), mat("gold", { metalness: 0.5, roughness: 0.25 }), [x, -0.12, 0]),
      );
    return turned(g, -0.45, 0.1);
  },
  heating() {
    const g = new THREE.Group();
    for (let i = 0; i < 6; i++)
      g.add(mesh(slab(round(0.25, 1.35, 0.12), 0.36, 0.09), mat("white"), [-0.78 + i * 0.29, -0.2, 0]));
    g.add(
      mesh(cyl(0.07, 0.07, 1.8, 0.02), mat("white"), [-0.05, 0.3, 0], [0, 0, Math.PI / 2]),
      mesh(cyl(0.07, 0.07, 1.8, 0.02), mat("white"), [-0.05, -0.7, 0], [0, 0, Math.PI / 2]),
      mesh(cyl(0.05, 0.05, 0.3, 0.012), metal(), [0.93, -0.88, 0]),
      mesh(cyl(0.13, 0.13, 0.22, 0.04), mat("teal"), [1.0, -0.7, 0], [0, 0, Math.PI / 2]),
    );
    const f = group(flame(0.95), at(flame(0.55, "bulb"), 0, 0.02, 0.17));
    f.position.set(-0.05, -0.62, 0.42);
    g.add(f);
    return turned(g, -0.4, 0.1);
  },
  boiler() {
    // a floor boiler: display and buttons on top, the flame behind a round window, the burner's pipe at the side
    const g = group(
      mesh(box(1.3, 1.85, 1, 0.12), mat("white"), [0, 0, 0]),
      mesh(box(1.18, 0.34, 0.05, 0.02), mat("teal"), [0, 0.62, 0.5]),
      mesh(box(0.4, 0.17, 0.03, 0.012), mat("tint"), [-0.28, 0.62, 0.535]),
      mesh(ball(0.055), mat("gold"), [0.14, 0.62, 0.53]),
      mesh(ball(0.055), mat("coral"), [0.34, 0.62, 0.53]),
      mesh(cyl(0.44, 0.44, 0.05, 0.02), mat("coal", { roughness: 0.6 }), [0, -0.2, 0.5], flat),
      mesh(new THREE.TorusGeometry(0.44, 0.075, 24, 96), metal(), [0, -0.2, 0.52]),
      mesh(cyl(0.17, 0.17, 0.62, 0.02), metal(), [0.12, 1.15, -0.1]),
      mesh(tube([V(0.6, -0.45), V(0.9, -0.45), V(0.98, -0.55), V(0.98, -0.92)], 0.075), mat("gold", { metalness: 0.4, roughness: 0.3 })),
    );
    g.add(at(flame(0.52), 0, -0.52, 0.56), at(flame(0.29, "bulb"), 0, -0.51, 0.66));
    return turned(g, -0.4, 0.1);
  },
  wallpaper() {
    const sheet = box(1.15, 1.7, 0.035, 0.012),
      g = group(
        mesh(sheet, mat("tint", matt), [-0.1, -0.22, 0]),
        mesh(cyl(0.2, 0.2, 1.17, 0.02), mat("tint", matt), [-0.1, 0.72, 0.17], [0, 0, Math.PI / 2]),
        mesh(cyl(0.07, 0.07, 1.36, 0.02), mat("wood", matt), [-0.1, 0.72, 0.17], [0, 0, Math.PI / 2]),
      );
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 3; x++) {
        const px = -0.48 + x * 0.38 + (y % 2) * 0.0,
          py = 0.3 - y * 0.4;
        g.add(mesh(ball(0.05, [1, 1, 0.3]), mat((x + y) % 2 ? "coral" : "gold"), [px, py, 0.02]));
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * TAU + 0.3;
          g.add(
            mesh(
              ball(0.05, [1.25, 0.7, 0.2]),
              mat((x + y) % 2 ? "teal" : "coral"),
              [px + Math.cos(a) * 0.09, py + Math.sin(a) * 0.09, 0.02],
              [0, 0, a],
            ),
          );
        }
      }
    // the brush that smooths it down
    const brush = group(
      mesh(box(0.72, 0.2, 0.16, 0.05), mat("wood", { roughness: 0.4 }), [0, 0.2, 0]),
      mesh(box(0.66, 0.24, 0.1, 0.02), mat("coal", matt), [0, 0, 0]),
    );
    brush.position.set(0.52, -0.62, 0.3);
    brush.rotation.set(-0.3, 0, 0.4);
    g.add(brush);
    return turned(g, -0.36, 0.06);
  },
  camera() {
    const body = group(
      mesh(box(1.35, 0.62, 0.62, 0.14), mat("white"), [0, 0, 0]),
      mesh(box(1.55, 0.09, 0.76, 0.035), mat("teal"), [0.06, 0.36, 0]),
      mesh(cyl(0.27, 0.27, 0.16, 0.04), mat("coal"), [0.72, 0, 0], [0, 0, -Math.PI / 2]),
      mesh(ball(0.19, [0.5, 1, 1]), mat("deep", { roughness: 0.04 }), [0.8, 0, 0]),
      mesh(ball(0.045), mat("white"), [0.88, 0.07, 0.07]),
      mesh(ball(0.05), mat("red", { emissive: 0xffb52e, emissiveIntensity: 0.12 }), [0.42, 0.14, 0.31]),
    );
    body.rotation.z = -0.24;
    body.position.set(0.15, 0.3, 0);
    const g = group(
      body,
      mesh(ball(0.15), metal(), [-0.22, -0.12, 0]),
      mesh(tube([V(-0.22, -0.12), V(-0.3, -0.5), V(-0.72, -0.62)], 0.085, 60), metal()),
      mesh(cyl(0.36, 0.36, 0.12, 0.04), mat("teal"), [-0.8, -0.62, 0], [0, 0, Math.PI / 2]),
    );
    return turned(g, -0.75, 0.1);
  },
  shutter() {
    const g = windowOf(1.6, 1.8);
    g.add(mesh(box(1.86, 0.36, 0.46, 0.06), mat("teal"), [0, 0.96, 0.12]));
    for (let i = 0; i < 8; i++)
      g.add(mesh(box(1.5, 0.115, 0.1, 0.035), mat("tint"), [0, 0.73 - i * 0.123, 0.2]));
    g.add(
      mesh(box(1.52, 0.07, 0.13, 0.025), mat("deep"), [0, -0.25, 0.2]),
      mesh(box(1.86, 0.11, 0.42, 0.04), mat("white"), [0, -0.95, 0.1]),
    );
    for (const k of [-1, 1]) g.add(mesh(box(0.1, 1.7, 0.18, 0.03), mat("teal"), [k * 0.8, -0.05, 0.18]));
    return turned(g, -0.4, 0.08);
  },
  lashes() {
    const almond = new THREE.Shape();
    almond.moveTo(-1, -0.05);
    almond.bezierCurveTo(-0.55, 0.62, 0.55, 0.62, 1, -0.05);
    almond.bezierCurveTo(0.55, -0.55, -0.55, -0.55, -1, -0.05);
    const g = group(
      mesh(slab(almond, 0.3, 0.1), mat("white"), [0, -0.18, 0]),
      mesh(ball(0.36, [1, 1, 0.4]), mat("teal", { roughness: 0.08 }), [0, -0.15, 0.1]),
      mesh(ball(0.19, [1, 1, 0.4]), mat("coal", { roughness: 0.05 }), [0, -0.15, 0.2]),
      mesh(ball(0.065, [1, 1, 0.5]), mat("white"), [0.11, -0.03, 0.27]),
      mesh(
        tube(
          [
            V(-1.02, -0.22, 0.12),
            V(-0.55, 0.19, 0.14),
            V(0, 0.32, 0.15),
            V(0.55, 0.19, 0.14),
            V(1.02, -0.22, 0.12),
          ],
          0.06,
          90,
        ),
        mat("coal"),
      ),
      mesh(
        tube(
          [V(-0.86, 0.72, 0.05), V(-0.3, 1.0, 0.08), V(0.35, 0.98, 0.08), V(0.92, 0.62, 0.05)],
          0.095,
          90,
        ).scale(1, 1, 0.8),
        mat("soil", matt),
      ),
    );
    for (let i = 0; i < 9; i++) {
      const t = i / 8,
        x = -0.92 + t * 1.84,
        y = 0.33 - 0.56 * (x / 1.02) ** 2 * 0.95,
        a = (0.5 - t) * 1.9;
      const lash = mesh(
        cyl(0.004, 0.042, 0.4, 0.002),
        mat("coal"),
        [x - Math.sin(a) * 0.2, y + Math.cos(a) * 0.17, 0.22],
        [0.45, 0, a],
      );
      g.add(lash);
    }
    return turned(g, -0.24, 0.04);
  },
  architect() {
    // a plan, a set square and a pencil
    const tri = poly([
      [-0.62, -0.5],
      [0.72, -0.5],
      [-0.62, 0.72],
    ]);
    tri.holes.push(
      new THREE.Path(
        [
          [-0.4, -0.29],
          [-0.4, 0.24],
          [0.18, -0.29],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
      ),
    );
    const plan = group(
      mesh(box(1.9, 1.5, 0.05, 0.02), mat("deep", matt)),
      mesh(cyl(0.11, 0.11, 1.5, 0.02), mat("deep", matt), [0.95, 0, 0.1]),
    );
    const l = (x, y, w, h) => plan.add(mesh(box(w, h, 0.015, 0.005), mat("white"), [x, y, 0.032]));
    l(-0.15, 0.5, 1.3, 0.035);
    l(-0.15, -0.5, 1.3, 0.035);
    l(-0.8, 0, 0.035, 1.03);
    l(0.5, 0, 0.035, 1.03);
    l(-0.1, 0.2, 0.035, 0.6);
    l(-0.45, -0.1, 0.7, 0.035);
    plan.rotation.z = 0.08;
    const pencil = group(
      mesh(cyl(0.085, 0.085, 1.2, 0.01), mat("gold"), [0, 0.1, 0]),
      mesh(cyl(0.085, 0.02, 0.24, 0.005), mat("wood", matt), [0, -0.62, 0]),
      mesh(cyl(0.03, 0.004, 0.09, 0.002), mat("coal"), [0, -0.73, 0]),
      mesh(cyl(0.09, 0.09, 0.1, 0.01), metal(), [0, 0.74, 0]),
      mesh(cyl(0.085, 0.085, 0.13, 0.03), mat("coral"), [0, 0.85, 0]),
    );
    pencil.position.set(0.42, 0.25, 0.42);
    pencil.rotation.set(0, 0, -0.55);
    const square = mesh(
      slab(tri, 0.08, 0.025),
      mat("coral", { roughness: 0.12 }),
      [-0.32, -0.3, 0.22],
      [0, 0, 0.1],
    );
    return turned(group(plan, square, pencil), -0.35, 0.1);
  },
  armchair() {
    const c = mat("teal", { roughness: 0.75, clearcoat: 0 }),
      g = group(
        mesh(box(1.2, 0.34, 1.0, 0.14), c, [0, -0.42, 0.08]),
        mesh(box(1.3, 1.25, 0.32, 0.16), c, [0, 0.1, -0.42], [-0.12, 0, 0]),
        mesh(box(0.98, 0.24, 0.86, 0.11), mat("tint", matt), [0, -0.2, 0.14]),
        mesh(box(0.56, 0.52, 0.2, 0.1), mat("gold", matt), [0.08, 0.14, -0.12], [-0.25, 0, 0.14]),
      );
    for (const k of [-1, 1]) {
      g.add(mesh(box(0.28, 0.72, 1.02, 0.14), c, [k * 0.68, -0.26, 0.04]));
      for (const z of [-0.36, 0.42])
        g.add(
          mesh(
            cyl(0.055, 0.035, 0.32, 0.01),
            mat("wood", { roughness: 0.4 }),
            [k * 0.56, -0.74, z],
            [0, 0, k * 0.12],
          ),
        );
    }
    return turned(g, -0.55, 0.16);
  },
  smart() {
    // a phone that controls the house
    const g = group(
      mesh(slab(round(1.12, 2.0, 0.2), 0.18, 0.06), mat("deep")),
      mesh(slab(round(0.98, 1.84, 0.13), 0.03, 0.01), mat("white"), [0, 0, 0.09]),
      mesh(
        slab(
          poly([
            [-0.36, 0],
            [0, 0.32],
            [0.36, 0],
            [0.26, 0],
            [0.26, -0.34],
            [-0.26, -0.34],
            [-0.26, 0],
          ]),
          0.14,
          0.03,
        ),
        mat("teal"),
        [0, 0.02, 0.16],
      ),
      mesh(box(0.15, 0.22, 0.05, 0.015), mat("gold"), [0, -0.2, 0.24]),
    );
    for (let i = 0; i < 3; i++)
      g.add(
        mesh(
          new THREE.TorusGeometry(0.13 + i * 0.13, 0.036, 14, 40, 1.5),
          mat("coral"),
          [0, 0.42, 0.14],
          [0, 0, Math.PI / 2 - 0.75],
        ),
      );
    for (const [y, on] of [
      [-0.5, 1],
      [-0.72, 0],
    ])
      g.add(
        mesh(slab(round(0.42, 0.15, 0.074), 0.05, 0.02), mat(on ? "leaf" : "steel"), [0.12, y, 0.12]),
        mesh(ball(0.075, [1, 1, 0.6]), mat("white"), [0.12 + (on ? 0.13 : -0.13), y, 0.15]),
        mesh(ball(0.06, [1, 1, 0.4]), mat(on ? "bulb" : "water"), [-0.28, y, 0.12]),
      );
    return turned(g, -0.35, -0.03, 0.06);
  },
  kitchen() {
    const g = group(
      mesh(box(1.9, 0.95, 0.9, 0.05), mat("white"), [0, -0.45, 0]),
      mesh(box(2.04, 0.1, 1.02, 0.03), mat("wood", { roughness: 0.4 }), [0, 0.07, 0]),
      mesh(box(1.8, 0.1, 0.78, 0.02), mat("deep"), [0, -0.95, -0.02]),
      mesh(
        slab(frame(0.72, 0.56, 0.05, 0.08), 0.06, 0.02),
        metal(),
        [-0.5, 0.13, 0.05],
        [-Math.PI / 2, 0, 0],
      ),
      mesh(box(0.62, 0.02, 0.46, 0.008), mat("deep"), [-0.5, 0.125, 0.05]),
      mesh(
        tube(
          [
            V(-0.5, 0.12, -0.34),
            V(-0.5, 0.62, -0.34),
            V(-0.5, 0.78, -0.2),
            V(-0.5, 0.74, -0.02),
            V(-0.5, 0.6, 0),
          ],
          0.05,
          90,
        ),
        metal(),
      ),
    );
    for (const x of [-0.47, 0.47])
      g.add(
        mesh(slab(round(0.86, 0.8, 0.05), 0.06, 0.02), mat("teal"), [x, -0.44, 0.47]),
        mesh(new THREE.CapsuleGeometry(0.026, 0.26, 8, 16), mat("gold"), [
          x - Math.sign(x) * 0.28,
          -0.24,
          0.53,
        ]),
      );
    // a pot on the hob
    g.add(
      mesh(box(0.74, 0.03, 0.62, 0.012), mat("coal", { roughness: 0.1 }), [0.52, 0.135, 0]),
      mesh(cyl(0.27, 0.25, 0.34, 0.04), mat("coral"), [0.52, 0.33, 0]),
      mesh(cyl(0.22, 0.28, 0.07, 0.025), mat("coral"), [0.52, 0.53, 0]),
      mesh(ball(0.055), mat("gold"), [0.52, 0.6, 0]),
      ...[-1, 1].map((k) =>
        mesh(new THREE.TorusGeometry(0.07, 0.025, 12, 28), mat("gold"), [0.52 + k * 0.29, 0.4, 0]),
      ),
    );
    return turned(g, -0.45, 0.24);
  },
  insulation() {
    // the layers of a wall, each one shorter than the last
    const g = new THREE.Group();
    for (let r = 0; r < 6; r++)
      for (let k = 0; k < 3; k++) {
        const x = -0.72 + k * 0.5 + (r % 2) * 0.24;
        g.add(mesh(box(0.47, 0.27, 0.22, 0.03), mat("coral", matt), [x, -0.82 + r * 0.3, -0.36]));
      }
    g.add(
      mesh(box(1.42, 1.6, 0.26, 0.05), mat("gold", matt), [-0.24, -0.16, -0.08]),
      mesh(box(1.1, 1.3, 0.1, 0.03), mat("tint", matt), [-0.42, -0.31, 0.12]),
      mesh(box(0.78, 1.0, 0.09, 0.03), mat("white", matt), [-0.58, -0.46, 0.23]),
    );
    // thermometer
    const t = group(
      mesh(new THREE.CapsuleGeometry(0.13, 1.0, 12, 32), mat("white"), [0, 0.12, 0]),
      mesh(ball(0.22), mat("red", { roughness: 0.1 }), [0, -0.5, 0]),
      mesh(new THREE.CapsuleGeometry(0.055, 0.6, 10, 20), mat("red", { roughness: 0.1 }), [0, -0.1, 0.1]),
    );
    for (let i = 0; i < 4; i++)
      t.add(mesh(box(0.08, 0.02, 0.02, 0.006), mat("coal"), [0.06, 0.05 + i * 0.16, 0.13]));
    t.position.set(0.62, -0.2, 0.5);
    g.add(t);
    return turned(g, -0.4, 0.1);
  },
  bricks() {
    const g = new THREE.Group();
    for (let r = 0; r < 5; r++)
      for (let k = 0; k < 4; k++) {
        const half = r % 2,
          w = half && (k === 0 || k === 3) ? 0.24 : 0.5;
        if (!half && k === 3) continue;
        if (r === 4 && k > 1) continue;
        const x = half ? [-0.67, -0.27, 0.27, 0.67][k] : -0.54 + k * 0.54;
        g.add(
          mesh(box(w, 0.28, 0.52, 0.035), mat((r + k) % 3 ? "coral" : "carrot", matt), [
            x,
            -0.86 + r * 0.33,
            0,
          ]),
        );
      }
    for (let r = 0; r < 4; r++)
      g.add(mesh(box(1.52, 0.06, 0.46, 0.012), mat("steel", matt), [0, -0.695 + r * 0.33, 0]));
    // trowel on top
    const t = group(
      mesh(
        slab(
          poly([
            [0, -0.5],
            [0.27, 0.1],
            [0.16, 0.24],
            [-0.16, 0.24],
            [-0.27, 0.1],
          ]),
          0.05,
          0.015,
        ),
        metal(),
      ),
      mesh(tube([V(0, 0.2, 0), V(0, 0.32, 0.1), V(0, 0.42, 0.1)], 0.035, 40), metal()),
      mesh(new THREE.CapsuleGeometry(0.075, 0.32, 12, 24), mat("teal"), [0, 0.64, 0.1]),
    );
    t.position.set(0.52, 0.72, 0.16);
    t.rotation.set(0.1, -0.2, -0.7);
    g.add(t);
    return turned(g, -0.45, 0.12);
  },
  fireplace() {
    const g = group(
      mesh(box(1.7, 0.2, 0.86, 0.04), mat("white"), [0, 0.52, 0.04]),
      mesh(box(1.86, 0.1, 0.96, 0.03), mat("wood", { roughness: 0.4 }), [0, 0.67, 0.04]),
      mesh(box(2.0, 0.14, 1.1, 0.04), mat("tint", matt), [0, -0.94, 0.12]),
      mesh(box(1.1, 1.3, 0.1, 0.02), mat("coal", matt), [0, -0.22, -0.28]),
      ...[-1, 1].map((k) => mesh(box(0.36, 1.32, 0.74, 0.04), mat("white"), [k * 0.64, -0.22, 0.02])),
      ...[-1, 1].map((k) =>
        mesh(
          cyl(0.085, 0.085, 0.9, 0.02),
          mat("soil", matt),
          [k * 0.05, -0.76, 0.12 + k * 0.05],
          [0, k * 0.35, Math.PI / 2],
        ),
      ),
      at(flame(0.72), -0.05, -0.74, 0.1),
      at(flame(0.46, "bulb"), 0.04, -0.72, 0.26),
      at(flame(0.42, "carrot"), 0.24, -0.74, 0.12),
      mesh(cyl(0.12, 0.09, 0.26, 0.03), mat("teal"), [-0.55, 0.85, 0.05]),
      mesh(ball(0.15), mat("leaf", matt), [-0.55, 1.06, 0.05]),
      mesh(box(0.3, 0.36, 0.05, 0.02), mat("gold"), [0.5, 0.9, 0.0], [-0.12, -0.1, 0]),
    );
    return turned(g, -0.4, 0.1);
  },
  elevator() {
    const g = group(
      mesh(slab(frame(1.6, 2.1, 0.18), 0.5, 0.05), mat("white")),
      mesh(
        box(1.3, 1.8, 0.1, 0.02),
        mat("bulb", { emissive: 0xffb52e, emissiveIntensity: 0.12 }),
        [0, 0, -0.18],
      ),
      ...[-1, 1].map((k) => mesh(box(0.46, 1.76, 0.08, 0.02), metal(), [k * 0.41, 0, 0.02])),
      mesh(box(0.62, 0.22, 0.08, 0.03), mat("deep"), [0, 0.96, 0.26]),
      mesh(box(0.3, 0.72, 0.1, 0.05), mat("teal"), [1.05, -0.05, 0.16]),
    );
    const arrow = (k) =>
      slab(
        poly([
          [-0.09, -0.06 * k],
          [0.09, -0.06 * k],
          [0, 0.09 * k],
        ]),
        0.05,
        0.012,
      );
    const up = arrow(1);
    g.add(
      mesh(up, mat("white"), [1.05, 0.12, 0.23]),
      mesh(up, mat("gold"), [1.05, -0.22, 0.23], [0, 0, Math.PI]),
      mesh(up, mat("gold"), [-0.14, 0.955, 0.31]),
      mesh(up, mat("steel"), [0.14, 0.965, 0.31], [0, 0, Math.PI]),
    );
    return turned(g, -0.36, 0.06);
  },
  pool() {
    const g = group(
      mesh(slab(round(2.1, 1.6, 0.36), 0.4, 0.05), mat("white"), [0, -0.5, 0], [-Math.PI / 2, 0, 0]),
      mesh(
        slab(round(1.8, 1.3, 0.26), 0.06, 0.02),
        mat("water", { roughness: 0.03 }),
        [0, -0.29, 0],
        [-Math.PI / 2, 0, 0],
      ),
    );
    for (const x of [0.34, 0.74])
      g.add(
        mesh(
          tube(
            [V(x, -0.4, -0.38), V(x, 0.35, -0.38), V(x, 0.56, -0.52), V(x, 0.35, -0.7), V(x, -0.3, -0.72)],
            0.045,
            90,
          ),
          metal(),
        ),
      );
    for (const y of [-0.18, 0.08]) g.add(mesh(box(0.42, 0.05, 0.12, 0.02), metal(), [0.54, y, -0.38]));
    // swimming ring in four colours
    const swim = new THREE.Group();
    for (let i = 0; i < 8; i++)
      swim.add(
        mesh(
          new THREE.TorusGeometry(0.34, 0.125, 24, 20, TAU / 8),
          mat(i % 2 ? "white" : "coral"),
          [0, 0, 0],
          [0, 0, (i / 8) * TAU],
        ),
      );
    swim.position.set(-0.32, -0.19, 0.12);
    swim.rotation.x = -Math.PI / 2 + 0.12;
    g.add(swim);
    return turned(g, -0.5, 0.42);
  },
  fence() {
    const g = group(
      ...[-0.45, 0.25].map((y) => mesh(box(2.16, 0.15, 0.09, 0.03), mat("tint"), [0, y, -0.08])),
    );
    for (let i = 0; i < 5; i++) {
      const s = poly([
        [-0.15, -0.9],
        [0.15, -0.9],
        [0.15, 0.52],
        [0, 0.76],
        [-0.15, 0.52],
      ]);
      g.add(mesh(slab(s, 0.12, 0.03), mat("white"), [-0.84 + i * 0.42, 0, 0.03]));
      for (const y of [-0.45, 0.25])
        g.add(mesh(cyl(0.028, 0.028, 0.03, 0.008), mat("gold"), [-0.84 + i * 0.42, y, 0.1], flat));
    }
    for (let i = 0; i < 9; i++)
      g.add(
        mesh(ball(0.15 + (i % 3) * 0.03, [1, 0.8, 0.8]), mat("leaf", matt), [
          -0.98 + i * 0.245,
          -0.92,
          0.12 + (i % 2) * 0.08,
        ]),
      );
    for (const [x, c] of [
      [-0.66, "coral"],
      [0.08, "gold"],
      [0.7, "coral"],
    ])
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        g.add(
          mesh(ball(0.045, [1.2, 0.8, 0.5]), mat(k ? c : "bulb"), [
            x + (k ? Math.cos(a) * 0.075 : 0),
            -0.78 + (k ? Math.sin(a) * 0.075 : 0),
            0.34,
          ]),
        );
      }
    return turned(g, -0.42, 0.1);
  },
  digger() {
    const y = mat("gold"),
      dark = mat("coal", { roughness: 0.5 });
    const g = new THREE.Group();
    for (const z of [-0.36, 0.36]) {
      g.add(mesh(slab(round(1.3, 0.42, 0.2), 0.3, 0.05), dark, [-0.3, -0.8, z]));
      for (const x of [-0.7, -0.3, 0.1])
        g.add(mesh(cyl(0.12, 0.12, 0.32, 0.02), metal(), [x, -0.8, z], flat));
    }
    const arm = (a, b, w) => {
      const d = V(b[0] - a[0], b[1] - a[1]),
        m = mesh(box(d.length() + w, w, 0.2, 0.05), y, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.12]);
      m.rotation.z = Math.atan2(d.y, d.x);
      return m;
    };
    const bucket = new THREE.Shape();
    bucket.moveTo(0.2, 0.2);
    bucket.lineTo(-0.2, 0.14);
    bucket.bezierCurveTo(-0.3, -0.12, -0.12, -0.32, 0.16, -0.24);
    bucket.lineTo(0.04, -0.1);
    bucket.bezierCurveTo(-0.08, -0.1, -0.08, 0.02, 0.2, 0.2);
    g.add(
      mesh(box(1.05, 0.12, 0.7, 0.04), dark, [-0.3, -0.53, 0]),
      mesh(box(1.2, 0.42, 0.86, 0.09), y, [-0.38, -0.27, 0]),
      mesh(box(0.56, 0.62, 0.62, 0.07), y, [-0.18, 0.2, -0.1]),
      mesh(box(0.42, 0.4, 0.64, 0.03), glass(), [-0.16, 0.26, -0.1]),
      mesh(box(0.06, 0.36, 0.5, 0.02), glass(), [0.1, 0.26, -0.1]),
      mesh(box(0.66, 0.08, 0.7, 0.03), mat("deep"), [-0.18, 0.55, -0.1]),
      mesh(cyl(0.05, 0.05, 0.3, 0.01), metal(), [-0.75, 0.08, 0.2]),
      arm([0.1, -0.2], [0.62, 0.72], 0.17),
      arm([0.62, 0.72], [1.08, 0.1], 0.14),
      mesh(slab(bucket, 0.44, 0.04), mat("deep"), [1.1, -0.16, 0.12]),
      mesh(cyl(0.075, 0.075, 0.3, 0.02), metal(), [0.62, 0.72, 0.12], flat),
      mesh(cyl(0.06, 0.06, 0.28, 0.02), metal(), [1.08, 0.08, 0.12], flat),
      mesh(ball(0.3, [1.4, 0.6, 1]), mat("soil", matt), [1.02, -0.92, 0.12]),
    );
    return turned(g, -0.4, 0.12);
  },
  // ── Things that are not trades: empty states, steps, badges ──
  search() {
    const g = group(
      mesh(new THREE.TorusGeometry(0.62, 0.13, 32, 100), mat("teal")),
      mesh(new THREE.TorusGeometry(0.52, 0.045, 24, 100), mat("gold", { roughness: 0.28 }), [0, 0, 0.06]),
      mesh(cyl(0.52, 0.52, 0.05, 0.02), glass(), [0, 0, 0], flat),
      mesh(tube([V(-0.32, 0.12), V(-0.24, 0.27), V(-0.08, 0.35)], 0.035, 40), mat("white"), [0, 0, 0.06]),
    );
    const handle = group(
      mesh(cyl(0.12, 0.12, 0.2, 0.03), mat("gold", { roughness: 0.28 }), [0, -0.82, 0]),
      mesh(new THREE.CapsuleGeometry(0.145, 0.62, 16, 40), mat("deep"), [0, -1.28, 0]),
    );
    handle.rotation.z = Math.PI / 4;
    g.add(handle);
    return turned(g, -0.3, 0.05);
  },
  coins() {
    const g = new THREE.Group(),
      gold = () => mat("gold", { roughness: 0.28 });
    const coin = (x, y, z, rx = 0, rz = 0) => {
      const c = group(
        mesh(cyl(0.46, 0.46, 0.17, 0.04), gold()),
        mesh(new THREE.TorusGeometry(0.36, 0.028, 16, 80), mat("tint"), [0, 0.085, 0], flat),
      );
      c.rotation.set(rx, 0, rz);
      return at(c, x, y, z);
    };
    for (let i = 0; i < 3; i++) g.add(coin(-0.5 + (i % 2) * 0.04, -0.72 + i * 0.185, 0));
    for (let i = 0; i < 5; i++) g.add(coin(0.5 - (i % 2) * 0.05, -0.72 + i * 0.185, -0.12));
    // one coin stands in front, with the euro sign
    const euro = group(
      mesh(cyl(0.52, 0.52, 0.17, 0.045), gold(), [0, 0, 0], flat),
      mesh(new THREE.TorusGeometry(0.42, 0.03, 16, 90), mat("tint"), [0, 0, 0.085]),
      mesh(new THREE.TorusGeometry(0.2, 0.05, 16, 60, 4.2), mat("deep"), [0.05, 0, 0.09], [0, 0, 1.04]),
      mesh(box(0.3, 0.065, 0.06, 0.02), mat("deep"), [-0.11, 0.06, 0.1]),
      mesh(box(0.3, 0.065, 0.06, 0.02), mat("deep"), [-0.11, -0.07, 0.1]),
    );
    g.add(at(euro, -0.42, 0.42, 0.28));
    return turned(g, -0.2, 0.26);
  },
  list() {
    const g = group(
      mesh(slab(round(1.6, 2.05, 0.16), 0.16, 0.05), mat("wood")),
      mesh(slab(round(1.34, 1.72, 0.07), 0.05, 0.015), mat("white"), [0, -0.06, 0.11]),
      mesh(slab(round(0.72, 0.26, 0.09), 0.16, 0.04), metal(), [0, 0.92, 0.12]),
      mesh(new THREE.TorusGeometry(0.12, 0.04, 16, 50), metal(), [0, 1.06, 0.1]),
    );
    ["teal", "gold", "coral"].forEach((c, i) => {
      const y = 0.42 - i * 0.48;
      g.add(
        mesh(slab(round(0.28, 0.28, 0.08), 0.06, 0.02), mat(c), [-0.42, y, 0.15]),
        mesh(
          tube([V(-0.49, y, 0.2), V(-0.44, y - 0.055, 0.2), V(-0.34, y + 0.06, 0.2)], 0.022, 40),
          mat("white"),
        ),
        mesh(slab(round(0.68, 0.1, 0.05), 0.03, 0.01), mat("steel"), [0.2, y, 0.14]),
      );
    });
    return turned(g, -0.35, 0.05, 0.05);
  },
  idcard() {
    const g = group(
      mesh(slab(round(2.05, 1.4, 0.16), 0.13, 0.045), mat("white")),
      mesh(slab(round(2.05, 0.36, 0.14), 0.15, 0.045), mat("teal"), [0, 0.52, 0]),
      mesh(slab(round(0.66, 0.72, 0.1), 0.05, 0.015), mat("tint"), [-0.56, -0.13, 0.08]),
      mesh(ball(0.14, [1, 1.05, 0.7]), mat("coral"), [-0.56, 0.02, 0.15]),
      mesh(ball(0.23, [1, 0.72, 0.5]), mat("coral"), [-0.56, -0.31, 0.12]),
      mesh(slab(round(0.76, 0.12, 0.06), 0.03, 0.01), mat("deep"), [0.38, 0.1, 0.09]),
      mesh(slab(round(0.76, 0.09, 0.045), 0.03, 0.01), mat("steel"), [0.38, -0.12, 0.09]),
      mesh(slab(round(0.5, 0.09, 0.045), 0.03, 0.01), mat("steel"), [0.25, -0.3, 0.09]),
      mesh(cyl(0.2, 0.2, 0.09, 0.03), mat("gold"), [0.8, -0.5, 0.13], flat),
      mesh(tube([V(0.7, -0.5, 0.2), V(0.77, -0.58, 0.2), V(0.9, -0.42, 0.2)], 0.028, 40), mat("white")),
    );
    return turned(g, -0.32, 0.08, 0.06);
  },
  bell() {
    const body = turn((p) => {
      p.moveTo(0, 0.82);
      p.bezierCurveTo(0.42, 0.82, 0.55, 0.5, 0.57, 0.05);
      p.bezierCurveTo(0.59, -0.32, 0.72, -0.42, 0.84, -0.56);
      p.bezierCurveTo(0.88, -0.66, 0.8, -0.7, 0.7, -0.7);
      p.lineTo(0, -0.7);
    });
    const g = group(
      mesh(body, mat("gold", { roughness: 0.25 })),
      mesh(new THREE.TorusGeometry(0.565, 0.055, 20, 90), mat("teal"), [0, -0.12, 0], flat),
      mesh(ball(0.2), mat("coral"), [0, -0.78, 0]),
      mesh(new THREE.TorusGeometry(0.15, 0.055, 20, 60), mat("gold"), [0, 0.95, 0]),
    );
    return turned(g, -0.3, 0.12, 0.2);
  },
  trophy() {
    const gold = mat("gold", { roughness: 0.22 });
    const g = group(
      mesh(
        turn((p) => {
          p.moveTo(0, -0.22);
          p.bezierCurveTo(0.42, -0.14, 0.62, 0.25, 0.64, 0.92);
          p.lineTo(0.56, 0.92);
          p.bezierCurveTo(0.52, 0.4, 0.36, 0.1, 0, 0.02);
        }),
        gold,
      ),
      mesh(new THREE.TorusGeometry(0.6, 0.05, 20, 90), gold, [0, 0.92, 0], flat),
      mesh(cyl(0.08, 0.13, 0.36, 0.02), gold, [0, -0.36, 0]),
      mesh(cyl(0.3, 0.34, 0.12, 0.04), gold, [0, -0.56, 0]),
      mesh(box(0.92, 0.36, 0.7, 0.07), mat("deep"), [0, -0.8, 0]),
      mesh(slab(round(0.5, 0.16, 0.04), 0.04, 0.012), mat("tint"), [0, -0.8, 0.37]),
    );
    for (const k of [-1, 1])
      g.add(
        mesh(
          tube([V(k * 0.56, 0.7), V(k * 0.95, 0.72), V(k * 0.92, 0.3), V(k * 0.44, 0.12)], 0.065, 80),
          gold,
        ),
      );
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5,
        r = i % 2 ? 0.12 : 0.25;
      if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.add(mesh(slab(star, 0.1, 0.03), mat("coral"), [0, 0.46, 0.58], [0.14, 0, 0]));
    return turned(g, -0.3, 0.14);
  },
  heart() {
    const s = new THREE.Shape();
    s.moveTo(0, -0.85);
    s.bezierCurveTo(-0.35, -0.5, -0.98, -0.12, -0.98, 0.38);
    s.bezierCurveTo(-0.98, 0.95, -0.28, 1.05, 0, 0.5);
    s.bezierCurveTo(0.28, 1.05, 0.98, 0.95, 0.98, 0.38);
    s.bezierCurveTo(0.98, -0.12, 0.35, -0.5, 0, -0.85);
    // rounder than slab(): the whole edge is a curve
    const soft = new THREE.ExtrudeGeometry(s, {
      depth: 0.12,
      bevelSize: 0.2,
      bevelThickness: 0.2,
      bevelSegments: 16,
      curveSegments: 60,
    }).translate(0, 0, -0.06);
    return turned(group(mesh(soft, mat("coral", { roughness: 0.22 }))), -0.35, 0.06, 0.08);
  },
  lock() {
    const g = group(
      mesh(slab(round(1.4, 1.14, 0.2), 0.56, 0.1), mat("gold", { roughness: 0.28 }), [0, -0.4, 0]),
      mesh(
        tube(
          [
            V(-0.44, 0.05),
            V(-0.44, 0.56),
            V(-0.3, 0.86),
            V(0, 0.98),
            V(0.3, 0.86),
            V(0.44, 0.56),
            V(0.44, 0.05),
          ],
          0.12,
          160,
        ),
        metal(),
      ),
      mesh(cyl(0.17, 0.17, 0.06, 0.02), mat("deep"), [0, -0.28, 0.3], flat),
      mesh(box(0.13, 0.38, 0.06, 0.03), mat("deep"), [0, -0.5, 0.3]),
    );
    return turned(g, -0.35, 0.1);
  },
  chart() {
    const g = group(mesh(box(2.1, 0.16, 0.9, 0.06), mat("white"), [0, -0.86, 0]));
    [
      ["tint", 0.5],
      ["teal", 0.86],
      ["gold", 1.2],
      ["coral", 1.6],
    ].forEach(([c, h], i) =>
      g.add(mesh(box(0.36, h, 0.42, 0.07), mat(c), [-0.72 + i * 0.48, -0.78 + h / 2, -0.05])),
    );
    g.add(
      mesh(
        tube(
          [V(-0.78, -0.02, 0.32), V(-0.24, 0.34, 0.32), V(0.2, 0.42, 0.32), V(0.72, 1.02, 0.32)],
          0.05,
          120,
        ),
        mat("deep"),
      ),
      mesh(ball(0.1), mat("deep"), [0.72, 1.02, 0.32]),
    );
    return turned(g, -0.35, 0.14);
  },
  bag() {
    const body = new THREE.Shape();
    body.moveTo(-0.76, -0.95);
    body.lineTo(0.76, -0.95);
    body.lineTo(0.66, 0.45);
    body.lineTo(-0.66, 0.45);
    body.closePath();
    const g = group(
      mesh(slab(body, 0.7, 0.09), mat("teal")),
      mesh(slab(round(1.42, 0.2, 0.07), 0.76, 0.05), mat("deep"), [0, 0.42, 0]),
    );
    for (const z of [-0.24, 0.24])
      g.add(
        mesh(
          tube(
            [V(-0.34, 0.45, z), V(-0.32, 0.88, z), V(0, 1.04, z), V(0.32, 0.88, z), V(0.34, 0.45, z)],
            0.055,
            120,
          ),
          mat("gold"),
        ),
      );
    const smile = mesh(
      new THREE.TorusGeometry(0.26, 0.045, 16, 60, Math.PI),
      mat("white"),
      [0, -0.2, 0.44],
      [0, 0, Math.PI],
    );
    g.add(
      smile,
      mesh(ball(0.06), mat("white"), [-0.26, -0.18, 0.44]),
      mesh(ball(0.06), mat("white"), [0.26, -0.18, 0.44]),
    );
    return turned(g, -0.38, 0.1);
  },
  cone() {
    const at1 = (y) => 0.6 - ((y + 0.76) / 1.7) * 0.5; // the cone's radius at a height
    const ring = (a, b, c) =>
      mesh(
        turn((p) => {
          p.moveTo(0, a);
          p.lineTo(at1(a), a);
          p.lineTo(at1(b), b);
          p.lineTo(0, b);
        }),
        mat(c, { roughness: 0.4 }),
      );
    const g = group(
      mesh(box(1.6, 0.17, 1.6, 0.07), mat("deep"), [0, -0.86, 0]),
      ring(-0.78, -0.42, "coral"),
      ring(-0.42, -0.1, "white"),
      ring(-0.1, 0.24, "coral"),
      ring(0.24, 0.52, "white"),
      ring(0.52, 0.9, "coral"),
      mesh(ball(at1(0.9), [1, 0.5, 1]), mat("coral"), [0, 0.9, 0]),
    );
    return turned(g, -0.45, 0.16);
  },
  receipt() {
    const s = new THREE.Shape(),
      n = 7,
      w = 1.36;
    s.moveTo(-w / 2, 1);
    s.lineTo(-w / 2, -0.86);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w / n) * i;
      s.lineTo(x + w / n / 2, -1.02);
      s.lineTo(x + w / n, -0.86);
    }
    s.lineTo(w / 2, 1);
    s.closePath();
    const g = group(
      mesh(slab(s, 0.1, 0.03), mat("white")),
      mesh(slab(round(0.7, 0.15, 0.07), 0.04, 0.012), mat("teal"), [0, 0.7, 0.07]),
    );
    for (let i = 0; i < 3; i++)
      g.add(
        mesh(slab(round(0.6, 0.085, 0.04), 0.03, 0.01), mat("steel"), [-0.22, 0.36 - i * 0.25, 0.07]),
        mesh(slab(round(0.24, 0.085, 0.04), 0.03, 0.01), mat("steel"), [0.4, 0.36 - i * 0.25, 0.07]),
      );
    g.add(
      mesh(box(1.08, 0.035, 0.03, 0.01), mat("deep"), [0, -0.36, 0.07]),
      mesh(slab(round(0.44, 0.13, 0.06), 0.04, 0.012), mat("coral"), [-0.3, -0.58, 0.07]),
      mesh(slab(round(0.34, 0.13, 0.06), 0.04, 0.012), mat("gold"), [0.35, -0.58, 0.07]),
    );
    return turned(g, -0.35, 0.05, 0.07);
  },
  gift() {
    const g = group(
      mesh(box(1.4, 1.05, 1.2, 0.08), mat("teal"), [0, -0.42, 0]),
      mesh(box(1.6, 0.32, 1.4, 0.08), mat("teal"), [0, 0.22, 0]),
      mesh(box(0.3, 1.08, 1.24, 0.03), mat("gold"), [0, -0.42, 0]),
      mesh(box(0.3, 0.35, 1.44, 0.04), mat("gold"), [0, 0.22, 0]),
      mesh(ball(0.14), mat("gold"), [0, 0.5, 0]),
    );
    for (const k of [-1, 1])
      g.add(
        mesh(
          tube([V(0, 0.46), V(k * 0.26, 0.88), V(k * 0.62, 0.86), V(k * 0.58, 0.56), V(0, 0.48)], 0.085, 120),
          mat("gold"),
        ),
      );
    return turned(g, -0.45, 0.2);
  },
  done() {
    const g = group(
      mesh(cyl(0.98, 0.98, 0.3, 0.1), mat("teal"), [0, 0, 0], flat),
      mesh(new THREE.TorusGeometry(0.8, 0.035, 20, 100), mat("tint"), [0, 0, 0.15]),
      mesh(tube([V(-0.42, 0.0, 0.2), V(-0.12, -0.32, 0.2)], 0.11, 20), mat("white")),
      mesh(tube([V(-0.12, -0.32, 0.2), V(0.46, 0.34, 0.2)], 0.11, 20), mat("white")),
      mesh(ball(0.11), mat("white"), [-0.42, 0, 0.2]),
      mesh(ball(0.11), mat("white"), [-0.12, -0.32, 0.2]),
      mesh(ball(0.11), mat("white"), [0.46, 0.34, 0.2]),
    );
    return turned(g, -0.35, 0.08);
  },
  mail() {
    const g = group(
      mesh(slab(round(2, 1.36, 0.14), 0.26, 0.06), mat("white")),
      mesh(
        slab(
          poly([
            [-0.94, 0.62],
            [0.94, 0.62],
            [0, -0.16],
          ]),
          0.08,
          0.04,
        ),
        mat("tint"),
        [0, 0.02, 0.15],
      ),
      mesh(cyl(0.2, 0.2, 0.1, 0.03), mat("coral"), [0, -0.1, 0.24], flat),
      mesh(tube([V(-0.94, -0.58, 0.17), V(-0.34, -0.08, 0.17)], 0.025, 20), mat("steel")),
      mesh(tube([V(0.94, -0.58, 0.17), V(0.34, -0.08, 0.17)], 0.025, 20), mat("steel")),
    );
    return turned(g, -0.35, 0.1, 0.06);
  },
  // ── Vehicles, technology and sport: for categories an admin adds ──
  car() {
    return turned(carOf(), -0.55, 0.14);
  },
  carlift() {
    // a car on a two-post lift, its underside open to the mechanic
    const car = carOf("gold");
    car.scale.setScalar(0.8);
    car.position.y = 0.34;
    const g = group(car, mesh(box(2.1, 0.09, 1.16, 0.03), mat("coal", { roughness: 0.5 }), [0, -0.96, 0]));
    for (const z of [-0.52, 0.52]) {
      g.add(
        mesh(box(0.2, 1.6, 0.14, 0.03), mat("teal"), [0, -0.16, z]),
        mesh(box(0.42, 0.08, 0.2, 0.03), mat("deep"), [0, -0.88, z]),
        mesh(box(1.15, 0.08, 0.14, 0.03), metal(), [0, -0.09, z * 0.78]),
      );
    }
    return turned(g, -0.5, 0.1);
  },
  bodywork() {
    // spray gun of a body shop, with its paint cup on top and a puff of paint
    const g = group(
      mesh(cyl(0.17, 0.17, 1.0, 0.05), metal(), [-0.05, 0.1, 0], [0, 0, Math.PI / 2]),
      mesh(cyl(0.12, 0.2, 0.26, 0.03), mat("gold"), [-0.66, 0.1, 0], [0, 0, Math.PI / 2]),
      mesh(cyl(0.09, 0.09, 0.3, 0.02), metal(), [-0.06, 0.3, 0]),
      mesh(cyl(0.38, 0.17, 0.56, 0.04), mat("teal"), [-0.06, 0.66, 0]),
      mesh(cyl(0.41, 0.41, 0.12, 0.04), mat("deep"), [-0.06, 0.98, 0]),
      mesh(cyl(0.09, 0.09, 0.2, 0.03), mat("gold"), [0.52, 0.1, 0], [0, 0, Math.PI / 2]),
    );
    const grip = mesh(box(0.28, 1.0, 0.24, 0.09), mat("deep"), [0.36, -0.42, 0]);
    grip.rotation.z = 0.2;
    g.add(
      grip,
      mesh(tube([V(0.12, 0), V(-0.02, -0.22), V(0.02, -0.46), V(0.16, -0.52)], 0.045), metal()),
      mesh(cyl(0.08, 0.08, 0.16, 0.02), metal(), [0.48, -0.98, 0]),
    );
    for (const [x, y, r] of [[-0.98, 0.1, 0.1], [-1.16, 0.26, 0.075], [-1.18, -0.04, 0.085], [-1.36, 0.12, 0.06]])
      g.add(mesh(ball(r), mat("coral"), [x, y, 0]));
    return turned(g, 0.35, 0.1);
  },
  battery() {
    // car battery with a plus, a minus and a flash
    const g = group(
      mesh(box(1.8, 1.05, 0.95, 0.08), mat("deep"), [0, -0.22, 0]),
      mesh(box(1.88, 0.24, 1.03, 0.07), mat("teal"), [0, 0.38, 0]),
      mesh(cyl(0.15, 0.17, 0.24, 0.03), mat("coral"), [-0.6, 0.6, 0]),
      mesh(cyl(0.15, 0.17, 0.24, 0.03), metal(), [0.6, 0.6, 0]),
      mesh(box(0.3, 0.075, 0.05, 0.015), mat("white"), [-0.62, -0.18, 0.485]),
      mesh(box(0.075, 0.3, 0.05, 0.015), mat("white"), [-0.62, -0.18, 0.485]),
      mesh(box(0.3, 0.075, 0.05, 0.015), mat("white"), [0.62, -0.18, 0.485]),
      mesh(
        slab(poly([[0.09, 0.36], [-0.2, -0.05], [-0.02, -0.05], [-0.09, -0.36], [0.2, 0.07], [0.02, 0.07]]), 0.08, 0.02),
        mat("bulb"),
        [0, -0.2, 0.5],
      ),
    );
    return turned(g, -0.42, 0.2);
  },
  tyre() {
    // tyre with its tread and a five-spoke wheel
    const rubber = mat("coal", { roughness: 0.75, clearcoat: 0.05 });
    const g = group(
      mesh(
        turn((p) => {
          p.moveTo(0.6, -0.24);
          p.quadraticCurveTo(0.62, -0.3, 0.7, -0.3);
          p.lineTo(0.84, -0.3);
          p.quadraticCurveTo(0.98, -0.29, 0.98, -0.16);
          p.lineTo(0.98, 0.16);
          p.quadraticCurveTo(0.98, 0.29, 0.84, 0.3);
          p.lineTo(0.7, 0.3);
          p.quadraticCurveTo(0.62, 0.3, 0.6, 0.24);
          p.lineTo(0.6, -0.24);
        }, 96),
        rubber,
        [0, 0, 0],
        flat,
      ),
      mesh(new THREE.TorusGeometry(0.58, 0.055, 20, 72), metal(), [0, 0, 0.2]),
      mesh(cyl(0.58, 0.58, 0.1, 0.02), mat("deep"), [0, 0, -0.02], flat),
      mesh(cyl(0.17, 0.17, 0.2, 0.04), mat("gold"), [0, 0, 0.17], flat),
    );
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + Math.PI / 2,
        spoke = mesh(box(0.5, 0.15, 0.1, 0.04), metal(), [Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0.15]);
      spoke.rotation.z = a;
      g.add(spoke);
    }
    // the tread: two rows of blocks, shifted against each other
    for (let i = 0; i < 36; i++)
      for (const k of [-1, 1]) {
        const a = ((i + (k > 0 ? 0.5 : 0)) / 36) * TAU,
          block = mesh(box(0.07, 0.115, 0.24, 0.02), rubber, [Math.cos(a) * 0.985, Math.sin(a) * 0.985, k * 0.13]);
        block.rotation.z = a;
        g.add(block);
      }
    return turned(g, -0.6, 0.12);
  },
  carwash() {
    // a car under foam, with bubbles around it
    const g = group(at(carOf("teal"), 0, -0.24));
    const foam = mat("white", { roughness: 0.35 });
    for (const [x, y, z, r] of [
      [-0.5, 0.34, 0.1, 0.2], [-0.25, 0.4, -0.05, 0.26], [0.04, 0.4, 0.12, 0.23], [0.28, 0.32, -0.05, 0.19], [-0.12, 0.42, 0.28, 0.17],
      [-0.38, 0.3, 0.34, 0.15], [0.2, 0.3, 0.32, 0.14], [0.78, 0.0, 0.18, 0.15], [0.64, 0.03, 0.34, 0.11], [0.88, -0.02, -0.02, 0.12],
    ])
      g.add(mesh(ball(r), foam, [x, y, z]));
    const bubble = mat("water", { roughness: 0.04 });
    for (const [x, y, r] of [[-0.88, 0.62, 0.13], [0.56, 0.74, 0.16], [0.98, 0.46, 0.09], [-0.5, 0.92, 0.09], [0.12, 1.0, 0.11]])
      g.add(mesh(ball(r), bubble, [x, y, 0.1]));
    return turned(g, -0.5, 0.14);
  },
  motorbike() {
    // scooter: the everyday two wheels of a Greek city
    const body = mat("teal"),
      dark = mat("coal", { roughness: 0.6 });
    const g = new THREE.Group();
    for (const x of [-0.72, 0.76])
      g.add(
        mesh(new THREE.TorusGeometry(0.25, 0.095, 20, 56), dark, [x, -0.66, 0]),
        mesh(cyl(0.18, 0.18, 0.1, 0.02), metal(), [x, -0.66, 0], flat),
        mesh(cyl(0.06, 0.06, 0.2, 0.02), mat("gold"), [x, -0.66, 0], flat),
      );
    const tail = new THREE.Shape();
    tail.moveTo(-0.08, -0.52);
    tail.lineTo(-0.38, -0.52);
    tail.bezierCurveTo(-0.44, -0.3, -0.96, -0.26, -1.04, -0.42);
    tail.bezierCurveTo(-1.14, -0.1, -1.04, 0.06, -0.86, 0.08);
    tail.lineTo(-0.2, 0.08);
    tail.bezierCurveTo(-0.06, 0.04, -0.12, -0.26, -0.08, -0.52);
    const shield = new THREE.Shape();
    shield.moveTo(0.2, -0.54);
    shield.lineTo(0.32, -0.54);
    shield.bezierCurveTo(0.5, -0.3, 0.52, 0.1, 0.46, 0.44);
    shield.lineTo(0.34, 0.46);
    shield.bezierCurveTo(0.36, 0.1, 0.34, -0.2, 0.2, -0.4);
    shield.closePath();
    const guard = new THREE.Shape();
    guard.absarc(0, 0, 0.42, 0.35, Math.PI - 0.5, false);
    guard.absarc(0, 0, 0.36, Math.PI - 0.5, 0.35, true);
    guard.closePath();
    g.add(
      mesh(slab(tail, 0.46, 0.09), body),
      mesh(slab(shield, 0.6, 0.05), body),
      mesh(slab(guard, 0.26, 0.04), body, [0.76, -0.66, 0]),
      mesh(box(0.5, 0.1, 0.46, 0.04), mat("deep"), [0.06, -0.53, 0]),
      mesh(box(0.84, 0.15, 0.4, 0.07), mat("wood", { roughness: 0.55 }), [-0.56, 0.16, 0]),
      mesh(tube([V(0.42, 0.62), V(0.5, 0.2), V(0.66, -0.3), V(0.76, -0.66)], 0.055), metal()),
      mesh(box(0.24, 0.24, 0.3, 0.09), body, [0.42, 0.56, 0]),
      mesh(ball(0.115, [0.6, 1, 1]), mat("bulb"), [0.54, 0.56, 0]),
      mesh(cyl(0.035, 0.035, 0.94, 0.01), metal(), [0.36, 0.66, 0], flat),
      mesh(cyl(0.055, 0.055, 0.2, 0.02), dark, [0.36, 0.66, 0.42], flat),
      mesh(cyl(0.055, 0.055, 0.2, 0.02), dark, [0.36, 0.66, -0.42], flat),
      mesh(tube([V(0.38, 0.64, 0.28), V(0.42, 0.84, 0.36)], 0.018, 8), metal()),
      mesh(ball(0.1, [0.35, 1, 1]), metal(), [0.42, 0.9, 0.38]),
      mesh(box(0.06, 0.11, 0.26, 0.025), mat("coral"), [-1.05, -0.1, 0]),
    );
    return turned(g, -0.5, 0.12);
  },
  laptop() {
    const screen = new THREE.Group();
    screen.add(
      mesh(box(1.9, 1.24, 0.09, 0.04), mat("deep"), [0, 0.62, 0]),
      mesh(box(1.7, 1.02, 0.03, 0.01), mat("tint", { roughness: 0.1 }), [0, 0.64, 0.045]),
      // a window with three lines, and a gold button
      mesh(box(0.92, 0.09, 0.03, 0.012), mat("teal"), [-0.26, 0.92, 0.07]),
      mesh(box(1.2, 0.07, 0.03, 0.012), mat("white"), [-0.12, 0.72, 0.07]),
      mesh(box(1.04, 0.07, 0.03, 0.012), mat("white"), [-0.2, 0.57, 0.07]),
      mesh(box(0.42, 0.17, 0.04, 0.018), mat("gold"), [-0.51, 0.34, 0.07]),
    );
    screen.position.set(0, -0.44, -0.52);
    screen.rotation.x = -0.24;
    const g = group(
      screen,
      mesh(box(1.96, 0.11, 1.26, 0.05), metal(), [0, -0.5, 0.08]),
      mesh(box(0.56, 0.02, 0.32, 0.008), mat("tint"), [0, -0.44, 0.48]),
    );
    const keys = mat("coal", { roughness: 0.5 });
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 11; c++) g.add(mesh(box(0.125, 0.035, 0.115, 0.012), keys, [(c - 5) * 0.155, -0.435, -0.3 + r * 0.15]));
    return turned(g, -0.42, 0.34);
  },
  photo() {
    // photographer's camera
    const g = group(
      mesh(box(1.9, 1.12, 0.62, 0.12), mat("teal"), [0, -0.1, 0]),
      mesh(box(1.92, 0.3, 0.64, 0.08), mat("white"), [0, 0.34, 0]),
      mesh(box(0.66, 0.34, 0.5, 0.1), mat("white"), [0, 0.58, 0]),
      mesh(box(0.4, 0.17, 0.05, 0.02), mat("bulb"), [0, 0.6, 0.25]),
      mesh(cyl(0.13, 0.13, 0.12, 0.03), mat("coral"), [-0.66, 0.54, 0]),
      mesh(cyl(0.17, 0.17, 0.1, 0.03), metal(), [0.64, 0.53, 0]),
      mesh(cyl(0.52, 0.52, 0.2, 0.05), metal(), [0, -0.12, 0.36], flat),
      mesh(cyl(0.45, 0.45, 0.36, 0.05), mat("coal", { roughness: 0.35 }), [0, -0.12, 0.52], flat),
      mesh(new THREE.TorusGeometry(0.4, 0.045, 20, 72), mat("gold"), [0, -0.12, 0.7]),
      mesh(ball(0.33, [1, 1, 0.35]), mat("water", { roughness: 0.03 }), [0, -0.12, 0.66]),
      mesh(ball(0.07, [1, 1, 0.4]), mat("white"), [-0.13, 0.02, 0.77]),
    );
    return turned(g, -0.42, 0.14);
  },
  dumbbell() {
    const g = group(mesh(cyl(0.1, 0.1, 1.5, 0.02), metal(), [0, 0, 0], [0, 0, Math.PI / 2]));
    for (const k of [-1, 1])
      g.add(
        mesh(cyl(0.56, 0.56, 0.24, 0.07), mat("teal"), [k * 0.5, 0, 0], [0, 0, Math.PI / 2]),
        mesh(cyl(0.42, 0.42, 0.2, 0.06), mat("deep"), [k * 0.73, 0, 0], [0, 0, Math.PI / 2]),
        mesh(cyl(0.17, 0.17, 0.16, 0.04), mat("gold"), [k * 0.9, 0, 0], [0, 0, Math.PI / 2]),
      );
    return turned(g, -0.6, 0.2, 0.32);
  },
};

Object.assign(make, more);
