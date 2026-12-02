import type { Locale, ProjectDetail } from "@lanzo/shared";

export type ProjectFixtureTranslation = { slug: string } & Omit<
  ProjectDetail,
  "fixture"
>;

const exampleLinks = {
  liveDemoUrl: "https://demo.example/lanzo-interface/",
  githubUrl: "https://repository.example/lanzo-interface/",
};

// Used by the local review catalog and the disposable CMS publication tests.
export const interfaceFixture = {
  en: {
    slug: "interface-example",
    title: "Web interface example",
    description:
      "A disposable project fixture for reviewing the LANZO detail experience.",
    body: [
      "This fixture demonstrates the published project layout and its editorial controls. The gallery uses existing LANZO workspace illustrations.",
      "[lanzo-details]",
      "feature: Localized publishing | Each translation has an independent live revision.",
      "feature: Private drafts | The approved revision stays live while a draft is edited.",
      "feature: Accessible gallery | Keyboard and touch controls select the active image.",
      "outcome: This disposable example exercises multilingual navigation. Both buttons use reserved .example URLs.",
      "outcome-image: 2",
    ].join("\n"),
    category: "Web development",
    tags: ["Interface"],
    image: {
      src: "/media/software.webp",
      alt: "Illustrative workspace monitor",
    },
    gallery: [
      {
        src: "/media/workspace.webp",
        alt: "Secondary workspace illustration",
      },
    ],
    ...exampleLinks,
  },
  sk: {
    slug: "ukazka-rozhrania",
    title: "Ukážka webového rozhrania",
    description:
      "Testovacia ukážka na kontrolu zobrazenia detailu projektu LANZO.",
    body: [
      "Táto ukážka predstavuje zverejnený detail projektu a možnosti jeho úprav. Galéria používa existujúce ilustrácie pracovného prostredia LANZO.",
      "[lanzo-details]",
      "feature: Publikovanie pre každý jazyk | Každý preklad má vlastnú zverejnenú verziu.",
      "feature: Súkromné koncepty | Počas práce na koncepte ostáva zverejnená schválená verzia.",
      "feature: Prístupná galéria | Aktívny obrázok možno vybrať pomocou klávesnice alebo dotykom.",
      "outcome: Táto testovacia ukážka overuje viacjazyčnú navigáciu. Obe tlačidlá používajú vyhradené adresy .example.",
      "outcome-image: 2",
    ].join("\n"),
    category: "Webový vývoj",
    tags: ["Rozhranie"],
    image: {
      src: "/media/software.webp",
      alt: "Ilustračný monitor s webovým rozhraním",
    },
    gallery: [
      {
        src: "/media/workspace.webp",
        alt: "Druhá ilustrácia pracovného prostredia",
      },
    ],
    ...exampleLinks,
  },
} satisfies Record<Locale, ProjectFixtureTranslation>;

export const previousProjectFixture = {
  en: {
    slug: "network-monitoring-example",
    title: "Network monitoring example",
    description: "An isolated listing fixture.",
    body: "A test project used to check the published project order.",
    image: { src: "/media/network.webp", alt: "Network illustration" },
  },
  sk: {
    slug: "ukazka-monitorovania-siete",
    title: "Ukážka monitorovania siete",
    description: "Testovacia ukážka radenia.",
    body: "Táto ukážka slúži na overenie poradia zverejnených projektov.",
    image: { src: "/media/network.webp", alt: "Ilustrácia siete" },
  },
} satisfies Record<Locale, ProjectFixtureTranslation>;

export const nextProjectFixture = {
  en: {
    slug: "home-server-example",
    title: "Home server example",
    description: "An isolated listing fixture.",
    body: "A test project used to check the published project order.",
    image: { src: "/media/servers.webp", alt: "Server illustration" },
  },
  sk: {
    slug: "ukazka-domaceho-servera",
    title: "Ukážka domáceho servera",
    description: "Testovacia ukážka radenia.",
    body: "Táto ukážka slúži na overenie poradia zverejnených projektov.",
    image: { src: "/media/servers.webp", alt: "Ilustrácia servera" },
  },
} satisfies Record<Locale, ProjectFixtureTranslation>;
