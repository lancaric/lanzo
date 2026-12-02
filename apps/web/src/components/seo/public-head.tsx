import { canonicalOrigin, localePaths } from "@lanzo/shared";
import type { Locale, PublicPage } from "@lanzo/shared";
import { messages } from "../../i18n/messages";

const ogLocales = { sk: "sk_SK", en: "en_US" } as const;

export function asScriptJson(value: unknown) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

export function PublicHead({ page }: { page: PublicPage }) {
  const { locale } = page;
  const copy = messages[locale];
  if (page.kind === "not-found") {
    return (
      <>
        <title>{`${copy.meta.notFound} | LANZO.`}</title>
        <meta name="description" content={copy.meta.notFoundBody} />
      </>
    );
  }

  const project = page.kind === "project" ? page.project : undefined;
  if (page.kind === "project" && page.preview)
    return (
      <>
        <title>{copy.projectDetail.preview} · LANZO.</title>
        <meta name="robots" content="noindex" />
      </>
    );
  const paths = page.kind === "project" ? page.paths : localePaths;
  const canonical = canonicalOrigin + paths[locale];
  const title = project
    ? `${project.seoTitle ?? project.title} | LANZO.`
    : copy.meta.title;
  const description =
    project?.seoDescription ?? project?.description ?? copy.meta.description;
  const share = project?.socialImage ?? project?.image;
  const image = canonicalOrigin + (share?.src ?? "/media/hero.webp");
  const imageAlt = share?.alt ?? copy.hero.image;
  const structured = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: project?.title ?? title,
    description: project?.description ?? description,
    url: canonical,
    inLanguage: locale,
    image,
    isPartOf: {
      "@type": "WebSite",
      name: "LANZO.",
      url: canonicalOrigin + "/",
    },
  };
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonical} />
      {(Object.keys(paths) as Locale[]).map((language) => (
        <link
          key={language}
          rel="alternate"
          hrefLang={language}
          href={canonicalOrigin + paths[language]}
        />
      ))}
      {page.kind === "home" && (
        <link
          rel="alternate"
          hrefLang="x-default"
          href={canonicalOrigin + localePaths.sk}
        />
      )}
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="LANZO." />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={canonical} />
      <meta property="og:image" content={image} />
      <meta property="og:image:alt" content={imageAlt} />
      <meta property="og:locale" content={ogLocales[locale]} />
      {(Object.keys(paths) as Locale[])
        .filter((language) => language !== locale)
        .map((language) => (
          <meta
            key={language}
            property="og:locale:alternate"
            content={ogLocales[language]}
          />
        ))}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: asScriptJson(structured) }}
      />
    </>
  );
}
