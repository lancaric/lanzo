import { localePaths } from "@lanzo/shared";
import type { Locale, ProjectDetail, SiteMode } from "@lanzo/shared";

type Translation =
  | ({ status: "published"; slug: string } & Omit<ProjectDetail, "fixture">)
  | { status: "draft"; slug: string };

type Project = {
  id: string;
  category: string;
  fixture: boolean;
  translations: Partial<Record<Locale, Translation>>;
};

const projects: Project[] = [
  {
    id: "fixture-interface",
    category: "software",
    fixture: true,
    translations: {
      sk: {
        status: "published",
        slug: "ukazka-rozhrania",
        title: "Ukážka webového rozhrania",
        description:
          "Testovacia stránka pre slovenskú verziu detailu projektu.",
        body: "Na tejto ukážke sa overuje zobrazenie popisu, ilustračného obrázka a odkazu na anglickú verziu.",
        image: {
          src: "/media/software.webp",
          alt: "Ilustračný obrázok monitora s webovým rozhraním",
        },
      },
      en: {
        status: "published",
        slug: "interface-example",
        title: "Web interface example",
        description: "A test page for the English project detail layout.",
        body: "This example exercises the description, illustrative image and link to the Slovak version.",
        image: {
          src: "/media/software.webp",
          alt: "Illustration of a monitor displaying a web interface",
        },
      },
    },
  },
  {
    id: "fixture-hosting",
    category: "hosting",
    fixture: true,
    translations: {
      sk: {
        status: "published",
        slug: "ukazka-hostingu",
        title: "Ukážka vlastného hostingu",
        description:
          "Testovacia stránka projektu s dostupnou slovenskou verziou.",
        body: "Táto ukážka overuje zobrazenie detailu, keď anglická verzia ešte nie je zverejnená.",
        image: {
          src: "/media/services.webp",
          alt: "Ilustrácia oblaku nad horskou krajinou",
        },
      },
      en: { status: "draft", slug: "hosting-example-draft" },
    },
  },
];

const projectSegments = { sk: "projekty", en: "projects" } as const;
const locales = Object.keys(localePaths) as Locale[];

export function publishedProjects(mode: SiteMode) {
  return projects
    .filter((project) => mode !== "public" || !project.fixture)
    .map(({ id, category, fixture, translations }) => {
      const pages = locales.flatMap((locale) => {
        const translation = translations[locale];
        if (translation?.status !== "published") return [];
        const { slug, title, description, body, image } = translation;
        return [
          {
            locale,
            path: `${localePaths[locale]}${projectSegments[locale]}/${slug}/`,
            detail: { title, description, body, image, fixture },
          },
        ];
      });
      return { id, category, pages };
    });
}
