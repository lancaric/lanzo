import type {
  ProjectCard,
  ProjectLinks,
  PublicTestimonial,
} from "@lanzo/shared";
import type { Messages } from "../i18n/messages";
import { ActionLink, Icon, SectionTitle } from "../components/ui/visuals";

const areaIcons = ["code", "network", "stack"] as const;
const projectImages = ["software", "services", "hardware"];
const thoughtImages = ["servers", "network", "code"];

function EditorialImage({
  name,
  className,
  sizes,
}: {
  name: string;
  className?: string;
  sizes?: string;
}) {
  return (
    <img
      className={className}
      src={`/media/${name}.webp`}
      srcSet={
        sizes
          ? `/media/${name}-small.webp 480w, /media/${name}.webp ${name === "workspace" ? 960 : 1240}w`
          : undefined
      }
      sizes={sizes}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

export function About({ copy }: { copy: Messages["about"] }) {
  return (
    <section
      id="about"
      className="band graphite about"
      aria-labelledby="about-title"
    >
      <div className="shell about__layout">
        <div className="about__copy">
          <SectionTitle
            id="about-title"
            eyebrow={copy.eyebrow}
            title={copy.title}
          />
          <p>{copy.body}</p>
          <ActionLink href="#journey" outline>
            {copy.link}
          </ActionLink>
        </div>
        <EditorialImage
          name="workspace"
          sizes="(max-width: 895px) 100vw, 46vw"
          className="about__image"
        />
        <ul className="about__areas">
          {copy.areas.map((area, index) => (
            <li key={area}>
              <span>
                <Icon name={areaIcons[index]} />
              </span>
              {area}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Projects({
  copy,
  links,
  projects,
}: {
  copy: Messages["projects"];
  links: ProjectLinks;
  projects?: ProjectCard[];
}) {
  return (
    <section
      id="projects"
      className="band projects"
      aria-labelledby="projects-title"
    >
      <div className="shell">
        <div className="section-row">
          <SectionTitle
            id="projects-title"
            eyebrow={copy.eyebrow}
            title={copy.title}
          />
          {(!projects || !projects.length) && (
            <p className="section-status">{copy.status}</p>
          )}
        </div>
        <ul className="card-grid">
          {projects
            ? projects.map((project) => (
                <li className="image-card project-card" key={project.href}>
                  {project.image && (
                    <div className="image-card__media">
                      <img
                        src={project.image.src}
                        alt={project.image.alt}
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                  )}
                  <div className="image-card__body">
                    <h3>
                      <a href={project.href}>{project.title}</a>
                    </h3>
                    <p>{project.description}</p>
                    {!!project.tags?.length && (
                      <ul className="tags">
                        {project.tags.map((tag, i) => (
                          <li key={i}>{tag}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              ))
            : copy.cards.map((card, index) => {
                const detail = links[card.category];
                return (
                  <li className="image-card project-card" key={card.title}>
                    <div className="image-card__media">
                      <EditorialImage name={projectImages[index]} />
                    </div>
                    <div className="image-card__body">
                      <h3>{card.title}</h3>
                      <p>{card.description}</p>
                      <ul className="tags">
                        {card.tags.map((tag) => (
                          <li key={tag}>{tag}</li>
                        ))}
                      </ul>
                      {detail && <a href={detail.href}>{detail.title}</a>}
                    </div>
                  </li>
                );
              })}
        </ul>
      </div>
    </section>
  );
}

export function Testimonials({
  copy,
  quotes,
}: {
  copy: Messages["testimonials"];
  quotes?: PublicTestimonial[];
}) {
  return (
    <section
      id="testimonials"
      className="band graphite testimonials"
      aria-labelledby="testimonials-title"
    >
      <div className="shell">
        <SectionTitle
          id="testimonials-title"
          eyebrow={copy.eyebrow}
          title={copy.title}
        />
        <p className="testimonials__intro">{copy.body}</p>
        {quotes?.length ? (
          <div className="card-grid">
            {quotes.map(({ id, quote, author, context, portrait }) => (
              <figure className="quote-card" key={id}>
                <span aria-hidden="true">“</span>
                <blockquote>{quote}</blockquote>
                <figcaption>
                  {portrait && (
                    <img
                      src={portrait}
                      alt=""
                      width="40"
                      height="40"
                      loading="lazy"
                    />
                  )}
                  <div>
                    <strong>{author}</strong>
                    {context && <p>{context}</p>}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <div className="quote-card">
            <span aria-hidden="true">“</span>
            <p>{copy.empty}</p>
          </div>
        )}
      </div>
    </section>
  );
}

export function Journey({ copy }: { copy: Messages["journey"] }) {
  return (
    <section
      id="journey"
      className="band journey"
      aria-labelledby="journey-title"
    >
      <div className="shell journey__layout">
        <SectionTitle
          id="journey-title"
          eyebrow={copy.eyebrow}
          title={copy.title}
        />
        <EditorialImage
          name="journey"
          sizes="(max-width: 895px) 100vw, 58vw"
          className="journey__image"
        />
        <div className="journey__timeline">
          <ol>
            {copy.stages.map(([name, description]) => (
              <li key={name}>
                <strong>{name}</strong>
                <span>{description}</span>
              </li>
            ))}
          </ol>
          <p className="section-status">{copy.pending}</p>
        </div>
      </div>
    </section>
  );
}

export function Interests({ copy }: { copy: Messages["interests"] }) {
  return (
    <section
      id="interests"
      className="band graphite interests"
      aria-labelledby="interests-title"
    >
      <div className="shell interests__layout">
        <div className="interests__copy">
          <SectionTitle
            id="interests-title"
            eyebrow={copy.eyebrow}
            title={copy.title}
          />
          <p>{copy.body}</p>
        </div>
        <div className="interest-tiles">
          <figure>
            <div className="interest-tiles__frame">
              <EditorialImage name="goalkeeping" />
            </div>
            <figcaption>
              <Icon name="ball" />
              <span>
                <strong>{copy.football}</strong>
                {copy.goalkeeper}
              </span>
            </figcaption>
          </figure>
          <figure>
            <div className="interest-tiles__frame">
              <EditorialImage name="fitness" />
            </div>
            <figcaption>
              <Icon name="fitness" />
              <span>
                <strong>{copy.fitness}</strong>
                {copy.training}
              </span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}

export function Thoughts({ copy }: { copy: Messages["thoughts"] }) {
  return (
    <section
      id="thoughts"
      className="band thoughts"
      aria-labelledby="thoughts-title"
    >
      <div className="shell">
        <div className="section-row">
          <SectionTitle
            id="thoughts-title"
            eyebrow={copy.eyebrow}
            title={copy.title}
          />
          <p className="section-status">{copy.status}</p>
        </div>
        <ul className="card-grid">
          {copy.topics.map(([category, title], index) => (
            <li className="image-card thought-card" key={category}>
              <div className="image-card__media">
                <EditorialImage name={thoughtImages[index]} />
              </div>
              <div className="image-card__body">
                <p className="thought-card__category">{category}</p>
                <h3>{title}</h3>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Contact({ copy }: { copy: Messages["contact"] }) {
  return (
    <section
      id="contact"
      className="band graphite contact"
      aria-labelledby="contact-title"
    >
      <div className="shell contact__layout">
        <div>
          <SectionTitle
            id="contact-title"
            eyebrow={copy.eyebrow}
            title={copy.title}
          />
          <p className="contact__intro">{copy.body}</p>
          <p id="contact-status" className="contact__status">
            <Icon name="mail" />
            {copy.pending}
          </p>
        </div>
        <fieldset
          className="contact__fields"
          disabled
          aria-describedby="contact-status"
        >
          <legend className="sr-only">{copy.eyebrow}</legend>
          <label>
            <span className="sr-only">{copy.name}</span>
            <input autoComplete="name" placeholder={copy.name} />
          </label>
          <label>
            <span className="sr-only">{copy.email}</span>
            <input type="email" autoComplete="email" placeholder={copy.email} />
          </label>
          <label className="contact__message">
            <span className="sr-only">{copy.message}</span>
            <textarea rows={3} placeholder={copy.message} />
          </label>
          <button className="pill" type="button">
            {copy.send}
            <Icon name="diagonal" />
          </button>
        </fieldset>
      </div>
    </section>
  );
}
