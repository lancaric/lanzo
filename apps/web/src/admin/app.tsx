import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { localePaths } from "@lanzo/shared";
import type { Locale } from "@lanzo/shared";
import { Brand } from "../components/ui/visuals";
import { editorMessages } from "./editor-copy";
import type { EditorCopy } from "./editor-copy";
import { EntryEditor } from "./entry-editor";
import type {
  Action,
  Asset,
  Entry,
  ItemKind,
  Request,
  Taxonomy,
  Term,
} from "./editor-types";
import "./editor.css";

const api = "/api/admin";

class RequestFailure extends Error {
  status: number;
  constructor(status: number) {
    super("Editorial request failed");
    this.status = status;
  }
}

async function result<T>(response: Response): Promise<T> {
  if (!response.ok) throw new RequestFailure(response.status);
  return response.status === 204 ? (undefined as T) : response.json();
}

function preference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function persist(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* The current editor remains usable. */
  }
}

function TermForm({
  term,
  kind,
  copy,
  save,
}: {
  term?: Term;
  kind: "category" | "tag";
  copy: EditorCopy;
  save: (data: unknown) => void;
}) {
  const [key, setKey] = useState(term?.key ?? "");
  const [labels, setLabels] = useState(
    Object.fromEntries(
      (term?.translations ?? []).map(({ locale, label }) => [locale, label]),
    ),
  );
  return (
    <form
      className="editor-term"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          key,
          labels: Object.fromEntries(
            Object.entries(labels).filter(([, label]) => label.trim()),
          ),
          ...(term ? { version: term.version } : {}),
        });
        if (!term) {
          setKey("");
          setLabels({});
        }
      }}
    >
      <h3>
        {term ? term.key : kind === "category" ? copy.newCategory : copy.newTag}
      </h3>
      <label>
        {copy.key}
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          required
          maxLength={100}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
        />
      </label>
      <div className="editor-fields">
        {(["sk", "en"] as const).map((locale) => (
          <label key={locale}>
            {copy.labels} · {locale.toUpperCase()}
            <input
              maxLength={150}
              value={labels[locale] ?? ""}
              onChange={(e) =>
                setLabels({ ...labels, [locale]: e.target.value })
              }
            />
          </label>
        ))}
      </div>
      <button type="submit">{copy.save}</button>
    </form>
  );
}

function TaxonomyEditor({
  data,
  copy,
  request,
  run,
  refresh,
}: {
  data: Taxonomy;
  copy: EditorCopy;
  request: Request;
  run: Action;
  refresh: () => Promise<void>;
}) {
  return (
    <div className="editor-taxonomy">
      {(["category", "tag"] as const).map((kind) => {
        const terms = kind === "category" ? data.categories : data.tags;
        const save = (value: unknown, term?: Term) =>
          void run(async () => {
            await request(
              `/taxonomy/${kind}${term ? "/" + term.id : ""}`,
              value,
              term ? "PUT" : "POST",
            );
            await refresh();
          });
        return (
          <div className="editor-panel" key={kind}>
            <h2>{kind === "category" ? copy.categoryName : copy.tagName}</h2>
            <TermForm kind={kind} copy={copy} save={save} />
            {terms.map((term) => (
              <TermForm
                key={term.id + ":" + term.version}
                {...{ term, kind, copy }}
                save={(value) => save(value, term)}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function MediaEditor({
  assets,
  copy,
  request,
  run,
  refresh,
}: {
  assets: Asset[];
  copy: EditorCopy;
  request: Request;
  run: Action;
  refresh: () => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  return (
    <div className="editor-panel">
      <h2>{copy.media}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (file)
            void run(async () => {
              await request("/media", file);
              setFile(null);
              await refresh();
            });
        }}
      >
        <p>{copy.uploadHint}</p>
        <label>
          {copy.selectFile}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <button type="submit" disabled={!file}>
          {copy.upload}
        </button>
      </form>
      {assets.length ? (
        <ul className="editor-assets">
          {assets.map((asset) => (
            <li key={asset.id}>
              {asset.state === "ready" && (
                <img
                  src={`/api/admin/media/${asset.id}/content`}
                  alt=""
                  loading="lazy"
                />
              )}
              <p>
                {copy[asset.state]}
                {asset.width && asset.height
                  ? " · " + asset.width + " × " + asset.height
                  : ""}
              </p>
              <code>{asset.id.slice(0, 8)}</code>
              {asset.state === "ready" && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(copy.confirmAction))
                      void run(async () => {
                        await request(`/media/${asset.id}/restrict`, {
                          version: asset.version,
                          translations: asset.translations,
                        });
                        await refresh();
                      });
                  }}
                >
                  {copy.restrict}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>{copy.emptyMedia}</p>
      )}
    </div>
  );
}

function Workspace({
  csrf,
  copy,
  locale,
  onLogout,
}: {
  csrf: string;
  copy: EditorCopy;
  locale: Locale;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<ItemKind | "taxonomy" | "media">("projects");
  const [projects, setProjects] = useState<Entry[]>([]);
  const [testimonials, setTestimonials] = useState<Entry[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>({
    categories: [],
    tags: [],
  });
  const [selected, setSelected] = useState<Entry>();
  const [busy, setBusy] = useState(false);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [notice, setNotice] = useState("");
  const request: Request = async (path, data, method) => {
    const file = data instanceof File;
    const response = await fetch(api + path, {
      method: method ?? (data === undefined ? "GET" : "POST"),
      ...(data === undefined
        ? {}
        : {
            headers: {
              "X-CSRF-Token": csrf,
              "Content-Type": file ? data.type : "application/json",
            },
            body: file ? data : JSON.stringify(data),
          }),
    });
    if (response.status === 401) onLogout();
    return result(response);
  };
  async function refresh(kind?: ItemKind, id?: string) {
    const [projectRows, testimonialRows, termRows, mediaRows, entry] =
      await Promise.all([
        request<Entry[]>("/projects"),
        request<Entry[]>("/testimonials"),
        request<Taxonomy>("/taxonomy"),
        request<Asset[]>("/media"),
        id && kind
          ? request<Entry>(`/${kind}/${id}`)
          : Promise.resolve(undefined),
      ]);
    setProjects(projectRows);
    setTestimonials(testimonialRows);
    setTaxonomy(termRows);
    setAssets(mediaRows);
    setSelected(entry);
  }
  useEffect(() => {
    let current = true;
    void refresh().then(
      () => {
        if (current) setLoadState("ready");
      },
      () => {
        if (current) setLoadState("failed");
      },
    );
    return () => {
      current = false;
    };
    // The workspace remounts for each authenticated session.
  }, []);
  const run: Action = async (work) => {
    setBusy(true);
    setNotice("");
    try {
      await work();
      setNotice(copy.saved);
    } catch (error) {
      setNotice(
        error instanceof RequestFailure && error.status === 409
          ? copy.versionConflict
          : error instanceof RequestFailure && [400, 422].includes(error.status)
            ? copy.invalid
            : copy.failed,
      );
    } finally {
      setBusy(false);
    }
  };
  const entries = tab === "projects" ? projects : testimonials;
  const kind = tab === "projects" || tab === "testimonials" ? tab : undefined;
  return (
    <main className="editor-main">
      <nav className="editor-tabs" aria-label={copy.title}>
        {(["projects", "testimonials", "taxonomy", "media"] as const).map(
          (item) => (
            <button
              key={item}
              type="button"
              disabled={busy}
              aria-current={tab === item ? "page" : undefined}
              onClick={() => {
                setSelected(undefined);
                setTab(item);
                setNotice("");
              }}
            >
              {copy[item]}
            </button>
          ),
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await request("/auth/logout", {});
              onLogout();
            })
          }
        >
          {copy.logout}
        </button>
      </nav>
      <p className="editor-notice" role="status">
        {notice}
      </p>
      {loadState === "loading" ? (
        <p>{copy.loading}</p>
      ) : loadState === "failed" ? (
        <div className="editor-panel">
          <p>{copy.failed}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await refresh();
                setLoadState("ready");
              })
            }
          >
            {copy.reload}
          </button>
        </div>
      ) : (
        <fieldset
          className="editor-interactive"
          disabled={busy}
          aria-busy={busy}
        >
          {kind ? (
            <div className="editor-layout">
              <aside className="editor-panel">
                <h2>{copy[kind]}</h2>
                <button
                  className="editor-primary"
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      const created = await request<Entry>("/" + kind, {});
                      await refresh(kind, created.id);
                    })
                  }
                >
                  {kind === "projects"
                    ? copy.createProject
                    : copy.createTestimonial}
                </button>
                <ul className="editor-items">
                  {entries.map((entry) => {
                    const translation =
                      entry.translations.find((t) => t.locale === locale) ??
                      entry.translations[0];
                    const revision =
                      translation?.publishedRevision ??
                      translation?.revisions[0];
                    return (
                      <li key={entry.id}>
                        <button
                          aria-current={
                            entry.id === selected?.id ? "true" : undefined
                          }
                          type="button"
                          onClick={() =>
                            void run(async () =>
                              setSelected(
                                await request<Entry>(`/${kind}/${entry.id}`),
                              ),
                            )
                          }
                        >
                          {revision?.title ||
                            revision?.authorName ||
                            copy.untitled}
                          {entry.archivedAt && <small>{copy.archived}</small>}
                          {entry.withdrawnAt && <small>{copy.withdrawn}</small>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </aside>
              <div className="editor-work">
                {selected ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void run(async () => {
                          await refresh(kind, selected.id);
                        })
                      }
                    >
                      {copy.reload}
                    </button>
                    <EntryEditor
                      key={selected.id}
                      entry={selected}
                      {...{
                        kind,
                        entries,
                        media: assets,
                        taxonomy,
                        copy,
                        request,
                        run,
                      }}
                      refresh={() => refresh(kind, selected.id)}
                    />
                  </>
                ) : (
                  <p>{copy.choose}</p>
                )}
              </div>
            </div>
          ) : tab === "taxonomy" ? (
            <TaxonomyEditor
              data={taxonomy}
              {...{ copy, request, run, refresh: () => refresh() }}
            />
          ) : (
            <MediaEditor
              assets={assets}
              {...{ copy, request, run, refresh: () => refresh() }}
            />
          )}
        </fieldset>
      )}
    </main>
  );
}

function Editor({ oidc }: { oidc: boolean }) {
  const [locale, setLocale] = useState<Locale>(() =>
    preference("lanzo-editor-locale") === "sk" ? "sk" : "en",
  );
  const [theme, setTheme] = useState(
    () => preference("lanzo-theme") ?? "system",
  );
  const [csrf, setCsrf] = useState<string | null>();
  const [failed, setFailed] = useState(false);
  const copy = editorMessages[locale];
  useEffect(() => {
    let current = true;
    void fetch(api + "/session")
      .then((response) =>
        response.status === 401
          ? null
          : result<{ csrfToken: string }>(response),
      )
      .then(
        (session) => {
          if (current) setCsrf(session?.csrfToken ?? null);
        },
        () => {
          if (current) setFailed(true);
        },
      );
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = copy.title + " · LANZO.";
    persist("lanzo-editor-locale", locale);
  }, [locale, copy.title]);
  return (
    <div className="editor">
      <header className="editor-top">
        <a href={localePaths[locale]} aria-label={copy.portfolio}>
          <Brand />
        </a>
        <h1>{copy.title}</h1>
        <div className="editor-selects">
          <label>
            <span className="sr-only">{copy.languages}</span>
            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value as Locale)}
            >
              <option value="en">EN</option>
              <option value="sk">SK</option>
            </select>
          </label>
          <label>
            <span className="sr-only">{copy.appearance}</span>
            <select
              value={theme}
              onChange={(e) => {
                const mode = e.target.value;
                setTheme(mode);
                persist("lanzo-theme", mode);
                if (mode === "dark" || mode === "light")
                  document.documentElement.dataset.theme = mode;
                else delete document.documentElement.dataset.theme;
              }}
            >
              <option value="system">{copy.system}</option>
              <option value="light">{copy.light}</option>
              <option value="dark">{copy.dark}</option>
            </select>
          </label>
        </div>
      </header>
      {failed ? (
        <main className="editor-main">
          <p role="alert">{copy.failed}</p>
        </main>
      ) : csrf ? (
        <Workspace {...{ csrf, copy, locale, onLogout: () => setCsrf(null) }} />
      ) : (
        <main className="editor-main">
          <div className="editor-panel editor-sign-in">
            {csrf === undefined ? (
              <p>{copy.loading}</p>
            ) : oidc ? (
              <a className="pill" href={api + "/auth/start"}>
                {copy.signIn}
              </a>
            ) : (
              <p>{copy.unavailable}</p>
            )}
          </div>
        </main>
      )}
    </div>
  );
}

export function mountEditor(host: HTMLElement, oidc: boolean) {
  createRoot(host).render(<Editor oidc={oidc} />);
}
