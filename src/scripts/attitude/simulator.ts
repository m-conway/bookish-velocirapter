import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { attitudeFrame, pilotVerticalFov } from './mathematics';
import { drawSphere, projection, sphereRadius } from './sphere';
import { drawFrames } from './vectors';
import { aircraft } from './aircraft';
import { environment } from './environment';
import { cockpit, type Palette } from './cockpit';
import { controls } from './controls';

const viewpoints: Record<string, number[]> = {
  Rear: [0, 0, 1],
  Side: [1, 0, 0],
  Front: [0, 0, -1],
  Overhead: [0, 1, 0],
  Isometric: [1, 1, 1],
};

export function mount(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
) {
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  const pilot = new T.PerspectiveCamera(pilotVerticalFov, 1, 0.1, 100);
  const observer = new T.OrthographicCamera(-8, 8, 8, -8, 0.1, 60);
  const { scene: world, uniforms } = environment();
  const outside = new T.Scene();
  const overlay = root.querySelector<HTMLCanvasElement>('[data-overlay]')!;
  const hud = cockpit(root.querySelector<HTMLCanvasElement>('[data-panel]')!, overlay);
  const pane = root.querySelector<HTMLElement>('[data-external]');
  const note = root.querySelector<HTMLElement>('[data-vertical]')!;
  const events = new AbortController();
  const { signal } = events;
  const pose = attitudeFrame();
  const drawing = pane ? aircraft() : null;
  const globe = pane?.querySelector<HTMLCanvasElement>('[data-sphere]')!.getContext('2d');
  const labels = pane?.querySelector<HTMLCanvasElement>('[data-labels]')!.getContext('2d');
  const orbit = pane ? new OrbitControls(observer, pane) : null;
  const cameraButtons = root.querySelectorAll<HTMLButtonElement>('[data-view]');
  let visible = false,
    frame = 0,
    previous = 0,
    lost = false;
  let dirtySize = true,
    dirtyGlobe = true,
    dirtyHUD = true,
    density = 1;
  const cockpitRect = new T.Vector4(),
    outsideRect = new T.Vector4();
  const palette = {} as Palette;
  const paper = new T.Color(),
    ink = new T.Color();

  function request() {
    if (!signal.aborted && visible && !document.hidden && !lost && !frame)
      frame = requestAnimationFrame(render);
  }
  function markView(name: string) {
    for (const button of cameraButtons)
      button.setAttribute('aria-pressed', String(button.dataset.view === name));
  }
  function moved() {
    dirtyGlobe = true;
    markView('');
    request();
  }
  function viewpoint(name: string) {
    if (!orbit) return;
    if (viewpoints[name]) {
      observer.position.fromArray(viewpoints[name]).setLength(25);
      observer.zoom = 1;
    } else {
      const step = Math.PI / 36;
      if (name === 'arrowleft') orbit.rotateLeft(step);
      if (name === 'arrowright') orbit.rotateLeft(-step);
      if (name === 'arrowup') orbit.rotateUp(step);
      if (name === 'arrowdown') orbit.rotateUp(-step);
      if (['+', '=', '-'].includes(name))
        observer.zoom = T.MathUtils.clamp(
          observer.zoom * (name === '-' ? 1 / 1.1 : 1.1),
          orbit.minZoom,
          orbit.maxZoom,
        );
    }
    observer.updateProjectionMatrix();
    orbit.update();
    moved();
    markView(name);
  }
  if (orbit && drawing) {
    outside.add(drawing.model);
    orbit.enablePan = false;
    orbit.minZoom = 0.72;
    orbit.maxZoom = 2.5;
    orbit.rotateSpeed = 0.68;
    orbit.addEventListener('change', moved);
  }
  const ui = controls(root, request, viewpoint, signal);
  function theme() {
    const style = getComputedStyle(root);
    for (const key of ['paper', 'ink', 'accent', 'pitch', 'heading', 'up'] as const)
      palette[key] = style.getPropertyValue('--' + key).trim();
    paper.set(palette.paper);
    ink.set(palette.ink);
    drawing?.theme(paper, ink);
    uniforms.paper.value.copy(paper).convertLinearToSRGB();
    uniforms.ink.value.copy(ink).convertLinearToSRGB();
    dirtySize = true;
    request();
  }
  theme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme, { signal });
  function monitorDensity() {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        monitorDensity();
        request();
      },
      { once: true, signal },
    );
  }
  monitorDensity();
  window.addEventListener('resize', request, { signal });

  function resize() {
    dirtySize = false;
    dirtyGlobe = dirtyHUD = true;
    const bounds = canvas.getBoundingClientRect();
    density = Math.min(window.devicePixelRatio, 2);
    renderer.setDrawingBufferSize(bounds.width, bounds.height, density);
    uniforms.density.value = density;
    function fit(element: HTMLElement, rect: T.Vector4) {
      const box = element.getBoundingClientRect();
      rect.set(box.left - bounds.left, bounds.bottom - box.bottom, box.width, box.height);
    }
    fit(overlay, cockpitRect);
    const { z: w, w: h } = cockpitRect;
    if (!w || !h) return;
    pilot.aspect = w / h;
    pilot.updateProjectionMatrix();
    hud.prepare(w, h, density, pilot, palette);
    if (pane) {
      fit(pane, outsideRect);
      const { z: width, w: height } = outsideRect;
      const scale = sphereRadius / Math.max(1, Math.min(width, height) / 2 - 26);
      observer.right = (width * scale) / 2;
      observer.top = (height * scale) / 2;
      observer.left = -observer.right;
      observer.bottom = -observer.top;
      observer.updateProjectionMatrix();
      for (const ctx of [globe, labels]) {
        if (!ctx) continue;
        ctx.canvas.width = Math.round(width * density);
        ctx.canvas.height = Math.round(height * density);
        ctx.setTransform(density, 0, 0, density, ctx.canvas.width / 2, ctx.canvas.height / 2);
      }
    }
  }

  function draw(scene: T.Scene, camera: T.Camera, rect: T.Vector4) {
    renderer.setViewport(rect);
    renderer.setScissor(rect);
    renderer.render(scene, camera);
  }
  let lastPitch = NaN,
    lastRoll = NaN,
    lastHeading = NaN,
    lastSphere = false,
    lastHud = false;
  function render(time: number) {
    frame = 0;
    if (dirtySize || density !== Math.min(window.devicePixelRatio, 2)) resize();
    if (!cockpitRect.z || !cockpitRect.w) return;
    const moving = ui.advance(previous ? Math.min(0.1, (time - previous) / 1000) : 0);
    previous = moving ? time : 0;
    const { state, options } = ui;
    const changed =
      state.pitch !== lastPitch || state.roll !== lastRoll || state.heading !== lastHeading;
    if (changed) {
      pose.update(state);
      pilot.quaternion.copy(pose.rotation);
      note.hidden = pose.angles.bearing !== null;
      lastPitch = state.pitch;
      lastRoll = state.roll;
      lastHeading = state.heading;
    }
    // One transparent WebGL surface, two scissored projections. The globe
    // sits behind the opaque skins and the labelled directions above them.
    renderer.setScissorTest(true);
    draw(world, pilot, cockpitRect);
    if (dirtyHUD || lastHud !== options.hud || (options.hud && changed)) {
      hud.draw(pose, options.hud);
      lastHud = options.hud;
      dirtyHUD = false;
    }
    if (drawing && labels && globe && outsideRect.z && outsideRect.w) {
      const { z: w, w: h } = outsideRect;
      const view = projection(observer, w, h);
      if (dirtyGlobe || options.sphere !== lastSphere) {
        globe.clearRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2);
        if (options.sphere) drawSphere(globe, view, pose, palette.ink);
        lastSphere = options.sphere;
      }
      if (changed || dirtyGlobe) {
        drawing.model.quaternion.copy(pose.rotation);
        drawing.draw(observer);
      }
      dirtyGlobe = false;
      labels.clearRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2);
      if (options.axes) drawFrames(labels, view, pose, palette);
      draw(outside, observer, outsideRect);
    }
    if (moving) request();
  }
  function pause() {
    cancelAnimationFrame(frame);
    previous = frame = 0;
    ui.release();
  }
  const size = new ResizeObserver(() => {
    dirtySize = true;
    request();
  });
  size.observe(canvas);
  size.observe(overlay);
  if (pane) size.observe(pane);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) request();
    else pause();
  });
  visibility.observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : request()), {
    signal,
  });
  document.fonts.ready.then(() => {
    dirtyHUD = true;
    request();
  });
  const fallback = root.querySelector<HTMLElement>('[data-fallback]')!;
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault();
      lost = true;
      pause();
      fallback.hidden = false;
    },
    { signal },
  );
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      lost = false;
      fallback.hidden = true;
      dirtySize = true;
      request();
    },
    { signal },
  );

  return () => {
    events.abort();
    visibility.disconnect();
    size.disconnect();
    cancelAnimationFrame(frame);
    orbit?.removeEventListener('change', moved);
    orbit?.dispose();
    const materials = new Set<T.Material>();
    for (const scene of [world, outside]) {
      scene.traverse((object) => {
        if (object instanceof T.Mesh) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) material.forEach((m) => materials.add(m));
          else materials.add(material);
        }
      });
    }
    materials.forEach((m) => m.dispose());
    renderer.dispose();
  };
}
