// =============================================================
// lib/three/single.js
// =============================================================
// One large 3D object that sways slowly and turns with the pointer.
// Used on top of every category page. See CategoryObject.tsx.
// =============================================================

import * as THREE from "three";
import { applyPalette, createRenderer, makeObject, studio } from "./objects";
import "./objects-more";

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ id: string, palette?: object }} options
 */
export function createSingle(canvas, { id, palette }) {
  applyPalette(palette);
  const renderer = createRenderer({ canvas }),
    scene = studio(renderer, 2),
    cam = new THREE.PerspectiveCamera(24, 1, 1, 40),
    holder = new THREE.Group(),
    object = makeObject(id);
  // same view as the ready picture, so that nothing jumps when 3D takes over
  cam.position.set(0, 0.15, 6.4);
  cam.lookAt(0, -0.02, 0);
  if (object.userData.hinge) object.userData.hinge.rotation.y = -0.74;
  const b = new THREE.Box3().setFromObject(object, true),
    z = b.getSize(new THREE.Vector3());
  object.position.sub(b.getCenter(new THREE.Vector3()));
  holder.add(object);
  holder.scale.setScalar(2.35 / Math.max(z.x, z.y));
  scene.add(holder);

  let w = 0,
    raf = 0,
    before = 0,
    time = 0,
    frames = 0,
    spent = 0,
    tired = false;
  const aim = { x: 0, y: 0 }; // where the pointer pulls it
  function draw() {
    holder.rotation.y += (Math.sin(time * 0.7) * 0.38 + aim.x - holder.rotation.y) * 0.08;
    holder.rotation.x += (aim.y - holder.rotation.x) * 0.08;
    holder.position.y = Math.sin(time * 1.1) * 0.025;
    renderer.render(scene, cam);
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!w) return;
    const gap = before ? now - before : 16;
    before = now;
    time += Math.min(gap, 50) / 1000;
    spent += Math.min(gap, 500);
    if (++frames === 60) {
      // a device that cannot keep up gets the object standing still
      if (spent / frames > 60) {
        tired = true;
        stop();
        return;
      }
      frames = spent = 0;
    }
    draw();
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = before = 0;
  }
  function size() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || r.width === w) return;
    w = r.width;
    renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.5), 3)); // sharp edges on ordinary screens too
    renderer.setSize(w, w, false);
    draw();
  }
  function move(e) {
    const r = canvas.getBoundingClientRect();
    aim.x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (window.innerWidth / 2))) * 0.7;
    aim.y = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / (window.innerHeight / 2))) * 0.3;
  }
  size();
  const sized = new ResizeObserver(size);
  sized.observe(canvas);
  const seen = new IntersectionObserver(([e]) => {
    stop();
    if (e.isIntersecting && !tired) raf = requestAnimationFrame(loop);
  });
  seen.observe(canvas);
  window.addEventListener("pointermove", move, { passive: true });
  return {
    setPalette(p) {
      applyPalette(p);
      if (w) draw();
    },
    dispose() {
      stop();
      sized.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", move);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
