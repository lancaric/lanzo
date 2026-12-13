import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
const sharp = createRequire(
  new URL("../../apps/api/package.json", import.meta.url),
)("sharp");
import { URL } from "node:url";

export async function verifyEditorialWorkflow({ fetch, origin, cookie, csrf }) {
  const root = "/api/admin";
  const get = (path, privateRead = false) =>
    fetch(origin + path, { headers: privateRead ? { Cookie: cookie } : {} });
  async function api(
    path,
    body,
    method,
    expected = 200,
    type = "application/json",
  ) {
    const response = await fetch(origin + root + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        Cookie: cookie,
        Origin: origin,
        "X-CSRF-Token": csrf,
        "Content-Type": type,
      },
      body:
        body === undefined
          ? undefined
          : type === "application/json"
            ? JSON.stringify(body)
            : body,
    });
    assert.equal(
      response.status,
      expected,
      path + " returned " + response.status,
    );
    return expected === 204 ? undefined : response.json();
  }
  const baseline = await api("/dashboard");
  assert.equal((await get(root + "/dashboard")).status, 401);
  const bytes = await readFile("apps/web/public/media/workspace.webp");
  const upload = () => api("/media", bytes, "POST", 201, "image/webp");
  await api("/media", bytes, "POST", 415, "image/png");
  await api("/media", bytes.subarray(0, 20), "POST", 422, "image/webp");
  await api(
    "/media",
    Buffer.alloc(8 * 1024 * 1024 + 1),
    "POST",
    413,
    "image/webp",
  );
  const image = await upload();
  assert.equal((await get("/project-media/" + image.id)).status, 404);
  const thumbnail = await get(
    root + "/media/" + image.id + "/content?variant=thumbnail",
    true,
  );
  assert.equal(thumbnail.status, 200);
  assert.ok(
    (await sharp(Buffer.from(await thumbnail.arrayBuffer())).metadata())
      .width <= 400,
  );
  const spare = await upload();
  await api("/media/" + spare.id, { version: spare.version }, "DELETE", 204);
  assert.equal(
    (await get(root + "/media/" + spare.id + "/content", true)).status,
    404,
  );
  const term = await api(
    "/taxonomy/category",
    { key: "local-category", labels: { sk: "SK label", en: "EN label" } },
    "POST",
    201,
  );
  const unused = await api(
    "/taxonomy/tag",
    { key: "unused", labels: { en: "Temporary" } },
    "POST",
    201,
  );
  await api(
    "/taxonomy/tag/" + unused.id,
    { version: unused.version + 1 },
    "DELETE",
    409,
  );
  await api(
    "/taxonomy/tag/" + unused.id,
    { version: unused.version },
    "DELETE",
    204,
  );
  const project = await api("/projects", {}, "POST", 201);
  const path = "/projects/" + project.id;
  const list = await api("/projects");
  const settings = await api(
    path + "/settings",
    {
      version: project.version,
      categoryId: term.id,
      tagIds: [],
      sourceOrder: list
        .filter((r) => !r.categoryId)
        .map(({ id, version }) => ({ id, version })),
      targetOrder: [],
    },
    "PUT",
  );
  await api(
    "/taxonomy/category/" + term.id,
    { version: term.version },
    "DELETE",
    409,
  );
  const taxonomy = {
    category: { id: term.id, version: term.version },
    tags: {},
  };
  for (const locale of ["sk", "en"]) {
    const base = path + "/" + locale;
    const slug = "disposable-" + locale;
    const live =
      "/" +
      locale +
      (locale === "en" ? "/projects/" : "/projekty/") +
      slug +
      "/";
    const copy = {
      slug,
      title: "Local " + locale,
      summary: "Example",
      body: "Draft body",
      seoTitle: null,
      seoDescription: null,
      placements: [
        {
          mediaAssetId: image.id,
          role: "cover",
          sortOrder: 0,
          altText: "Test image",
          caption: null,
        },
      ],
    };
    const draft = await api(base + "/draft", {
      version: 0,
      draftId: null,
      copy,
    });
    const preview = "/admin/preview/" + draft.draftId;
    assert.equal((await get(preview)).status, 401);
    assert.match(await (await get(preview, true)).text(), /Draft body/);
    assert.equal((await get(live)).status, 404);
    await api("/media/" + image.id, { version: image.version }, "DELETE", 409);
    const edited = await api(base + "/draft", {
      ...draft,
      version: draft.version,
      draftId: draft.draftId,
      copy: { ...copy, body: "Edited local body" },
    });
    await api(
      base + "/draft",
      { version: draft.version, draftId: draft.draftId, copy },
      "POST",
      409,
    );
    await api(base + "/publication", {
      version: edited.version,
      revisionId: edited.draftId,
      action: "publish",
      parentVersion: settings.version,
      taxonomy,
    });
    const page = await get(live);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Edited local body/);
    assert.equal((await get("/project-media/" + image.id)).status, 200);
  }
  const dashboard = await api("/dashboard");
  assert.equal(dashboard.published, baseline.published + 1);
  assert.equal(dashboard.projects, baseline.projects + 1);
  assert.ok(dashboard.activity.some((row) => row.action === "publish"));
  const record = await api(path);
  for (const tr of record.translations) {
    await api(path + "/" + tr.locale + "/unpublish", { version: tr.version });
    assert.equal(
      (
        await get(
          "/" +
            tr.locale +
            (tr.locale === "en" ? "/projects/" : "/projekty/") +
            "disposable-" +
            tr.locale +
            "/",
        )
      ).status,
      404,
    );
  }
  assert.equal((await get("/project-media/" + image.id)).status, 404);
  const latest = await api(path);
  await api(
    path + "/archive",
    {
      version: latest.version,
      translations: Object.fromEntries(
        latest.translations.map((r) => [r.locale, r.version]),
      ),
      archive: true,
    },
    "POST",
    200,
  );
  assert.equal((await api("/dashboard")).projects, baseline.projects);
  const testimonial = await api("/testimonials", {}, "POST", 201);
  const other = await api("/testimonials", {}, "POST", 201);
  const refs = await api("/testimonials");
  await api(
    "/order/testimonial",
    {
      expected: refs.map(({ id, version }) => ({ id, version })),
      ids: [other.id, testimonial.id],
    },
    "PUT",
    204,
  );
  const refpath = "/testimonials/" + testimonial.id;
  const ref = await api(refpath);
  for (const locale of ["sk", "en"]) {
    const draft = await api(refpath + "/" + locale + "/draft", {
      version: 0,
      draftId: null,
      copy: {
        quoteText: "Local quote " + locale,
        authorName: "Fixture",
        authorContext: null,
        portraitMediaId: null,
        approvalReference: "disposable evidence",
      },
    });
    await api(refpath + "/" + locale + "/publication", {
      action: "publish",
      revisionId: draft.draftId,
      version: draft.version,
      parentVersion: ref.version,
    });
    assert.match(
      await (await get("/" + locale + "/")).text(),
      new RegExp("Local quote " + locale),
    );
  }
  const ready = await api(refpath);
  await api(
    refpath + "/revoke",
    {
      version: ready.version,
      translations: Object.fromEntries(
        ready.translations.map((t) => [t.locale, t.version]),
      ),
      revisionId: null,
    },
    "POST",
    204,
  );
  assert.doesNotMatch(await (await get("/en/")).text(), /Local quote en/);
}
