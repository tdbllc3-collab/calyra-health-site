/* Real-time 3D Calyra jar for the homepage hero (three.js r160, self-hosted).
   - Frosted glass body with cream inside, glossy teal cap, studio reflections (RoomEnvironment)
   - Label is drawn to a canvas, so the text is always sharp
   - Gentle sway + mouse tilt; drag to spin (with inertia); pauses off-screen and when the tab is hidden
   - Falls back to the poster image if WebGL isn't available */
import * as THREE from "three";
import { RoomEnvironment } from "../vendor/three/RoomEnvironment.js";

const stage = document.querySelector("[data-jar3d]");
if (stage) init().catch((e) => console.warn("3D jar unavailable, showing image instead:", e && e.message));

async function init() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
  if (!gl) return; // keep the poster
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 1.9, 8.2);
  camera.lookAt(0, 0.05, 0);

  // lights on top of the environment: warm key, emerald rim
  const key = new THREE.DirectionalLight(0xfff4e8, 1.6); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9cc4e0, 1.1); rim.position.set(-4, 2.5, -3); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(-3, 1, 4); scene.add(fill);

  const jar = new THREE.Group();
  scene.add(jar);

  // --- body: lathe profile with softened edges
  const bodyPts = [[0, 0], [0.86, 0], [0.95, 0.015], [0.99, 0.06], [1.0, 0.13], [1.0, 1.04], [0.985, 1.1], [0.95, 1.13], [0, 1.13]].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 160), new THREE.MeshPhysicalMaterial({
    color: 0xf1f4f2, roughness: 0.38, metalness: 0, transmission: 0.55, thickness: 0.9, ior: 1.5,
    clearcoat: 0.35, clearcoatRoughness: 0.45, attenuationColor: new THREE.Color(0xf3ece0), attenuationDistance: 1.4, sheen: 0.2,
  }));
  jar.add(body);
  // the cream inside, seen through the frosted glass
  const cream = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.98, 96), new THREE.MeshStandardMaterial({ color: 0xf6efe3, roughness: 0.92 }));
  cream.position.y = 0.6; jar.add(cream);

  // --- label: canvas texture on an open cylinder segment facing the camera
  const ARC = 2.15, LH = 0.7;
  const label = new THREE.Mesh(new THREE.CylinderGeometry(1.004, 1.004, LH, 128, 1, true, -ARC / 2, ARC),
    new THREE.MeshStandardMaterial({ map: await labelTexture(ARC, LH, renderer), transparent: true, roughness: 0.55, metalness: 0 }));
  label.position.y = 0.58; jar.add(label);

  // --- shoulder ring + cap
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.97, 0.05, 96), new THREE.MeshStandardMaterial({ color: 0x3a2616, roughness: 0.5 }));
  neck.position.y = 1.135; jar.add(neck);
  const capPts = [[0, 0], [1.03, 0], [1.045, 0.025], [1.045, 0.43], [1.03, 0.48], [0.99, 0.505], [0, 0.505]].map(([x, y]) => new THREE.Vector2(x, y));
  const cap = new THREE.Mesh(new THREE.LatheGeometry(capPts, 160), new THREE.MeshPhysicalMaterial({
    color: 0xff9a48, metalness: 0.15, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12,
  }));
  cap.position.y = 1.15; jar.add(cap);
  // fine ridges on the cap edge for realism
  const ridges = new THREE.Mesh(new THREE.TorusGeometry(1.046, 0.006, 8, 160), new THREE.MeshStandardMaterial({ color: 0xb8621c, metalness: 0.6, roughness: 0.3 }));
  ridges.rotation.x = Math.PI / 2; ridges.position.y = 1.36; jar.add(ridges);

  jar.position.y = -0.62;

  // --- podium (in-scene so the jar sits exactly on it)
  const podMat = new THREE.MeshPhysicalMaterial({ color: 0xf2eadf, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const podPts = [[0, 0], [1.78, 0], [1.82, 0.03], [1.84, 0.1], [1.84, 0.2], [1.8, 0.255], [1.74, 0.27], [0, 0.27]].map(([x, y]) => new THREE.Vector2(x, y));
  const podium = new THREE.Mesh(new THREE.LatheGeometry(podPts, 160), podMat);
  podium.position.y = -0.89; podium.scale.set(0.86, 1, 0.86); scene.add(podium);
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(1.84, 0.012, 8, 200), new THREE.MeshBasicMaterial({ color: 0xff933e, transparent: true, opacity: 0.55 }));
  glowRing.rotation.x = Math.PI / 2; glowRing.position.y = -0.69; glowRing.scale.set(0.86, 0.86, 1); scene.add(glowRing);

  // --- soft contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.617; scene.add(shadow);

  // --- mount
  canvas.className = "jar3d-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "3D view of the Calyra Anti-Aging Formula jar. Drag to rotate.");
  stage.appendChild(canvas);
  const resize = () => {
    const r = stage.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage); resize();

  // --- interaction
  let spin = 0, vel = 0, dragging = false, lastX = 0, tiltX = 0, tiltY = 0, aimX = 0, aimY = 0;
  canvas.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); stage.classList.add("dragging"); });
  canvas.addEventListener("pointermove", (e) => { if (!dragging) return; const dx = e.clientX - lastX; lastX = e.clientX; spin += dx * 0.012; vel = dx * 0.012; });
  const end = () => { dragging = false; stage.classList.remove("dragging"); };
  canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") vel = -0.12; if (e.key === "ArrowRight") vel = 0.12; });
  canvas.tabIndex = 0;
  addEventListener("pointermove", (e) => { aimX = (e.clientX / innerWidth - 0.5) * 2; aimY = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });

  // --- loop (only while visible)
  let visible = true, raf = 0, t0 = performance.now(), last = t0;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = (now - t0) / 1000;
    if (!dragging) { spin += vel; vel *= 0.94; }
    const sway = calm ? 0 : Math.sin(t * 0.7) * 0.55;
    if (!dragging && Math.abs(vel) < 0.001) spin *= 0.985; // ease back toward the front after a spin
    tiltX += ((calm ? 0 : aimY * 0.08) - tiltX) * 0.05;
    tiltY += ((calm ? 0 : aimX * 0.18) - tiltY) * 0.05;
    jar.rotation.y = sway + spin + tiltY;
    jar.rotation.x = tiltX;
    jar.position.y = -0.62 + (calm ? 0 : Math.sin(t * 1.3) * 0.035);
    shadow.material.opacity = 0.85 - (jar.position.y + 0.62) * 3;
    renderer.render(scene, camera);
    if (visible) raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  // only animate while on screen, tab visible, and (inside the hero slider) on the active slide
  const slide = stage.closest(".hs-slide");
  let inView = true;
  const update = () => { visible = inView && !document.hidden && (!slide || slide.classList.contains("is-on")); visible ? start() : stop(); };
  new IntersectionObserver((en) => { inView = en[0].isIntersecting; update(); }, { threshold: 0.05 }).observe(stage);
  document.addEventListener("visibilitychange", update);
  document.addEventListener("hs:change", update);
  renderer.render(scene, camera);
  stage.classList.add("ready");
  start();
}

async function labelTexture(arc, h, renderer) {
  try { await Promise.all([document.fonts.load('500 160px "Fraunces"'), document.fonts.load('700 52px "DM Sans"'), document.fonts.load('400 50px "DM Sans"')]); } catch (e) {}
  const W = 2048, H = Math.round(W * h / arc);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const cx = W / 2, teal = "#1b3a52";
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  const spaced = (text, y, font, color, track) => {
    g.font = font; g.fillStyle = color;
    const widths = [...text].map((ch) => g.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + track * (text.length - 1);
    let x = cx - total / 2; g.textAlign = "left";
    [...text].forEach((ch, i) => { g.fillText(ch, x, y); x += widths[i] + track; });
    g.textAlign = "center";
  };
  spaced("CALYRA", H * 0.37, '500 190px "Fraunces", Georgia, serif', teal, 34);
  g.fillStyle = "#ff933e"; g.fillRect(cx - 110, H * 0.45, 220, 7);
  spaced("ANTI-AGING FORMULA", H * 0.61, '700 64px "DM Sans", Arial, sans-serif', teal, 13);
  g.font = '500 62px "DM Sans", Arial, sans-serif'; g.fillStyle = "#2c5f86"; g.fillText("tretinoin · niacinamide", cx, H * 0.76);
  spaced("Rx ONLY  ·  30 g", H * 0.93, '700 44px "DM Sans", Arial, sans-serif', "#2c5f86", 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function shadowTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, "rgba(27,58,82,.42)"); grd.addColorStop(0.45, "rgba(27,58,82,.16)"); grd.addColorStop(1, "rgba(27,58,82,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
