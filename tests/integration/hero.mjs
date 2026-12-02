import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import process from "node:process";

const live = '[data-hero-presentation="live"] canvas';
const poster = '[data-hero-presentation="static"] > img';
const capture = process.env.LANZO_HERO_CAPTURE === "1";

async function screenshot(page, name) {
  if (!capture) return;
  await mkdir("docs/phase-3", { recursive: true });
  await page.screenshot({ path: `docs/phase-3/${name}.png` });
}

// Observe native allocations and actual on-screen draw submissions from the test process.
function installProbe() {
  const proto = globalThis.WebGL2RenderingContext.prototype;
  const contexts = new Map();
  globalThis.heroProbe = contexts;
  const record = (gl) => {
    if (!contexts.has(gl))
      contexts.set(gl, {
        frames: [],
        buffers: new Set(),
        textures: new Set(),
        programs: new Set(),
      });
    return contexts.get(gl);
  };
  for (const [type, field] of [
    ["Buffer", "buffers"],
    ["Texture", "textures"],
    ["Program", "programs"],
  ]) {
    for (const action of ["create", "delete"]) {
      const name = action + type;
      const original = proto[name];
      proto[name] = function (...args) {
        const result = original.apply(this, args);
        if (action === "create") record(this)[field].add(result);
        else record(this)[field].delete(args[0]);
        return result;
      };
    }
  }
  const clear = proto.clear;
  proto.clear = function (...args) {
    if (this.canvas.isConnected)
      record(this).frames.push({
        time: globalThis.performance.now(),
        calls: 0,
        triangles: 0,
      });
    return clear.apply(this, args);
  };
  for (const name of [
    "drawElements",
    "drawArrays",
    "drawElementsInstanced",
    "drawArraysInstanced",
  ]) {
    const draw = proto[name];
    proto[name] = function (...args) {
      const frame = record(this).frames.at(-1);
      if (frame) {
        frame.calls++;
        if (args[0] === this.TRIANGLES)
          frame.triangles +=
            (args[name.includes("Elements") ? 1 : 2] *
              (name.endsWith("Instanced") ? args.at(-1) : 1)) /
            3;
      }
      return draw.apply(this, args);
    };
  }
}

async function profile(page, t) {
  const result = await page.evaluate(async () => {
    const canvas = globalThis.document.querySelector(".hero-artwork canvas");
    const gl = canvas.getContext("webgl2");
    const data = globalThis.heroProbe.get(gl);
    const start = data.frames.length;
    await new Promise((resolve) => globalThis.setTimeout(resolve, 2400));
    const frames = data.frames.slice(start);
    const intervals = frames
      .slice(1)
      .map((f, i) => f.time - frames[i].time)
      .sort((a, b) => a - b);
    const driver = gl.getExtension("WEBGL_debug_renderer_info");
    const frame = frames.at(-2);
    const round = (v) => Math.round(v * 10) / 10;
    const chunk = globalThis.performance
      .getEntriesByType("resource")
      .find((entry) => /\/hero-scene-[^/]+\.js$/.test(entry.name));
    return {
      requestToFrameMs: round(data.frames[0].time - chunk.startTime),
      frames: frames.length,
      fps: round(
        (1000 * intervals.length) / intervals.reduce((sum, v) => sum + v, 0),
      ),
      medianMs: round(intervals[Math.floor(intervals.length / 2)]),
      p95Ms: round(intervals[Math.floor(intervals.length * 0.95)]),
      calls: frame?.calls,
      triangles: frame?.triangles,
      width: canvas.width,
      height: canvas.height,
      tier: canvas.dataset.quality,
      renderer: driver && gl.getParameter(driver.UNMASKED_RENDERER_WEBGL),
      buffers: data.buffers.size,
      textures: data.textures.size,
      programs: data.programs.size,
    };
  });
  assert.ok(result.frames > 1 && result.calls > 0 && result.triangles > 0);
  t.diagnostic(JSON.stringify(result));
}

async function assertStill(page) {
  const count = () =>
    page.evaluate(
      () => [...globalThis.heroProbe.values()].at(-1).frames.length,
    );
  await page.waitForTimeout(150);
  const before = await count();
  await page.waitForTimeout(200);
  assert.equal(await count(), before);
}

export async function verifyHero(t, browser, origin) {
  await t.test(
    "localized live WebGL scene, interaction and cleanup",
    async (t) => {
      for (const compact of [false, true]) {
        const lang = compact ? "sk" : "en";
        const page = await browser.newPage({
          viewport: compact
            ? { width: 390, height: 844 }
            : { width: 1440, height: 900 },
          deviceScaleFactor: compact ? 2 : 1,
          isMobile: compact,
          hasTouch: compact,
          colorScheme: compact ? "dark" : "light",
          reducedMotion: "reduce",
        });
        const errors = [],
          chunks = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("request", (r) => {
          if (/\/hero-scene-[^/]+\.js$/.test(r.url())) chunks.push(r.url());
        });
        try {
          await page.addInitScript(installProbe);
          await page.goto(`${origin}/${lang}/`, { waitUntil: "networkidle" });
          const figure = page.locator(".hero-artwork");
          const before = await figure.boundingBox();
          await page.locator(poster).waitFor();
          assert.equal(chunks.length, 0);
          await page.emulateMedia({ reducedMotion: "no-preference" });
          const canvas = page.locator(live);
          await canvas.waitFor();
          assert.deepEqual(await figure.boundingBox(), before);
          assert.equal(chunks.length, 1);
          assert.equal(
            await canvas.getAttribute("data-lighting"),
            compact ? "dark" : "light",
          );
          assert.equal(await figure.locator("li").count(), 5);
          if (!compact) {
            await page.waitForFunction(() =>
              [
                ...globalThis.document.querySelectorAll(
                  ".hero-artwork__leaders line",
                ),
              ].every(
                (line) =>
                  Number(line.getAttribute("x1")) > 0 &&
                  Number(line.getAttribute("y2")) > 0,
              ),
            );
          }
          await screenshot(
            page,
            compact ? "mobile-sk-dark" : "desktop-en-light",
          );
          if (capture) await profile(page, t);
          const button = figure.getByRole("button");
          await button.click();
          assert.equal(
            await button.getAttribute("aria-label"),
            compact ? "Spustiť animáciu siete" : "Resume network animation",
          );
          await assertStill(page);
          const box = await canvas.boundingBox();
          const x = box.x + box.width * (compact ? 0.17 : 0.2);
          const y = box.y + box.height * 0.4;
          if (compact) await page.touchscreen.tap(x, y);
          else await page.mouse.move(x, y);
          await figure.locator("li[data-active]").waitFor();
          await button.click();
          if (!compact) {
            await page.locator('summary[aria-label="Appearance"]').click();
            await page
              .getByRole("radio", { name: "Dark", exact: true })
              .check();
            await page.locator(live + '[data-lighting="dark"]').waitFor();
            await page.locator('summary[aria-label="Appearance"]').click();
            await screenshot(page, "desktop-en-dark");
            await page.locator('summary[aria-label="Appearance"]').click();
            await page
              .getByRole("radio", { name: "Light", exact: true })
              .check();
            await page.locator(live + '[data-lighting="light"]').waitFor();
            await page
              .getByRole("radio", { name: "System", exact: true })
              .check();
            await page.emulateMedia({ colorScheme: "dark" });
            await page.locator(live + '[data-lighting="dark"]').waitFor();
          }
          await page.evaluate(() =>
            globalThis.scrollTo({
              top: globalThis.document.body.scrollHeight,
              behavior: "instant",
            }),
          );
          await assertStill(page);
          await page.evaluate(() =>
            globalThis.scrollTo({ top: 0, behavior: "instant" }),
          );
          const count = await page.evaluate(
            () => [...globalThis.heroProbe.values()].at(-1).frames.length,
          );
          await page.waitForFunction(
            (n) => [...globalThis.heroProbe.values()].at(-1).frames.length > n,
            count,
          );
          for (let i = 0; i < 3; i++) {
            await page.emulateMedia({ reducedMotion: "reduce" });
            await page.locator(poster).waitFor();
            const allocations = await page.evaluate(() =>
              [...globalThis.heroProbe].map(([gl, r]) => ({
                lost: gl.isContextLost(),
                buffers: r.buffers.size,
                textures: [...r.textures].filter((handle) =>
                  gl.isTexture(handle),
                ).length,
                programs: [...r.programs].filter((handle) =>
                  gl.isProgram(handle),
                ).length,
              })),
            );
            assert.equal(allocations.length, i + 1);
            for (const a of allocations)
              assert.deepEqual(a, {
                lost: true,
                buffers: 0,
                textures: 0,
                programs: 0,
              });
            assert.equal(await figure.locator("canvas").count(), 0);
            await page.emulateMedia({ reducedMotion: "no-preference" });
            await canvas.waitFor();
          }
          await canvas.evaluate((c) =>
            c
              .getContext("webgl2")
              .getExtension("WEBGL_lose_context")
              .loseContext(),
          );
          await page.locator(poster).waitFor();
          assert.equal(await figure.locator("canvas").count(), 0);
          if (!compact) {
            await page.locator("#contact").scrollIntoViewIfNeeded();
            await page.waitForTimeout(120);
            await figure.scrollIntoViewIfNeeded();
            await canvas.waitFor();
            await canvas.evaluate((c) =>
              c
                .getContext("webgl2")
                .getExtension("WEBGL_lose_context")
                .loseContext(),
            );
            await page.locator(poster).waitFor();
            await page.locator("#contact").scrollIntoViewIfNeeded();
            await page.waitForTimeout(120);
            await figure.scrollIntoViewIfNeeded();
            await page.waitForTimeout(150);
            assert.equal(await figure.locator("canvas").count(), 0);
          }
          assert.deepEqual(errors, []);
        } finally {
          await page.close();
        }
      }
    },
  );
  await t.test(
    "WebGL initialization failure leaves the SSR poster and links usable",
    async () => {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      try {
        await page.addInitScript(() => {
          const proto = globalThis.HTMLCanvasElement.prototype;
          const original = proto.getContext;
          proto.getContext = function (type, ...args) {
            if (type === "webgl2") {
              globalThis.webglAttempted = true;
              return null;
            }
            return original.call(this, type, ...args);
          };
        });
        await page.goto(origin + "/en/");
        await page.waitForFunction(() => globalThis.webglAttempted === true);
        const img = page.locator(poster);
        assert.ok(
          await img.evaluate(
            (el) =>
              el.complete &&
              el.naturalWidth > 0 &&
              globalThis.getComputedStyle(el).opacity === "1",
          ),
        );
        assert.equal(await page.locator(".hero-artwork canvas").count(), 0);
        await screenshot(page, "desktop-en-fallback");
        await page.locator(".hero__actions a").first().click();
        await page.waitForURL(origin + "/en/#projects");
      } finally {
        await page.close();
      }
    },
  );
  await t.test(
    "reframing for tablet and phone preserves the manual pause",
    async () => {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 900 },
        colorScheme: "light",
      });
      try {
        await page.goto(origin + "/en/");
        await page
          .getByRole("button", { name: "Pause network animation" })
          .click();
        const original = await page.locator(live).elementHandle();
        await page.setViewportSize({ width: 768, height: 1024 });
        await page.waitForFunction((canvas) => !canvas.isConnected, original);
        await page.locator(live + '[data-quality="compact"]').waitFor();
        await page
          .getByRole("button", { name: "Resume network animation" })
          .waitFor();
        await page.setViewportSize({ width: 390, height: 844 });
        await page
          .getByRole("button", { name: "Resume network animation" })
          .click();
        await screenshot(page, "mobile-en-light");
        await original.dispose();
      } finally {
        await page.close();
      }
    },
  );
  await t.test(
    "persistent slow frames reduce resolution then release the scene",
    async () => {
      const page = await browser.newPage({
        viewport: { width: 800, height: 800 },
        reducedMotion: "no-preference",
      });
      try {
        await page.addInitScript(() => {
          // Record the quality transition even if the canvas releases before a locator polls.
          new globalThis.MutationObserver((records) => {
            if (
              records.some(({ target }) => target.dataset?.quality === "low")
            ) {
              globalThis.heroReachedLowQuality = true;
            }
          }).observe(globalThis.document, {
            subtree: true,
            attributes: true,
            attributeFilter: ["data-quality"],
          });
          // Make the reported frame interval consistently exceed the 30 fps budget.
          const schedule = globalThis.requestAnimationFrame.bind(globalThis);
          globalThis.requestAnimationFrame = (callback) =>
            schedule((time) => callback(time * 6));
        });
        await page.goto(origin + "/en/");
        await page.waitForFunction(
          () => globalThis.heroReachedLowQuality === true,
        );
        await page.locator(poster).waitFor();
        assert.equal(await page.locator(".hero-artwork canvas").count(), 0);
      } finally {
        await page.close();
      }
    },
  );
}
