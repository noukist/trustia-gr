// =============================================================
// lib/three/lens.js
// =============================================================
// The homepage hero: trades travel on a tilted ring and stop behind
// a magnifying lens. Drag to turn it, click an object to bring it in.
//
//   createLens(canvas, { services: [{ id }], onPick, palette, still })
//     onPick(index)  a person chose an object (never the auto-turn)
//     still          one motionless picture (prefers-reduced-motion)
//   returns { go, setPlaying, setPalette, replay, frameAt, dispose }
//
// The lens really magnifies: what is behind it is first drawn into a
// texture at full detail, and a small shader enlarges that texture.
// =============================================================

import * as THREE from "three";
import {
  applyPalette,
  colors,
  createRenderer,
  cyl,
  group,
  makeObject,
  mat,
  mesh,
  studio,
  turn,
} from "./objects";

const TAU = Math.PI * 2;
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

export function createLens(canvas, { services, onPick, palette, still = false }) {
  const off = new AbortController(); // removes every listener on dispose
  const renderer = createRenderer({ canvas });
  renderer.info.autoReset = false;
  renderer.shadowMap.autoUpdate = false; // shadows are drawn once per frame, not once per pass
  const scene = studio(renderer),
    cam = new THREE.PerspectiveCamera(26, 1, 1, 60);

  // ring: its far point sits exactly behind the lens
  const LY = 0.95,
    R = 3.35,
    TILT = 0.46,
    CY = LY - R * Math.sin(TILT);
  const items = services.map((s, i) => {
    const o = makeObject(s.id);
    o.userData.i = i;
    scene.add(o);
    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 10, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hit.userData.i = i;
    o.add(hit);
    return o;
  });
  const track = new THREE.Mesh(
    new THREE.TorusGeometry(R, 0.018, 10, 260),
    new THREE.MeshBasicMaterial({ depthWrite: false, toneMapped: false }),
  );
  track.rotation.x = Math.PI / 2 + TILT;
  track.position.y = CY;
  track.renderOrder = -1;
  scene.add(track); // drawn first, so no line crosses an object

  // the lens
  const LR = 1.72,
    lens = new THREE.Group();
  lens.position.set(0, LY, 0);
  const U = {
    tex: { value: null },
    c: { value: new THREE.Vector2() },
    rad: { value: 1 },
    tint: { value: new THREE.Color() },
  };
  const glass = new THREE.Mesh(
    new THREE.CircleGeometry(LR, 160),
    new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader:
        "varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `#define PATCH .72
    uniform sampler2D tex;uniform vec2 c;uniform float rad;uniform vec3 tint;varying vec2 q;
    void main(){vec2 d=gl_FragCoord.xy-c;float r=length(d)/rad;
      // magnify in the middle, bending towards the edge like real glass; tex holds only this patch, at full detail
      vec2 uv=.5+d/rad*(.52+.17*r*r*r)/(2.*PATCH);vec4 s=texture2D(tex,uv);
      vec3 bg=mix(vec3(1.,1.,.99),tint,smoothstep(.55,1.,r));
      vec3 col=s.rgb+bg*(1.-s.a);
      col=mix(col,tint*.3,smoothstep(.86,1.,r)*.35);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
  );
  const glare = new THREE.Mesh(
    new THREE.RingGeometry(LR * 0.8, LR * 0.87, 48, 1, 1.9, 0.95),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  glare.position.z = 0.06;
  const frame = group(
    mesh(new THREE.TorusGeometry(LR + 0.13, 0.2, 40, 180), mat("teal")),
    mesh(
      new THREE.TorusGeometry(LR + 0.02, 0.05, 16, 180),
      mat("gold", { metalness: 0.6, roughness: 0.22 }),
      [0, 0, 0.14],
    ),
  );
  // the handle sits on its own layer, drawn last, so whatever turns on the ring passes behind it
  const handle = group(
    mesh(cyl(0.17, 0.2, 0.5), mat("gold", { metalness: 0.6, roughness: 0.22 }), [0, -LR - 0.52, 0]),
    mesh(cyl(0.25, 0.25, 0.12), mat("gold", { metalness: 0.6, roughness: 0.22 }), [0, -LR - 0.82, 0]),
    mesh(
      turn((p) => {
        p.moveTo(0, -0.88);
        p.bezierCurveTo(0.2, -0.88, 0.34, -0.8, 0.34, -0.6);
        p.bezierCurveTo(0.34, -0.3, 0.28, 0, 0.26, 0.3);
        p.bezierCurveTo(0.245, 0.5, 0.26, 0.7, 0.22, 0.8);
        p.lineTo(0, 0.8);
      }),
      mat("deep"),
      [0, -LR - 1.7, 0],
    ),
  );
  for (let i = 0; i < 4; i++)
    handle.add(
      mesh(
        new THREE.TorusGeometry(0.285 + i * 0.008, 0.028, 8, 36),
        mat("teal"),
        [0, -LR - 1.5 - i * 0.15, 0],
        [Math.PI / 2, 0, 0],
      ),
    );
  frame.rotation.z = handle.rotation.z = 0.72;
  handle.traverse((o) => o.layers.set(1));
  scene.traverse((o) => {
    if (o.isLight) o.layers.enable(1);
  });
  lens.add(glass, glare, frame, handle);
  scene.add(lens);

  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
  U.tex.value = rt.texture;

  let W = 0,
    H = 0,
    unit = 1,
    patch = null,
    quality = 2;
  function size() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    W = w;
    H = h;
    // at least 2x, also on ordinary monitors, so edges come out smooth
    const dpr = Math.min(quality, Math.max(2, devicePixelRatio || 1));
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    const t = Math.tan((cam.fov * Math.PI) / 360);
    const dist = Math.max(3.42 / t, 4.35 / (t * cam.aspect));
    cam.position.set(0, 0.1, dist);
    cam.lookAt(0, -0.12, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const pw = w * dpr,
      ph = h * dpr;
    const p = V(0, LY).project(cam),
      e = V(LR, LY).project(cam);
    U.c.value.set(((p.x + 1) / 2) * pw, ((p.y + 1) / 2) * ph);
    U.rad.value = ((e.x - p.x) / 2) * pw;
    // .52 is the strongest shrink in the shader: this many texels keep every enlarged pixel sharp
    const side = Math.min(2048, Math.ceil(((2 * 0.72 * U.rad.value) / 0.52) * 1.15));
    rt.setSize(side, side);
    const q = 0.72 * U.rad.value;
    patch = [pw, ph, U.c.value.x - q, ph - U.c.value.y - q, 2 * q, 2 * q];
    unit = w / 9;
  }

  const N = items.length,
    STEP = TAU / N;
  let pos = 0,
    from = 0,
    to = 0,
    tm = 1,
    hold = 0,
    playing = !still,
    drag = null,
    visible = true,
    last = 0,
    dead = false;
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const mod = (n) => ((n % N) + N) % N;
  function moveTo(n, now) {
    from = pos;
    to = n;
    tm = now ? 1 : 0;
    if (now) pos = n;
    hold = 0;
  }
  function go(i, now = still) {
    let d = mod(i - pos);
    if (d > N / 2) d -= N;
    moveTo(Math.round(pos + d), now);
    draw(performance.now());
  }

  // the handle hangs over one part of the ring: bend the angles so that nothing stops there
  const HANDLE = 2.36,
    clear = (a) => {
      a = ((a % TAU) + TAU) % TAU;
      const d = a - HANDLE;
      return a + Math.sign(d) * 0.2 * Math.exp(-(d * d) / 0.16) * Math.min(1, Math.abs(d) / 0.08);
    };
  const INTRO = 2500;
  let intro = still ? INTRO : 0;
  const clamp = (x) => Math.min(1, Math.max(0, x)),
    out = (x) => 1 - Math.pow(1 - x, 3),
    back = (x) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2);
  function place(t) {
    const L = clamp(intro / 850);
    lens.scale.setScalar(Math.max(0.001, L < 1 ? back(L) : 1));
    lens.rotation.z = (1 - out(L)) * -1.3;
    track.visible = intro > 1500;
    track.scale.setScalar(Math.max(0.01, out(clamp((intro - 1500) / 800))));
    items.forEach((o, i) => {
      const a = clear((i - pos) * STEP),
        far = Math.cos(a),
        y = Math.sin(TILT) * R * far;
      o.position.set(Math.sin(a) * R, CY + y, -Math.cos(TILT) * R * far);
      const focus = Math.max(0, 1 - Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) / STEP);
      o.scale.setScalar(0.66 + 0.2 * focus);
      if (o.userData.hinge) o.userData.hinge.rotation.y = -0.12 - focus * 0.62;
      o.rotation.y = still ? 0.15 : Math.sin(t / 1100 + i * 1.7) * 0.38;
      o.position.y += still ? 0 : Math.sin(t / 900 + i) * 0.05;
      const k = out(clamp((intro - 780 - i * 95) / 950));
      if (k < 1) {
        const w = (1 - k) * 2.6,
          x = o.position.x,
          yy = o.position.y - LY,
          c = Math.cos(w),
          s = Math.sin(w);
        o.position.set((x * c - yy * s) * k, LY + (x * s + yy * c) * k, o.position.z * k - 0.6 * (1 - k));
        o.scale.multiplyScalar(Math.max(0.001, k));
      }
    });
  }
  function draw(t) {
    size();
    if (!W) return;
    place(t);
    renderer.info.reset();
    // pass 1: only what is behind the glass, into a texture the lens then magnifies
    lens.visible = false;
    const f = items.map((o) => o.position.z > -0.2);
    items.forEach((o, i) => (o.visible = !f[i]));
    cam.setViewOffset(...patch);
    if (!shadowed) renderer.shadowMap.needsUpdate = shadowed = true; // the very first pass has no shadows to read yet
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(scene, cam);
    cam.clearViewOffset();
    // pass 2: the whole picture
    lens.visible = true;
    items.forEach((o) => (o.visible = true));
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(null);
    renderer.render(scene, cam);
    // pass 3: the handle, over everything
    renderer.autoClear = false;
    renderer.clearDepth();
    cam.layers.set(1);
    renderer.render(scene, cam);
    cam.layers.set(0);
    renderer.autoClear = true;
  }
  let shadowed = false;
  let frames = 0,
    since = 0,
    slow = 0,
    resting = false;
  function loop(t) {
    if (dead) return;
    requestAnimationFrame(loop);
    if (!visible || document.hidden || still || (resting && tm >= 1 && !drag)) {
      last = since = 0;
      return;
    }
    const dt = last ? Math.min(t - last, 60) : 16;
    last = t;
    if (!since) {
      since = t;
      frames = 0;
    } else if (t - since > 1000) {
      slow = (frames * 1000) / (t - since) < 38 ? slow + 1 : 0;
      // too slow for this device: fewer pixels first, then no motion of its own
      if (slow > 2 && quality > 1) {
        quality = quality > 1.5 ? 1.5 : 1;
        W = 0;
        slow = 0;
      } else if (slow > 2) resting = true;
      since = t;
      frames = 0;
    }
    frames++;
    if (intro < INTRO) intro += dt;
    if (tm < 1) {
      tm = Math.min(1, tm + dt / 1100);
      pos = from + (to - from) * ease(tm);
    } else if (!drag && playing && intro >= INTRO && (hold += dt) > 2100) moveTo(Math.round(pos) + 1);
    draw(t);
  }
  const seen = new IntersectionObserver((e) => {
    visible = e[0].isIntersecting;
  });
  seen.observe(canvas);
  const sized = new ResizeObserver(() => draw(performance.now()));
  sized.observe(canvas);

  function setPalette(p) {
    applyPalette(p);
    track.material.color.setHex(colors().teal).lerp(new THREE.Color(0xffffff), 0.35);
    U.tint.value.setHex(colors().tint);
    if (W) draw(performance.now());
  }

  // drag to turn, click an object to bring it to the lens
  const ray = new THREE.Raycaster();
  const at = (e) => {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2),
      cam,
    );
    return ray.intersectObjects(items, true)[0]?.object;
  };
  const on = { signal: off.signal };
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      playing = false;
      drag = { x: e.clientX, p: pos, moved: 0 };
    },
    on,
  );
  addEventListener(
    "pointermove",
    (e) => {
      if (!drag) {
        if (e.target === canvas) canvas.style.cursor = at(e) ? "pointer" : "grab";
        return;
      }
      const d = e.clientX - drag.x;
      drag.moved = Math.max(drag.moved, Math.abs(d));
      if (drag.moved > 6) {
        tm = 1;
        pos = drag.p + d / unit / STEP / 3.2;
        if (still) draw(0);
      }
    },
    on,
  );
  const up = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved > 6) {
      moveTo(Math.round(pos), still);
      onPick(mod(Math.round(pos)));
    } else {
      const o = e.type === "pointerup" && at(e);
      if (o) {
        let n = o;
        while (n.userData.i == null) n = n.parent;
        go(n.userData.i);
        onPick(n.userData.i);
      }
    }
    if (still) draw(0);
  };
  addEventListener("pointerup", up, on);
  addEventListener("pointercancel", up, on);

  setPalette(palette);
  draw(0);
  draw(0);
  requestAnimationFrame(loop);
  return {
    go,
    setPlaying(v) {
      playing = v;
      hold = 0;
    },
    setPalette,
    replay() {
      if (still) return;
      intro = 0;
      hold = 0;
      pos = Math.round(pos);
      tm = 1;
    },
    frameAt(p, t = 0, i = INTRO) {
      pos = p;
      tm = 1;
      playing = false;
      intro = i;
      draw(t);
    },
    dispose() {
      dead = true;
      off.abort();
      seen.disconnect();
      sized.disconnect();
      rt.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
