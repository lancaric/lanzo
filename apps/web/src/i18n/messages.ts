import type { Locale } from "@lanzo/shared";

const en = {
  meta: {
    title: "LANZO. | Personal portfolio",
    description:
      "LANZO is a personal portfolio focused on programming, networking and IT infrastructure.",
    notFound: "Page not found",
    notFoundBody: "There is no page at this address.",
  },
  nav: {
    home: "Home",
    about: "About",
    projects: "Projects",
    journey: "Journey",
    contact: "Contact",
    navigation: "Navigation",
    menu: "Menu",
    close: "Close menu",
    skip: "Skip to content",
    appearance: "Appearance",
    language: "Language",
    light: "Light",
    dark: "Dark",
    system: "System",
  },
  hero: {
    eyebrow: "Personal portfolio",
    motion: {
      pause: "Pause network animation",
      resume: "Resume network animation",
    },
    slogan: "Ideas into reality.",
    intro:
      "A personal portfolio focused on building practical things through programming, networking and IT infrastructure.",
    work: "Explore work",
    about: "About me",
    location: "Trnava, SK",
    scroll: "Scroll down",
    image:
      "Concept illustration of the LANZO Core connected to five technology modules by blue paths.",
    nodes: [
      ["Infrastructure", "Systems and servers"],
      ["Cloud & Services", "Self-hosting and services"],
      ["Development", "Web and automation"],
      ["Networking", "Routing and connectivity"],
      ["Data", "Storage and databases"],
    ],
  },
  about: {
    eyebrow: "About",
    title: "Who I am.",
    body: "LANZO is where I collect my work and what I learn along the way, from writing software to understanding how networks and infrastructure fit together.",
    link: "Follow my journey",
    areas: ["Programming", "Networking", "Infrastructure"],
  },
  projectDetail: {
    breadcrumb: "Project navigation",
    fixture: "Test fixture",
  },
  projects: {
    eyebrow: "Projects",
    title: "Selected work.",
    status: "Project details are being prepared",
    cards: [
      {
        title: "Software & web",
        category: "software",
        description: "Interfaces, applications and tools for everyday tasks.",
        tags: ["Web", "Software"],
      },
      {
        title: "Self-hosted services",
        category: "hosting",
        description: "Infrastructure for running and maintaining services.",
        tags: ["Services", "Infrastructure"],
      },
      {
        title: "Networks & hardware",
        category: "networking",
        description: "The equipment and connections behind reliable networks.",
        tags: ["Networks", "Hardware"],
      },
    ],
  },
  testimonials: {
    eyebrow: "Testimonials",
    title: "What people say about me.",
    body: "Feedback from people I’ve worked with, studied with or collaborated with.",
    empty: "Approved testimonials will appear here.",
  },
  journey: {
    eyebrow: "My journey",
    title: "From curiosity to real projects.",
    pending: "Dated milestones are being prepared.",
    stages: [
      [
        "Curiosity",
        "Exploring how computers, software and networks fit together.",
      ],
      [
        "Hands-on learning",
        "Trying ideas out and learning from what happens in practice.",
      ],
      [
        "Real projects",
        "Putting that knowledge to work on practical problems.",
      ],
    ],
  },
  interests: {
    eyebrow: "Interests",
    title: "Beyond the screen.",
    body: "Away from the keyboard, I enjoy football, playing in goal and working on my fitness.",
    football: "Football",
    goalkeeper: "Goalkeeping",
    fitness: "Fitness",
    training: "Strength & conditioning",
  },
  thoughts: {
    eyebrow: "Notes",
    title: "Thoughts, notes & learnings.",
    status: "Articles are forthcoming",
    topics: [
      ["Infrastructure", "Systems and self-hosting"],
      ["Networking", "Connections and how they work"],
      ["Development", "Building for the web"],
    ],
  },
  contact: {
    eyebrow: "Contact",
    title: "Let’s build something.",
    body: "Have an idea, a project or an opportunity in mind?",
    pending: "The contact form will open when message delivery is ready.",
    name: "Name",
    email: "Email",
    message: "Message",
    send: "Send message",
  },
  footer: {
    description:
      "A personal portfolio about programming, networking and IT infrastructure.",
    newsletter: "Stay in the loop.",
    newsBody: "Updates on new projects and notes from LANZO.",
    newsPending: "Newsletter sign-up is coming later.",
    email: "Your email address",
    subscribe: "Subscribe",
    optIn: "I agree to receive newsletter updates.",
    legal: "Legal",
    legalPending: "Policies in preparation",
    policies: ["Privacy Policy", "Cookies Policy", "Terms of Use"],
    location: "Built in Trnava, SK",
  },
};

const sk: typeof en = {
  meta: {
    title: "LANZO. | Osobné portfólio",
    description:
      "LANZO je osobné portfólio zamerané na programovanie, siete a IT infraštruktúru.",
    notFound: "Stránka sa nenašla",
    notFoundBody: "Na tejto adrese sa nenašla žiadna stránka.",
  },
  nav: {
    home: "Úvod",
    about: "O mne",
    projects: "Projekty",
    journey: "Moja cesta",
    contact: "Kontakt",
    navigation: "Navigácia",
    menu: "Menu",
    close: "Zavrieť menu",
    skip: "Preskočiť na obsah",
    appearance: "Vzhľad",
    language: "Jazyk",
    light: "Svetlý",
    dark: "Tmavý",
    system: "Systémový",
  },
  hero: {
    eyebrow: "Osobné portfólio",
    motion: {
      pause: "Pozastaviť animáciu siete",
      resume: "Spustiť animáciu siete",
    },
    slogan: "Od nápadu k realizácii.",
    intro:
      "Osobné portfólio zamerané na praktické riešenia v programovaní, sieťach a IT infraštruktúre.",
    work: "Pozrieť projekty",
    about: "O mne",
    location: "Trnava, SK",
    scroll: "Posunúť nižšie",
    image:
      "Ilustrácia jadra LANZO, ktoré modré trasy spájajú s piatimi technologickými modulmi.",
    nodes: [
      ["Infraštruktúra", "Systémy a servery"],
      ["Cloud a služby", "Vlastný hosting a služby"],
      ["Vývoj", "Web a automatizácia"],
      ["Siete", "Smerovanie a konektivita"],
      ["Dáta", "Úložiská a databázy"],
    ],
  },
  about: {
    eyebrow: "O mne",
    title: "Kto som.",
    body: "Na LANZO zhromažďujem svoju prácu a poznatky, od tvorby softvéru až po skúmanie toho, ako spolu fungujú siete a infraštruktúra.",
    link: "Moja cesta",
    areas: ["Programovanie", "Siete", "Infraštruktúra"],
  },
  projectDetail: {
    breadcrumb: "Navigácia projektu",
    fixture: "Testovacia ukážka",
  },
  projects: {
    eyebrow: "Projekty",
    title: "Vybrané projekty.",
    status: "Podrobnosti o projektoch sa pripravujú",
    cards: [
      {
        title: "Softvér a web",
        category: "software",
        description: "Rozhrania, aplikácie a nástroje pre každodenné úlohy.",
        tags: ["Web", "Softvér"],
      },
      {
        title: "Vlastný hosting",
        category: "hosting",
        description: "Infraštruktúra na prevádzku a údržbu služieb.",
        tags: ["Služby", "Infraštruktúra"],
      },
      {
        title: "Siete a hardvér",
        category: "networking",
        description:
          "Zariadenia a prepojenia, na ktorých stoja spoľahlivé siete.",
        tags: ["Siete", "Hardvér"],
      },
    ],
  },
  testimonials: {
    eyebrow: "Referencie",
    title: "Čo o mne hovoria.",
    body: "Postrehy od ľudí, s ktorými som pracoval, študoval alebo spolupracoval.",
    empty: "Zverejním tu referencie so súhlasom ich autorov.",
  },
  journey: {
    eyebrow: "Moja cesta",
    title: "Od zvedavosti k reálnym projektom.",
    pending: "Časovú os s konkrétnymi míľnikmi pripravujem.",
    stages: [
      ["Zvedavosť", "Skúmanie, ako spolu fungujú počítače, softvér a siete."],
      [
        "Učenie v praxi",
        "Skúšanie nápadov a učenie sa z toho, čo funguje v praxi.",
      ],
      [
        "Reálne projekty",
        "Využitie poznatkov pri riešení praktických problémov.",
      ],
    ],
  },
  interests: {
    eyebrow: "Záujmy",
    title: "Mimo obrazovky.",
    body: "Mimo klávesnice ma baví futbal, chytanie v bráne a práca na kondícii.",
    football: "Futbal",
    goalkeeper: "Brankárstvo",
    fitness: "Fitnes",
    training: "Sila a kondícia",
  },
  thoughts: {
    eyebrow: "Poznámky",
    title: "Myšlienky, poznámky a poznatky.",
    status: "Články pripravujem",
    topics: [
      ["Infraštruktúra", "Systémy a vlastný hosting"],
      ["Siete", "Prepojenia a ich fungovanie"],
      ["Vývoj", "Tvorba pre web"],
    ],
  },
  contact: {
    eyebrow: "Kontakt",
    title: "Vytvorme niečo spolu.",
    body: "Máš nápad, projekt alebo príležitosť na spoluprácu?",
    pending: "Kontaktný formulár sprístupním po spustení doručovania správ.",
    name: "Meno",
    email: "E-mail",
    message: "Správa",
    send: "Odoslať správu",
  },
  footer: {
    description:
      "Osobné portfólio o programovaní, sieťach a IT infraštruktúre.",
    newsletter: "Zostaňme v kontakte.",
    newsBody: "Novinky o projektoch a poznámkach z LANZO.",
    newsPending: "Pripravujem prihlásenie na odber noviniek.",
    email: "Tvoja e-mailová adresa",
    subscribe: "Prihlásiť na odber",
    optIn: "Súhlasím s odberom noviniek.",
    legal: "Právne informácie",
    legalPending: "Dokumenty sa pripravujú",
    policies: ["Ochrana súkromia", "Pravidlá cookies", "Podmienky používania"],
    location: "Vytvorené v Trnave, SK",
  },
};

export const messages: Record<Locale, typeof en> = { en, sk };
export type Messages = typeof en;
