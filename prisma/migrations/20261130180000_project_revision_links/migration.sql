BEGIN;

ALTER TABLE project_revision
  ADD COLUMN show_live_demo boolean NOT NULL DEFAULT false,
  ADD COLUMN live_demo_url varchar(2048),
  ADD COLUMN show_github boolean NOT NULL DEFAULT false,
  ADD COLUMN github_url varchar(2048),
  ADD CONSTRAINT project_revision_live_demo_link CHECK (
    (NOT show_live_demo OR live_demo_url IS NOT NULL)
    AND (live_demo_url IS NULL OR live_demo_url ~ '^https://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$')
  ),
  ADD CONSTRAINT project_revision_github_link CHECK (
    (NOT show_github OR github_url IS NOT NULL)
    AND (github_url IS NULL OR github_url ~ '^https://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$')
  );

-- The existing revision trigger applies to these columns as well.
GRANT UPDATE(show_live_demo, live_demo_url, show_github, github_url)
  ON project_revision TO lanzo_app;

COMMIT;
