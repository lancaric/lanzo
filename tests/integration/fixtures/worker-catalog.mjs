import template from "lanzo:worker-html";
import { renderPublicPage, renderSitemap } from "lanzo:worker-ssr";
import { createWorker } from "../../../apps/api/src/worker-runtime.ts";

// Test projection of already-published data. This entry is never packaged.
const catalog = {
  projects: [
    {
      id: "worker-published-test",
      category: "software",
      pages: [
        {
          locale: "en",
          path: "/en/projects/worker-published/",
          title: "Worker publication test",
        },
        {
          locale: "sk",
          path: "/sk/projekty/worker-zverejneny/",
          title: "Skúška publikovania Workera",
        },
      ].map(({ locale, path, title }) => ({
        locale,
        path,
        detail: { title, description: title, body: title, fixture: false },
      })),
    },
  ],
  testimonials: { sk: [], en: [] },
};

export default createWorker((mode) => ({
  render: (path) => renderPublicPage(path, template, mode, catalog),
  sitemap: () => renderSitemap(mode, catalog),
}));
