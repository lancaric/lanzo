import { hydrateRoot } from "react-dom/client";
import type { PublicPage, WebPageOverride } from "@lanzo/shared";
import { PublicApp } from "./public-app";

const root = document.getElementById("root");
const data = document.getElementById("lanzo-page")?.textContent;
if (root && data) {
  const page: PublicPage | WebPageOverride = JSON.parse(data);
  if (page.kind === "admin") {
    void import("./admin/app").then(({ mountEditor }) => {
      const host = document.getElementById("lanzo-editor");
      if (host) mountEditor(host, page.oidc);
    });
  } else hydrateRoot(root, <PublicApp {...page} />);
}
