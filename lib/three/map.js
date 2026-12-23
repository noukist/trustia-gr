// =============================================================
// lib/three/map.js
// =============================================================
// Greece in 3D, seen from the south. Every city that has
// professionals is a lamp; the lamps come on one after the other when
// the map is first seen. Used by components/home/GreeceMap.tsx, which
// places the names on top (see onMove).
//
// Draws only while something moves. The outline (greece.json) is made
// from Natural Earth data, which is in the public domain.
// =============================================================

import * as THREE from "three";
import { applyPalette, colors, cyl, mat, mesh, studio } from "./objects";
import outline from "./greece.json";

const SCALE = 0.98; // one degree of latitude
const K = Math.cos((38.4 * Math.PI) / 180); // a degree of longitude is shorter
const east = (lng) => (lng - 24) * K * SCALE;
const south = (lat) => (38.35 - lat) * SCALE;
const TOP = 0.2; // height of the land
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/** A soft round light, drawn once */
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"),
    r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,.9)");
  r.addColorStop(0.25, "rgba(255,255,255,.4)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * cities: [{ lat, lng, count }]; a count of 0 is a small unlit dot.
 * onMove gets the place of every city on the canvas, [x, y] in px, after each drawing.
 */
export function createMap(canvas, { cities, palette, still = false, onMove }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = studio(renderer, 5),
    cam = new THREE.PerspectiveCamera(24, 1, 1, 60),
    home = new THREE.Group();
  scene.add(home);
  applyPalette(palette);
  const small = matchMedia("(max-width: 820px)").matches;
  if (small) scene.children.find((o) => o.isDirectionalLight).shadow.mapSize.set(1024, 1024);

  // land: one body per island, all in a single geometry group
  const shapes = outline.map(
    (ring) => new THREE.Shape(ring.map(([lng, lat]) => new THREE.Vector2(east(lng), -south(lat)))),
  );
  const land = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shapes, {
      depth: TOP - 0.02,
      bevelThickness: 0.02,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 1,
    }),
    mat("teal", { roughness: 0.6, clearcoat: 0 }),
  );
  land.rotation.x = -Math.PI / 2;
  land.castShadow = land.receiveShadow = true;
  home.add(land);

  // lamps
  const glow = glowTexture(),
    most = Math.max(1, ...cities.map((c) => c.count));
  const lamps = cities.map((c) => {
    const g = new THREE.Group(),
      lit = c.count > 0,
      size = lit ? 0.085 + 0.06 * Math.sqrt(c.count / most) : 0.035;
    g.position.set(east(c.lng), TOP, south(c.lat));
    const m = lit
      ? new THREE.MeshPhysicalMaterial({
          color: colors().gold,
          roughness: 0.3,
          emissive: colors().gold,
          emissiveIntensity: 0,
        })
      : mat("tint");
    const ball = mesh(new THREE.SphereGeometry(size, 28, 20), m, [0, lit ? size + 0.12 : size * 0.5, 0]);
    ball.castShadow = true;
    g.add(ball);
    let halo = null;
    if (lit) {
      g.add(mesh(cyl(size * 0.75, size * 0.55, 0.1, 0.02), mat("white"), [0, 0.06, 0]));
      halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glow,
          color: colors().gold,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          opacity: 0,
        }),
      );
      halo.position.copy(ball.position);
      g.add(halo);
    }
    home.add(g);
    return { g, m, halo, size, lit, pick: 0 };
  });

  let w = 0,
    h = 0,
    raf = 0,
    began = 0,
    last = 0,
    chosen = -1,
    dead = false;
  const order = lamps.filter((l) => l.lit),
    INTRO = 700 + order.length * 130 + 500;
  const at = new THREE.Vector3();

  function draw(now) {
    raf = 0;
    if (dead || !w) return;
    const t = still ? INTRO : began ? now - began : 0,
      dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let moving = began && t < INTRO;

    const rise = ease(t / 900);
    home.rotation.x = (1 - rise) * 0.35;
    home.position.y = (1 - rise) * -0.6;
    order.forEach((l, i) => {
      const on = ease((t - 500 - i * 130) / 450),
        goal = lamps[chosen] === l ? 1 : 0;
      l.pick =
        still || Math.abs(goal - l.pick) < 0.01 ? goal : l.pick + (goal - l.pick) * Math.min(1, dt * 9);
      if (l.pick !== goal) moving = true;
      l.m.emissiveIntensity = on * (0.25 + 0.2 * l.pick);
      l.g.scale.setScalar(1 + 0.45 * l.pick);
      l.halo.material.opacity = on * (0.5 + 0.2 * l.pick);
      l.halo.scale.setScalar(l.size * (7 + 2 * l.pick));
    });

    renderer.render(scene, cam);
    onMove?.(
      lamps.map((l) => {
        l.g.getWorldPosition(at);
        at.y += 0.3; // the name stands over the lamp
        at.project(cam);
        return [((at.x + 1) / 2) * w, ((1 - at.y) / 2) * h];
      }),
    );
    if (moving) raf = requestAnimationFrame(draw);
  }
  const wake = () => {
    if (!raf && !dead) {
      last = performance.now();
      raf = requestAnimationFrame(draw);
    }
  };

  const sized = new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || (r.width === w && r.height === h)) return;
    w = r.width;
    h = r.height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    // the whole country has to fit in both directions
    const half = Math.tan((cam.fov * Math.PI) / 360),
      far = Math.max(3.95 / (half * cam.aspect), 3.05 / half);
    cam.position.set(0, far * 0.8, far * 0.62);
    cam.lookAt(0, 0, 0.05);
    cam.updateProjectionMatrix();
    wake();
  });
  sized.observe(canvas);

  // the lamps wait until the map is really on screen
  const seen = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      began = performance.now();
      wake();
    },
    { threshold: 0.35 },
  );
  seen.observe(canvas);

  return {
    /** index of the chosen city, or -1 */
    select(i) {
      chosen = i;
      wake();
    },
    setPalette(p) {
      applyPalette(p);
      for (const l of order) for (const c of [l.m.color, l.m.emissive, l.halo.material.color]) c.setHex(colors().gold);
      wake();
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      sized.disconnect();
      seen.disconnect();
      glow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
