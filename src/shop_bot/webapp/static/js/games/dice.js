// Two 3D dice (Three.js) thrown onto a felt table; the server decides the faces.
import { onFrame, DPR } from '../fx.js';
import { SFX, haptic } from '../sfx.js';
import { PIP } from '../art.js';
import { rar, setHtml } from '../ui.js';
import { T } from '../i18n.js';

const g = window.gsap;
// rotation (x, z) that brings face value v to the top
const TR = { 1: [0, 0], 6: [Math.PI, 0], 2: [-Math.PI / 2, 0], 5: [Math.PI / 2, 0], 3: [0, Math.PI / 2], 4: [0, -Math.PI / 2] };
const BOUNCE = [
  { y: .5, duration: .42, ease: 'power2.in' }, { y: 1.55, duration: .3, ease: 'power2.out' },
  { y: .5, duration: .28, ease: 'power2.in' }, { y: .88, duration: .2, ease: 'power2.out' },
  { y: .5, duration: .18, ease: 'power2.in' }, { y: .6, duration: .09 }, { y: .5, duration: .09 },
];

function showSum(stage, vals, res) {
  const s = stage.querySelector('.sum'), r = rar(res.rarity);
  setHtml(s, `<b>${vals[0] + vals[1]}</b><span>${vals[0]} + ${vals[1]} · ${r.n}</span>`);
  s.style.setProperty('--c', r.c);
  if (RM) g.set(s, { opacity: 1, scale: 1 });
  else g.fromTo(s, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: .6, ease: 'back.out(2.2)' });
}

function addLights(THREE, sc) {
  sc.add(new THREE.HemisphereLight(0xcab8ff, 0x221133, 1.1));
  const dl = new THREE.DirectionalLight(0xffffff, 2.4);
  dl.position.set(3, 9, 4);
  dl.castShadow = true;
  dl.shadow.mapSize.set(1024, 1024);
  Object.assign(dl.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
  sc.add(dl);
  const pl = new THREE.PointLight(0xff7ad9, 8, 12);
  pl.position.set(-3, 3, -1);
  sc.add(pl);
  const pl2 = new THREE.PointLight(0x5ee7ff, 6, 12);
  pl2.position.set(3, 2.5, -1);
  sc.add(pl2);
}

function addFelt(THREE, sc) {
  const ft = document.createElement('canvas');
  ft.width = ft.height = 512;
  const q = ft.getContext('2d'), fg = q.createRadialGradient(256, 256, 30, 256, 256, 256);
  fg.addColorStop(0, '#239a63'); fg.addColorStop(.62, '#0d5a3a'); fg.addColorStop(1, 'rgba(8,40,28,0)');
  q.fillStyle = fg;
  q.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 7000; i++) {
    q.fillStyle = `rgba(255,255,255,${Math.random() * .05})`;
    q.fillRect(Math.random() * 512, Math.random() * 512, 1, 1);
  }
  q.strokeStyle = 'rgba(255,215,106,.55)';
  q.lineWidth = 3;
  q.beginPath(); q.arc(256, 256, 182, 0, 7); q.stroke();
  q.setLineDash([4, 8]);
  q.beginPath(); q.arc(256, 256, 170, 0, 7); q.stroke();
  const ftex = new THREE.CanvasTexture(ft);
  ftex.colorSpace = THREE.SRGBColorSpace;
  const fl = new THREE.Mesh(new THREE.CircleGeometry(5.5, 64), new THREE.MeshStandardMaterial({ map: ftex, transparent: true, roughness: .95 }));
  fl.rotation.x = -Math.PI / 2;
  fl.receiveShadow = true;
  sc.add(fl);
}

function faceMat(THREE, v) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const k = c.getContext('2d'), gg = k.createLinearGradient(0, 0, 256, 256);
  gg.addColorStop(0, '#ffffff'); gg.addColorStop(1, '#efe4d2');
  k.fillStyle = gg;
  k.fillRect(0, 0, 256, 256);
  for (const [px, py] of PIP[v]) {
    const r = v === 1 ? 36 : 22, rg = k.createRadialGradient(px * 256 - 5, py * 256 - 5, 2, px * 256, py * 256, r);
    rg.addColorStop(0, v === 1 ? '#ff4d6d' : '#4a3a8a');
    rg.addColorStop(1, v === 1 ? '#9b0d2a' : '#120a2c');
    k.fillStyle = rg;
    k.beginPath(); k.arc(px * 256, py * 256, r, 0, 7); k.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: .28, clearcoat: 1, clearcoatRoughness: .12 });
}

function addDice(THREE, RoundedBoxGeometry, sc) {
  const mats = [3, 4, 1, 6, 2, 5].map(v => faceMat(THREE, v)), geo = new RoundedBoxGeometry(1, 1, 1, 5, .14);
  const dice = [0, 1].map(i => {
    const m = new THREE.Mesh(geo, mats);
    m.castShadow = true;
    m.rotation.order = 'YXZ';
    m.position.set(i ? .8 : -.8, .5, 0);
    m.rotation.set(i ? -Math.PI / 2 : 0, i ? .6 : -.4, 0);
    sc.add(m);
    return m;
  });
  return { dice, geo };
}

function throwDice(dice, vals, onImpact, onDone) {
  const tl = g.timeline({ onComplete: onDone });
  dice.forEach((d, i) => {
    const [rx, rz] = TR[vals[i]], yaw = Math.random() * 1.2 - .6, o = i * .07;
    d.position.set(-3.4 + i * .6, 3.4, 3.6);
    d.rotation.set(rx + Math.PI * 2 * (3 + i), yaw + Math.PI * 4, rz + Math.PI * 2 * (2 + i));
    tl.to(d.position, { x: i ? .78 : -.78, z: i ? .1 : .5, duration: 1.75, ease: 'power2.out' }, o);
    tl.to(d.position, { keyframes: BOUNCE }, o);
    tl.to(d.rotation, { x: rx, y: yaw, z: rz, duration: 1.8, ease: 'power3.out' }, o);
  });
  [.43, 1.01, 1.39].forEach((t, j) => tl.call(() => onImpact(j), null, t));
  return tl;
}

function textOnlyDice(stage, ctx, cleanup) {
  return {
    ...cleanup,
    run: res => new Promise(done => {
      ctx.hint(T('Кости летят…'));
      setTimeout(() => {
        showSum(stage, res.params.dice, res);
        ctx.hint(T('Сумма {n}', { n: res.params.dice[0] + res.params.dice[1] }));
        done();
      }, 900);
    }),
  };
}

async function loadThree(cv) {
  const THREE = await import('three');
  const { RoundedBoxGeometry } = await import('../../vendor/RoundedBoxGeometry.js');
  const rn = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  return { THREE, RoundedBoxGeometry, rn };
}

export async function mount(stage, ctx) {
  stage.classList.add('tall');
  setHtml(stage, `<canvas class="dc3" aria-label="${T('Игральные кости')}"></canvas><div class="sum" aria-live="polite"></div>`);
  let alive = true, off = () => {}, ro;
  const cleanup = { destroy() { alive = false; off(); ro && ro.disconnect(); g.killTweensOf('.sum'); } };
  const cv = stage.querySelector('canvas');
  let lib;
  try { lib = await loadThree(cv); } catch (e) { return textOnlyDice(stage, ctx, cleanup); }
  if (!alive) return cleanup;
  const { THREE, RoundedBoxGeometry, rn } = lib;

  rn.setPixelRatio(DPR);
  rn.shadowMap.enabled = true;
  rn.shadowMap.type = THREE.PCFSoftShadowMap;
  rn.toneMapping = THREE.ACESFilmicToneMapping;
  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, .1, 100);
  let camY = 7.2;
  function fit() {
    const w = Math.max(1, cv.clientWidth), h = Math.max(1, cv.clientHeight);
    rn.setSize(w, h, false);
    cam.aspect = w / h;
    const f = Math.min(1.45, Math.max(1, 1.04 / cam.aspect));
    camY = 7.2 * f;
    cam.position.set(0, camY, 6.2 * f);
    cam.lookAt(0, 0, .4);
    cam.updateProjectionMatrix();
  }
  // Drawn on demand: one still frame at start and on resize, every frame only during a throw.
  // (The idle bobbing of the dice and the sway of the pink light are gone with the idle loop.)
  const render = () => rn.render(sc, cam);
  fit();
  ro = new ResizeObserver(() => { fit(); if (sc.children.length) render(); });
  ro.observe(cv);

  addLights(THREE, sc);
  addFelt(THREE, sc);
  const { dice, geo } = addDice(THREE, RoundedBoxGeometry, sc);
  render();

  const onImpact = j => {
    SFX.thud();
    haptic.impact(j ? 'light' : 'heavy');
    if (!j) g.fromTo(cam.position, { y: camY - .25 }, { y: camY, duration: .4, ease: 'elastic.out(1,.3)' });
  };
  return {
    run(res) {
      return new Promise(done => {
        off();
        off = onFrame(render);
        const vals = res.params.dice;
        SFX.whoosh();
        ctx.hint(T('Кости летят…'));
        g.to('.sum', { opacity: 0, duration: .2 });
        throwDice(dice, vals, onImpact, () => { off(); off = () => {}; render(); done(); }).call(() => {
          showSum(stage, vals, res);
          ctx.hint(T('Сумма {n}', { n: vals[0] + vals[1] }));
        }, null, '+=0.15');
      });
    },
    destroy() {
      cleanup.destroy();
      g.killTweensOf(dice.map(d => d.position).concat(dice.map(d => d.rotation), cam.position));
      rn.dispose();
      geo.dispose();
    },
  };
}
