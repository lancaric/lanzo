import template from "lanzo:worker-html";
import { renderPublicPage, renderSitemap } from "lanzo:worker-ssr";
import { manifest, preview } from "lanzo:worker-assets";
import { createWorker } from "./worker-runtime.ts";

export default createWorker(
  (mode) => ({
    render: (pathname, override) =>
      renderPublicPage(pathname, template, mode, undefined, override),
    sitemap: () => renderSitemap(mode),
  }),
  undefined,
  { manifest, preview },
);
