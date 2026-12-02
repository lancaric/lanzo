import { localePaths } from "@lanzo/shared";
import type { PublicPage } from "@lanzo/shared";
import { SiteFooter } from "./components/footer/site-footer";
import { Header } from "./components/navigation/header";
import { ActionLink, Brand } from "./components/ui/visuals";
import { messages } from "./i18n/messages";
import { ProjectDetailPage } from "./pages/project-detail";
import { Hero } from "./sections/hero/hero";
import {
  About,
  Contact,
  Interests,
  Journey,
  Projects,
  Testimonials,
  Thoughts,
} from "./sections/homepage-sections";

export function PublicApp(page: PublicPage) {
  const { locale } = page;
  const copy = messages[locale];

  if (page.kind === "not-found") {
    return (
      <main className="shell not-found">
        <Brand />
        <h1>{copy.meta.notFound}</h1>
        <p>{copy.meta.notFoundBody}</p>
        <ActionLink href={localePaths[locale]}>{copy.nav.home}</ActionLink>
      </main>
    );
  }

  const isHome = page.kind === "home";
  const homePath = isHome ? "" : localePaths[locale];
  return (
    <>
      <a className="skip-link" href="#main-content">
        {copy.nav.skip}
      </a>
      <Header
        locale={locale}
        copy={copy.nav}
        homePath={homePath}
        languagePaths={isHome ? localePaths : page.paths}
      />
      <main id="main-content" tabIndex={-1}>
        {isHome ? (
          <>
            <Hero copy={copy.hero} />
            <About copy={copy.about} />
            <Projects
              copy={copy.projects}
              links={page.projectLinks}
              projects={page.projects}
            />
            <Testimonials copy={copy.testimonials} quotes={page.testimonials} />
            <Journey copy={copy.journey} />
            <Interests copy={copy.interests} />
            <Thoughts copy={copy.thoughts} />
            <Contact copy={copy.contact} />
          </>
        ) : (
          <ProjectDetailPage
            project={page.project}
            locale={locale}
            preview={page.preview}
            nav={copy.nav}
            copy={copy.projectDetail}
          />
        )}
      </main>
      <SiteFooter copy={copy.footer} nav={copy.nav} homePath={homePath} />
    </>
  );
}
