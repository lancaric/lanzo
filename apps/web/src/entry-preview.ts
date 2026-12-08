import { publishedProjects } from "./content/projects.server";
import { createServerRenderer } from "./entry-server";

export const { renderPublicPage, renderSitemap } =
  createServerRenderer(publishedProjects);
