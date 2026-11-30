import type { Messages } from "../../i18n/messages";
import { ActionLink, Brand, Icon } from "../../components/ui/visuals";
import { HeroArtwork } from "./hero-artwork";

export function Hero({ copy }: { copy: Messages["hero"] }) {
  return (
    <section id="home" className="hero" aria-labelledby="home-title">
      <div className="shell hero__layout">
        <div className="hero__copy">
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 id="home-title" tabIndex={-1}>
            <span className="sr-only">LANZO.</span>
            <Brand decorative />
          </h1>
          <p className="hero__slogan">{copy.slogan}</p>
          <p className="hero__intro">{copy.intro}</p>
          <div className="hero__actions">
            <ActionLink href="#projects">{copy.work}</ActionLink>
            <a className="hero__secondary" href="#about">
              <span>
                <Icon name="arrow" />
              </span>
              {copy.about}
            </a>
          </div>
        </div>
        <HeroArtwork alt={copy.image} nodes={copy.nodes} motion={copy.motion} />
        <div className="hero__meta">
          <span>
            <Icon name="pin" />
            {copy.location}
          </span>
          <a href="#about">
            {copy.scroll}
            <Icon name="down" />
          </a>
        </div>
      </div>
    </section>
  );
}
