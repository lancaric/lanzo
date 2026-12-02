import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { get } from "node:http";
import {
  interfaceFixture,
  nextProjectFixture,
  previousProjectFixture,
} from "../../apps/web/src/content/project-fixtures.ts";

const { fetch } = globalThis;
const canonicalOrigin = "https://lanzo.sk";
const skProject = "/sk/projekty/ukazka-rozhrania/";
const enProject = "/en/projects/interface-example/";
const skOnly = "/sk/projekty/ukazka-hostingu/";
const draft = "/en/projects/hosting-example-draft/";
const paths = { sk: skProject, en: enProject };

const neighbours = { sk: "/sk/projekty/", en: "/en/projects/" };
const neighbourPaths = Object.entries(neighbours).flatMap(([locale, prefix]) =>
  [previousProjectFixture, nextProjectFixture].map(
    (fixture) => prefix + fixture[locale].slug + "/",
  ),
);
const featureTitles = {
  en: ["Localized publishing", "Private drafts", "Accessible gallery"],
  sk: [
    "Publikovanie pre každý jazyk",
    "Súkromné koncepty",
    "Prístupná galéria",
  ],
};

export function assertInterfaceFixtureHtml(
  html,
  locale,
  {
    outcomeImage = interfaceFixture[locale].gallery[0].src,
    demo = interfaceFixture[locale].liveDemoUrl,
    github = interfaceFixture[locale].githubUrl,
  } = {},
) {
  const fixture = interfaceFixture[locale];
  const article = /<article class="project-detail">[\s\S]*?<\/article>/.exec(
    html,
  )?.[0];
  assert.ok(article, "Project article missing in " + locale);
  for (const component of [
    "project-detail__breadcrumb",
    "project-detail__thread",
    "project-gallery",
    "project-gallery__controls",
    "project-overview",
  ]) {
    assert.ok(
      article.includes('class="' + component + '"'),
      component + " missing in " + locale,
    );
  }
  assert.ok(article.includes("<dd>" + fixture.category + "</dd>"));
  assert.ok(article.includes("<dd>" + fixture.tags[0] + "</dd>"));
  const features =
    /<section class="project-features[^"]*"[^>]*>[\s\S]*?<\/section>/.exec(
      article,
    )?.[0];
  assert.ok(features, "Feature section missing in " + locale);
  assert.deepEqual(
    [...features.matchAll(/<h3>([^<]+)<\/h3>/g)].map(([, title]) => title),
    featureTitles[locale],
  );
  const outcome =
    /<section class="shell project-outcome[^"]*"[^>]*>[\s\S]*?<\/section>/.exec(
      article,
    )?.[0];
  assert.ok(outcome, "Outcome missing in " + locale);
  assert.ok(outcome.includes('src="' + outcomeImage + '"'));
  assert.ok(outcome.includes('alt="' + fixture.gallery[0].alt + '"'));
  assert.ok(
    outcome.includes(
      "<p>" + fixture.body.split("\noutcome: ")[1].split("\n")[0] + "</p>",
    ),
  );
  for (const [kind, url, label] of [
    ["demo", demo, locale === "sk" ? "Otvoriť živú ukážku" : "View live demo"],
    [
      "github",
      github,
      locale === "sk" ? "Zobraziť na GitHube" : "View on GitHub",
    ],
  ]) {
    if (url) {
      assert.ok(
        outcome.includes(
          "project-outcome__" +
            kind +
            '" href="' +
            url +
            '" target="_blank" rel="noopener noreferrer"',
        ),
      );
      assert.ok(outcome.includes(label));
    } else {
      assert.ok(!outcome.includes("project-outcome__" + kind));
    }
  }
  for (const [direction, adjacent] of [
    ["previous", previousProjectFixture],
    ["next", nextProjectFixture],
  ]) {
    assert.ok(
      article.includes(
        'class="project-neighbours__' +
          direction +
          '" href="' +
          neighbours[locale] +
          adjacent[locale].slug +
          '/"',
      ),
    );
  }
  const grid = /<a class="project-neighbours__all"[\s\S]*?<\/a>/.exec(
    article,
  )?.[0];
  assert.ok(grid?.includes('href="/' + locale + '/#projects"'));
  assert.equal([...grid.matchAll(/<circle /g)].length, 9);
  assert.match(html, /<footer\b/);
}

// Use node:http to send an explicit Host header on the wire.
function requestWithHost(url, host) {
  return new Promise((resolve, reject) => {
    const request = get(url, { headers: { Host: host } }, async (response) => {
      try {
        response.setEncoding("utf8");
        let body = "";
        for await (const chunk of response) body += chunk;
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body,
        });
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function sitemapUrls(xml) {
  assert.match(
    xml,
    /^<\?xml version="1.0" encoding="UTF-8"\?>\s+<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/,
  );
  assert.match(xml, /<\/urlset>$/);
  return [...xml.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)]
    .map(([, url]) => url)
    .sort();
}

async function assertIndexFiles(origin, mode, headers = {}) {
  const robots = await fetch(origin + "/robots.txt");
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get("content-type"), /^text\/plain/);
  const rules = await robots.text();
  const sitemap = await fetch(origin + "/sitemap.xml", { headers });
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers.get("content-type"), /^application\/xml/);
  const expected = ["/sk/", "/en/"];
  if (mode === "public") {
    assert.ok(rules.includes(`Sitemap: ${canonicalOrigin}/sitemap.xml\n`));
    assert.doesNotMatch(rules, /Disallow: \/\n/);
    assert.equal(sitemap.headers.get("x-robots-tag"), null);
  } else {
    assert.equal(rules, "User-agent: *\nDisallow: /\n");
    assert.equal(sitemap.headers.get("x-robots-tag"), "noindex");
    expected.push(skProject, enProject, skOnly, ...neighbourPaths);
  }
  assert.deepEqual(
    sitemapUrls(await sitemap.text()),
    expected.map((path) => canonicalOrigin + path).sort(),
  );
}

export async function verifyProjectRoutes(t, browser, origin, production) {
  await t.test(
    "local project routing and sitemap use only published translations",
    async () => {
      await assertIndexFiles(origin, "local");
      const redirect = await fetch(
        origin + enProject.slice(0, -1) + "?source=test",
        { redirect: "manual" },
      );
      assert.equal(redirect.status, 308);
      assert.equal(
        redirect.headers.get("location"),
        enProject + "?source=test",
      );

      for (const [path, locale, heading] of [
        [draft, "en", "Page not found"],
        [draft.slice(0, -1), "en", "Page not found"],
        ["/en/preview/fixture-interface/", "en", "Page not found"],
        ["/sk/projekty/neznamy/", "sk", "Stránka sa nenašla"],
        ["/sk/projekty/interface-example/", "sk", "Stránka sa nenašla"],
        ["/en/projekty/ukazka-rozhrania/", "en", "Page not found"],
      ]) {
        const response = await fetch(origin + path, { redirect: "manual" });
        assert.equal(response.status, 404, path);
        assert.equal(response.headers.get("content-language"), locale);
        assert.equal(response.headers.get("x-robots-tag"), "noindex");
        const html = await response.text();
        assert.ok(html.includes(`<h1>${heading}</h1>`));
        assert.doesNotMatch(
          html,
          /rel="canonical"|application\/ld\+json|Web interface example/,
        );
      }
      for (const [path, status] of [
        [enProject, 200],
        [draft, 404],
      ]) {
        const head = await fetch(origin + path, { method: "HEAD" });
        assert.equal(head.status, status);
        assert.equal(await head.text(), "");
      }
      const externalHost = await requestWithHost(
        origin + enProject,
        "staging.lanzo.sk",
      );
      assert.equal(externalHost.status, 404);
    },
  );

  await t.test(
    "localized project HTML, metadata and reciprocal links work without JavaScript",
    async () => {
      const page = await browser.newPage({ javaScriptEnabled: false });
      try {
        const titles = {
          sk: "Ukážka webového rozhrania",
          en: "Web interface example",
        };
        for (const locale of ["sk", "en"]) {
          const result = await page.goto(
            origin + paths[locale] + "?source=browser",
          );
          assert.equal(result.status(), 200);
          assertInterfaceFixtureHtml(await result.text(), locale);
          assert.equal(await page.locator("html").getAttribute("lang"), locale);
          assert.equal(
            await page.getByRole("heading", { level: 1 }).textContent(),
            titles[locale],
          );
          assert.match(
            await page.locator("article").innerText(),
            /Test fixture|Testovacia ukážka/i,
          );
          const canonical = canonicalOrigin + paths[locale];
          assert.equal(await page.title(), titles[locale] + " | LANZO.");
          assert.equal(
            await page.locator('link[rel="canonical"]').getAttribute("href"),
            canonical,
          );
          assert.equal(await page.locator('link[rel="alternate"]').count(), 2);
          const meta = (name) =>
            page.locator(`meta[property="og:${name}"]`).getAttribute("content");
          assert.equal(await meta("url"), canonical);
          assert.equal(await meta("title"), await page.title());
          assert.equal(
            await meta("image"),
            canonicalOrigin + "/media/software.webp",
          );
          assert.equal(
            await meta("locale"),
            locale === "sk" ? "sk_SK" : "en_US",
          );
          assert.equal(
            await meta("locale:alternate"),
            locale === "sk" ? "en_US" : "sk_SK",
          );
          const description = await page
            .locator('meta[name="description"]')
            .getAttribute("content");
          assert.equal(await meta("description"), description);
          assert.equal(
            await meta("image:alt"),
            await page.locator(".project-gallery img").getAttribute("alt"),
          );
          assert.deepEqual(
            JSON.parse(
              await page
                .locator('script[type="application/ld+json"]')
                .textContent(),
            ),
            {
              "@context": "https://schema.org",
              "@type": "WebPage",
              name: titles[locale],
              description,
              url: canonical,
              inLanguage: locale,
              image: canonicalOrigin + "/media/software.webp",
              isPartOf: {
                "@type": "WebSite",
                name: "LANZO.",
                url: canonicalOrigin + "/",
              },
            },
          );
          for (const language of ["sk", "en"]) {
            assert.equal(
              await page
                .locator(`link[hreflang="${language}"]`)
                .getAttribute("href"),
              canonicalOrigin + paths[language],
            );
          }
          assert.ok(
            await page
              .locator(`.desktop-nav a[href="/${locale}/#projects"]`)
              .isVisible(),
          );
          assert.ok(
            await page
              .locator(`.footer-nav a[href="/${locale}/#projects"]`)
              .isVisible(),
          );
          await page
            .locator(
              '.header-controls summary[aria-label="Jazyk"], .header-controls summary[aria-label="Language"]',
            )
            .click();
          const other = locale === "sk" ? "en" : "sk";
          await page.locator(`.header-controls a[lang="${other}"]`).click();
          assert.equal(page.url(), origin + paths[other]);
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(origin + enProject);
        await page.locator(".mobile-fallback summary").click();
        await page.locator('.mobile-fallback a[lang="sk"]').click();
        assert.equal(page.url(), origin + skProject);
        await page.goto(origin + skOnly);
        assert.equal(await page.locator('link[rel="alternate"]').count(), 1);
        assert.equal(
          await page.locator('link[hreflang="sk"]').getAttribute("href"),
          canonicalOrigin + skOnly,
        );
        assert.equal(
          await page.locator('meta[property="og:locale:alternate"]').count(),
          0,
        );
        await page
          .locator(".project-detail__breadcrumb")
          .getByRole("link", { name: "Projekty" })
          .click();
        assert.equal(page.url(), origin + "/sk/#projects");
        await page.getByRole("link", { name: titles.sk }).click();
        assert.equal(page.url(), origin + skProject);
      } finally {
        await page.close();
      }
    },
  );

  if (production)
    await t.test(
      "project detail hydrates for mobile navigation and theme switching",
      async () => {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          colorScheme: "light",
        });
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        try {
          await page.goto(origin + enProject);
          await page.getByRole("button", { name: "Next image" }).click();
          await page
            .locator(".project-gallery")
            .getByAltText(interfaceFixture.en.gallery[0].alt)
            .waitFor();
          await page.getByRole("button", { name: "Menu" }).click();
          const dialog = page.getByRole("dialog");
          await dialog
            .locator("summary")
            .filter({ hasText: "Appearance" })
            .click();
          await dialog
            .getByRole("radio", { name: "Dark", exact: true })
            .check();
          await dialog.getByText("Language", { exact: true }).click();
          await dialog.getByRole("link", { name: /Slovenčina/ }).click();
          await page.waitForURL(origin + skProject);
          assert.equal(
            await page.locator("html").getAttribute("data-theme"),
            "dark",
          );
          assert.equal(
            await page.locator("h1").textContent(),
            "Ukážka webového rozhrania",
          );
          assert.deepEqual(errors, []);
        } finally {
          await page.close();
        }
      },
    );
}

export async function verifyProjectDeployment(t, startServer) {
  await t.test(
    "public mode serves indexable homepages and keeps fixtures and previews private",
    async (t) => {
      const origin = await startServer(t, true, { LANZO_SITE_MODE: "public" });
      await assertIndexFiles(origin, "public");
      for (const locale of ["sk", "en"]) {
        const path = `/${locale}/`;
        const response = await requestWithHost(
          origin + path,
          "untrusted.example",
        );
        assert.equal(response.status, 200);
        assert.equal(response.headers["x-robots-tag"], undefined);
        const html = response.body;
        assert.ok(
          html.includes(`rel="canonical" href="${canonicalOrigin}${path}"`),
        );
        assert.ok(
          html
            .toLowerCase()
            .includes(`hreflang="x-default" href="${canonicalOrigin}/sk/"`),
        );
        assert.doesNotMatch(
          html,
          /ukazka-rozhrania|interface-example|hosting-example-draft|demo\.example|repository\.example/,
        );
        const [, script] = html.match(/src="(\/assets\/[^"]+\.js)"/);
        const entry = await fetch(origin + script);
        assert.equal(entry.status, 200);
        assert.match(entry.headers.get("cache-control"), /immutable/);
        assert.doesNotMatch(
          await entry.text(),
          /ukazka-rozhrania|interface-example|hosting-example-draft|Web interface example|demo\.example|repository\.example/,
        );
      }
      for (const path of [
        skProject,
        enProject,
        enProject.slice(0, -1),
        skOnly,
        ...neighbourPaths,
        draft,
        "/preview/",
        "/en/projects/interface-example/?preview=true",
        "/admin/",
      ]) {
        const response = await fetch(origin + path, { redirect: "manual" });
        assert.equal(response.status, 404, path);
        assert.equal(response.headers.get("x-robots-tag"), "noindex");
        assert.doesNotMatch(
          await response.text(),
          /Test fixture|Testovacia ukážka|Web interface example/,
        );
      }
    },
  );

  await t.test(
    "staging requires credentials for pages, sitemap and assets and sends noindex",
    async (t) => {
      const password = "integration-only-staging-password";
      const origin = await startServer(t, true, {
        LANZO_SITE_MODE: "staging",
        LANZO_STAGING_PASSWORD: password,
      });
      const headers = {
        Authorization:
          "Basic " + Buffer.from("lanzo:" + password).toString("base64"),
      };
      for (const path of [
        "/en/",
        enProject,
        "/sitemap.xml",
        "/media/software.webp",
        "/api/health",
      ]) {
        const response = await fetch(origin + path);
        assert.equal(response.status, 401, path);
        assert.match(response.headers.get("www-authenticate"), /^Basic /);
        assert.equal(response.headers.get("x-robots-tag"), "noindex");
        assert.match(response.headers.get("cache-control"), /no-store/);
        assert.doesNotMatch(
          await response.text(),
          /LANZO Core|Web interface example|urlset/,
        );
      }
      const invalid = await fetch(origin + enProject, {
        headers: { Authorization: "Basic aW52YWxpZA==" },
      });
      assert.equal(invalid.status, 401);
      await assertIndexFiles(origin, "staging", headers);
      const allowed = await fetch(origin + enProject, { headers });
      assert.equal(allowed.status, 200);
      assert.equal(allowed.headers.get("x-robots-tag"), "noindex");
      assert.match(await allowed.text(), /<h1>Web interface example<\/h1>/);
      const media = await fetch(origin + "/media/software.webp", { headers });
      assert.equal(media.status, 200);
      assert.match(media.headers.get("cache-control"), /no-store/);
      for (const path of [draft, "/en/preview/fixture-interface/"]) {
        const unavailable = await fetch(origin + path, { headers });
        assert.equal(unavailable.status, 404);
        assert.equal(unavailable.headers.get("x-robots-tag"), "noindex");
      }
    },
  );
}
