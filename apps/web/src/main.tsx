import { hydrateRoot } from "react-dom/client";
import type { PublicPage } from "@lanzo/shared";
import { PublicApp } from "./public-app";

const root = document.getElementById("root");
const data = document.getElementById("lanzo-page")?.textContent;
if (root && data) {
  const page: PublicPage = JSON.parse(data);
  hydrateRoot(root, <PublicApp {...page} />);
}
