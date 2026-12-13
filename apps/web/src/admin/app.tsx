import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { localePaths } from "@lanzo/shared";
import type { Locale } from "@lanzo/shared";
import { Brand } from "../components/ui/visuals";
import { activityLabels, editorMessages } from "./editor-copy";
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
  code?: string;
  constructor(status: number, code?: string) {
    super("Editorial request failed");
    this.status = status;
    this.code = code;
  }
}

async function result<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new RequestFailure(response.status, body?.error?.code);
  }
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
              <div key={term.id + ":" + term.version}>
                <TermForm
                  {...{ term, kind, copy }}
                  save={(value) => save(value, term)}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(copy.deleteTerm + " · " + term.key))
                      void run(async () => {
                        await request(
                          "/taxonomy/" + kind + "/" + term.id,
                          { version: term.version },
                          "DELETE",
                        );
                        await refresh();
                      });
                  }}
                >
                  {copy.deleteTerm}
                </button>
              </div>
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
                  src={`/api/admin/media/${asset.id}/content?variant=thumbnail`}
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
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      copy.deleteMedia + " · " + asset.id.slice(0, 8),
                    )
                  )
                    void run(async () => {
                      try {
                        await request(
                          "/media/" + asset.id,
                          { version: asset.version },
                          "DELETE",
                        );
                      } catch (error) {
                        await refresh().catch(() => undefined);
                        throw error;
                      }
                      await refresh();
                    });
                }}
              >
                {asset.state === "deleting"
                  ? copy.retryCleanup
                  : copy.deleteMedia}
              </button>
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

type Overview = {
  projects: number;
  published: number;
  drafts: number;
  testimonials: number;
  activity: {
    id: string;
    action: string;
    targetEntity: string;
    targetId: string;
    locale: string | null;
    occurredAt: string;
  }[];
};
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
  const [tab, setTab] = useState<ItemKind | "taxonomy" | "media" | "dashboard">(
    "dashboard",
  );
  const [overview, setOverview] = useState<Overview>();
  const [projects, setProjects] = useState<Entry[]>([]);
  const [testimonials, setTestimonials] = useState<Entry[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>({
    categories: [],
    tags: [],
  });
  const [selected, setSelected] = useState<Entry>();
  const [showRemoved, setShowRemoved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const canLeave = () => !dirty || window.confirm(copy.leaveDraft);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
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
    const [stats, projectRows, testimonialRows, termRows, mediaRows, entry] =
      await Promise.all([
        request<Overview>("/dashboard"),
        request<Entry[]>("/projects"),
        request<Entry[]>("/testimonials"),
        request<Taxonomy>("/taxonomy"),
        request<Asset[]>("/media"),
        id && kind
          ? request<Entry>(`/${kind}/${id}`)
          : Promise.resolve(undefined),
      ]);
    setOverview(stats);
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
        error instanceof RequestFailure &&
          error.code === "term_in_use_or_changed"
          ? copy.usedTerm
          : error instanceof RequestFailure && error.code === "media_in_use"
            ? copy.usedMedia
            : error instanceof RequestFailure &&
                error.code === "upload_in_progress"
              ? copy.pendingUpload
              : error instanceof RequestFailure &&
                  (error.status === 413 ||
                    error.status === 415 ||
                    error.code === "invalid_image")
                ? copy.mediaInvalid
                : error instanceof RequestFailure && error.status === 409
                  ? copy.versionConflict
                  : error instanceof RequestFailure &&
                      [400, 422].includes(error.status)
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
        {(
          [
            "dashboard",
            "projects",
            "testimonials",
            "taxonomy",
            "media",
          ] as const
        ).map((item) => (
          <button
            key={item}
            type="button"
            disabled={busy}
            aria-current={tab === item ? "page" : undefined}
            onClick={() => {
              if (!canLeave()) return;
              setSelected(undefined);
              setShowRemoved(false);
              setTab(item);
              setNotice("");
            }}
          >
            {copy[item]}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              if (!canLeave()) return;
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
          {tab === "dashboard" && overview ? (
            <section className="editor-panel">
              <h2>{copy.dashboard}</h2>
              <dl className="editor-stats">
                {[
                  [copy.activeProjects, overview.projects],
                  [copy.published, overview.published],
                  [copy.draftProjects, overview.drafts],
                  [copy.testimonials, overview.testimonials],
                ].map(([label, count]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>
              <div className="editor-actions">
                {(["projects", "testimonials"] as const).map((target) => (
                  <button
                    type="button"
                    key={target}
                    onClick={() =>
                      void run(async () => {
                        const created = await request<Entry>("/" + target, {});
                        await refresh(target, created.id);
                        setTab(target);
                      })
                    }
                  >
                    {target === "projects"
                      ? copy.createProject
                      : copy.createTestimonial}
                  </button>
                ))}
                <button type="button" onClick={() => setTab("media")}>
                  {copy.upload}
                </button>
              </div>
              <h3>{copy.recent}</h3>
              {overview.activity.length ? (
                <ol className="editor-history">
                  {overview.activity.map((row) => (
                    <li key={row.id}>
                      <span>
                        {activityLabels[locale][row.action]} ·{" "}
                        {activityLabels[locale][row.targetEntity]}{" "}
                        <code>{row.targetId.slice(0, 8)}</code>{" "}
                        {row.locale?.toUpperCase()}
                      </span>
                      <time dateTime={row.occurredAt}>
                        {new Date(row.occurredAt).toLocaleString(locale)}
                      </time>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>{copy.noActivity}</p>
              )}
            </section>
          ) : kind ? (
            <div className="editor-layout">
              <aside className="editor-panel">
                <h2>{copy[kind]}</h2>
                <button
                  className="editor-primary"
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      if (!canLeave()) return;
                      const created = await request<Entry>("/" + kind, {});
                      await refresh(kind, created.id);
                    })
                  }
                >
                  {kind === "projects"
                    ? copy.createProject
                    : copy.createTestimonial}
                </button>
                {entries.some((row) => row.archivedAt || row.withdrawnAt) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={showRemoved}
                      onChange={(e) => setShowRemoved(e.target.checked)}
                    />
                    {copy.showRemoved}
                  </label>
                )}
                <ul className="editor-items">
                  {entries
                    .filter(
                      (row) =>
                        showRemoved || !(row.archivedAt || row.withdrawnAt),
                    )
                    .map((entry) => {
                      const translation =
                        entry.translations.find((t) => t.locale === locale) ??
                        entry.translations[0];
                      const revision =
                        translation?.publishedRevision ??
                        translation?.revisions[0];
                      const name =
                        revision?.title ||
                        revision?.authorName ||
                        copy.untitled;
                      return (
                        <li key={entry.id}>
                          <button
                            aria-label={name}
                            aria-describedby={"editor-status-" + entry.id}
                            aria-current={
                              entry.id === selected?.id ? "true" : undefined
                            }
                            type="button"
                            onClick={() =>
                              canLeave() &&
                              void run(async () =>
                                setSelected(
                                  await request<Entry>(`/${kind}/${entry.id}`),
                                ),
                              )
                            }
                          >
                            {name}
                            <small id={"editor-status-" + entry.id}>
                              {translation?.locale.toUpperCase()}{" "}
                              {translation?.publishedRevisionId
                                ? copy.published
                                : copy.draft}
                              {entry.archivedAt && " · " + copy.archived}
                              {entry.withdrawnAt && " · " + copy.withdrawn}
                            </small>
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
                          if (!canLeave()) return;
                          await refresh(kind, selected.id);
                        })
                      }
                    >
                      {copy.reload}
                    </button>
                    {kind === "testimonials" && (
                      <div className="editor-actions">
                        {[-1, 1].map((by) => (
                          <button
                            key={by}
                            type="button"
                            disabled={
                              !entries[
                                entries.findIndex(
                                  (row) => row.id === selected.id,
                                ) + by
                              ]
                            }
                            onClick={() =>
                              void run(async () => {
                                const ids = entries.map((row) => row.id);
                                const at = ids.indexOf(selected.id);
                                [ids[at], ids[at + by]] = [
                                  ids[at + by],
                                  ids[at],
                                ];
                                await request(
                                  "/order/testimonial",
                                  {
                                    expected: entries.map(
                                      ({ id, version }) => ({ id, version }),
                                    ),
                                    ids,
                                  },
                                  "PUT",
                                );
                                await refresh(kind, selected.id);
                              })
                            }
                          >
                            {by < 0 ? copy.up : copy.down}
                          </button>
                        ))}
                      </div>
                    )}
                    <EntryEditor
                      onDirty={setDirty}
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
