import { useEffect, useRef, useState } from "react";
import { localePaths } from "@lanzo/shared";
import type { Locale, ProjectDetail, ProjectImage } from "@lanzo/shared";
import { Icon } from "../components/ui/visuals";
import type { Messages } from "../i18n/messages";
import "./project-detail.css";

type Copy = Messages["projectDetail"];

// An optional, explicitly delimited plain-text extension to the revision body.
function projectSections(body: string) {
  const parts = body.replaceAll("\r\n", "\n").split("\n[lanzo-details]\n");
  if (parts.length !== 2) return { overview: body };
  const [overview, details] = parts;
  const fields = new Map<string, string>();
  const features: { title: string; description: string }[] = [];
  for (const line of details.split(/\r?\n/).filter((line) => line.trim())) {
    const match =
      /^(year|role|outcome|outcome-image|demo|repository|feature):\s*(.+)$/.exec(
        line,
      );
    if (!match) return { overview: body };
    const [, key, value] = match;
    // Keep older snapshots readable. Links are now sourced from revision fields.
    if (key === "demo" || key === "repository") continue;
    if (key === "feature") {
      const separator = value.indexOf(" | ");
      if (separator < 1 || !value.slice(separator + 3).trim())
        return { overview: body };
      features.push({
        title: value.slice(0, separator).trim(),
        description: value.slice(separator + 3).trim(),
      });
    } else if (!fields.has(key)) fields.set(key, value.trim());
    else return { overview: body };
  }
  const year = fields.get("year");
  return {
    overview: overview.trim(),
    year: year && /^\d{4}$/.test(year) ? year : undefined,
    role: fields.get("role"),
    outcome: fields.get("outcome"),
    outcomeImage: Number(fields.get("outcome-image")),
    features,
  };
}

function ProjectThread() {
  return (
    <svg
      className="project-detail__thread"
      viewBox="0 0 640 286"
      preserveAspectRatio="xMaxYMid meet"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <g className="project-detail__thread-main">
        {Array.from({ length: 22 }, (_, i) => (
          <path
            key={i}
            d={`M-12 ${58 + 6 * i} C111 ${-59 + 5 * i} 172 ${129 + 8 * i} 281 ${105 + 5 * i} S393 ${10 + 3 * i} 487 ${74 + 6 * i} S574 ${169 + 4 * i} 647 ${144 + 4 * i}`}
            strokeWidth={i % 7 === 0 ? 1.15 : 0.55}
          />
        ))}
      </g>
      <g className="project-detail__thread-accent">
        {Array.from({ length: 12 }, (_, i) => (
          <path
            key={i}
            d={`M15 ${225 + i * 4} C136 ${83 + i * 5} 172 ${196 + i * 6} 256 ${234 + i * 4} S387 ${240 + i * 2} 467 ${165 + i * 4} S552 ${147 + i * 4} 644 ${178 + i * 6}`}
            strokeWidth="0.65"
          />
        ))}
      </g>
    </svg>
  );
}

function GalleryImage({
  image,
  missing,
}: {
  image: ProjectImage;
  missing: string;
}) {
  const [failed, setFailed] = useState(false);
  const element = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const node = element.current;
    if (node?.complete && !node.naturalWidth) setFailed(true);
  }, []);
  return failed ? (
    <div className="project-gallery__missing" role="status">
      {missing} · {image.alt}
    </div>
  ) : (
    <img
      ref={element}
      src={image.src}
      alt={image.alt}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

function Gallery({ images, copy }: { images: ProjectImage[]; copy: Copy }) {
  const [position, setPosition] = useState(0);
  const [ready, setReady] = useState(false);
  const touch = useRef<number | null>(null);
  useEffect(() => setReady(true), []);
  const move = (by: number) =>
    setPosition((index) => (index + by + images.length) % images.length);
  const image = images[position];
  return (
    <figure
      className="project-gallery"
      aria-label={copy.gallery}
      onKeyDown={(event) => {
        if (
          images.length < 2 ||
          !["ArrowLeft", "ArrowRight"].includes(event.key)
        )
          return;
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }}
    >
      <div
        className="project-gallery__frame"
        onPointerDown={(event) => {
          if (event.pointerType === "touch") touch.current = event.clientX;
        }}
        onPointerUp={(event) => {
          if (touch.current === null) return;
          const delta = event.clientX - touch.current;
          touch.current = null;
          if (images.length > 1 && Math.abs(delta) > 48)
            move(delta < 0 ? 1 : -1);
        }}
        onPointerCancel={() => {
          touch.current = null;
        }}
      >
        <GalleryImage
          key={image.src}
          image={image}
          missing={copy.missingImage}
        />
        {images.length > 1 && (
          <div className="project-gallery__controls" hidden={!ready}>
            <span aria-live="polite">
              {String(position + 1).padStart(2, "0")} /{" "}
              {String(images.length).padStart(2, "0")}
            </span>
            <button
              type="button"
              aria-label={copy.previousImage}
              onClick={() => move(-1)}
            >
              <Icon name="arrow" />
            </button>
            <button
              type="button"
              aria-label={copy.nextImage}
              onClick={() => move(1)}
            >
              <Icon name="arrow" />
            </button>
          </div>
        )}
      </div>
      {image.caption && <figcaption>{image.caption}</figcaption>}
    </figure>
  );
}

function ProjectListingLink({ href, label }: { href: string; label: string }) {
  const [pressed, setPressed] = useState(false);
  const clearPress = () => setPressed(false);
  return (
    <a
      className="project-neighbours__all"
      href={href}
      aria-label={label}
      title={label}
      data-pressed={pressed ? "" : undefined}
      onPointerDown={(event) => {
        if (event.isPrimary && event.pointerType !== "mouse") setPressed(true);
      }}
      onPointerUp={clearPress}
      onPointerCancel={clearPress}
      onLostPointerCapture={clearPress}
    >
      <Icon name="grid" />
    </a>
  );
}

export function ProjectDetailPage({
  project,
  locale,
  nav,
  copy,
  preview,
}: {
  project: ProjectDetail;
  locale: Locale;
  nav: Messages["nav"];
  copy: Copy;
  preview?: true;
}) {
  const detail = projectSections(project.body);
  const listing = localePaths[locale] + "#projects";
  const { liveDemoUrl, githubUrl } = project;
  const hasActions = Boolean(liveDemoUrl || githubUrl);
  const images = [project.image, ...(project.gallery ?? [])].filter(
    (image): image is ProjectImage => Boolean(image),
  );
  const features = detail.features ?? [];
  const outcomeImage = detail.outcomeImage
    ? images[detail.outcomeImage - 1]
    : undefined;
  const metadata = [
    { label: copy.category, value: project.category, icon: "stack" },
    { label: copy.tags, value: project.tags?.join(", "), icon: "code" },
    { label: copy.role, value: detail.role, icon: "pin" },
  ] as const;
  return (
    <article className="project-detail">
      <div className="shell project-detail__body">
        <ProjectThread />
        <nav
          aria-label={copy.breadcrumb}
          className="project-detail__breadcrumb"
        >
          <a href={localePaths[locale]}>{nav.home}</a>
          <span aria-hidden="true">/</span>
          <a href={listing}>{nav.projects}</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{project.title}</span>
        </nav>
        <header
          className={
            /[.!?]$/.test(project.title)
              ? "project-detail__intro"
              : "project-detail__intro project-detail__intro--accent"
          }
        >
          {(preview || project.fixture) && (
            <p className="project-detail__status">
              {preview ? copy.preview : copy.fixture}
            </p>
          )}
          <p className="eyebrow">
            {copy.label}
            {project.category && " / " + project.category}
          </p>
          <h1>{project.title}</h1>
          <p>{project.description}</p>
          {(project.category || !!project.tags?.length || detail.year) && (
            <ul className="project-detail__badges tags">
              {project.category && (
                <li className="project-detail__category">
                  <Icon name="code" />
                  {project.category}
                </li>
              )}
              {project.tags?.map((tag, i) => (
                <li key={i}>{tag}</li>
              ))}
              {detail.year && <li>{detail.year}</li>}
            </ul>
          )}
        </header>
        {!!images.length && <Gallery images={images} copy={copy} />}
        <section className="project-overview" aria-labelledby="project-about">
          <div>
            <p className="eyebrow">{copy.overview}</p>
            <h2 id="project-about">{copy.about}</h2>
            <p className="project-detail__prose">{detail.overview}</p>
            {features.length > 0 && features.length < 3 && (
              <ul>
                {features.map((feature, i) => (
                  <li key={i}>
                    <strong>{feature.title}</strong> · {feature.description}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {metadata.some(({ value }) => value) && (
            <dl>
              {metadata.map(
                ({ label, value, icon }) =>
                  value && (
                    <div key={label}>
                      <dt>
                        <Icon name={icon} />
                        {label}
                      </dt>
                      <dd>{value}</dd>
                    </div>
                  ),
              )}
            </dl>
          )}
        </section>
      </div>
      {features.length >= 3 && (
        <section
          className="project-features graphite band"
          aria-labelledby="project-features"
        >
          <div className="shell">
            <h2 id="project-features">{copy.features}</h2>
            <ul>
              {features.map(({ title, description }, i) => (
                <li key={i}>
                  <Icon
                    name={
                      i % 3 === 0 ? "code" : i % 3 === 1 ? "stack" : "screen"
                    }
                  />
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      {(detail.outcome || hasActions) && (
        <section
          className={
            outcomeImage
              ? "shell project-outcome"
              : "shell project-outcome project-outcome--text"
          }
          aria-labelledby="project-outcome"
        >
          {outcomeImage && (
            <GalleryImage image={outcomeImage} missing={copy.missingImage} />
          )}
          <div>
            <h2 id="project-outcome">{copy.outcome}</h2>
            {detail.outcome && <p>{detail.outcome}</p>}
            {hasActions && (
              <div className="project-outcome__actions">
                {liveDemoUrl && (
                  <a
                    className="pill project-outcome__demo"
                    href={liveDemoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name="external" />
                    {copy.demo}
                    <span className="sr-only"> {copy.newTab}</span>
                  </a>
                )}
                {githubUrl && (
                  <a
                    className="pill pill--outline project-outcome__github"
                    href={githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name="code" />
                    {copy.github}
                    <span className="sr-only"> {copy.newTab}</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </section>
      )}
      <nav className="shell project-neighbours" aria-label={copy.navigation}>
        {project.previous && (
          <a
            className="project-neighbours__previous"
            href={project.previous.href}
          >
            <Icon name="arrow" />
            <span>
              <small>{copy.previous}</small>
              {project.previous.title}
            </span>
          </a>
        )}
        <ProjectListingLink href={listing} label={copy.all} />
        {project.next && (
          <a className="project-neighbours__next" href={project.next.href}>
            <span>
              <small>{copy.next}</small>
              {project.next.title}
            </span>
            <Icon name="arrow" />
          </a>
        )}
      </nav>
    </article>
  );
}
