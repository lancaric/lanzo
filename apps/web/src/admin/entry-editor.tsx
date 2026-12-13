import { useEffect, useState } from "react";
import { projectLinkMaxLength } from "@lanzo/shared";
import type { Locale } from "@lanzo/shared";
import type { EditorCopy } from "./editor-copy";
import type {
  Action,
  Asset,
  Entry,
  ItemKind,
  Placement,
  Request,
  Revision,
  Taxonomy,
} from "./editor-types";

const localeOptions = ["sk", "en"] as const;

function optionLabel(asset: Asset) {
  return (
    (asset.width && asset.height
      ? asset.width + " × " + asset.height + " · "
      : "") + asset.id.slice(0, 8)
  );
}

function AttachedImages({
  placements,
  media,
  update,
  copy,
}: {
  placements: Placement[];
  media: Asset[];
  update: (placements: Placement[]) => void;
  copy: EditorCopy;
}) {
  const roles = {
    cover: copy.cover,
    social: copy.social,
    gallery: copy.galleryImage,
  };
  const patch = (i: number, data: Partial<Placement>) =>
    update(
      placements.map((row, index) => (index === i ? { ...row, ...data } : row)),
    );
  return (
    <fieldset>
      <legend>{copy.gallery}</legend>
      {placements.map((row, i) => (
        <div className="editor-placement" key={i}>
          {row.mediaAssetId &&
            media.some(
              (asset) =>
                asset.id === row.mediaAssetId && asset.state === "ready",
            ) && (
              <img
                src={`/api/admin/media/${row.mediaAssetId}/content`}
                alt=""
                loading="lazy"
              />
            )}
          <label>
            {copy.image}
            <select
              value={row.mediaAssetId}
              onChange={(e) => patch(i, { mediaAssetId: e.target.value })}
              required
            >
              <option value="">{copy.none}</option>
              {media
                .filter(
                  (asset) =>
                    asset.state === "ready" || asset.id === row.mediaAssetId,
                )
                .map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {optionLabel(asset)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {copy.role}
            <select
              value={row.role}
              onChange={(e) =>
                patch(i, { role: e.target.value as Placement["role"] })
              }
            >
              {Object.entries(roles).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {copy.alt}
            <input
              maxLength={500}
              value={row.altText}
              onChange={(e) => patch(i, { altText: e.target.value })}
            />
          </label>
          <label>
            {copy.caption}
            <input
              maxLength={1000}
              value={row.caption ?? ""}
              onChange={(e) => patch(i, { caption: e.target.value || null })}
            />
          </label>
          <div className="editor-actions">
            <button
              type="button"
              disabled={i === 0}
              onClick={() => {
                const rows = placements.slice();
                [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
                update(rows);
              }}
            >
              {copy.up}
            </button>
            <button
              type="button"
              disabled={i === placements.length - 1}
              onClick={() => {
                const rows = placements.slice();
                [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]];
                update(rows);
              }}
            >
              {copy.down}
            </button>
            <button
              type="button"
              onClick={() =>
                update(placements.filter((_, index) => index !== i))
              }
            >
              {copy.remove}
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        disabled={
          placements.length >= 32 ||
          !media.some((asset) => asset.state === "ready")
        }
        onClick={() =>
          update([
            ...placements,
            {
              mediaAssetId: "",
              role: placements.length ? "gallery" : "cover",
              altText: "",
              caption: null,
              sortOrder: 0,
            },
          ])
        }
      >
        {copy.addImage}
      </button>
    </fieldset>
  );
}

function DraftForm({
  draft,
  project,
  media,
  copy,
  save,
  onEdit,
}: {
  draft: Revision;
  project: boolean;
  media: Asset[];
  copy: EditorCopy;
  save: (payload: unknown) => void;
  onEdit: () => void;
}) {
  const [working, setWorking] = useState(draft);
  const edit = (key: keyof Revision, value: string | boolean | null) => {
    onEdit();
    setWorking((row) => ({
      ...row,
      ...(!project && key !== "approvalReference"
        ? { approvalReference: null }
        : {}),
      [key]: value,
    }));
  };
  const field = (
    key: keyof Revision,
    label: string,
    maxLength: number,
    area = false,
  ) => (
    <label>
      {label}
      {area ? (
        <textarea
          rows={key === "body" ? 9 : 3}
          maxLength={maxLength}
          value={String(working[key] ?? "")}
          onChange={(e) => edit(key, e.target.value)}
        />
      ) : (
        <input
          maxLength={maxLength}
          value={String(working[key] ?? "")}
          onChange={(e) => edit(key, e.target.value)}
        />
      )}
    </label>
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save(
          project
            ? {
                title: working.title ?? "",
                slug: working.slug?.trim() || null,
                summary: working.summary ?? "",
                body: working.body ?? "",
                seoTitle: working.seoTitle?.trim() || null,
                seoDescription: working.seoDescription?.trim() || null,
                showLiveDemo: working.showLiveDemo ?? false,
                liveDemoUrl: working.liveDemoUrl?.trim() || null,
                showGitHub: working.showGitHub ?? false,
                githubUrl: working.githubUrl?.trim() || null,
                placements: (working.placements ?? []).map(
                  ({ mediaAssetId, role, altText, caption }, i) => ({
                    mediaAssetId,
                    role,
                    altText,
                    caption,
                    sortOrder: role === "gallery" ? i : 0,
                  }),
                ),
              }
            : {
                quoteText: working.quoteText ?? "",
                authorName: working.authorName ?? "",
                authorContext: working.authorContext?.trim() || null,
                portraitMediaId: working.portraitMediaId || null,
                approvalReference: working.approvalReference?.trim() || null,
              },
        );
      }}
    >
      {project ? (
        <>
          <div className="editor-fields">
            {field("title", copy.name, 200)}
            {field("slug", copy.slug, 100)}
          </div>
          {field("summary", copy.summary, 1000, true)}
          {field("body", copy.body, 35000, true)}
          <p className="editor-hint">{copy.bodyHelp}</p>
          <div className="editor-fields">
            {field("seoTitle", copy.seoTitle, 200)}
            {field("seoDescription", copy.seoDescription, 1000)}
          </div>
          <fieldset>
            <legend>{copy.projectLinks}</legend>
            <p className="editor-hint">{copy.linksHelp}</p>
            <div className="editor-fields">
              {(
                [
                  ["showLiveDemo", "liveDemoUrl"],
                  ["showGitHub", "githubUrl"],
                ] as const
              ).map(([toggle, url]) => (
                <div className="editor-project-link" key={toggle}>
                  <label>
                    <input
                      type="checkbox"
                      checked={working[toggle] ?? false}
                      onChange={(event) => edit(toggle, event.target.checked)}
                    />
                    {copy[toggle]}
                  </label>
                  <label>
                    {copy[url]}
                    <input
                      type="url"
                      maxLength={projectLinkMaxLength}
                      pattern="[hH][tT][tT][pP][sS]://.+"
                      value={working[url] ?? ""}
                      required={working[toggle]}
                      onChange={(event) => edit(url, event.target.value)}
                    />
                  </label>
                </div>
              ))}
            </div>
          </fieldset>
          <AttachedImages
            placements={working.placements ?? []}
            media={media}
            update={(placements) => {
              onEdit();
              setWorking((row) => ({ ...row, placements }));
            }}
            copy={copy}
          />
        </>
      ) : (
        <>
          {field("quoteText", copy.quote, 5000, true)}
          <div className="editor-fields">
            {field("authorName", copy.author, 200)}
            {field("authorContext", copy.context, 500)}
          </div>
          <label>
            {copy.portrait}
            <select
              value={working.portraitMediaId ?? ""}
              onChange={(e) => edit("portraitMediaId", e.target.value || null)}
            >
              <option value="">{copy.none}</option>
              {media
                .filter(
                  (a) =>
                    a.state === "ready" || a.id === working.portraitMediaId,
                )
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {optionLabel(a)}
                  </option>
                ))}
            </select>
          </label>
          {field("approvalReference", copy.approval, 500)}
          <p className="editor-hint">{copy.approvalHelp}</p>
          {working.quoteText && (
            <details>
              <summary>{copy.preview}</summary>
              <blockquote>
                {working.quoteText}
                <footer>{working.authorName}</footer>
              </blockquote>
            </details>
          )}
        </>
      )}
      <button className="editor-primary" type="submit">
        {copy.saveDraft}
      </button>
    </form>
  );
}

function ProjectSettings({
  entry,
  entries,
  taxonomy,
  copy,
  request,
  run,
  refresh,
}: {
  entry: Entry;
  entries: Entry[];
  taxonomy: Taxonomy;
  copy: EditorCopy;
  request: Request;
  run: Action;
  refresh: () => Promise<void>;
}) {
  const [category, setCategory] = useState(entry.categoryId ?? "");
  const [tags, setTags] = useState(entry.tags?.map(({ tag }) => tag.id) ?? []);
  const members = (id: string | null) =>
    entries.filter((row) => (row.categoryId ?? null) === id);
  const group = members(entry.categoryId ?? null);
  const view = (rows: Entry[]) =>
    rows.map(({ id, version }) => ({ id, version }));
  const currentIndex = group.findIndex(({ id }) => id === entry.id);
  function move(by: number) {
    const ids = group.map(({ id }) => id);
    [ids[currentIndex], ids[currentIndex + by]] = [
      ids[currentIndex + by],
      ids[currentIndex],
    ];
    void run(async () => {
      await request(
        "/order/project",
        { expected: view(group), ids, categoryId: entry.categoryId ?? null },
        "PUT",
      );
      await refresh();
    });
  }
  return (
    <details className="editor-panel editor-settings">
      <summary>{copy.settings}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await request(
              `/projects/${entry.id}/settings`,
              {
                version: entry.version,
                categoryId: category || null,
                tagIds: tags,
                ...(category !== (entry.categoryId ?? "")
                  ? {
                      sourceOrder: view(group),
                      targetOrder: view(members(category || null)),
                    }
                  : {}),
              },
              "PUT",
            );
            await refresh();
          });
        }}
      >
        <label>
          {copy.category}
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">{copy.none}</option>
            {taxonomy.categories.map((term) => (
              <option key={term.id} value={term.id}>
                {term.key}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>{copy.tags}</legend>
          <div className="editor-checks">
            {taxonomy.tags.map((term) => (
              <label key={term.id}>
                <input
                  type="checkbox"
                  checked={tags.includes(term.id)}
                  onChange={(e) =>
                    setTags(
                      e.target.checked
                        ? [...tags, term.id]
                        : tags.filter((id) => id !== term.id),
                    )
                  }
                />
                {term.key}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit">{copy.apply}</button>
      </form>
      <div className="editor-actions">
        <span>{copy.order}</span>
        <button
          type="button"
          disabled={currentIndex < 1}
          onClick={() => move(-1)}
        >
          {copy.up}
        </button>
        <button
          type="button"
          disabled={currentIndex < 0 || currentIndex >= group.length - 1}
          onClick={() => move(1)}
        >
          {copy.down}
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm(copy.confirmAction))
              void run(async () => {
                await request(`/projects/${entry.id}/archive`, {
                  version: entry.version,
                  translations: Object.fromEntries(
                    entry.translations.map((translation) => [
                      translation.locale,
                      translation.version,
                    ]),
                  ),
                  archive: !entry.archivedAt,
                });
                await refresh();
              });
          }}
        >
          {entry.archivedAt ? copy.restore : copy.archive}
        </button>
      </div>
    </details>
  );
}

export function EntryEditor({
  onDirty,
  entry,
  kind,
  entries,
  media,
  taxonomy,
  copy,
  request,
  run,
  refresh,
}: {
  onDirty: (value: boolean) => void;
  entry: Entry;
  kind: ItemKind;
  entries: Entry[];
  media: Asset[];
  taxonomy: Taxonomy;
  copy: EditorCopy;
  request: Request;
  run: Action;
  refresh: () => Promise<void>;
}) {
  const [locale, setLocale] = useState<Locale>("sk");
  const [unsaved, setUnsaved] = useState<string>();
  const project = kind === "projects";
  const translation = entry.translations.find((t) => t.locale === locale);
  const draft = translation?.revisions.find((r) => !r.sealedAt);
  const draftVersion = draft && draft.id + ":" + translation?.version;
  const dirty = Boolean(draftVersion && unsaved === draftVersion);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const history = translation?.revisions.filter((r) => r.sealedAt) ?? [];
  const path = `/${kind}/${entry.id}/${locale}`;
  const parent = `/${kind}/${entry.id}`;
  const send = (endpoint: string, payload: unknown, confirm = false) => {
    if (confirm && !window.confirm(copy.confirmAction)) return;
    void run(async () => {
      await request(endpoint, payload);
      await refresh();
    });
  };
  const publish = (revisionId: string, action: "publish" | "rollback") =>
    send(
      path + "/publication",
      {
        version: translation?.version,
        parentVersion: entry.version,
        revisionId,
        action,
        ...(project && entry.category
          ? {
              taxonomy: {
                category: {
                  id: entry.category.id,
                  version: entry.category.version,
                },
                tags: Object.fromEntries(
                  (entry.tags ?? []).map(({ tag }) => [tag.id, tag.version]),
                ),
              },
            }
          : {}),
      },
      action === "rollback",
    );
  const revoke = (revisionId: string | null) =>
    send(
      parent + "/revoke",
      {
        version: entry.version,
        revisionId,
        translations: Object.fromEntries(
          entry.translations.map((t) => [t.locale, t.version]),
        ),
      },
      true,
    );
  const title =
    translation?.revisions.find(
      ({ id }) => id === translation.publishedRevisionId,
    ) ?? draft;
  return (
    <>
      <h2>{(project ? title?.title : title?.authorName) || copy.untitled}</h2>
      {project && (
        <ProjectSettings
          key={entry.version}
          {...{ entry, entries, taxonomy, copy, request, run, refresh }}
        />
      )}
      <div className="editor-panel">
        <label className="editor-locale">
          {copy.languages}
          <select
            value={locale}
            onChange={(e) => {
              if (!dirty || window.confirm(copy.leaveDraft)) {
                setUnsaved(undefined);
                setLocale(e.target.value as Locale);
              }
            }}
          >
            {localeOptions.map((language) => (
              <option key={language} value={language}>
                {language.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
        <h3>{copy.draft}</h3>
        {draft && translation ? (
          <>
            <DraftForm
              key={draftVersion}
              {...{ draft, project, media, copy }}
              onEdit={() => setUnsaved(draftVersion)}
              save={(payload) =>
                send(path + "/draft", {
                  version: translation.version,
                  draftId: draft.id,
                  copy: payload,
                })
              }
            />
            <div className="editor-actions">
              {project && (
                <a
                  href={`/admin/preview/${draft.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {copy.preview}
                </a>
              )}
              <button
                type="button"
                disabled={
                  unsaved === draftVersion ||
                  (project && !entry.category) ||
                  Boolean(draft.approvalRevokedAt) ||
                  draft.basePublishedRevisionId !==
                    translation.publishedRevisionId
                }
                onClick={() => publish(draft.id, "publish")}
              >
                {copy.publish}
              </button>
              {draft.basePublishedRevisionId !==
                translation.publishedRevisionId && (
                <button
                  type="button"
                  onClick={() =>
                    send(
                      path + "/draft-action",
                      {
                        action: "rebase",
                        version: translation.version,
                        draftId: draft.id,
                      },
                      true,
                    )
                  }
                >
                  {copy.draftBase}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  send(
                    path + "/draft-action",
                    {
                      action: "discard",
                      version: translation.version,
                      draftId: draft.id,
                    },
                    true,
                  )
                }
              >
                {copy.discard}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>{copy.noDraft}</p>
            <button
              type="button"
              onClick={() =>
                send(path + "/draft", {
                  version: translation?.version ?? 0,
                  draftId: null,
                })
              }
            >
              {copy.begin}
            </button>
          </>
        )}
      </div>
      <div className="editor-panel">
        <h3>{copy.history}</h3>
        {translation?.publishedRevisionId && (
          <button
            type="button"
            onClick={() =>
              send(path + "/unpublish", { version: translation.version }, true)
            }
          >
            {copy.unpublish}
          </button>
        )}
        {!project && !entry.withdrawnAt && (
          <button type="button" onClick={() => revoke(null)}>
            {copy.withdraw}
          </button>
        )}
        {history.length ? (
          <ul className="editor-history">
            {history.map((revision) => (
              <li key={revision.id}>
                <div>
                  <strong>
                    {project ? revision.title : revision.authorName}
                  </strong>
                  <br />
                  <time dateTime={revision.sealedAt ?? ""}>
                    {new Date(revision.sealedAt ?? "").toLocaleString(locale)}
                  </time>
                </div>
                <div className="editor-actions">
                  {project && (
                    <a
                      href={`/admin/preview/${revision.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {copy.preview}
                    </a>
                  )}
                  {revision.id === translation?.publishedRevisionId ? (
                    <span className="editor-badge">{copy.live}</span>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        Boolean(revision.approvalRevokedAt) ||
                        Boolean(entry.archivedAt) ||
                        Boolean(entry.withdrawnAt)
                      }
                      onClick={() => publish(revision.id, "rollback")}
                    >
                      {copy.rollback}
                    </button>
                  )}
                  {!project && !revision.approvalRevokedAt && (
                    <button type="button" onClick={() => revoke(revision.id)}>
                      {copy.revoke}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p>{copy.noHistory}</p>
        )}
      </div>
    </>
  );
}
