import { localePaths, projectPath } from "@lanzo/shared";
import type { Locale, ProjectDetail, SiteMode } from "@lanzo/shared";
import {
  interfaceFixture,
  nextProjectFixture,
  previousProjectFixture,
} from "./project-fixtures";
import type { ProjectFixtureTranslation } from "./project-fixtures";

type Translation =
  | {
      status: "published";
      slug: string;
      detail: Omit<ProjectDetail, "fixture">;
    }
  | { status: "draft"; slug: string };

type Project = {
  id: string;
  category: string;
  fixture: boolean;
  translations: Partial<Record<Locale, Translation>>;
};

function published({
  slug,
  ...detail
}: ProjectFixtureTranslation): Translation {
  return { status: "published", slug, detail };
}

const projects: Project[] = [
  {
    id: "fixture-network-monitoring",
    category: "",
    fixture: true,
    translations: {
      sk: published(previousProjectFixture.sk),
      en: published(previousProjectFixture.en),
    },
  },
  {
    id: "fixture-interface",
    category: "software",
    fixture: true,
    translations: {
      sk: published(interfaceFixture.sk),
      en: published(interfaceFixture.en),
    },
  },
  {
    id: "fixture-home-server",
    category: "",
    fixture: true,
    translations: {
      sk: published(nextProjectFixture.sk),
      en: published(nextProjectFixture.en),
    },
  },
  {
    id: "fixture-hosting",
    category: "hosting",
    fixture: true,
    translations: {
      sk: published({
        slug: "ukazka-hostingu",
        title: "Ukážka vlastného hostingu",
        description:
          "Testovacia stránka projektu s dostupnou slovenskou verziou.",
        body: "Táto ukážka overuje zobrazenie detailu, keď anglická verzia ešte nie je zverejnená.",
        image: {
          src: "/media/services.webp",
          alt: "Ilustrácia oblaku nad horskou krajinou",
        },
      }),
      en: { status: "draft", slug: "hosting-example-draft" },
    },
  },
];

const locales = Object.keys(localePaths) as Locale[];

export function publishedProjects(mode: SiteMode) {
  return projects
    .filter((project) => mode !== "public" || !project.fixture)
    .map(({ id, category, fixture, translations }) => {
      const pages = locales.flatMap((locale) => {
        const translation = translations[locale];
        if (translation?.status !== "published") return [];
        const { slug, detail } = translation;
        return [
          {
            locale,
            path: projectPath(locale, slug),
            detail: { ...detail, fixture },
          },
        ];
      });
      return { id, category, pages };
    });
}
