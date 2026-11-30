import type { Messages } from "../../i18n/messages";
import { NavigationLinks } from "../navigation/header";
import { Brand, Icon } from "../ui/visuals";

export function SiteFooter({
  copy,
  nav,
  homePath,
}: {
  copy: Messages["footer"];
  nav: Messages["nav"];
  homePath: string;
}) {
  return (
    <footer className="site-footer">
      <div className="shell">
        <div className="footer-grid">
          <div className="footer-brand">
            <a href={`${homePath}#home`}>
              <Brand />
            </a>
            <p>{copy.description}</p>
          </div>
          <div className="footer-news">
            <h2>
              <Icon name="mail" />
              {copy.newsletter}
            </h2>
            <p>{copy.newsBody}</p>
            <fieldset disabled aria-describedby="newsletter-status">
              <legend className="sr-only">{copy.newsletter}</legend>
              <div className="footer-news__input">
                <label>
                  <span className="sr-only">{copy.email}</span>
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder={copy.email}
                  />
                </label>
                <button type="button" aria-label={copy.subscribe}>
                  <Icon name="arrow" />
                </button>
              </div>
              <label className="footer-news__opt-in">
                <input type="checkbox" />
                {copy.optIn}
              </label>
            </fieldset>
            <p className="section-status" id="newsletter-status">
              {copy.newsPending}
            </p>
          </div>
          <nav className="footer-nav" aria-label={nav.navigation}>
            <h2>{nav.navigation}</h2>
            <NavigationLinks copy={nav} homePath={homePath} />
          </nav>
          <div className="footer-legal">
            <h2>{copy.legal}</h2>
            <ul>
              {copy.policies.map((policy) => (
                <li key={policy}>
                  <Icon name="shield" />
                  {policy}
                </li>
              ))}
            </ul>
            <p className="section-status">{copy.legalPending}</p>
          </div>
        </div>
        <div className="footer-utility">
          <span>© LANZO.</span>
          <span>
            <Icon name="heart" />
            {copy.location}
          </span>
        </div>
      </div>
    </footer>
  );
}
