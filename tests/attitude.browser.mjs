// Optional integration suite. With Playwright + Chromium available and
// Astro running in the background, run node tests/attitude.browser.mjs.
// NODE_PATH may point at an external Playwright install. No site dependency.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const url = process.env.ATTITUDE_URL || 'http://localhost:4321/posts/visual-attitudes/';
const errors = [];

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.addInitScript(() => {
    // Observe real GPU work, independent of unrelated callbacks in Astro.
    const proto = WebGL2RenderingContext.prototype;
    window.draws = 0;
    window.freed = 0;
    for (const method of ['drawArrays', 'deleteBuffer']) {
      const original = proto[method];
      proto[method] = function (...args) {
        if (method === 'drawArrays') {
          window.draws++;
          this.canvas.drawn = true;
        } else window.freed++;
        return original.apply(this, args);
      };
    }
  });
  page.setDefaultTimeout(8000);
  await page.goto(url);
  await page.waitForFunction(() => window.draws > 0);
  await page.addStyleTag({ content: 'astro-dev-toolbar {display:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  const sim = page.locator('attitude-simulator').first();
  const stage = sim.locator('[data-stage]');
  const external = sim.locator('[data-external]');
  const values = (root = sim) =>
    root.locator('[data-input]').evaluateAll((rows) => rows.map((row) => row.valueAsNumber));
  const settle = () =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
  const type = async (key, n) => {
    const input = sim.locator('[data-input=' + key + ']');
    await input.fill(String(n));
    await input.press('Enter');
    await settle();
  };
  const toggle = (name) => sim.locator('[data-option=' + name + ']');
  const reset = async () => {
    await sim.locator('[data-reset]').click();
    await settle();
  };
  const pixels = (selector) =>
    sim.locator(selector).evaluate((c) => {
      const bytes = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let hash = 0;
      for (let i = 3; i < bytes.length; i += 4) hash = (hash * 31 + bytes[i]) >>> 0;
      return hash;
    });

  await settle();
  assert.deepEqual(await values(), [0, 0, 0]);
  assert.equal(await pixels('[data-overlay]'), 0);
  for (const [name, layer] of [
    ['hud', 'overlay'],
    ['sphere', 'sphere'],
    ['axes', 'labels'],
  ]) {
    const selector = '[data-' + layer + ']';
    await toggle(name).check();
    await settle();
    assert.ok(await pixels(selector));
    await toggle(name).uncheck();
    await settle();
    assert.equal(await pixels(selector), 0);
  }
  await reset();
  await toggle('hud').check();
  const initialGlobe = await pixels('[data-sphere]');
  const initialPanel = await pixels('[data-panel]');
  for (const preset of await sim.locator('[data-preset]').all()) {
    const expected = await preset.getAttribute('data-preset');
    await preset.click();
    await settle();
    const [pitch, roll, heading] = await values();
    if (expected !== 'random') assert.deepEqual([pitch, roll], expected.split(',').map(Number));
    assert.ok(Math.abs(pitch) <= 90 && Math.abs(roll) <= 180 && heading === 0);
    assert.equal(await sim.locator('[data-vertical]').isVisible(), Math.abs(pitch) === 90);
    assert.equal(await pixels('[data-sphere]'), initialGlobe);
    assert.equal(await pixels('[data-panel]'), initialPanel);
  }
  await reset();
  await type('pitch', -17.5);
  await type('roll', 180);
  await type('heading', 359);
  await stage.press('e');
  await stage.press('d');
  await stage.press('w');
  assert.deepEqual(await values(), [-17, -179, 0]);
  await stage.press('q');
  await stage.press('a');
  await stage.press('s');
  assert.deepEqual(await values(), [-17.5, -180, 359]);
  await type('heading', 360);
  assert.equal((await values())[2], 0);
  await type('heading', 83);
  for (const [i, k] of ['pitch', 'roll', 'heading'].entries()) {
    const expected = await values();
    expected[i] = 0;
    await sim.locator('[data-reset-key=' + k + ']').click();
    assert.deepEqual(await values(), expected);
  }
  await type('pitch', -90);
  assert.ok(await sim.locator('[data-vertical]').isVisible());
  await stage.press('Space');
  assert.deepEqual(await values(), [0, 0, 0]);
  for (const button of await sim.locator('[data-view]').all()) {
    await button.click();
    await settle();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
  }
  const drag = async (touch) => {
    const box = await external.boundingBox();
    const x = Math.round(box.x + box.width / 2),
      y = Math.round(box.y + box.height / 2);
    if (touch) {
      const session = await page.context().newCDPSession(page);
      for (const [type, dx] of [
        ['touchStart', 0],
        ['touchMove', 70],
        ['touchEnd', 70],
      ]) {
        await session.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y }],
        });
      }
      await session.detach();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 80, y - 25, { steps: 5 });
      await page.mouse.up();
    }
    await settle();
    assert.notEqual(await pixels('[data-sphere]'), initialGlobe);
    await reset();
  };
  await drag(false);
  await drag(true);
  await external.hover();
  await page.mouse.wheel(0, -120);
  await settle();
  assert.notEqual(await pixels('[data-sphere]'), initialGlobe);
  await reset();
  for (const key of ['ArrowLeft', 'ArrowUp', '+', '-']) {
    await stage.press(key);
    await settle();
    assert.notEqual(await pixels('[data-sphere]'), initialGlobe);
    await reset();
  }
  await sim.locator('[data-slider=roll]').tap({ position: { x: 35, y: 14 } });
  assert.ok((await values())[1] < 0);
  await reset();

  // Measure actual rendered pixels against the independent horizon equation
  // x sin φ + y cos φ = f tan θ (CSS pixels, origin at centre, y down).
  // Hide only the two foreground layers, leaving the real GPU image intact.
  const clear = await page.addStyleTag({
    content: '[data-panel],[data-overlay]{visibility:hidden}',
  });
  const pilot = sim.locator('.pilot');
  for (const [pitch, roll, heading] of [
    [0, 0, 0],
    [15, 0, 327],
    [-10, -30, 0],
    [12.5, 45, 70],
    [0, 60, 90],
    [0, 90, 0],
    [0, 180, 180],
  ]) {
    await type('pitch', pitch);
    await type('roll', roll);
    await type('heading', heading);
    const png = await pilot.screenshot({ scale: 'css' });
    const errors = await page.evaluate(
      async ({ data, pitch, roll }) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const { width: w, height: h } = image;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const rgba = ctx.getImageData(0, 0, w, h).data;
        const phi = (roll * Math.PI) / 180;
        const distance =
          (h / 2 / Math.tan((65 * Math.PI) / 360)) * Math.tan((pitch * Math.PI) / 180);
        const errors = [];
        for (const along of [-85, 0, 85]) {
          const x = w / 2 + Math.sin(phi) * distance + Math.cos(phi) * along;
          const y = h / 2 + Math.cos(phi) * distance - Math.sin(phi) * along;
          let best = Infinity;
          for (let i = -3; i <= 3; i++)
            for (let j = -3; j <= 3; j++) {
              const u = Math.floor(x) + i,
                v = Math.floor(y) + j;
              if (rgba[(v * w + u) * 4] < 170)
                best = Math.min(
                  best,
                  Math.abs(
                    (u + 0.5 - w / 2) * Math.sin(phi) +
                      (v + 0.5 - h / 2) * Math.cos(phi) -
                      distance,
                  ),
                );
            }
          errors.push(best);
        }
        return errors;
      },
      { data: png.toString('base64'), pitch, roll },
    );
    assert.ok(
      Math.max(...errors) <= 1.5,
      'Horizon at ' + [pitch, roll, heading] + ' missed by ' + errors + ' px',
    );
  }
  await clear.evaluate((el) => el.remove());
  await reset();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await sim.locator('[data-preset="0,60"]').click();
  await page.waitForFunction(() => Number(document.querySelector('[data-input=roll]').value) > 0);
  await page.waitForFunction(() => document.querySelector('[data-input=roll]').value === '60');
  await reset();
  await page.emulateMedia({ reducedMotion: 'reduce' });

  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1100 });
    await settle();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.ok(
      await sim.locator('input,button').evaluateAll((items) =>
        items.every((e) => {
          const box = e.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth && box.width > 0;
        }),
      ),
    );
  }
  await stage.scrollIntoViewIfNeeded();
  const client = await page.context().newCDPSession(page);
  for (const deviceScaleFactor of [1.5, 2, 3, 1]) {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 1100 + Math.round(deviceScaleFactor * 10),
      mobile: false,
      deviceScaleFactor,
    });
    await page.waitForFunction(
      (d) => {
        const c = document.querySelector('[data-overlay]');
        return c.width === Math.round(c.getBoundingClientRect().width * Math.min(d, 2));
      },
      deviceScaleFactor,
      { timeout: 4000 },
    );
  }
  const colour = () => sim.evaluate((el) => getComputedStyle(el).color);
  const light = await colour();
  await page.emulateMedia({ colorScheme: 'dark' });
  await settle();
  assert.notEqual(await colour(), light);

  // Clone the actual component, change its initial props, detach and
  // reattach it. A second mount must not retain the first set of listeners.
  await sim.evaluate((el) => {
    const clone = el.cloneNode(true);
    clone.dataset.state = JSON.stringify({ pitch: 10, roll: 0, heading: 0 });
    el.after(clone);
    clone.scrollIntoView();
  });
  const second = page.locator('attitude-simulator').nth(1);
  await page.waitForFunction(() => document.querySelectorAll('[data-world]')[1].drawn);
  await second.locator('[data-stage]').press('d');
  assert.deepEqual(await values(second), [10, 1, 0]);
  assert.deepEqual(await values(), [0, 0, 0]);
  const oldFreed = await page.evaluate(() => window.freed);
  await second.evaluate((el) => {
    const parent = el.parentNode;
    el.remove();
    parent.appendChild(el);
  });
  await page.waitForFunction((n) => window.freed > n, oldFreed);
  await second.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('[data-input=roll]')[1].value === '0');
  await second.locator('[data-stage]').press('d');
  assert.deepEqual(await values(second), [10, 1, 0]);
  await second.evaluate((el) => el.remove());
  await stage.scrollIntoViewIfNeeded();
  await settle();
  const draws = () => page.evaluate(() => window.draws);
  const idle = await draws();
  await page.waitForTimeout(300);
  assert.equal(await draws(), idle);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await settle();
  const offscreen = await draws();
  await sim.locator('[data-preset="0,60"]').evaluate((btn) => btn.click());
  await settle();
  assert.equal(await draws(), offscreen);
  await stage.scrollIntoViewIfNeeded();
  await settle();
  assert.equal((await values())[1], 60);
  const lost = await sim.locator('[data-world]').evaluate((canvas) => {
    window.loss = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.loss?.loseContext();
    return !!window.loss;
  });
  if (lost) {
    await sim.locator('[data-fallback]').waitFor({ state: 'visible' });
    await page.evaluate(() => window.loss.restoreContext());
    await sim.locator('[data-fallback]').waitFor({ state: 'hidden' });
    await settle();
    assert.ok((await draws()) > offscreen);
  }
  // Vite serves the TypeScript modules directly during development.
  // Sweep the real HUD at both layout extremes without moving the DOM.
  if (!process.env.ATTITUDE_URL) {
    const result = await page.evaluate(async () => {
      const { attitudeFrame } = await import('/src/scripts/attitude/mathematics.ts');
      const { cockpit } = await import('/src/scripts/attitude/cockpit.ts');
      const overlay = document.createElement('canvas');
      const ctx = overlay.getContext('2d');
      const hud = cockpit(document.createElement('canvas'), overlay);
      const frame = attitudeFrame();
      const pilot = { projectionMatrix: { elements: { 5: 1 / Math.tan((65 * Math.PI) / 360) } } };
      const palette = { paper: '#ffffff', ink: '#111111', accent: '#a6192e' };
      const boxes = [];
      let collisions = 0,
        missing = 0,
        poses = 0;
      ctx.fillText = (value, x, y) => {
        const m = ctx.measureText(value);
        const box = {
          left: x - m.actualBoundingBoxLeft,
          top: y - m.actualBoundingBoxAscent,
          right: x + m.actualBoundingBoxRight,
          bottom: y + m.actualBoundingBoxDescent,
        };
        if (
          boxes.some(
            (b) =>
              b.left < box.right + 0.7 &&
              b.right > box.left - 0.7 &&
              b.top < box.bottom + 0.7 &&
              b.bottom > box.top - 0.7,
          )
        )
          collisions++;
        boxes.push(box);
      };
      for (const h of [304, 416]) {
        hud.prepare(600, h, 1, pilot, palette);
        for (let pitch = -90; pitch <= 90; pitch += 2.5)
          for (let roll = -180; roll <= 180; roll += 5) {
            poses++;
            boxes.length = 0;
            frame.update({ pitch, roll, heading: 320 });
            hud.draw(frame, true);
            if (!boxes.some((box) => box.top > -40 && box.bottom < 33)) missing++;
          }
      }
      return { poses, collisions, missing };
    });
    assert.deepEqual(result, { poses: 10658, collisions: 0, missing: 0 });
  }
  const unsupported = await browser.newPage();
  await unsupported.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (name, ...args) {
      return name === 'webgl2' ? null : get.call(this, name, ...args);
    };
  });
  await unsupported.goto(url);
  await unsupported.locator('[data-fallback]').waitFor({ state: 'visible' });
  assert.ok(await unsupported.locator('[data-sim]').isHidden());
  assert.deepEqual(errors, []);
  console.log('Browser integration passed. Context loss exercised:', lost);
} finally {
  await browser.close();
}
