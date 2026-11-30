import { localePaths } from "@lanzo/shared";
import type { Locale } from "@lanzo/shared";
import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import type { Messages } from "../../i18n/messages";
import { Brand, Icon } from "../ui/visuals";

type NavCopy = Messages["nav"];
type Appearance = "light" | "dark" | "system";
const appearances = ["light", "dark", "system"] as const;
const appearanceIcons = {
  light: "sun",
  dark: "moon",
  system: "screen",
} as const;
const destinations = [
  "home",
  "about",
  "projects",
  "journey",
  "contact",
] as const;

export function NavigationLinks({
  copy,
  active,
  homePath,
  onNavigate,
}: {
  copy: NavCopy;
  active?: string;
  homePath: string;
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <ul className="navigation-links">
      {destinations.map((item) => (
        <li key={item}>
          <a
            href={`${homePath}#${item}`}
            aria-current={item === active ? "location" : undefined}
            onClick={onNavigate}
          >
            {copy[item]}
          </a>
        </li>
      ))}
    </ul>
  );
}

function LanguageLinks({
  locale,
  paths,
  short = false,
}: {
  locale: Locale;
  paths: Partial<Record<Locale, string>>;
  short?: boolean;
}) {
  return (
    <ul className="language-links">
      {(Object.keys(localePaths) as Locale[])
        .filter((language) => paths[language])
        .map((language) => (
          <li key={language}>
            <a
              href={paths[language]}
              lang={language}
              hrefLang={language}
              aria-current={locale === language ? "page" : undefined}
            >
              <strong>{language.toUpperCase()}</strong>
              {!short && (language === "sk" ? "Slovenčina" : "English")}
            </a>
          </li>
        ))}
    </ul>
  );
}

function AppearanceOptions({
  copy,
  value,
  setValue,
  group,
}: {
  copy: NavCopy;
  value: Appearance;
  setValue: (value: Appearance) => void;
  group: string;
}) {
  return (
    <fieldset className="appearance-options">
      <legend className="sr-only">{copy.appearance}</legend>
      {appearances.map((mode) => (
        <label key={mode}>
          <Icon name={appearanceIcons[mode]} />
          <span>{copy[mode]}</span>
          <input
            type="radio"
            name={group}
            checked={mode === value}
            onChange={() => setValue(mode)}
          />
        </label>
      ))}
    </fieldset>
  );
}

export function Header({
  locale,
  copy,
  homePath,
  languagePaths,
}: {
  locale: Locale;
  copy: NavCopy;
  homePath: string;
  languagePaths: Partial<Record<Locale, string>>;
}) {
  const hasLanguageSwitch = Object.keys(languagePaths).length > 1;
  const [ready, setReady] = useState(false);
  const [appearance, setAppearance] = useState<Appearance>("system");
  const [active, setActive] = useState("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const headerControls = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const initial = document.documentElement.dataset.theme;
    if (initial === "light" || initial === "dark") setAppearance(initial);
    setReady(true);
    const updateActive = () =>
      setActive(window.location.hash.slice(1) || "home");
    updateActive();
    window.addEventListener("hashchange", updateActive);

    const wide = window.matchMedia("(min-width: 56rem)");
    const closeOnDesktop = () => {
      if (wide.matches) menu.current?.close();
    };
    wide.addEventListener("change", closeOnDesktop);

    const dismiss = (event: PointerEvent) => {
      const controls = headerControls.current;
      if (
        controls &&
        event.target instanceof Node &&
        !controls.contains(event.target)
      ) {
        controls
          .querySelectorAll("details[open]")
          .forEach((item) => item.removeAttribute("open"));
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => {
      window.removeEventListener("hashchange", updateActive);
      wide.removeEventListener("change", closeOnDesktop);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, []);

  function chooseAppearance(value: Appearance) {
    setAppearance(value);
    if (value === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
    try {
      localStorage.setItem("lanzo-theme", value);
    } catch {
      /* The choice still applies in this tab. */
    }
  }

  function openMenu() {
    menu.current?.showModal();
    setMenuOpen(true);
    closeButton.current?.focus();
  }

  function onNavigate(event: MouseEvent<HTMLAnchorElement>) {
    const id = event.currentTarget.hash.slice(1);
    menu.current?.close();
    if (homePath) return;
    requestAnimationFrame(() =>
      document.getElementById(`${id}-title`)?.focus({ preventScroll: true }),
    );
  }

  return (
    <header className="site-header">
      <div className="shell header-grid">
        <a href={`${homePath}#home`} className="header-brand">
          <Brand />
        </a>
        <nav className="desktop-nav" aria-label={copy.navigation}>
          <NavigationLinks
            copy={copy}
            active={homePath ? "projects" : active}
            homePath={homePath}
          />
        </nav>
        <div
          className="header-controls"
          ref={headerControls}
          onKeyDown={(event) => {
            const details = (event.target as HTMLElement).closest(
              "details[open]",
            );
            if (event.key === "Escape" && details) {
              details.removeAttribute("open");
              details.querySelector("summary")?.focus();
            }
          }}
        >
          {ready && (
            <details className="header-control" name="header-settings">
              <summary className="icon-button" aria-label={copy.appearance}>
                <Icon name={appearance === "dark" ? "moon" : "sun"} />
              </summary>
              <div className="header-popover">
                <AppearanceOptions
                  copy={copy}
                  value={appearance}
                  setValue={chooseAppearance}
                  group="desktop-theme"
                />
              </div>
            </details>
          )}
          {hasLanguageSwitch && (
            <details className="header-control" name="header-settings">
              <summary className="language-button" aria-label={copy.language}>
                SK / EN
              </summary>
              <div className="header-popover">
                <LanguageLinks locale={locale} paths={languagePaths} />
              </div>
            </details>
          )}
        </div>
        <div className="mobile-header">
          <details className="mobile-fallback" hidden={ready}>
            <summary className="icon-button" aria-label={copy.menu}>
              <Icon name="menu" />
            </summary>
            <div className="mobile-fallback__body">
              <nav aria-label={copy.navigation}>
                <NavigationLinks copy={copy} homePath={homePath} />
              </nav>
              {hasLanguageSwitch && (
                <LanguageLinks locale={locale} paths={languagePaths} short />
              )}
            </div>
          </details>
          <button
            type="button"
            className="icon-button"
            ref={trigger}
            onClick={openMenu}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={copy.menu}
            hidden={!ready}
          >
            <Icon name="menu" />
          </button>
        </div>
      </div>
      <dialog
        id="mobile-menu"
        className="mobile-menu graphite"
        ref={menu}
        aria-label={copy.navigation}
        onClose={() => {
          setMenuOpen(false);
          if (
            !window.matchMedia("(min-width: 56rem)").matches &&
            document.activeElement === document.body
          )
            trigger.current?.focus();
        }}
      >
        <div className="mobile-menu__inner">
          <div className="mobile-menu__top">
            <a href={`${homePath}#home`} onClick={onNavigate}>
              <Brand inverse />
            </a>
            <button
              type="button"
              className="icon-button"
              ref={closeButton}
              aria-label={copy.close}
              onClick={() => menu.current?.close()}
            >
              <Icon name="close" />
            </button>
          </div>
          <nav aria-label={copy.navigation}>
            <NavigationLinks
              copy={copy}
              active={homePath ? "projects" : active}
              homePath={homePath}
              onNavigate={onNavigate}
            />
          </nav>
          <div className="mobile-menu__settings">
            <details>
              <summary>
                <Icon name="sun" />
                {copy.appearance}
                <Icon name="chevron" />
              </summary>
              <AppearanceOptions
                copy={copy}
                value={appearance}
                setValue={chooseAppearance}
                group="mobile-theme"
              />
            </details>
            {hasLanguageSwitch && (
              <details>
                <summary>
                  <Icon name="globe" />
                  {copy.language}
                  <Icon name="chevron" />
                </summary>
                <LanguageLinks locale={locale} paths={languagePaths} />
              </details>
            )}
          </div>
        </div>
      </dialog>
    </header>
  );
}
