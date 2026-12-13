import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import process from "node:process";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { URL } from "node:url";
import { chromium } from "playwright";
import {
  interfaceFixture,
  nextProjectFixture,
  previousProjectFixture,
} from "../../apps/web/src/content/project-fixtures.ts";
import {
  createDatabase,
  translateDatabaseError,
} from "../../apps/api/dist/database/client.js";
import {
  sessionCookie,
  startSession,
  csrfToken,
} from "../../apps/api/dist/admin/sessions.js";
import { disposablePostgres } from "./disposable-postgres.mjs";
import { assertInterfaceFixtureHtml } from "./projects.mjs";

const { fetch } = globalThis;
const capture = process.env.LANZO_PHASE_6_CAPTURE === "1";
const transparent = "rgba(0, 0, 0, 0)";

function contrastRatio(foreground, background) {
  const luminance = (color) => {
    const [r, g, b] = color.map((channel) => {
      const linear = channel / 255;
      return linear <= 0.04045
        ? linear / 12.92
        : ((linear + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  };
  const tones = [luminance(foreground), luminance(background)];
  return (Math.max(...tones) + 0.05) / (Math.min(...tones) + 0.05);
}

const rgbChannels = (color) => color.match(/[\d.]+/g).map(Number);

async function assertNavigationLayout(page, width) {
  const navigation = page.locator(".project-neighbours");
  const grid = navigation.locator(".project-neighbours__all");
  const [nav, center] = await Promise.all([
    navigation.boundingBox(),
    grid.boundingBox(),
  ]);
  assert.ok(center.width >= 44 && center.height === center.width);
  assert.ok(Math.abs(center.x + center.width / 2 - nav.x - nav.width / 2) < 1);
  const previous = await navigation
    .locator(".project-neighbours__previous")
    .all();
  for (const link of previous) {
    const box = await link.boundingBox();
    assert.ok(box.height >= 44 && box.x + box.width <= center.x);
  }
  const next = await navigation.locator(".project-neighbours__next").all();
  for (const link of next) {
    const box = await link.boundingBox();
    assert.ok(box.height >= 44 && box.x >= center.x + center.width);
  }
  assert.ok(
    await navigation
      .locator("a span")
      .evaluateAll((titles) =>
        titles.every((node) => node.scrollWidth <= node.clientWidth + 1),
      ),
  );
  assert.ok(
    (await page.locator("html").evaluate((node) => node.scrollWidth)) <= width,
  );
}

async function settledProperty(locator, property) {
  return locator.evaluate(async (node, name) => {
    const style = globalThis.getComputedStyle(node);
    style.getPropertyValue(name);
    await Promise.all(
      node.getAnimations().map((animation) => animation.finished),
    );
    return style.getPropertyValue(name);
  }, property);
}

async function assertDesktopNavigation(page) {
  const navigation = page.getByRole("navigation", {
    name: "Project navigation",
  });
  const grid = navigation.getByRole("link", { name: "All projects" });
  await navigation.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  assert.deepEqual(
    await grid
      .locator("circle")
      .evaluateAll((dots) =>
        dots.map((dot) => [
          dot.cx.baseVal.value,
          dot.cy.baseVal.value,
          dot.r.baseVal.value,
        ]),
      ),
    [5.5, 12, 18.5]
      .flatMap((y) => [5.5, 12, 18.5].map((x) => [x, y, 2.15]))
      .map(([x, y, radius]) => [x, y, Math.fround(radius)]),
  );
  const control = await grid.evaluate((node) => {
    const style = globalThis.getComputedStyle(node);
    return [
      style.backgroundColor,
      style.borderTopWidth,
      style.borderRadius,
      style.boxShadow,
      style.transitionProperty,
      style.transitionDuration,
    ];
  });
  assert.deepEqual(control, [
    transparent,
    "0px",
    "50%",
    "none",
    "background-color",
    "0.2s",
  ]);
  const [ink, surface] = await grid.evaluate((node) => [
    globalThis.getComputedStyle(node).color,
    globalThis.getComputedStyle(node.closest(".project-detail"))
      .backgroundColor,
  ]);
  assert.ok(contrastRatio(rgbChannels(ink), rgbChannels(surface)) >= 4.5);
  const icon = grid.locator("svg");
  const iconPosition = await icon.boundingBox();
  await grid.hover();
  const hover = await settledProperty(grid, "background-color");
  assert.notEqual(hover, transparent);
  assert.ok(contrastRatio(rgbChannels(ink), rgbChannels(hover)) >= 3);
  assert.deepEqual(await icon.boundingBox(), iconPosition);
  await page.mouse.move(0, 0);
  assert.equal(await settledProperty(grid, "background-color"), transparent);

  const previous = navigation.locator(".project-neighbours__previous");
  const next = navigation.locator(".project-neighbours__next");
  for (const [link, shift] of [
    [previous, -5],
    [next, 5],
  ]) {
    const arrow = link.locator("svg");
    const text = link.locator("span");
    const before = await arrow.boundingBox();
    const block = await link.boundingBox();
    const label = await text.boundingBox();
    assert.equal(await settledProperty(arrow, "transition-duration"), "0.2s");
    await link.hover();
    assert.equal(await settledProperty(arrow, "translate"), shift + "px");
    assert.ok(Math.abs((await arrow.boundingBox()).x - before.x - shift) < 0.5);
    assert.deepEqual(await link.boundingBox(), block);
    assert.deepEqual(await text.boundingBox(), label);
    await page.mouse.move(0, 0);
    assert.equal(await settledProperty(arrow, "translate"), "0px");
  }

  await previous.focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await grid.evaluate((node) => node.matches(":focus-visible")),
    true,
  );
  assert.equal(await settledProperty(grid, "background-color"), hover);
  assert.equal(await settledProperty(grid, "outline-width"), "2px");
  await page.keyboard.press("Tab");
  assert.equal(
    await next.evaluate((node) => node.matches(":focus-visible")),
    true,
  );
  assert.equal(await settledProperty(next.locator("svg"), "translate"), "5px");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await settledProperty(previous.locator("svg"), "translate"),
    "-5px",
  );
  await page.locator("h1").click();
  return hover;
}

async function assertThread(page) {
  const result = await page
    .locator(".project-detail__thread")
    .evaluate((thread) => {
      const style = globalThis.getComputedStyle;
      const intro = thread.parentElement.querySelector(
        ".project-detail__intro",
      );
      return {
        animation: style(thread).animationName,
        pointerEvents: style(thread).pointerEvents,
        color: style(thread).color,
        surface: style(thread.closest(".project-detail")).backgroundColor,
        title: style(intro.querySelector("h1")).color,
        description: style(intro.querySelector("h1 + p")).color,
      };
    });
  assert.equal(result.animation, "none");
  assert.equal(result.pointerEvents, "none");
  const surface = rgbChannels(result.surface);
  const thread = rgbChannels(result.color);
  const strongestStroke = surface.map(
    (channel, i) => thread[i] * thread[3] + channel * (1 - thread[3]),
  );
  assert.ok(contrastRatio(rgbChannels(result.title), strongestStroke) >= 4.5);
  assert.ok(contrastRatio(rgbChannels(result.description), surface) >= 4.5);
  return result.color;
}

async function localHttps(t, directory) {
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=127.0.0.1",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-keyout",
      "test-key.pem",
      "-out",
      "test-cert.pem",
    ],
    { cwd: directory, stdio: "ignore" },
  );
  const [key, cert] = await Promise.all(
    ["test-key.pem", "test-cert.pem"].map((file) =>
      readFile(join(directory, file)),
    ),
  );
  let upstream;
  const server = createServer({ key, cert }, (req, res) => {
    if (!upstream) return res.writeHead(503).end();
    const request = httpRequest(
      upstream + req.url,
      { method: req.method, headers: req.headers },
      (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      },
    );
    request.on("error", () => res.destroy());
    req.pipe(request);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return {
    origin: "https://127.0.0.1:" + server.address().port,
    connect(url) {
      upstream = url;
    },
  };
}

async function launch(t, database, media, editorOrigin) {
  const child = spawn(process.execPath, ["dist/server.js", "--production"], {
    cwd: new URL("../../apps/api/", import.meta.url),
    env: {
      ...process.env,
      API_PORT: "0",
      LANZO_HOST: "127.0.0.1",
      LANZO_SITE_MODE: "public",
      LANZO_PUBLIC_DATABASE_URL: database,
      LANZO_LOCAL_DATABASE_URL: "",
      LANZO_STAGING_DATABASE_URL: "",
      LANZO_ADMIN_ORIGIN: editorOrigin,
      LANZO_MEDIA_DIR: media,
      LANZO_OIDC_ISSUER: undefined,
      LANZO_OIDC_CLIENT_ID: undefined,
      LANZO_OIDC_CLIENT_SECRET: undefined,
      LANZO_OIDC_REQUIRED_ACR: undefined,
      LANZO_OIDC_ID_TOKEN_ALG: undefined,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exit = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null) child.kill();
    await exit;
  });
  let errors = "";
  child.stderr.setEncoding("utf8").on("data", (data) => {
    errors += data;
  });
  const lines = createInterface({ input: child.stdout });
  for await (const line of lines) {
    const match =
      /^LANZO production listening at (http:\/\/127\.0\.0\.1:\d+)$/.exec(line);
    if (match) return match[1];
  }
  assert.fail("Disposable app did not start. " + errors);
}

test(
  "Phase 6 public SSR and editorial CMS on disposable PostgreSQL",
  { timeout: 180_000 },
  async (t) => {
    const urls = await disposablePostgres(t);
    const owner = createDatabase(urls.owner);
    const database = createDatabase(urls.app);
    t.after(() => Promise.all([owner.$disconnect(), database.$disconnect()]));
    const tempRoot = tmpdir();
    const media = await mkdtemp(join(tempRoot, "lanzo-phase6-"));
    t.after(async () => {
      assert.match(relative(tempRoot, media), /^lanzo-phase6-[^/\\]+$/);
      await rm(media, { recursive: true, force: true });
    });
    const tls = await localHttps(t, media);
    const editorOrigin = tls.origin;
    await owner.adminUser.create({
      data: {
        identityIssuer: editorOrigin,
        identitySubject: "phase-six-owner",
      },
    });
    const session = await startSession(
      database,
      editorOrigin,
      "phase-six-owner",
      undefined,
    );
    const auth = { cookie: sessionCookie + "=" + session.raw };
    const write = {
      ...auth,
      origin: editorOrigin,
      "x-csrf-token": csrfToken(session.raw),
    };
    const origin = await launch(t, urls.app, media, editorOrigin);
    tls.connect(origin);
    const get = (path, headers = {}, options = {}) =>
      fetch(origin + path, { headers, ...options });
    const api = (path, body, method = "POST") =>
      fetch(origin + "/api/admin" + path, {
        method,
        headers: { ...write, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const json = async (response, status = 200) => {
      const result = await response;
      const body = await result.json();
      assert.equal(result.status, status, JSON.stringify(body));
      return body;
    };
    async function upload(relativePath) {
      const body = await readFile(relativePath);
      return json(
        fetch(origin + "/api/admin/media", {
          method: "POST",
          headers: { ...write, "content-type": "image/webp" },
          body,
        }),
        201,
      );
    }
    const makeTerm = (kind, key, labels) =>
      json(api("/taxonomy/" + kind, { key, labels }), 201);

    const category = await makeTerm("category", "web-fixture", {
      sk: interfaceFixture.sk.category,
      en: interfaceFixture.en.category,
    });
    const tag = await makeTerm("tag", "interface", {
      sk: interfaceFixture.sk.tags[0],
      en: interfaceFixture.en.tags[0],
    });
    const image = await upload(
      "apps/web/public" + interfaceFixture.en.image.src,
    );
    const gallery = await upload(
      "apps/web/public" + interfaceFixture.en.gallery[0].src,
    );
    const privateImage = await upload("apps/web/public/media/hardware.webp");
    const project = await json(api("/projects", {}), 201);
    const settings = await json(
      api(
        "/projects/" + project.id + "/settings",
        {
          version: project.version,
          categoryId: category.id,
          tagIds: [tag.id],
          sourceOrder: [{ id: project.id, version: project.version }],
          targetOrder: [],
        },
        "PUT",
      ),
    );
    const projectRoot = "/projects/" + project.id;
    let parentVersion = settings.version;
    const { liveDemoUrl: exampleDemo, githubUrl: exampleGitHub } =
      interfaceFixture.en;
    const newGitHub = "https://repository.example/lanzo-interface/v2";
    const outcomeImage = "/project-media/" + gallery.id;
    const projectCopy = (fixture, cover, extra) => ({
      slug: fixture.slug,
      title: fixture.title,
      summary: fixture.description,
      body: fixture.body,
      seoTitle: null,
      seoDescription: null,
      showLiveDemo: Boolean(fixture.liveDemoUrl),
      liveDemoUrl: fixture.liveDemoUrl ?? null,
      showGitHub: Boolean(fixture.githubUrl),
      githubUrl: fixture.githubUrl ?? null,
      placements: [
        {
          mediaAssetId: cover.id,
          role: "cover",
          sortOrder: 0,
          altText: fixture.image.alt,
          caption: null,
        },
        ...(extra
          ? [
              {
                mediaAssetId: extra.id,
                role: "gallery",
                sortOrder: 1,
                altText: fixture.gallery[0].alt,
                caption: null,
              },
            ]
          : []),
      ],
    });
    const save = (lang, copy, version = 0, draftId = null) =>
      json(
        api(projectRoot + "/" + lang + "/draft", { version, draftId, copy }),
      );
    const publish = (lang, revisionId, version, action = "publish") =>
      json(
        api(projectRoot + "/" + lang + "/publication", {
          action,
          revisionId,
          version,
          parentVersion,
          taxonomy: {
            category: { id: category.id, version: category.version },
            tags: { [tag.id]: tag.version },
          },
        }),
      );
    const skCopy = projectCopy(interfaceFixture.sk, image, gallery);
    const sk = await save("sk", skCopy);
    const enProject = projectCopy(interfaceFixture.en, image, gallery);
    const enCopy = {
      ...enProject,
      seoTitle: "Interface example",
      seoDescription: "An isolated LANZO project publication fixture.",
      placements: [
        ...enProject.placements,
        {
          mediaAssetId: gallery.id,
          role: "social",
          sortOrder: 0,
          altText: "Social workspace illustration",
          caption: null,
        },
      ],
    };
    const en = await save("en", enCopy);

    async function assertPublishedFixture(locale, revisionId) {
      const record = await json(get("/api/admin" + projectRoot, auth));
      const translation = record.translations.find(
        (entry) => entry.locale === locale,
      );
      assert.equal(translation.publishedRevisionId, revisionId);
      const revision = translation.revisions.find(
        (entry) => entry.id === revisionId,
      );
      assert.ok(revision.sealedAt);
      const fixture = interfaceFixture[locale];
      assert.equal(revision.body, fixture.body);
      assert.equal(revision.showLiveDemo, true);
      assert.equal(revision.liveDemoUrl, fixture.liveDemoUrl);
      assert.equal(revision.showGitHub, true);
      assert.equal(revision.githubUrl, fixture.githubUrl);
      assert.equal(
        revision.placements.find((placement) => placement.role === "gallery")
          .mediaAssetId,
        gallery.id,
      );
      assert.equal(
        record.category.translations.find((entry) => entry.locale === locale)
          .label,
        fixture.category,
      );
      assert.equal(
        record.tags[0].tag.translations.find((entry) => entry.locale === locale)
          .label,
        fixture.tags[0],
      );
    }

    await t.test(
      "project link settings reject unsafe or incomplete URLs",
      async () => {
        for (const change of [
          { showLiveDemo: true, liveDemoUrl: null },
          { showGitHub: true, githubUrl: null },
          { liveDemoUrl: "http://demo.example/" },
          { githubUrl: "https://owner:secret@repository.example/" },
          { githubUrl: "https:///" },
        ]) {
          const rejected = await json(
            api(projectRoot + "/en/draft", {
              version: en.version,
              draftId: en.draftId,
              copy: { ...enCopy, ...change },
            }),
            400,
          );
          assert.equal(rejected.error.code, "invalid_request");
        }
        await assert.rejects(
          database.$executeRaw`UPDATE project_revision SET live_demo_url = 'http://demo.example/'
          WHERE id = ${en.draftId}::uuid`,
          (error) => translateDatabaseError(error).status === 422,
        );
      },
    );

    await t.test(
      "anonymous visitors cannot see drafts, preview pages or private assets",
      async () => {
        assert.equal((await get("/api/admin/projects")).status, 401);
        assert.equal((await get("/admin/preview/" + en.draftId)).status, 401);
        assert.equal(
          (await get("/api/admin/media/" + image.id + "/content")).status,
          401,
        );
        assert.equal((await get("/project-media/" + image.id)).status, 404);
        assert.equal(
          (await get("/en/projects/interface-example/")).status,
          404,
        );
        const home = await (await get("/en/")).text();
        assert.doesNotMatch(home, /Web interface example|Software &amp; web/);
        assert.doesNotMatch(
          await (await get("/sitemap.xml")).text(),
          /interface-example/,
        );
        const preview = await get("/admin/preview/" + en.draftId, auth);
        assert.equal(preview.status, 200);
        assert.equal(preview.headers.get("x-robots-tag"), "noindex");
        assert.match(preview.headers.get("cache-control"), /no-store/);
        const html = await preview.text();
        assert.match(html, /Private revision preview/);
        assert.ok(html.includes('href="' + exampleDemo + '"'));
        assert.ok(html.includes('href="' + exampleGitHub + '"'));
        assert.doesNotMatch(html, /rel="canonical"|application\/ld\+json/);
        assert.equal(
          (await get("/api/admin/media/" + image.id + "/content", auth)).status,
          200,
        );
        const malformed = await fetch(origin + "/api/admin/media", {
          method: "POST",
          headers: { ...write, "content-type": "image/webp" },
          body: "fake",
        });
        assert.equal(malformed.status, 415);
      },
    );

    await t.test(
      "published locales drive listing, rendered markup, metadata, sitemap and media independently",
      async () => {
        await publish("sk", sk.draftId, sk.version);
        const skHome = await (await get("/sk/")).text();
        assert.match(skHome, /\/sk\/projekty\/ukazka-rozhrania\//);
        assert.equal(
          (await get("/en/projects/interface-example/")).status,
          404,
        );
        assert.equal((await get("/project-media/" + image.id)).status, 200);
        assert.equal(
          (await get("/project-media/" + privateImage.id)).status,
          404,
        );
        const skOnly = await (
          await get("/sk/projekty/ukazka-rozhrania/")
        ).text();
        assert.doesNotMatch(skOnly, /hrefLang="en"/);
        assert.match(skOnly, /Otvoriť živú ukážku/);
        assert.match(skOnly, /Zobraziť na GitHube/);
        await publish("en", en.draftId, en.version);
        await assert.rejects(
          database.$executeRaw`UPDATE project_revision SET show_github = false
            WHERE id = ${en.draftId}::uuid`,
          (error) => translateDatabaseError(error).status === 403,
        );
        const inCategory = [{ id: project.id, version: parentVersion }];
        async function addNeighbour(fixture) {
          const cover = await upload("apps/web/public" + fixture.en.image.src);
          const neighbour = await json(api("/projects", {}), 201);
          const root = "/projects/" + neighbour.id;
          const settings = await json(
            api(
              root + "/settings",
              {
                version: neighbour.version,
                categoryId: category.id,
                tagIds: [],
                sourceOrder: [{ id: neighbour.id, version: neighbour.version }],
                targetOrder: inCategory,
              },
              "PUT",
            ),
          );
          inCategory.push({ id: neighbour.id, version: settings.version });
          for (const [locale, content] of Object.entries(fixture)) {
            const draft = await json(
              api(root + "/" + locale + "/draft", {
                version: 0,
                draftId: null,
                copy: projectCopy(
                  {
                    ...content,
                    body:
                      content.body +
                      "\n[lanzo-details]\noutcome: " +
                      content.description,
                  },
                  cover,
                ),
              }),
            );
            await json(
              api(root + "/" + locale + "/publication", {
                action: "publish",
                revisionId: draft.draftId,
                version: draft.version,
                parentVersion: settings.version,
                taxonomy: {
                  category: { id: category.id, version: category.version },
                  tags: {},
                },
              }),
            );
          }
          return neighbour.id;
        }
        const last = await addNeighbour({
          ...nextProjectFixture,
          sk: {
            ...nextProjectFixture.sk,
            title:
              nextProjectFixture.sk.title +
              " s mimoriadnedlhýmlokalizovanýmnázvom pre úzke displeje",
          },
        });
        const first = await addNeighbour(previousProjectFixture);
        const reordered = await api(
          "/order/project",
          {
            categoryId: category.id,
            expected: inCategory,
            ids: [first, project.id, last],
          },
          "PUT",
        );
        assert.equal(reordered.status, 204, await reordered.text());
        parentVersion = (
          await (await get("/api/admin" + projectRoot, auth)).json()
        ).version;
        const response = await get("/en/projects/interface-example/");
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("content-language"), "en");
        const html = await response.text();
        await assertPublishedFixture("en", en.draftId);
        await assertPublishedFixture("sk", sk.draftId);
        assertInterfaceFixtureHtml(html, "en", { outcomeImage });
        const skResponse = await get("/sk/projekty/ukazka-rozhrania/");
        assert.equal(skResponse.status, 200);
        assertInterfaceFixtureHtml(await skResponse.text(), "sk", {
          outcomeImage,
        });
        assert.match(html, /<h1>Web interface example<\/h1>/);
        assert.match(html, /<title>Interface example \| LANZO\.<\/title>/);
        assert.match(html, /An isolated LANZO project publication fixture/);
        assert.match(
          html,
          /https:\/\/lanzo\.sk\/en\/projects\/interface-example\//,
        );
        assert.match(html, /hrefLang="sk"/);
        assert.match(html, /application\/ld\+json/);
        assert.ok(
          html.includes(
            'property="og:image" content="https://lanzo.sk/project-media/' +
              gallery.id +
              '"',
          ),
        );
        assert.match(html, /Accessible gallery/);
        assert.match(html, /Final outcome/);
        assert.match(
          html,
          /Previous project<\/small>Network monitoring example/,
        );
        assert.match(html, /Next project<\/small>Home server example/);
        assert.match(html, /href="\/en\/#projects" aria-label="All projects"/);
        assert.match(
          html,
          /href="https:\/\/demo\.example\/lanzo-interface\/" target="_blank" rel="noopener noreferrer"/,
        );
        assert.match(
          html,
          /href="https:\/\/repository\.example\/lanzo-interface\/" target="_blank" rel="noopener noreferrer"/,
        );
        const enHome = await (await get("/en/")).text();
        assert.match(
          enHome,
          /href="\/en\/projects\/interface-example\/">Web interface example/,
        );
        const map = await (await get("/sitemap.xml")).text();
        assert.match(map, /\/sk\/projekty\/ukazka-rozhrania\//);
        assert.match(map, /\/en\/projects\/interface-example\//);
        assert.doesNotMatch(map, /preview|draft/);
        assert.match(
          await (await get("/robots.txt")).text(),
          /Sitemap: https:\/\/lanzo\.sk\/sitemap.xml/,
        );
      },
    );

    await t.test(
      "testimonials publish approved wording and remove it on withdrawal",
      async () => {
        const item = await json(api("/testimonials", {}), 201);
        const root = "/testimonials/" + item.id;
        const draft = await json(
          api(root + "/en/draft", {
            version: 0,
            draftId: null,
            copy: {
              quoteText: "Disposable approval workflow quotation",
              authorName: "Test fixture",
              authorContext: null,
              portraitMediaId: privateImage.id,
              approvalReference: "private-review-reference",
            },
          }),
        );
        await json(
          api(root + "/en/publication", {
            action: "publish",
            revisionId: draft.draftId,
            version: draft.version,
            parentVersion: item.version,
          }),
        );
        const html = await (await get("/en/")).text();
        assert.match(html, /Disposable approval workflow quotation/);
        assert.doesNotMatch(html, /private-review-reference/);
        assert.equal(
          (await get("/project-media/" + privateImage.id)).status,
          200,
        );
        const updated = await (await get("/api/admin" + root, auth)).json();
        assert.equal(
          (
            await api(root + "/revoke", {
              version: updated.version,
              translations: { en: updated.translations[0].version },
              revisionId: null,
            })
          ).status,
          204,
        );
        assert.equal(
          (await get("/project-media/" + privateImage.id)).status,
          404,
        );
        assert.doesNotMatch(
          await (await get("/en/")).text(),
          /Disposable approval workflow quotation/,
        );
      },
    );

    await t.test(
      "browser layout, themes, keyboard, touch, fallback and owner editor",
      async () => {
        const browser = await chromium.launch({
          channel: "chromium",
          args: ["--enable-gpu", "--enable-unsafe-swiftshader"],
        });
        const path = "/en/projects/interface-example/";
        const errors = [];
        async function screenshot(page, name) {
          if (!capture) return;
          for (const selector of [
            ".project-features",
            ".project-outcome img",
            ".project-outcome__demo",
            ".project-outcome__github",
            ".project-neighbours__previous",
            ".project-neighbours__all",
            ".project-neighbours__next",
            ".site-footer",
          ]) {
            assert.ok(
              await page.locator(selector).isVisible(),
              "Capture is missing " + selector,
            );
          }
          assert.equal(await page.locator(".project-features li").count(), 3);
          await mkdir("docs/phase-6", { recursive: true });
          await page
            .locator(".project-gallery img, .project-outcome img")
            .evaluateAll(async (images) => {
              await Promise.all(images.map((image) => image.decode()));
              await new Promise((resolve) =>
                globalThis.requestAnimationFrame(() =>
                  globalThis.requestAnimationFrame(resolve),
                ),
              );
            });
          await page.screenshot({
            path: "docs/phase-6/" + name + ".png",
            fullPage: true,
          });
        }
        try {
          const desktop = await browser.newPage({
            viewport: { width: 1440, height: 1000 },
            colorScheme: "light",
            reducedMotion: "no-preference",
          });
          desktop.on("pageerror", (error) => errors.push(error.message));
          await desktop.goto(origin + path);
          await desktop.locator(".project-gallery img").waitFor();
          assert.deepEqual(
            await desktop
              .locator(".project-gallery img")
              .evaluate((node) => [node.complete, node.naturalWidth > 0]),
            [true, true],
          );
          await desktop
            .locator(".project-gallery__controls button")
            .first()
            .waitFor();
          const lightThread = await assertThread(desktop);
          await assertNavigationLayout(desktop, 1440);
          const lightHover = await assertDesktopNavigation(desktop);
          const counter = await desktop
            .locator(".project-gallery__controls span")
            .boundingBox();
          const previousImage = await desktop
            .getByRole("button", { name: "Previous image" })
            .boundingBox();
          const nextImage = await desktop
            .getByRole("button", { name: "Next image" })
            .boundingBox();
          assert.ok(previousImage.x - counter.x - counter.width >= 12);
          assert.ok(nextImage.x - previousImage.x - previousImage.width >= 8);
          await screenshot(desktop, "project-desktop-light");
          await desktop.getByRole("button", { name: "Next image" }).focus();
          await desktop.keyboard.press("ArrowRight");
          await desktop
            .locator(".project-gallery")
            .getByAltText("Secondary workspace illustration")
            .waitFor();
          await desktop.keyboard.press("ArrowLeft");
          await desktop
            .getByAltText("Illustrative workspace monitor")
            .waitFor();
          await desktop.locator('summary[aria-label="Appearance"]').click();
          await desktop
            .getByRole("radio", { name: "Dark", exact: true })
            .check();
          await desktop.reload();
          assert.equal(
            await desktop.locator("html").getAttribute("data-theme"),
            "dark",
          );
          assert.notEqual(await assertThread(desktop), lightThread);
          assert.notEqual(await assertDesktopNavigation(desktop), lightHover);
          await desktop
            .locator(".project-gallery__controls button")
            .first()
            .waitFor();
          await screenshot(desktop, "project-desktop-dark");
          await desktop.emulateMedia({ reducedMotion: "reduce" });
          for (const direction of ["previous", "next"]) {
            const link = desktop.locator(".project-neighbours__" + direction);
            await link.hover();
            assert.equal(
              await settledProperty(link.locator("svg"), "translate"),
              "none",
            );
            assert.equal(
              await settledProperty(link.locator("svg"), "transition-duration"),
              "0s",
            );
          }
          const reducedGrid = desktop.getByRole("link", {
            name: "All projects",
          });
          await reducedGrid.hover();
          assert.notEqual(
            await settledProperty(reducedGrid, "background-color"),
            transparent,
          );
          assert.equal(
            await settledProperty(reducedGrid, "transition-duration"),
            "0s",
          );
          await desktop.setViewportSize({ width: 768, height: 1024 });
          await assertNavigationLayout(desktop, 768);
          const phone = await browser.newPage({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
            deviceScaleFactor: 1,
            colorScheme: "light",
          });
          await phone.goto(origin + path);
          await phone.getByRole("button", { name: "Next image" }).waitFor();
          await assertNavigationLayout(phone, 390);
          const mobileThread = await assertThread(phone);
          assert.equal(
            await settledProperty(
              phone.locator(".project-outcome__actions"),
              "flex-direction",
            ),
            "column",
          );
          await screenshot(phone, "project-mobile-light");
          const phoneThread = phone.locator(".project-detail__thread");
          assert.equal(
            await phoneThread
              .locator(".project-detail__thread-accent")
              .evaluate((node) => globalThis.getComputedStyle(node).display),
            "none",
          );
          await phone.emulateMedia({
            colorScheme: "dark",
            reducedMotion: "reduce",
          });
          assert.notEqual(await assertThread(phone), mobileThread);
          await assertNavigationLayout(phone, 390);
          await screenshot(phone, "project-mobile-dark");
          await phone.getByRole("button", { name: "Next image" }).tap();
          await phone
            .locator(".project-gallery")
            .getByAltText("Secondary workspace illustration")
            .waitFor();
          await phone.route("**/project-media/**", (route) =>
            route.fulfill({ status: 404, body: "" }),
          );
          await phone.reload();
          await phone
            .locator(".project-gallery")
            .getByText(/Image unavailable/)
            .waitFor();

          const nojs = await browser.newPage({ javaScriptEnabled: false });
          assert.equal((await nojs.goto(origin + path)).status(), 200);
          await nojs
            .getByRole("heading", {
              name: "Web interface example",
              exact: true,
            })
            .waitFor();
          assert.equal(
            await nojs.getByRole("button", { name: "Next image" }).count(),
            0,
          );
          await nojs
            .getByRole("link", {
              name: /Previous project Network monitoring example/,
            })
            .click();
          await nojs.waitForURL("**/en/projects/network-monitoring-example/");
          assert.equal(
            await nojs.getByRole("link", { name: /Previous project/ }).count(),
            0,
          );
          assert.equal(
            await nojs
              .getByRole("link", { name: /View live demo|View on GitHub/ })
              .count(),
            0,
          );
          assert.equal(
            await nojs.getByRole("heading", { name: "Final outcome" }).count(),
            1,
          );
          assert.equal(
            await nojs.locator(".project-outcome__actions").count(),
            0,
          );
          await nojs
            .getByRole("link", { name: /Next project Web interface example/ })
            .click();
          await nojs
            .getByRole("link", { name: /Next project Home server example/ })
            .click();
          await nojs.waitForURL("**/en/projects/home-server-example/");
          assert.equal(
            await nojs.getByRole("link", { name: /Next project/ }).count(),
            0,
          );
          await nojs.getByRole("link", { name: "All projects" }).click();
          await nojs.waitForURL("**/en/#projects");

          await phone.goto(origin + "/sk/projekty/ukazka-rozhrania/");
          assert.equal(
            await phone
              .getByRole("link", { name: /Otvoriť živú ukážku/ })
              .getAttribute("href"),
            exampleDemo,
          );
          assert.equal(
            await phone
              .getByRole("link", { name: /Zobraziť na GitHube/ })
              .getAttribute("href"),
            exampleGitHub,
          );
          await phone.setViewportSize({ width: 320, height: 740 });
          await assertNavigationLayout(phone, 320);
          assert.equal(
            await phone
              .getByRole("link", { name: /Predchádzajúci projekt/ })
              .getAttribute("href"),
            "/sk/projekty/ukazka-monitorovania-siete/",
          );
          await phone
            .getByRole("link", {
              name: /Ďalší projekt Ukážka domáceho servera/,
            })
            .tap();
          await phone.waitForURL("**/sk/projekty/ukazka-domaceho-servera/");
          assert.equal(
            await phone.getByRole("link", { name: /Ďalší projekt/ }).count(),
            0,
          );
          const phoneGrid = phone.getByRole("link", {
            name: "Všetky projekty",
          });
          await phoneGrid.scrollIntoViewIfNeeded();
          const touchBox = await phoneGrid.boundingBox();
          const touchPoint = { x: touchBox.x + 8, y: touchBox.y + 24 };
          assert.equal(
            await settledProperty(phoneGrid, "background-color"),
            transparent,
          );
          const touch = await phone.context().newCDPSession(phone);
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [touchPoint],
          });
          await phone
            .locator(".project-neighbours__all[data-pressed]")
            .waitFor();
          assert.notEqual(
            await settledProperty(phoneGrid, "background-color"),
            transparent,
          );
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchCancel",
            touchPoints: [],
          });
          await phone
            .locator(".project-neighbours__all[data-pressed]")
            .waitFor({ state: "detached" });
          assert.equal(
            await settledProperty(phoneGrid, "background-color"),
            transparent,
          );
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [touchPoint],
          });
          await phone
            .locator(".project-neighbours__all[data-pressed]")
            .waitFor();
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
          });
          await phone.waitForURL("**/sk/#projects");
          const editor = await browser.newPage({
            viewport: { width: 1024, height: 840 },
            ignoreHTTPSErrors: true,
          });
          await editor.context().addCookies([
            {
              name: sessionCookie,
              value: session.raw,
              url: editorOrigin + "/",
              httpOnly: true,
              secure: true,
            },
          ]);
          editor.on("pageerror", (error) => errors.push(error.message));
          await editor.goto(editorOrigin + "/admin/");
          await editor.getByRole("heading", { name: "Overview" }).waitFor();
          await editor
            .getByRole("button", { name: "Projects", exact: true })
            .click();
          await editor
            .getByRole("button", { name: "Web interface example" })
            .click();
          await editor.locator(".editor-locale select").selectOption("en");
          const draftPath = "/api/admin/projects/" + project.id + "/en/draft";
          const started = editor.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === draftPath &&
              response.request().method() === "POST",
          );
          await editor.getByRole("button", { name: "Start draft" }).click();
          const startResponse = await started;
          if (!startResponse.ok())
            assert.fail(
              "Draft creation failed: " + (await startResponse.text()),
            );
          const demoToggle = editor.getByRole("checkbox", {
            name: "Show live demo",
          });
          const githubToggle = editor.getByRole("checkbox", {
            name: "Show GitHub",
          });
          const demoUrl = editor.getByLabel("Live demo URL");
          const githubUrl = editor.getByLabel("GitHub URL");
          await demoToggle.waitFor();
          assert.equal(await demoToggle.isChecked(), true);
          assert.equal(await githubToggle.isChecked(), true);
          assert.equal(await demoUrl.inputValue(), exampleDemo);
          assert.equal(await githubUrl.inputValue(), exampleGitHub);
          await demoToggle.uncheck();
          await githubUrl.fill(newGitHub);
          await editor
            .getByLabel("Title", { exact: true })
            .fill("Private draft update");
          await editor.getByLabel("Localized slug").fill("new-interface");
          const saved = editor.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === draftPath &&
              response.request().method() === "POST",
          );
          await editor.getByRole("button", { name: "Save draft" }).click();
          const saveResponse = await saved;
          if (!saveResponse.ok())
            assert.fail("Draft save failed: " + (await saveResponse.text()));
          const savedDraft = await saveResponse.json();
          const preview = await (
            await get("/admin/preview/" + savedDraft.draftId, auth)
          ).text();
          assert.match(preview, /Private draft update/);
          assert.ok(preview.includes('href="' + newGitHub + '"'));
          assert.doesNotMatch(preview, /demo\.example|View live demo/);
          await editor.getByText("Saved", { exact: true }).waitFor();
          await editor
            .getByRole("link", { name: "Private preview" })
            .first()
            .waitFor();
          const live = await (await get(path)).text();
          assert.doesNotMatch(
            live,
            /Private draft update|\/lanzo-interface\/v2/,
          );
          assert.ok(live.includes('href="' + exampleDemo + '"'));
          await editor.reload();
          await editor
            .getByRole("button", { name: "Projects", exact: true })
            .click();
          await editor
            .getByRole("button", { name: "Web interface example" })
            .click();
          await editor.locator(".editor-locale select").selectOption("en");
          await demoToggle.waitFor();
          assert.equal(await demoToggle.isChecked(), false);
          assert.equal(await githubToggle.isChecked(), true);
          assert.equal(await demoUrl.inputValue(), exampleDemo);
          assert.equal(await githubUrl.inputValue(), newGitHub);
          assert.deepEqual(errors, []);
        } finally {
          await browser.close();
        }
      },
    );

    await t.test(
      "historical slug redirect, rollback and unpublishing preserve language isolation",
      async () => {
        const record = await (
          await get("/api/admin" + projectRoot, auth)
        ).json();
        const current = record.translations.find(
          (item) => item.locale === "en",
        );
        const working = current.revisions.find(
          (revision) => !revision.sealedAt,
        );
        assert.ok(working);
        assert.equal(working.liveDemoUrl, exampleDemo);
        const next = await publish("en", working.id, current.version);
        const revised = await (await get("/en/projects/new-interface/")).text();
        assertInterfaceFixtureHtml(revised, "en", {
          outcomeImage,
          demo: null,
          github: newGitHub,
        });
        assert.ok(revised.includes('href="' + newGitHub + '"'));
        assert.doesNotMatch(revised, /demo\.example|View live demo/);
        const alias = await get(
          "/en/projects/interface-example?ref=old",
          {},
          { redirect: "manual" },
        );
        assert.equal(alias.status, 307);
        assert.equal(
          alias.headers.get("location"),
          "/en/projects/new-interface/?ref=old",
        );
        assert.equal(alias.headers.get("cache-control"), "no-store");
        assert.match(
          await (await get("/sitemap.xml")).text(),
          /\/new-interface\//,
        );
        const rolled = await publish(
          "en",
          en.draftId,
          next.version,
          "rollback",
        );
        const restored = await (
          await get("/en/projects/interface-example/")
        ).text();
        assertInterfaceFixtureHtml(restored, "en", { outcomeImage });
        await assertPublishedFixture("en", en.draftId);
        assert.ok(restored.includes('href="' + exampleDemo + '"'));
        assert.ok(restored.includes('href="' + exampleGitHub + '"'));
        assert.doesNotMatch(restored, /\/lanzo-interface\/v2/);
        const changes = await database.adminAuditLog.findMany({
          where: {
            targetEntity: "project_revision",
            targetId: { in: [working.id, en.draftId] },
          },
          select: { action: true, targetId: true, locale: true },
        });
        for (const [action, targetId] of [
          ["draft_save", working.id],
          ["publish", working.id],
          ["rollback", en.draftId],
        ]) {
          assert.ok(
            changes.some(
              (change) =>
                change.action === action &&
                change.targetId === targetId &&
                change.locale === "en",
            ),
          );
        }
        assert.equal(
          (
            await get("/en/projects/new-interface/", {}, { redirect: "manual" })
          ).headers.get("location"),
          "/en/projects/interface-example/",
        );

        const slovak = record.translations.find((item) => item.locale === "sk");
        const slovakDraft = await save(
          "sk",
          { ...skCopy, showGitHub: false },
          slovak.version,
        );
        const slovakPublished = await publish(
          "sk",
          slovakDraft.draftId,
          slovakDraft.version,
        );
        const slovakPath = "/sk/projekty/ukazka-rozhrania/";
        assertInterfaceFixtureHtml(await (await get(slovakPath)).text(), "sk", {
          outcomeImage,
          github: null,
        });
        await publish("sk", sk.draftId, slovakPublished.version, "rollback");
        await assertPublishedFixture("sk", sk.draftId);

        await json(
          api(projectRoot + "/en/unpublish", { version: rolled.version }),
        );
        assert.equal(
          (await get("/en/projects/interface-example/")).status,
          404,
        );
        assert.equal((await get("/en/projects/new-interface/")).status, 404);
        const slovakLive = await get(slovakPath);
        assert.equal(slovakLive.status, 200);
        assertInterfaceFixtureHtml(await slovakLive.text(), "sk", {
          outcomeImage,
        });
        assert.doesNotMatch(
          await (await get("/sitemap.xml")).text(),
          /interface-example|new-interface/,
        );
      },
    );
  },
);
