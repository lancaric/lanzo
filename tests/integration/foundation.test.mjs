import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import process from "node:process";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { URL } from "node:url";
import { chromium } from "playwright";
import { verifyHero } from "./hero.mjs";
import { verifyProjectDeployment, verifyProjectRoutes } from "./projects.mjs";
import { readRuntimeEnv } from "../../apps/api/src/env.ts";

const apiDirectory = new URL("../../apps/api/", import.meta.url);
const { fetch } = globalThis;
const localePages = [
  {
    path: "/sk/",
    language: "sk",
    heading: "Od nápadu k realizácii.",
    body: /IT infraštruktúru/,
    appearance: "Vzhľad",
    light: "Svetlý",
    dark: "Tmavý",
  },
  {
    path: "/en/",
    language: "en",
    heading: "Ideas into reality.",
    body: /IT infrastructure/,
    appearance: "Appearance",
    light: "Light",
    dark: "Dark",
  },
];

async function startServer(t, production, siteEnv = {}) {
  const args = production
    ? ["dist/server.js", "--production"]
    : ["src/server.ts"];
  const child = spawn(
    process.execPath,
    ["--env-file-if-exists=../../.env", ...args],
    {
      cwd: apiDirectory,
      env: {
        ...process.env,
        API_PORT: "0",
        LANZO_HOST: "127.0.0.1",
        LANZO_SITE_MODE: "local",
        LANZO_STAGING_PASSWORD: undefined,
        LANZO_LOCAL_DATABASE_URL: "",
        LANZO_STAGING_DATABASE_URL: "",
        LANZO_PUBLIC_DATABASE_URL: "",
        ...siteEnv,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const exited = once(child, "exit");
  t.after(async () => {
    child.kill();
    await exited;
  });

  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (data) => {
    stderr += data;
  });
  const lines = createInterface({ input: child.stdout });
  for await (const line of lines) {
    const match = line.match(
      /^LANZO (?:development|production) listening at (http:\/\/127\.0\.0\.1:\d+)$/,
    );
    if (match) return match[1];
  }
  throw new Error(`Server exited before listening. ${stderr}`);
}

test("runtime environment validates defaults and explicit bindings", () => {
  assert.deepEqual(readRuntimeEnv({}), {
    host: "127.0.0.1",
    port: 4000,
    siteMode: "local",
    stagingPassword: undefined,
  });
  assert.deepEqual(readRuntimeEnv({ LANZO_HOST: "::1", API_PORT: "0" }), {
    host: "::1",
    port: 0,
    siteMode: "local",
    stagingPassword: undefined,
  });
  for (const port of ["", "false", "2e3", "-1", "65536"]) {
    assert.throws(
      () => readRuntimeEnv({ API_PORT: port }),
      /Invalid runtime configuration: API_PORT/,
    );
  }
  assert.throws(
    () => readRuntimeEnv({ LANZO_HOST: "https://lanzo.sk" }),
    /Invalid runtime configuration: LANZO_HOST/,
  );
  assert.throws(
    () => readRuntimeEnv({ LANZO_HOST: "0.0.0.0" }),
    /Local mode requires a loopback binding/,
  );
  assert.throws(
    () => readRuntimeEnv({ LANZO_SITE_MODE: "staging" }),
    /LANZO_STAGING_PASSWORD/,
  );
  assert.throws(
    () => readRuntimeEnv({ LANZO_SITE_MODE: "preview" }),
    /LANZO_SITE_MODE/,
  );
});

for (const mode of ["development", "production"]) {
  test(
    `${mode} serves localized HTML, proper status codes and hydrated pages`,
    { timeout: 90_000 },
    async (t) => {
      const origin = await startServer(t, mode === "production");

      await t.test(
        "HTTP routes, localized markup, client asset and health",
        async () => {
          for (const [path, location] of [
            ["/", "/sk/"],
            ["/sk?source=direct", "/sk/?source=direct"],
            ["/en", "/en/"],
          ]) {
            const response = await fetch(origin + path, { redirect: "manual" });
            assert.equal(response.status, 308, path);
            assert.equal(response.headers.get("location"), location);
          }

          const titles = [];
          for (const { path, language, heading, body } of localePages) {
            const response = await fetch(origin + path + "?source=test");
            assert.equal(response.status, 200);
            assert.equal(response.headers.get("content-language"), language);
            assert.equal(response.headers.get("x-robots-tag"), "noindex");
            const html = await response.text();
            assert.ok(html.includes(`<html lang="${language}">`));
            assert.ok(html.includes(`<p class="hero__slogan">${heading}</p>`));
            assert.deepEqual(
              [...html.matchAll(/<section id="([^"]+)"/g)].map(
                (match) => match[1],
              ),
              [
                "home",
                "about",
                "projects",
                "testimonials",
                "journey",
                "interests",
                "thoughts",
                "contact",
              ],
            );
            assert.ok(html.includes('data-hero-presentation="static"'));
            assert.match(html, body);
            assert.match(html, /<meta name="description" content="[^"]+"/);
            const title = html.match(/<title>(.*?)<\/title>/);
            assert.ok(title);
            titles.push(title[1]);

            const clientEntry =
              mode === "production"
                ? html.match(/src="(\/assets\/[^"]+\.js)"/)
                : html.match(/src="(\/src\/main\.tsx)"/);
            assert.ok(clientEntry, `Expected ${mode} module entry`);
            const client = await fetch(origin + clientEntry[1]);
            assert.equal(client.status, 200);
            assert.match(client.headers.get("content-type"), /javascript/);
            assert.match(
              client.headers.get("cache-control"),
              mode === "production" ? /no-store/ : /no-cache/,
            );
          }
          assert.notEqual(titles[0], titles[1]);
          const poster = await fetch(`${origin}/media/hero-small.webp`);
          assert.equal(poster.status, 200);
          assert.equal(poster.headers.get("content-type"), "image/webp");

          for (const [path, language, heading] of [
            ["/en/missing", "en", "Page not found"],
            ["/sk/neexistuje", "sk", "Stránka sa nenašla"],
            ["/missing", "sk", "Stránka sa nenašla"],
          ]) {
            const response = await fetch(origin + path);
            assert.equal(response.status, 404);
            assert.equal(response.headers.get("content-language"), language);
            assert.ok((await response.text()).includes(`<h1>${heading}</h1>`));
          }
          const head = await fetch(`${origin}/en/missing`, { method: "HEAD" });
          assert.equal(head.status, 404);
          assert.equal(await head.text(), "");

          const health = await fetch(`${origin}/api/health`);
          assert.equal(health.status, 200);
          assert.deepEqual(await health.json(), { status: "ok" });
          const apiMissing = await fetch(`${origin}/api/missing`);
          assert.equal(apiMissing.status, 404);
          assert.deepEqual(await apiMissing.json(), { error: "Not found" });
        },
      );

      const browser = await chromium.launch({
        channel: "chromium",
        args: ["--enable-gpu", "--enable-unsafe-swiftshader"],
      });
      t.after(() => browser.close());
      await verifyProjectRoutes(t, browser, origin, mode === "production");

      await t.test(
        "both locale routes work with browser JavaScript disabled",
        async () => {
          const context = await browser.newContext({
            javaScriptEnabled: false,
          });
          try {
            const page = await context.newPage();
            const initial = await page.goto(`${origin}/`);
            assert.equal(initial.status(), 200);
            assert.equal(page.url(), `${origin}/sk/`);
            assert.equal(
              await page.locator(".hero__slogan").textContent(),
              localePages[0].heading,
            );
            await page.locator('summary[aria-label="Jazyk"]').click();
            await page.getByRole("link", { name: /English/ }).click();
            assert.equal(page.url(), `${origin}/en/`);
            assert.equal(
              await page.locator(".hero__slogan").textContent(),
              localePages[1].heading,
            );
            assert.match(
              await page.locator("main").innerText(),
              localePages[1].body,
            );
            assert.equal(
              await page
                .locator(".hero__layout")
                .evaluate(
                  (element) => globalThis.getComputedStyle(element).display,
                ),
              "grid",
            );
            assert.equal(
              await page
                .getByRole("button", { name: "Send message" })
                .isDisabled(),
              true,
            );
            assert.equal(
              await page
                .getByRole("button", { name: "Subscribe" })
                .isDisabled(),
              true,
            );
            await page.setViewportSize({ width: 390, height: 844 });
            await page.locator(".mobile-fallback summary").click();
            await page.locator('.mobile-fallback a[lang="sk"]').click();
            assert.equal(page.url(), `${origin}/sk/`);
          } finally {
            await context.close();
          }
        },
      );

      await t.test(
        "both locales hydrate existing DOM and handle browser events",
        async () => {
          const page = await browser.newPage({ reducedMotion: "reduce" });
          const errors = [];
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("console", (message) => {
            if (message.type() === "error" || message.type() === "warning")
              errors.push(message.text());
          });
          await page.addInitScript(() => {
            const { MutationObserver, document } = globalThis;
            const observer = new MutationObserver(() => {
              const heading = document.querySelector("#root h1");
              if (heading) {
                globalThis.ssrHeading = heading;
                observer.disconnect();
              }
            });
            observer.observe(document, { childList: true, subtree: true });
          });
          try {
            for (const {
              path,
              heading,
              appearance,
              light,
              dark,
            } of localePages) {
              await page.goto(origin + path);
              await page.locator(`summary[aria-label="${appearance}"]`).click();
              await page
                .getByRole("radio", { name: light, exact: true })
                .check();
              assert.equal(
                await page.locator("html").getAttribute("data-theme"),
                "light",
              );
              await page
                .getByRole("radio", { name: dark, exact: true })
                .check();
              assert.equal(
                await page.locator("html").getAttribute("data-theme"),
                "dark",
              );
              assert.equal(
                await page.locator(".hero__slogan").textContent(),
                heading,
              );
              assert.equal(
                await page
                  .locator("h1")
                  .evaluate((node) => node === globalThis.ssrHeading),
                true,
              );
            }
            await page.reload();
            assert.equal(
              await page.locator("html").getAttribute("data-theme"),
              "dark",
            );
            assert.deepEqual(errors, []);
          } finally {
            await page.close();
          }
        },
      );

      await t.test(
        "responsive navigation, appearance and reduced motion",
        async () => {
          const page = await browser.newPage({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
            colorScheme: "light",
            reducedMotion: "reduce",
          });
          try {
            await page.goto(`${origin}/en/`);
            const mobileButton = page.getByRole("button", {
              name: "Menu",
              exact: true,
            });
            await mobileButton.waitFor();
            assert.equal(
              await page.locator(".header-controls").isVisible(),
              false,
            );
            assert.equal(
              await page
                .locator("html")
                .evaluate(
                  (element) =>
                    globalThis.getComputedStyle(element).scrollBehavior,
                ),
              "auto",
            );
            assert.equal(
              await page
                .locator(".thought-card")
                .first()
                .evaluate(
                  (element) =>
                    globalThis.getComputedStyle(element).transitionProperty,
                ),
              "none",
            );
            for (const width of [320, 390, 768, 1024, 1440]) {
              await page.setViewportSize({ width, height: 844 });
              assert.equal(
                await page
                  .locator("html")
                  .evaluate(
                    (element) => element.scrollWidth <= element.clientWidth,
                  ),
                true,
                `${width}px overflows`,
              );
            }
            await page.setViewportSize({ width: 390, height: 844 });
            await mobileButton.focus();
            await page.keyboard.press("Enter");
            const dialog = page.getByRole("dialog");
            await dialog.waitFor();
            assert.equal(
              await page
                .getByRole("button", { name: "Close menu" })
                .evaluate(
                  (element) => globalThis.document.activeElement === element,
                ),
              true,
            );
            await page.keyboard.press("Escape");
            await dialog.waitFor({ state: "hidden" });
            assert.equal(
              await mobileButton.evaluate(
                (element) => globalThis.document.activeElement === element,
              ),
              true,
            );

            await mobileButton.click();
            await dialog
              .locator("summary")
              .filter({ hasText: "Appearance" })
              .click();
            await dialog
              .getByRole("radio", { name: "Dark", exact: true })
              .check();
            assert.equal(
              await page.locator("html").getAttribute("data-theme"),
              "dark",
            );
            await dialog.getByText("Language", { exact: true }).click();
            await dialog.getByRole("link", { name: /Slovenčina/ }).click();
            await page.waitForURL(`${origin}/sk/`);
            assert.equal(
              await page.locator("html").getAttribute("data-theme"),
              "dark",
            );

            await page
              .getByRole("button", { name: "Menu", exact: true })
              .click();
            await dialog
              .locator("summary")
              .filter({ hasText: "Vzhľad" })
              .click();
            await dialog
              .getByRole("radio", { name: "Systémový", exact: true })
              .check();
            assert.equal(
              await page.locator("html").getAttribute("data-theme"),
              null,
            );
            await page.emulateMedia({ colorScheme: "dark" });
            assert.equal(
              await page.locator(".brand__white").first().isVisible(),
              true,
            );
            await dialog
              .getByRole("link", { name: "Projekty", exact: true })
              .click();
            await page.waitForURL(`${origin}/sk/#projects`);
            await dialog.waitFor({ state: "hidden" });
            await page.locator("#projects-title:focus").waitFor();
          } finally {
            await page.close();
          }
        },
      );
      if (mode === "production") await verifyHero(t, browser, origin);
    },
  );
}

test("production deployment modes enforce the crawl and access boundaries", async (t) => {
  await verifyProjectDeployment(t, startServer);
});
