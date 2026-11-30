import { localePaths } from "@lanzo/shared";
import type { Locale, ProjectDetail } from "@lanzo/shared";
import type { Messages } from "../i18n/messages";

export function ProjectDetailPage({
  project,
  locale,
  nav,
  copy,
}: {
  project: ProjectDetail;
  locale: Locale;
  nav: Messages["nav"];
  copy: Messages["projectDetail"];
}) {
  return (
    <article className="shell band project-detail">
      <nav aria-label={copy.breadcrumb} className="project-detail__breadcrumb">
        <a href={localePaths[locale]}>{nav.home}</a>
        <span aria-hidden="true">/</span>
        <a href={`${localePaths[locale]}#projects`}>{nav.projects}</a>
      </nav>
      <header>
        {project.fixture && <p className="eyebrow">{copy.fixture}</p>}
        <h1>{project.title}</h1>
        <p>{project.description}</p>
      </header>
      <img src={project.image.src} alt={project.image.alt} />
      <p>{project.body}</p>
    </article>
  );
}
