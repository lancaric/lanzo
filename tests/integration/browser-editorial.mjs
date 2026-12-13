import assert from "node:assert/strict";
import { URL } from "node:url";

export async function checkBrowserEditorial(page, origin) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function mutate(locator, path, method = "POST") {
    const response = page.waitForResponse(
      (r) =>
        r.request().method() === method &&
        new URL(r.url()).pathname.endsWith(path),
    );
    await locator.click();
    assert.ok((await response).ok(), "Editor mutation failed at " + path);
    await page.locator(".editor-interactive[aria-busy=false]").waitFor();
  }
  await button("Taxonomy").click();
  const category = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: "New category" }) });
  await category.getByLabel("Stable key").fill("browser-category");
  await category.getByLabel(/SK$/).fill("Skúška");
  await category.getByLabel(/EN$/).fill("Browser category");
  await mutate(
    category.getByRole("button", { name: "Save", exact: true }),
    "/taxonomy/category",
  );
  await button("Media").click();
  await page
    .getByLabel("Image file")
    .setInputFiles("apps/web/public/media/workspace.webp");
  await mutate(button("Upload image"), "/api/admin/media");
  await page.locator(".editor-assets img").waitFor();
  await button("Overview").click();
  await mutate(button("Create project"), "/api/admin/projects");
  await page.getByText("Shared project settings", { exact: true }).click();
  await page
    .locator(".editor-settings")
    .getByRole("combobox", { name: /Category/ })
    .selectOption({ label: "browser-category" });
  await mutate(button("Apply settings"), "/settings", "PUT");
  for (const locale of ["sk", "en"]) {
    await page.locator(".editor-locale select").selectOption(locale);
    await mutate(button("Start draft"), "/" + locale + "/draft");
    await page.getByLabel("Title", { exact: true }).fill("Browser " + locale);
    await page.getByLabel("Localized slug").fill("browser-" + locale);
    await page.getByLabel("Summary", { exact: true }).fill("Local scenario");
    await page
      .getByRole("textbox", { name: /^Project overview/ })
      .fill("First version");
    await button("Add image").click();
    await page
      .getByRole("combobox", { name: /Media asset/ })
      .selectOption({ index: 1 });
    await page.getByLabel("Alt text", { exact: true }).fill("Workspace");
    await mutate(button("Save draft"), "/" + locale + "/draft");
    const path = await page
      .getByRole("link", { name: "Private preview" })
      .first()
      .getAttribute("href");
    const preview = await page.context().request.get(origin + path);
    assert.equal(preview.status(), 200);
    assert.match(await preview.text(), /First version/);
    await page
      .getByRole("textbox", { name: /^Project overview/ })
      .fill("Reviewed local copy");
    await mutate(button("Save draft"), "/" + locale + "/draft");
    await mutate(button("Publish"), "/" + locale + "/publication");
    const live =
      origin +
      "/" +
      locale +
      (locale === "en" ? "/projects/" : "/projekty/") +
      "browser-" +
      locale +
      "/";
    const visitor = await page
      .context()
      .browser()
      .newContext({ ignoreHTTPSErrors: true });
    try {
      const response = await visitor.request.get(live);
      assert.equal(response.status(), 200);
      assert.match(await response.text(), /Reviewed local copy/);
      assert.equal((await visitor.request.get(origin + path)).status(), 401);
      page.once("dialog", (dialog) => dialog.accept());
      await mutate(button("Unpublish"), "/" + locale + "/unpublish");
      assert.equal((await visitor.request.get(live)).status(), 404);
    } finally {
      await visitor.close();
    }
  }
  await button("Overview").click();
  await page.getByText("Active projects", { exact: true }).waitFor();
  assert.equal(await page.locator(".editor-stats dd").first().innerText(), "1");
  await page.setViewportSize({ width: 360, height: 760 });
  const language = page.locator(".editor-selects select").first();
  await language.selectOption("sk");
  await page.getByRole("heading", { name: "Prehľad", exact: true }).waitFor();
  assert.equal(await page.locator("html").getAttribute("lang"), "sk");
  assert.ok(
    await page.evaluate(
      () =>
        globalThis.document.documentElement.scrollWidth <=
        globalThis.innerWidth,
    ),
  );
  const projects = button("Projekty");
  await projects.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
}
