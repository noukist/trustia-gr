// =============================================================
// lib/three/seasons.js
// =============================================================
// What the opening house wears at Christmas and at Easter.
//
//   christmas  snow on the roof and the yard, icicles, string lights,
//              a tree with presents, a snowman, a wreath on the door
//   easter     red eggs, a blossoming tree, daisies and poppies, a
//              lamb, candles, butterflies, and fireworks at the end
//
// dress() adds the decorations to the house of house.js and returns
// how they move. Which season is on is decided in lib/graphics.ts.
// =============================================================

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mat, mesh, cyl, turn, slab, group } from "./objects";

const TAU = Math.PI * 2;
/** Snow glows a little by itself, otherwise it turns grey at dusk */
export const SNOW = { roughness: 0.75, clearcoat: 0, emissive: 0xa9c6de, emissiveIntensity: 0.22 };
const soft = { roughness: 0.8, clearcoat: 0 };
const box = (w, h, d, r = 0.03) =>
  new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const ball = (r, s = [1, 1, 1]) => new THREE.SphereGeometry(r, 32, 22).scale(...s);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (p, a, b) => {
  const x = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
// the same "random" numbers on every visit, so the scene always looks as it was checked
const dice = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const wire = (points, r = 0.012) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 6, r, 8);

/** Points along a cord that hangs between a and b */
function cord(a, b, sag, n) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      p = a.clone().lerp(b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    return p;
  });
}

// ---------- shared pieces ----------
function egg(size, material) {
  return mesh(
    turn((p) => {
      p.moveTo(0, -0.5);
      p.bezierCurveTo(0.25, -0.5, 0.39, -0.32, 0.39, -0.08);
      p.bezierCurveTo(0.39, 0.22, 0.2, 0.55, 0, 0.55);
    }).scale(size, size, size),
    material,
  );
}
const redEgg = (size) => egg(size, mat("red", { roughness: 0.12 }));

function ring(leaves, berries, r = 0.21) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(r, 0.06, 16, 48), mat(leaves, soft)));
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU,
      k = r + (i % 2 ? 0.045 : -0.035);
    g.add(mesh(ball(0.045), mat(leaves, soft), [Math.cos(a) * k, Math.sin(a) * k, 0.035]));
  }
  berries.forEach((c, i) => {
    const a = (i / berries.length) * TAU + 0.3;
    g.add(mesh(ball(0.032), mat(c), [Math.cos(a) * r, Math.sin(a) * r, 0.075]));
  });
  return g;
}

function bow(size, color = "red") {
  const g = new THREE.Group();
  for (const k of [-1, 1])
    g.add(
      mesh(
        new THREE.TorusGeometry(0.5, 0.2, 16, 32).scale(1, 0.62, 0.8),
        mat(color),
        [k * 0.55, 0.08, 0],
        [0, 0, k * 0.35],
      ),
      mesh(box(0.26, 0.95, 0.12, 0.05), mat(color), [k * 0.28, -0.55, 0], [0, 0, k * 0.35]),
    );
  g.add(mesh(ball(0.26), mat(color), [0, 0, 0.08]));
  g.scale.setScalar(size);
  return g;
}

function candle(h, r = 0.07) {
  const g = group(
    mesh(cyl(r, r, h, r * 0.4), mat("white", { roughness: 0.4 }), [0, h / 2, 0]),
    mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8), mat("soil"), [0, h + 0.02, 0]),
  );
  const flame = mesh(
    turn((p) => {
      p.moveTo(0, 0);
      p.bezierCurveTo(0.055, 0.01, 0.06, 0.09, 0, 0.22);
    }),
    new THREE.MeshBasicMaterial({ color: 0xffc04a }),
    [0, h + 0.035, 0],
  );
  g.add(flame);
  g.userData.flame = flame;
  return g;
}

/** Bulbs of a string of lights: one material per colour, so each colour can blink on its own */
function bulbSet() {
  return [0xffc247, 0xe5352f, 0x35a85a, 0x3f9be0].map(
    (c) =>
      new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 0.2,
        clearcoat: 1,
        emissive: c,
        emissiveIntensity: 1,
      }),
  );
}
function lightString(points, bulbs, size = 0.05) {
  const g = group(mesh(wire(points), mat("deep", soft)));
  points.forEach((p, i) => {
    g.add(
      mesh(new THREE.CapsuleGeometry(size * 0.75, size * 0.8, 8, 18), bulbs[i % bulbs.length], [
        p.x,
        p.y - size,
        p.z,
      ]),
    );
  });
  return g;
}

/** Small round dots drawn with a hard edge: snowflakes and sparks stay sharp on any screen */
function dots(count, size, color, vertexColors = false) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  if (vertexColors)
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 4).fill(1), 4));
  const m = new THREE.PointsMaterial({ size, color, vertexColors, transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
       float edge = length(gl_PointCoord - 0.5);
       gl_FragColor.a *= 1.0 - smoothstep(0.5 - fwidth(edge) * 1.5, 0.5, edge);`,
    );
  };
  const p = new THREE.Points(geo, m);
  p.frustumCulled = false; // its points move, so the bounds measured once would be wrong
  return p;
}

// ---------- Christmas ----------
function firTree(h, bulbs, rich = true) {
  const g = new THREE.Group(),
    rnd = dice(11);
  g.add(mesh(cyl(0.09, 0.11, 0.4), mat("soil", soft), [0, 0.16, 0]));
  const tiers = [
    [0.3, 0.86, 0.95],
    [0.78, 0.7, 0.85],
    [1.24, 0.53, 0.74],
    [1.66, 0.36, 0.62],
  ];
  tiers.forEach(([y, r, th], n) => {
    // each tier has a wavy hem, like branches
    const geo = new THREE.LatheGeometry(
      [
        V(0, 0.06, 0),
        V(r * 0.55, 0.05, 0),
        V(r * 0.93, -0.02, 0),
        V(r, 0.02, 0),
        V(r * 0.9, 0.12, 0),
        V(r * 0.42, th * 0.58, 0),
        V(0, th, 0),
      ].map((p) => new THREE.Vector2(p.x, p.y)),
      96,
    );
    const a = geo.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        z = a.getZ(i),
        d = Math.hypot(x, z) / r,
        wave = Math.cos(Math.atan2(z, x) * 11 + n);
      a.setXYZ(i, x * (1 + wave * 0.055 * d), a.getY(i) - wave * 0.035 * d * d, z * (1 + wave * 0.055 * d));
    }
    geo.computeVertexNormals();
    g.add(mesh(geo, mat("pine", { roughness: 0.65, clearcoat: 0.1 }), [0, y, 0]));
    if (!rich) return;
    // garland, lights and baubles sit just outside the hem
    const loop = Array.from({ length: 49 }, (_, i) => {
      const t = (i / 48) * TAU;
      return V(Math.cos(t) * r * 0.86, y + 0.2 + Math.sin(t * 6) * 0.03, Math.sin(t) * r * 0.86);
    });
    g.add(mesh(wire(loop, 0.016), mat("gold", { metalness: 0.6, roughness: 0.25 })));
    const many = 9 - n;
    for (let i = 0; i < many; i++) {
      const t = (i / many) * TAU + n * 0.5;
      g.add(
        mesh(ball(0.075 - n * 0.006), mat(["red", "gold", "white"][(i + n) % 3], { roughness: 0.1 }), [
          Math.cos(t) * r * 1.0,
          y - 0.05,
          Math.sin(t) * r * 1.0,
        ]),
        mesh(ball(0.036), bulbs[(i * 3 + n) % 4], [
          Math.cos(t + 0.35) * r * 0.78,
          y + 0.29 + rnd() * 0.04,
          Math.sin(t + 0.35) * r * 0.78,
        ]),
      );
    }
  });
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + Math.PI / 2,
      k = i % 2 ? 0.075 : 0.17;
    if (i) star.lineTo(Math.cos(a) * k, Math.sin(a) * k);
    else star.moveTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  star.closePath();
  g.add(
    mesh(
      slab(star, 0.08, 0.02),
      mat("gold", { emissive: 0xffb52e, emissiveIntensity: 0.4, roughness: 0.2 }),
      [0, 2.36, 0],
    ),
  );
  g.scale.setScalar(h / 2.5);
  return g;
}

function present(w, h, d, paper, ribbon) {
  return group(
    mesh(box(w, h, d), mat(paper, { roughness: 0.4 }), [0, h / 2, 0]),
    mesh(box(w + 0.012, h + 0.012, 0.055, 0.008), mat(ribbon), [0, h / 2, 0]),
    mesh(box(0.055, h + 0.012, d + 0.012, 0.008), mat(ribbon), [0, h / 2, 0]),
    (() => {
      const b = bow(0.1, ribbon);
      b.position.set(0, h + 0.05, 0);
      return b;
    })(),
  );
}

function snowman() {
  const s = mat("snow", SNOW),
    dark = mat("coal", { roughness: 0.4 }),
    g = new THREE.Group();
  g.add(
    mesh(ball(0.44, [1, 0.92, 1]), s, [0, 0.36, 0]),
    mesh(ball(0.32), s, [0, 0.93, 0]),
    mesh(ball(0.235), s, [0, 1.38, 0]),
    mesh(new THREE.TorusGeometry(0.2, 0.065, 16, 48), mat("red", soft), [0, 1.19, 0], [Math.PI / 2, 0, 0]),
    mesh(box(0.13, 0.42, 0.06), mat("red", soft), [0.13, 1.0, 0.27], [-0.25, 0, 0.15]),
    mesh(cyl(0.004, 0.045, 0.3, 0.002), mat("carrot"), [0, 1.37, 0.36], [Math.PI / 2, 0, 0]),
    mesh(cyl(0.29, 0.29, 0.04, 0.015), dark, [0, 1.57, 0], [-0.08, 0, 0.1]),
    mesh(cyl(0.18, 0.18, 0.28, 0.03), dark, [-0.015, 1.72, -0.01], [-0.08, 0, 0.1]),
    mesh(cyl(0.186, 0.186, 0.07, 0.01), mat("red"), [-0.005, 1.63, 0], [-0.08, 0, 0.1]),
  );
  for (const k of [-1, 1]) {
    g.add(mesh(ball(0.028), dark, [k * 0.085, 1.45, 0.212]));
    g.add(
      mesh(
        wire([V(k * 0.28, 1, 0), V(k * 0.5, 1.12, 0.05), V(k * 0.68, 1.3, 0.08)], 0.022),
        mat("soil", soft),
      ),
    );
    g.add(
      mesh(
        wire([V(k * 0.52, 1.14, 0.05), V(k * 0.6, 1.14, 0.1), V(k * 0.7, 1.16, 0.14)], 0.016),
        mat("soil", soft),
      ),
    );
  }
  for (const y of [0.82, 0.96, 1.08]) g.add(mesh(ball(0.03), dark, [0, y, 0.31 - Math.abs(y - 0.94) * 0.25]));
  return g;
}

function christmas({ add, doors, roofs, live, H, D, slope, len }) {
  const bulbs = bulbSet(),
    rnd = dice(7),
    snow = mat("snow", SNOW),
    ice = mat("ice", { roughness: 0.04 });
  const zf = (D + 0.75) / 2; // front edge of the roof, in the roof's own axes
  roofs.forEach((r, n) => {
    const k = n ? 1 : -1;
    // the snow on one slope: smooth on top, melting edge towards the front
    const s = new THREE.Shape(),
      end = len + 0.07,
      waves = 11;
    s.moveTo(0, 0.3);
    s.lineTo(end - 0.12, 0.27);
    s.quadraticCurveTo(end + 0.02, 0.25, end, 0.08);
    s.quadraticCurveTo(end - 0.01, 0.0, end - 0.07, 0.01);
    for (let i = 0; i < waves; i++) {
      const a = end - 0.07 - (i * (end - 0.07)) / waves,
        b = end - 0.07 - ((i + 1) * (end - 0.07)) / waves,
        drop = i % 2 ? 0.1 : -0.03 - rnd() * 0.06;
      s.bezierCurveTo(a - (a - b) * 0.35, drop, b + (a - b) * 0.35, drop, b, 0.04);
    }
    s.closePath();
    const m = mesh(slab(s, D + 0.9, 0.045), snow);
    if (k < 0) m.rotation.y = Math.PI;
    r.add(m);
    for (let i = 0; i < 10; i++) {
      const L = 0.12 + rnd() * 0.24,
        c = mesh(cyl(0.045, 0.003, L, 0.001), ice, [k * (0.42 + (i * (len - 0.6)) / 9), 0, zf + 0.01]);
      c.rotation.z = k * slope; // straight down, although the roof leans
      c.position.x += Math.sin(-k * slope) * (0.07 + L / 2);
      c.position.y -= Math.cos(slope) * (0.07 + L / 2);
      r.add(c);
    }
    const n2 = 14;
    r.add(
      lightString(
        Array.from({ length: n2 }, (_, i) =>
          V(k * (0.12 + (i * (len - 0.2)) / (n2 - 1)), -0.09 - (i % 2) * 0.03, zf + 0.07),
        ),
        bulbs,
        0.06,
      ),
    );
  });
  const pad = (w, h, d, p, to) => {
    const m = mesh(box(w, h, d, h / 2), snow, p);
    if (to) to.add(m);
    else add(m);
  };
  pad(0.78, 0.14, 0.78, [1.65, 2 * H + 2.17, -D / 2]);
  // sills on the left half, balcony and step on the right one
  pad(1.27, 0.1, 0.24, [1.35, 0.76, 0.17], doors[0]);
  pad(1.04, 0.09, 0.26, [1.35, H + 0.68, 0.31], doors[0]);
  pad(1.78, 0.08, 0.09, [-1.35, H + 0.775, 0.6], doors[1]);
  // garlands of lights along the balcony
  for (const [a, b] of [
    [-2.18, -1.62],
    [-1.62, -1.08],
    [-1.08, -0.52],
  ])
    doors[1].add(lightString(cord(V(a, H + 0.7, 0.66), V(b, H + 0.7, 0.66), 0.17, 6), bulbs, 0.045));
  const wreath = ring("pine", ["red", "gold", "red", "gold", "red", "gold"]);
  wreath.position.set(-1.35, 1.22, 0.11);
  const b = bow(0.11);
  b.position.set(0, -0.2, 0.09);
  wreath.add(b);
  doors[1].add(wreath);

  // the yard
  for (const [x, z, s] of [
    [-4.6, -1.2, 1],
    [-3.9, 2.6, 0.7],
    [4.6, -0.8, 1.1],
    [4.2, 1.1, 0.6],
    [0.2, 4.6, 0.8],
    [2.9, 4.2, 0.65],
    [-2.4, 4.4, 0.9],
  ])
    add(mesh(ball(1, [1.15 * s, 0.24 * s, 0.8 * s]), snow, [x, -0.06, z]));
  const pop = []; // stand in the yard, and step aside while the house is open
  const stand = (g, p, ry = 0) => {
    g.position.set(...p);
    g.rotation.y = ry;
    add(g);
    pop.push([g, g.scale.x]);
  };
  stand(firTree(2.7, bulbs), [-1.15, -0.06, 3.15], 0.3);
  stand(present(0.5, 0.34, 0.42, "red", "gold"), [-0.3, -0.05, 3.75], 0.4);
  stand(present(0.34, 0.46, 0.34, "teal", "white"), [-1.95, -0.05, 3.7], -0.3);
  stand(present(0.4, 0.24, 0.32, "gold", "red"), [-1.2, -0.05, 4.15], 0.1);
  stand(snowman(), [3.25, -0.06, 3.0], -0.25);
  // indoors: a small tree on the table and presents by the sofa
  const little = firTree(0.62, bulbs);
  little.position.set(-0.25, 0.43, 0.4);
  live.add(little);
  const gift = present(0.3, 0.22, 0.26, "red", "gold");
  gift.position.set(-1.0, 0.01, 0.4);
  gift.rotation.y = 0.4;
  live.add(gift);

  const COUNT = 420,
    flakes = dots(COUNT, 0.3, 0xffffff),
    at = flakes.geometry.attributes.position,
    seed = Array.from({ length: COUNT }, () => [rnd(), rnd(), rnd(), rnd()]);
  add(flakes);
  return (p, time) => {
    const out = Math.max(1 - smooth(p, 0.04, 0.4), smooth(p, 4.5, 4.95));
    for (const [g, s] of pop) {
      g.scale.setScalar(s * Math.max(0.001, out));
      g.visible = out > 0.002;
    }
    bulbs.forEach((m, i) => {
      m.emissiveIntensity = 0.65 + 0.4 * Math.sin(time * 2.1 + i * 1.6);
    });
    flakes.visible = out > 0.01;
    flakes.material.opacity = out;
    if (!flakes.visible) return;
    seed.forEach(([a, b, c, d], i) => {
      const y = 9 - ((b * 9 + time * (0.42 + d * 0.4)) % 9),
        x = (a - 0.5) * 12 + Math.sin(time * 0.7 + d * TAU) * 0.22;
      let z = (c - 0.5) * 9;
      if (Math.abs(x) < 3.1 && z < 0.4 && z > -D - 0.4 && y < 6.5) z = 0.8 + c * 4; // none inside the house
      at.setXYZ(i, x, y, z);
    });
    at.needsUpdate = true;
  };
}

// ---------- Easter ----------
function blossomTree() {
  const g = new THREE.Group(),
    rnd = dice(23),
    bark = mat("soil", soft),
    crown = [
      [0, 2.05, 0, 0.62],
      [-0.55, 1.75, 0.1, 0.48],
      [0.56, 1.8, 0, 0.5],
      [0.1, 1.7, 0.45, 0.46],
      [0, 1.72, -0.42, 0.46],
    ];
  g.add(
    mesh(cyl(0.085, 0.14, 1.3, 0.02), bark, [0, 0.6, 0]),
    mesh(wire([V(0, 0.95, 0), V(-0.25, 1.25, 0.04), V(-0.5, 1.6, 0.08)], 0.06), bark),
    mesh(wire([V(0, 1.0, 0), V(0.25, 1.3, 0), V(0.5, 1.65, 0)], 0.06), bark),
  );
  for (const [x, y, z, r] of crown) {
    g.add(mesh(ball(r), mat("blossom", soft), [x, y, z]));
    for (let i = 0; i < 34; i++) {
      // small flowers spread evenly over each ball
      const h = 1 - ((i + 0.5) / 34) * 2,
        t = i * 2.39996,
        k = Math.sqrt(1 - h * h);
      g.add(
        mesh(ball(0.07 + rnd() * 0.035), mat(i % 3 ? "blossom" : "white", soft), [
          x + Math.cos(t) * k * r,
          y + h * r,
          z + Math.sin(t) * k * r,
        ]),
      );
    }
  }
  [
    [-0.72, 1.32, 0.42],
    [-0.28, 1.2, 0.72],
    [0.22, 1.12, 0.78],
    [0.66, 1.3, 0.5],
    [0.95, 1.42, 0.1],
    [-0.95, 1.42, 0],
  ].forEach(([x, y, z], i) => {
    const e = i % 3 === 2 ? egg(0.26, mat("gold", { roughness: 0.15 })) : redEgg(0.26);
    e.position.set(x, y - 0.14, z);
    g.add(e, mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 8), mat("white"), [x, y + 0.13, z]));
  });
  return g;
}

function lamb() {
  const g = new THREE.Group(),
    wool = mat("white", { roughness: 0.95, clearcoat: 0 }),
    dark = mat("soil", soft);
  g.add(mesh(ball(0.36, [1.2, 0.9, 0.9]), wool, [0, 0.62, 0]));
  for (let i = 0; i < 54; i++) {
    const h = 1 - ((i + 0.5) / 54) * 2,
      t = i * 2.39996,
      k = Math.sqrt(1 - h * h);
    g.add(mesh(ball(0.105), wool, [Math.cos(t) * k * 0.42, 0.62 + h * 0.31, Math.sin(t) * k * 0.31]));
  }
  for (const x of [-0.24, 0.24])
    for (const z of [-0.15, 0.15]) g.add(mesh(cyl(0.045, 0.05, 0.36, 0.015), dark, [x, 0.2, z]));
  const head = group(
    mesh(ball(0.19, [0.85, 1.1, 0.95]), dark, [0, 0, 0]),
    mesh(ball(0.13), wool, [0, 0.19, -0.03]),
    mesh(ball(0.09), wool, [-0.1, 0.15, -0.03]),
    mesh(ball(0.09), wool, [0.1, 0.15, -0.03]),
  );
  for (const k of [-1, 1])
    head.add(
      mesh(ball(0.075, [1.5, 0.55, 0.7]), dark, [k * 0.22, 0.05, -0.02], [0, 0, -k * 0.35]),
      mesh(ball(0.036), mat("white"), [k * 0.075, 0.04, 0.155]),
      mesh(ball(0.018), mat("coal"), [k * 0.075, 0.04, 0.188]),
    );
  head.position.set(0.5, 0.86, 0.12);
  head.rotation.y = 0.8;
  g.add(head);
  return g;
}

function basket(eggs) {
  const g = new THREE.Group(),
    straw = mat("wood", soft);
  g.add(
    mesh(
      turn((p) => {
        p.moveTo(0, 0);
        p.lineTo(0.36, 0);
        p.quadraticCurveTo(0.44, 0.02, 0.5, 0.36);
        p.lineTo(0, 0.3);
      }),
      straw,
    ),
  );
  for (let i = 0; i < 4; i++)
    g.add(
      mesh(
        new THREE.TorusGeometry(0.42 + i * 0.028, 0.032, 12, 56),
        straw,
        [0, 0.07 + i * 0.1, 0],
        [Math.PI / 2, 0, 0],
      ),
    );
  g.add(mesh(new THREE.TorusGeometry(0.46, 0.035, 14, 48, Math.PI), straw, [0, 0.34, 0]));
  for (let i = 0; i < eggs; i++) {
    const e = redEgg(0.27),
      a = i * 2.4,
      k = i ? 0.26 : 0;
    e.position.set(Math.cos(a) * k, 0.45 + (i ? 0 : 0.09), Math.sin(a) * k);
    e.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
    g.add(e);
  }
  return g;
}

/** Many copies of one flower in two draw calls */
function meadow(add, petal, heart, petals, spots, wide) {
  const parts = [],
    m = new THREE.Matrix4();
  for (let i = 0; i < petals; i++)
    parts.push(
      ball(0.055, [wide, 0.3, 0.8])
        .translate(0.07, 0, 0)
        .applyMatrix4(m.makeRotationY((i / petals) * TAU)),
    );
  const count = parts[0].attributes.position.count,
    geo = new THREE.BufferGeometry(),
    index = [];
  for (const n of ["position", "normal"]) {
    const a = new Float32Array(count * 3 * parts.length);
    parts.forEach((g, i) => a.set(g.attributes[n].array, i * count * 3));
    geo.setAttribute(n, new THREE.BufferAttribute(a, 3));
  }
  parts.forEach((g, i) => index.push(...Array.from(g.index.array, (v) => v + i * count)));
  geo.setIndex(index);
  const stem = new THREE.CylinderGeometry(0.012, 0.014, 0.24, 8).translate(0, -0.12, 0);
  for (const [g, material] of [
    [geo, mat(petal, soft)],
    [ball(0.045, [1, 0.6, 1]).translate(0, 0.02, 0), mat(heart, soft)],
    [stem, mat("leaf", soft)],
  ]) {
    const all = new THREE.InstancedMesh(g, material, spots.length),
      o = new THREE.Object3D();
    spots.forEach(([x, z, s, r], i) => {
      o.position.set(x, -0.05 + 0.23 * s, z);
      o.rotation.set(0.35, r, 0, "YXZ");
      o.scale.setScalar(s);
      o.updateMatrix();
      all.setMatrixAt(i, o.matrix);
    });
    all.frustumCulled = false;
    add(all);
  }
}

function butterfly(color) {
  const wing = new THREE.Shape();
  wing.moveTo(0, -0.02);
  wing.bezierCurveTo(0.05, 0.16, 0.24, 0.2, 0.24, 0.08);
  wing.bezierCurveTo(0.24, 0.0, 0.14, -0.01, 0.1, -0.02);
  wing.bezierCurveTo(0.2, -0.05, 0.18, -0.2, 0.09, -0.17);
  wing.bezierCurveTo(0.04, -0.15, 0.01, -0.08, 0, -0.02);
  const g = new THREE.Group(),
    wings = [1, -1].map((k) => {
      const w = new THREE.Group();
      w.add(
        mesh(
          slab(wing, 0.012, 0.004),
          mat(color, { roughness: 0.4 }),
          [0, 0, 0],
          [0, k > 0 ? 0 : Math.PI, 0],
        ),
      );
      g.add(w);
      return w;
    });
  g.add(mesh(new THREE.CapsuleGeometry(0.016, 0.16, 8, 14), mat("soil")));
  g.userData.wings = wings;
  return g;
}

function easter({ add, doors, roofs, live, D, len }) {
  const rnd = dice(5),
    zf = (D + 0.75) / 2;
  // red and gold eggs hang along the edge of the roof
  roofs.forEach((r, n) => {
    const k = n ? 1 : -1,
      tilt = Math.atan2(1.75, len - 0.5) * k;
    const points = Array.from({ length: 9 }, (_, i) =>
      V(k * (0.2 + (i * (len - 0.35)) / 8), -0.11, zf + 0.06),
    );
    r.add(mesh(wire(points, 0.018), mat("deep", soft)));
    points.forEach((p, i) => {
      const e = i % 3 === 2 ? egg(0.23, mat("gold", { roughness: 0.15 })) : redEgg(0.23);
      e.rotation.z = Math.asin(1.75 / Math.hypot(1.75, 2.7)) * k;
      e.position.set(p.x - Math.sin(Math.abs(tilt)) * 0.1 * k, p.y - 0.13, p.z);
      r.add(e);
    });
  });
  const wreath = ring("leaf", ["coral", "white", "gold", "coral", "white", "gold", "coral", "white", "gold"]);
  wreath.position.set(-1.35, 1.22, 0.11);
  const b = bow(0.1, "white");
  b.position.set(0, -0.2, 0.09);
  wreath.add(b);
  doors[1].add(wreath);
  const candles = [];
  const light = (h, p, to) => {
    const c = candle(h);
    c.position.set(...p);
    candles.push(c.userData.flame);
    if (to) to.add(c);
    else add(c);
  };
  light(0.62, [-2.02, 0.08, 0.36], doors[1]);
  light(0.46, [-0.7, 0.08, 0.36], doors[1]);

  const pop = [];
  const stand = (g, p, ry = 0, s = 1) => {
    g.position.set(...p);
    g.rotation.y = ry;
    g.scale.setScalar(s);
    add(g);
    pop.push([g, s]);
  };
  stand(blossomTree(), [-1.25, -0.06, 3.2], 0.2);
  stand(basket(7), [0.35, -0.05, 4.05], 0.5, 0.95);
  stand(lamb(), [3.2, -0.06, 3.05], -1);
  [
    [-2.35, 3.95, 0.52, 0.5],
    [-0.45, 4.6, 0.46, -0.35],
    [2.55, 3.95, 0.5, 0.3],
    [-3.3, 3.2, 0.42, -0.5],
  ].forEach(([x, z, s, lean]) => {
    const g = new THREE.Group(),
      e = redEgg(1);
    e.position.y = 0.42;
    e.rotation.z = lean * 0.6;
    g.add(e);
    stand(g, [x, -0.05, z], 0, s);
  });
  // indoors: red eggs and a candle on the table
  const bowl = basket(6);
  bowl.scale.setScalar(0.42);
  bowl.position.set(-0.32, 0.43, 0.42);
  live.add(bowl);
  light(0.3, [0.0, 0.43, 0.32], live);

  // daisies and poppies over the yard, clear of the path, the walls and the swinging fronts' ends
  const spots = [[], []];
  for (let i = 0; spots[0].length + spots[1].length < 120 && i < 900; i++) {
    const a = rnd() * TAU,
      r = Math.sqrt(rnd()) * 5.7,
      x = Math.cos(a) * r,
      z = 0.3 + Math.sin(a) * r;
    if ((Math.abs(x) < 3 && z > -2.7 && z < 0.7) || (Math.abs(x - 1.35) < 0.8 && z > 0)) continue;
    spots[i % 3 ? 0 : 1].push([x, z, 0.8 + rnd() * 0.5, rnd() * 0.8 - 0.4]);
  }
  meadow(add, "white", "gold", 9, spots[0], 1.25);
  meadow(add, "red", "coal", 5, spots[1], 1.3);

  const flies = ["gold", "coral", "teal"].map((c, i) => {
    const g = butterfly(c);
    g.scale.setScalar(1.25);
    add(g);
    return [g, i];
  });

  // fireworks: three bursts, one after the other, over the closed house
  const EACH = 90,
    sparks = dots(EACH * 3, 0.34, 0xffffff, true),
    at = sparks.geometry.attributes.position,
    ink = sparks.geometry.attributes.color,
    tone = new THREE.Color(),
    way = Array.from({ length: EACH }, (_, i) => {
      const h = 1 - ((i + 0.5) / EACH) * 2,
        t = i * 2.39996,
        k = Math.sqrt(1 - h * h);
      return V(Math.cos(t) * k, h, Math.sin(t) * k);
    });
  add(sparks);
  return (p, time) => {
    const out = Math.max(1 - smooth(p, 0.04, 0.4), smooth(p, 4.5, 4.95));
    for (const [g, s] of pop) {
      g.scale.setScalar(s * Math.max(0.001, out));
      g.visible = out > 0.002;
    }
    candles.forEach((f, i) => f.scale.set(1, 1 + Math.sin(time * 7 + i * 2) * 0.08, 1));
    for (const [g, i] of flies) {
      const t = time * 0.5 + i * 2.1;
      g.visible = out > 0.5;
      g.position.set(
        -1.2 + i * 1.9 + Math.sin(t) * 0.9,
        1.5 + i * 0.55 + Math.sin(t * 2.3) * 0.25,
        3.3 + Math.cos(t) * 0.5,
      );
      g.rotation.set(-0.35, Math.cos(t) * 0.7, 0);
      const flap = 0.35 + Math.abs(Math.sin(time * 7 + i)) * 0.85;
      g.userData.wings[0].rotation.y = -flap;
      g.userData.wings[1].rotation.y = flap;
    }
    const night = smooth(p, 5.7, 6);
    sparks.visible = night > 0.01;
    if (!sparks.visible) return;
    sparks.material.opacity = night;
    for (let n = 0; n < 3; n++) {
      const t = ((time + n * 1.1 + 0.7) % 3.3) / 3.3, // each burst opens, falls a little and goes out
        r = 1.5 * (1 - (1 - t) ** 3),
        fade = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55;
      tone.setHex([0xffd27a, 0xff6b5e, 0x9be7e0][n]).multiplyScalar(1.2);
      way.forEach((v, i) => {
        const k = n * EACH + i;
        at.setXYZ(
          k,
          [-2.5, 2.7, 0.2][n] + v.x * r,
          [6.6, 6.9, 7.7][n] + v.y * r - t * t * 0.7,
          -3.2 + v.z * r,
        );
        // a spark goes out by turning transparent
        ink.setXYZW(k, tone.r, tone.g, tone.b, fade * (i % 7 ? 1 : 0.6 + 0.4 * Math.sin(time * 20 + i)));
      });
    }
    sparks.material.opacity = night;
    at.needsUpdate = ink.needsUpdate = true;
  };
}

/**
 * Dresses the house. `parts` are the pieces of house.js that carry decorations.
 * Returns null for a plain house, otherwise a function(p, seconds) that moves
 * them; p is the position 0..6 of house.js.
 */
export function dress(season, parts) {
  if (season === "christmas") return christmas(parts);
  if (season === "easter") return easter(parts);
  return null;
}
