BEGIN;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO lanzo_app, lanzo_revision_writer, lanzo_purge_writer, lanzo_purge_operator;
-- Required for function ownership transfer. Revoked again at the end.
GRANT CREATE ON SCHEMA public TO lanzo_revision_writer, lanzo_purge_writer;

ALTER TABLE category ADD CHECK (sort_order >= 0 AND version >= 1);
ALTER TABLE tag ADD CHECK (version >= 1);
ALTER TABLE category_translation ADD CHECK (label ~ '[^[:space:]]');
ALTER TABLE tag_translation ADD CHECK (label ~ '[^[:space:]]');
ALTER TABLE project ADD CHECK (sort_order >= 0 AND version >= 1);
ALTER TABLE testimonial ADD CHECK (sort_order >= 0 AND version >= 1);
ALTER TABLE project_translation ADD CHECK (version >= 1 AND
  (published_revision_id IS NULL) = (published_at IS NULL));
ALTER TABLE testimonial_translation ADD CHECK (version >= 1 AND
  (published_revision_id IS NULL) = (published_at IS NULL));
ALTER TABLE project_slug ADD CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE project_revision ADD CHECK (slug IS NULL OR slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CHECK (sealed_at IS NULL OR (base_published_revision_id IS NULL AND slug IS NOT NULL
    AND title ~ '[^[:space:]]' AND summary ~ '[^[:space:]]' AND body ~ '[^[:space:]]'));
ALTER TABLE testimonial_revision ADD CHECK (
  approval_revoked_at IS NULL OR (approved_at IS NOT NULL AND approval_revoked_at >= approved_at)
), ADD CHECK (sealed_at IS NULL OR (
  base_published_revision_id IS NULL AND quote_text ~ '[^[:space:]]'
  AND author_name ~ '[^[:space:]]' AND approval_reference IS NOT NULL
  AND approval_reference ~ '[^[:space:]]' AND approved_at IS NOT NULL AND approved_at <= sealed_at
));
ALTER TABLE media_asset ADD CHECK (version >= 1 AND byte_size > 0 AND width > 0 AND height > 0),
  ADD CHECK (state <> 'ready' OR (mime_type IN ('image/jpeg', 'image/png', 'image/webp')
    AND mime_type IS NOT NULL AND byte_size IS NOT NULL AND width IS NOT NULL AND height IS NOT NULL));
ALTER TABLE project_revision_media ADD CHECK (sort_order >= 0 AND (role = 'gallery' OR sort_order = 0));
ALTER TABLE admin_user ADD CHECK (identity_issuer ~ '[^[:space:]]' AND identity_subject ~ '[^[:space:]]');
ALTER TABLE admin_session ADD CHECK (octet_length(token_digest) = 32 AND
  created_at <= last_seen_at AND last_seen_at <= idle_expires_at AND idle_expires_at <= expires_at);
ALTER TABLE admin_sign_in_attempt ADD CHECK (octet_length(browser_digest) = 32);
ALTER TABLE admin_audit_log ADD CHECK (action IN (
  'create', 'update', 'draft_create', 'draft_save', 'draft_discard', 'draft_rebase',
  'publish', 'rollback', 'unpublish', 'archive', 'restore', 'reorder', 'withdraw',
  'revoke_approval', 'restrict', 'purge', 'disable', 'session_create', 'session_revoke'
)), ADD CHECK (target_entity IN (
  'project', 'project_translation', 'project_revision', 'category', 'tag', 'media_asset',
  'testimonial', 'testimonial_translation', 'testimonial_revision', 'admin_user', 'admin_session'
));

CREATE FUNCTION lanzo_guard_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.sealed_at IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'LZ403', MESSAGE = 'New revisions must be drafts';
    END IF;
    IF to_jsonb(NEW)->>'approval_revoked_at' IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'LZ403', MESSAGE = 'Revocation must use the moderation routine';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.sealed_at IS NULL OR current_user = 'lanzo_purge_writer' THEN RETURN OLD; END IF;
  ELSIF OLD.sealed_at IS NULL THEN
    IF NEW.sealed_at IS NULL OR current_user = 'lanzo_revision_writer' THEN RETURN NEW; END IF;
  ELSIF TG_TABLE_NAME = 'testimonial_revision' AND current_user = 'lanzo_revision_writer' THEN
    IF OLD.approval_revoked_at IS NULL AND NEW.approval_revoked_at IS NOT NULL
       AND (to_jsonb(NEW) - 'approval_revoked_at') = (to_jsonb(OLD) - 'approval_revoked_at') THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION USING ERRCODE = 'LZ403', MESSAGE = 'Sealed revision is immutable';
END;
$$;

CREATE TRIGGER project_revision_guard BEFORE INSERT OR UPDATE OR DELETE ON project_revision
FOR EACH ROW EXECUTE FUNCTION lanzo_guard_revision();
CREATE TRIGGER testimonial_revision_guard BEFORE INSERT OR UPDATE OR DELETE ON testimonial_revision
FOR EACH ROW EXECUTE FUNCTION lanzo_guard_revision();

-- Prisma inserts defaults explicitly. Guard protected state on INSERT as well as UPDATE.
CREATE FUNCTION lanzo_guard_new_content() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE row_data jsonb := to_jsonb(NEW);
BEGIN
  IF NEW.version <> 1 OR row_data->>'published_revision_id' IS NOT NULL OR row_data->>'published_at' IS NOT NULL
    OR row_data->>'archived_at' IS NOT NULL OR row_data->>'withdrawn_at' IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ403', MESSAGE = 'New content cannot carry a publication or moderation state';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER project_new_guard BEFORE INSERT ON project FOR EACH ROW EXECUTE FUNCTION lanzo_guard_new_content();
CREATE TRIGGER project_translation_new_guard BEFORE INSERT ON project_translation FOR EACH ROW EXECUTE FUNCTION lanzo_guard_new_content();
CREATE TRIGGER testimonial_new_guard BEFORE INSERT ON testimonial FOR EACH ROW EXECUTE FUNCTION lanzo_guard_new_content();
CREATE TRIGGER testimonial_translation_new_guard BEFORE INSERT ON testimonial_translation FOR EACH ROW EXECUTE FUNCTION lanzo_guard_new_content();

CREATE FUNCTION lanzo_guard_placement() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  revision_ids uuid[];
  revision project_revision%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN revision_ids := ARRAY[NEW.project_revision_id];
  ELSIF TG_OP = 'DELETE' THEN revision_ids := ARRAY[OLD.project_revision_id];
  ELSE revision_ids := ARRAY[OLD.project_revision_id, NEW.project_revision_id];
  END IF;
  FOR revision IN SELECT * FROM project_revision WHERE id = ANY(revision_ids) ORDER BY id FOR UPDATE LOOP
    IF revision.sealed_at IS NOT NULL AND NOT (TG_OP = 'DELETE' AND current_user = 'lanzo_purge_writer') THEN
      RAISE EXCEPTION USING ERRCODE = 'LZ403', MESSAGE = 'Sealed media placement is immutable';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER project_revision_media_guard BEFORE INSERT OR UPDATE OR DELETE ON project_revision_media
FOR EACH ROW EXECUTE FUNCTION lanzo_guard_placement();

CREATE FUNCTION lanzo_guard_ready_asset() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.mime_type IS NOT NULL AND
    (NEW.storage_key, NEW.mime_type, NEW.byte_size, NEW.width, NEW.height)
      IS DISTINCT FROM (OLD.storage_key, OLD.mime_type, OLD.byte_size, OLD.width, OLD.height) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ403', MESSAGE = 'Validated media metadata is immutable';
  END IF;
  IF OLD.state = 'ready' AND NEW.state <> 'ready' AND (
    EXISTS (
      SELECT FROM project_revision_media m JOIN project_translation t ON t.published_revision_id = m.project_revision_id
      WHERE m.media_asset_id = OLD.id
    ) OR EXISTS (
      SELECT FROM testimonial_revision r JOIN testimonial_translation t ON t.published_revision_id = r.id
      WHERE r.portrait_media_id = OLD.id
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'Unpublish dependent translations before restricting media';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER media_asset_guard BEFORE UPDATE ON media_asset
FOR EACH ROW EXECUTE FUNCTION lanzo_guard_ready_asset();

CREATE FUNCTION lanzo_assert_actor(request_actor uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM id FROM admin_user WHERE id = request_actor AND disabled_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ401', MESSAGE = 'Inactive admin'; END IF;
END;
$$;

CREATE FUNCTION lanzo_apply_project_revision(
  actor uuid, project_key uuid, lang locale, revision_key uuid, expected integer,
  expected_parent integer, expected_taxonomy jsonb, is_rollback boolean
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  parent project%ROWTYPE;
  translation project_translation%ROWTYPE;
  revision project_revision%ROWTYPE;
  category_version integer;
  taxonomy jsonb;
  stamp timestamptz := statement_timestamp();
BEGIN
  PERFORM lanzo_assert_actor(actor);
  SELECT * INTO parent FROM project WHERE id = project_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Project not found'; END IF;
  SELECT * INTO translation FROM project_translation WHERE project_id = project_key AND locale = lang FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Translation not found'; END IF;
  IF parent.version IS DISTINCT FROM expected_parent OR translation.version IS DISTINCT FROM expected THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale project or translation';
  END IF;
  SELECT * INTO revision FROM project_revision WHERE id = revision_key
    AND project_id = project_key AND locale = lang FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Revision not found'; END IF;
  IF is_rollback IS DISTINCT FROM (revision.sealed_at IS NOT NULL)
    OR (NOT is_rollback AND revision.base_published_revision_id IS DISTINCT FROM translation.published_revision_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Revision type or draft base changed';
  END IF;
  IF parent.archived_at IS NOT NULL OR parent.category_id IS NULL OR revision.slug IS NULL
    OR revision.title !~ '[^[:space:]]' OR revision.summary !~ '[^[:space:]]' OR revision.body !~ '[^[:space:]]' THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'Project publication requirements are incomplete';
  END IF;
  SELECT version INTO category_version FROM category WHERE id = parent.category_id FOR SHARE;
  PERFORM t.id FROM tag t JOIN project_tag pt ON pt.tag_id = t.id
    WHERE pt.project_id = project_key ORDER BY t.id FOR SHARE OF t;
  SELECT jsonb_build_object('category', jsonb_build_object('id', parent.category_id, 'version', category_version),
    'tags', COALESCE(jsonb_object_agg(t.id, t.version), '{}'::jsonb))
    INTO taxonomy FROM tag t JOIN project_tag pt ON pt.tag_id = t.id WHERE pt.project_id = project_key;
  IF taxonomy IS DISTINCT FROM expected_taxonomy THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale taxonomy';
  END IF;
  IF NOT EXISTS (SELECT FROM category_translation WHERE parent_id = parent.category_id AND locale = lang)
    OR EXISTS (SELECT FROM project_tag pt WHERE pt.project_id = project_key AND NOT EXISTS
      (SELECT FROM tag_translation tt WHERE tt.parent_id = pt.tag_id AND tt.locale = lang)) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'Missing localized taxonomy';
  END IF;
  PERFORM a.id FROM media_asset a WHERE a.id IN
    (SELECT media_asset_id FROM project_revision_media WHERE project_revision_id = revision_key) ORDER BY a.id FOR SHARE;
  IF NOT EXISTS (SELECT FROM project_revision_media WHERE project_revision_id = revision_key AND role = 'cover')
    OR EXISTS (SELECT FROM project_revision_media m JOIN media_asset a ON a.id = m.media_asset_id
      WHERE m.project_revision_id = revision_key AND (a.state <> 'ready' OR m.alt_text !~ '[^[:space:]]')) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'Unready media or missing alt text';
  END IF;
  IF NOT is_rollback THEN
    INSERT INTO project_slug(locale, slug, project_id) VALUES (lang, revision.slug, project_key) ON CONFLICT DO NOTHING;
  END IF;
  IF NOT EXISTS (SELECT FROM project_slug WHERE locale = lang AND slug = revision.slug AND project_id = project_key) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Slug is reserved';
  END IF;
  IF NOT is_rollback THEN
    UPDATE project_revision SET sealed_at = stamp, base_published_revision_id = NULL WHERE id = revision_key;
  END IF;
  UPDATE project_translation SET published_revision_id = revision_key, published_at = stamp,
    updated_at = stamp, version = version + 1 WHERE project_id = project_key AND locale = lang;
  INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id, locale)
    VALUES (actor, CASE WHEN is_rollback THEN 'rollback' ELSE 'publish' END, 'project_revision', revision_key, lang);
  RETURN expected + 1;
END;
$$;

CREATE FUNCTION lanzo_apply_testimonial_revision(
  actor uuid, testimonial_key uuid, lang locale, revision_key uuid, expected integer,
  expected_parent integer, is_rollback boolean
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  parent testimonial%ROWTYPE;
  translation testimonial_translation%ROWTYPE;
  revision testimonial_revision%ROWTYPE;
  portrait_state media_state;
  stamp timestamptz := statement_timestamp();
BEGIN
  PERFORM lanzo_assert_actor(actor);
  SELECT * INTO parent FROM testimonial WHERE id = testimonial_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Testimonial not found'; END IF;
  SELECT * INTO translation FROM testimonial_translation WHERE testimonial_id = testimonial_key AND locale = lang FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Translation not found'; END IF;
  IF parent.version IS DISTINCT FROM expected_parent OR translation.version IS DISTINCT FROM expected THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale testimonial or translation';
  END IF;
  SELECT * INTO revision FROM testimonial_revision WHERE id = revision_key
    AND testimonial_id = testimonial_key AND locale = lang FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Revision not found'; END IF;
  IF is_rollback IS DISTINCT FROM (revision.sealed_at IS NOT NULL)
    OR (NOT is_rollback AND revision.base_published_revision_id IS DISTINCT FROM translation.published_revision_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Revision type or draft base changed';
  END IF;
  IF revision.quote_text !~ '[^[:space:]]' OR revision.author_name !~ '[^[:space:]]'
    OR revision.approved_at IS NULL OR revision.approved_at > stamp
    OR revision.approval_reference IS NULL OR revision.approval_reference !~ '[^[:space:]]'
    OR revision.approval_revoked_at IS NOT NULL
    OR (parent.withdrawn_at IS NOT NULL AND (is_rollback OR revision.approved_at <= parent.withdrawn_at)) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'Testimonial approval is incomplete or withdrawn';
  END IF;
  IF revision.portrait_media_id IS NOT NULL THEN
    SELECT state INTO portrait_state FROM media_asset WHERE id = revision.portrait_media_id FOR SHARE;
    IF portrait_state IS DISTINCT FROM 'ready'::media_state THEN
      RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'Portrait is not ready';
    END IF;
  END IF;
  IF NOT is_rollback THEN
    UPDATE testimonial_revision SET sealed_at = stamp, base_published_revision_id = NULL WHERE id = revision_key;
  END IF;
  IF parent.withdrawn_at IS NOT NULL THEN
    UPDATE testimonial SET withdrawn_at = NULL, version = version + 1, updated_at = stamp WHERE id = testimonial_key;
  END IF;
  UPDATE testimonial_translation SET published_revision_id = revision_key, published_at = stamp,
    updated_at = stamp, version = version + 1 WHERE testimonial_id = testimonial_key AND locale = lang;
  INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id, locale)
    VALUES (actor, CASE WHEN is_rollback THEN 'rollback' ELSE 'publish' END, 'testimonial_revision', revision_key, lang);
  RETURN expected + 1;
END;
$$;

CREATE FUNCTION lanzo_revoke_testimonial(
  actor uuid, testimonial_key uuid, expected_parent integer, expected_locales jsonb, revision_key uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  parent testimonial%ROWTYPE;
  reviewed jsonb;
  lang locale;
  stamp timestamptz := statement_timestamp();
BEGIN
  PERFORM lanzo_assert_actor(actor);
  SELECT * INTO parent FROM testimonial WHERE id = testimonial_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Testimonial not found'; END IF;
  IF parent.version IS DISTINCT FROM expected_parent THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale testimonial';
  END IF;
  PERFORM locale FROM testimonial_translation WHERE testimonial_id = testimonial_key ORDER BY locale FOR UPDATE;
  SELECT COALESCE(jsonb_object_agg(locale, version), '{}'::jsonb) INTO reviewed
    FROM testimonial_translation WHERE testimonial_id = testimonial_key;
  IF reviewed IS DISTINCT FROM expected_locales THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale testimonial translations';
  END IF;
  IF revision_key IS NULL THEN
    UPDATE testimonial_revision SET approval_revoked_at = stamp
      WHERE testimonial_id = testimonial_key AND approved_at IS NOT NULL AND approval_revoked_at IS NULL;
    UPDATE testimonial_translation SET published_revision_id = NULL, published_at = NULL, updated_at = stamp, version = version + 1
      WHERE testimonial_id = testimonial_key;
    UPDATE testimonial SET withdrawn_at = stamp, updated_at = stamp, version = version + 1 WHERE id = testimonial_key;
    INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id)
      VALUES (actor, 'withdraw', 'testimonial', testimonial_key);
  ELSE
    UPDATE testimonial_revision SET approval_revoked_at = stamp
      WHERE id = revision_key AND testimonial_id = testimonial_key
        AND approved_at IS NOT NULL AND approval_revoked_at IS NULL RETURNING locale INTO lang;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'No active approval to revoke'; END IF;
    UPDATE testimonial_translation SET
      published_revision_id = CASE WHEN published_revision_id = revision_key THEN NULL ELSE published_revision_id END,
      published_at = CASE WHEN published_revision_id = revision_key THEN NULL ELSE published_at END,
      updated_at = stamp, version = version + 1 WHERE testimonial_id = testimonial_key AND locale = lang;
    INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id, locale)
      VALUES (actor, 'revoke_approval', 'testimonial_revision', revision_key, lang);
  END IF;
END;
$$;

CREATE FUNCTION lanzo_unpublish(
  actor uuid, entity text, entity_key uuid, lang locale, expected integer
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM lanzo_assert_actor(actor);
  IF entity = 'project_translation' THEN
    PERFORM id FROM project WHERE id = entity_key FOR UPDATE;
    UPDATE project_translation SET published_revision_id = NULL, published_at = NULL,
      updated_at = statement_timestamp(), version = version + 1
      WHERE project_id = entity_key AND locale = lang AND version = expected;
  ELSIF entity = 'testimonial_translation' THEN
    PERFORM id FROM testimonial WHERE id = entity_key FOR UPDATE;
    UPDATE testimonial_translation SET published_revision_id = NULL, published_at = NULL,
      updated_at = statement_timestamp(), version = version + 1
      WHERE testimonial_id = entity_key AND locale = lang AND version = expected;
  ELSE
    RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'Unsupported translation type';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale or missing translation'; END IF;
  INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id, locale)
    VALUES (actor, 'unpublish', entity, entity_key, lang);
  RETURN expected + 1;
END;
$$;

CREATE FUNCTION lanzo_archive_project(
  actor uuid, project_key uuid, expected integer, expected_locales jsonb, archive boolean
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE reviewed jsonb;
BEGIN
  PERFORM lanzo_assert_actor(actor);
  PERFORM id FROM project WHERE id = project_key AND version = expected FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale or missing project'; END IF;
  PERFORM locale FROM project_translation WHERE project_id = project_key ORDER BY locale FOR UPDATE;
  SELECT COALESCE(jsonb_object_agg(locale, version), '{}'::jsonb) INTO reviewed
    FROM project_translation WHERE project_id = project_key;
  IF reviewed IS DISTINCT FROM expected_locales THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale project translations';
  END IF;
  IF archive THEN
    UPDATE project_translation SET published_revision_id = NULL, published_at = NULL,
      updated_at = statement_timestamp(), version = version + 1
      WHERE project_id = project_key AND published_revision_id IS NOT NULL;
  END IF;
  UPDATE project SET archived_at = CASE WHEN archive THEN statement_timestamp() END,
    updated_at = statement_timestamp(), version = version + 1 WHERE id = project_key;
  INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id)
    VALUES (actor, CASE WHEN archive THEN 'archive' ELSE 'restore' END, 'project', project_key);
  RETURN expected + 1;
END;
$$;

CREATE FUNCTION lanzo_restrict_asset(
  actor uuid, asset_key uuid, expected integer, expected_translations jsonb
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE reviewed jsonb;
BEGIN
  PERFORM lanzo_assert_actor(actor);
  PERFORM id FROM media_asset WHERE id = asset_key AND version = expected FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale or missing asset'; END IF;
  PERFORM t.project_id FROM project_translation t WHERE EXISTS
    (SELECT FROM project_revision_media m WHERE m.project_revision_id = t.published_revision_id AND m.media_asset_id = asset_key)
    ORDER BY t.project_id, t.locale FOR UPDATE;
  PERFORM t.testimonial_id FROM testimonial_translation t JOIN testimonial_revision r ON r.id = t.published_revision_id
    WHERE r.portrait_media_id = asset_key ORDER BY t.testimonial_id, t.locale FOR UPDATE OF t;
  SELECT COALESCE(jsonb_object_agg(key, version), '{}'::jsonb) INTO reviewed FROM (
    SELECT 'project:' || t.project_id || ':' || t.locale AS key, t.version
    FROM project_translation t WHERE EXISTS (
      SELECT FROM project_revision_media m WHERE m.project_revision_id = t.published_revision_id AND m.media_asset_id = asset_key
    )
    UNION ALL
    SELECT 'testimonial:' || t.testimonial_id || ':' || t.locale, t.version
    FROM testimonial_translation t JOIN testimonial_revision r ON r.id = t.published_revision_id
    WHERE r.portrait_media_id = asset_key
  ) AS affected;
  IF reviewed IS DISTINCT FROM expected_translations THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale media references';
  END IF;
  UPDATE project_translation t SET published_revision_id = NULL, published_at = NULL,
    updated_at = statement_timestamp(), version = t.version + 1
    WHERE EXISTS (SELECT FROM project_revision_media m WHERE m.project_revision_id = t.published_revision_id AND m.media_asset_id = asset_key);
  UPDATE testimonial_translation t SET published_revision_id = NULL, published_at = NULL,
    updated_at = statement_timestamp(), version = t.version + 1 FROM testimonial_revision r
    WHERE r.id = t.published_revision_id AND r.portrait_media_id = asset_key;
  UPDATE media_asset SET state = 'restricted', version = version + 1, updated_at = statement_timestamp() WHERE id = asset_key;
  INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id)
    VALUES (actor, 'restrict', 'media_asset', asset_key);
  RETURN expected + 1;
END;
$$;

CREATE FUNCTION lanzo_disable_admin(actor uuid, account_key uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE stamp timestamptz := statement_timestamp();
BEGIN
  PERFORM lanzo_assert_actor(actor);
  UPDATE admin_user SET disabled_at = stamp, updated_at = stamp WHERE id = account_key AND disabled_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Active account not found'; END IF;
  WITH revoked AS (
    UPDATE admin_session SET revoked_at = stamp WHERE admin_user_id = account_key AND revoked_at IS NULL RETURNING id
  )
  INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id)
    SELECT actor, 'session_revoke', 'admin_session', id FROM revoked;
  INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id)
    VALUES (actor, 'disable', 'admin_user', account_key);
END;
$$;

CREATE FUNCTION lanzo_purge_revision(
  actor uuid, entity text, revision_key uuid, expected integer, discard_dependent_draft boolean
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  parent_key uuid;
  lang locale;
  draft_key uuid;
BEGIN
  PERFORM lanzo_assert_actor(actor);
  IF entity = 'project_revision' THEN
    SELECT project_id, locale INTO parent_key, lang FROM project_revision WHERE id = revision_key AND sealed_at IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Snapshot not found'; END IF;
    PERFORM id FROM project WHERE id = parent_key FOR UPDATE;
    PERFORM 1 FROM project_translation WHERE project_id = parent_key AND locale = lang AND version = expected FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale project translation'; END IF;
    SELECT id INTO draft_key FROM project_revision WHERE base_published_revision_id = revision_key FOR UPDATE;
    IF draft_key IS NOT NULL THEN
      IF discard_dependent_draft IS DISTINCT FROM true THEN
        RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Resolve the dependent draft first';
      END IF;
      DELETE FROM project_revision WHERE id = draft_key;
    END IF;
    UPDATE project_translation SET
      published_revision_id = CASE WHEN published_revision_id = revision_key THEN NULL ELSE published_revision_id END,
      published_at = CASE WHEN published_revision_id = revision_key THEN NULL ELSE published_at END,
      updated_at = statement_timestamp(), version = version + 1
      WHERE project_id = parent_key AND locale = lang;
    DELETE FROM project_revision_media WHERE project_revision_id = revision_key;
    DELETE FROM project_revision WHERE id = revision_key;
  ELSIF entity = 'testimonial_revision' THEN
    SELECT testimonial_id, locale INTO parent_key, lang FROM testimonial_revision WHERE id = revision_key AND sealed_at IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ404', MESSAGE = 'Snapshot not found'; END IF;
    PERFORM id FROM testimonial WHERE id = parent_key FOR UPDATE;
    PERFORM 1 FROM testimonial_translation WHERE testimonial_id = parent_key AND locale = lang AND version = expected FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Stale testimonial translation'; END IF;
    SELECT id INTO draft_key FROM testimonial_revision WHERE base_published_revision_id = revision_key FOR UPDATE;
    IF draft_key IS NOT NULL THEN
      IF discard_dependent_draft IS DISTINCT FROM true THEN
        RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Resolve the dependent draft first';
      END IF;
      DELETE FROM testimonial_revision WHERE id = draft_key;
    END IF;
    UPDATE testimonial_translation SET
      published_revision_id = CASE WHEN published_revision_id = revision_key THEN NULL ELSE published_revision_id END,
      published_at = CASE WHEN published_revision_id = revision_key THEN NULL ELSE published_at END,
      updated_at = statement_timestamp(), version = version + 1
      WHERE testimonial_id = parent_key AND locale = lang;
    DELETE FROM testimonial_revision WHERE id = revision_key;
  ELSE
    RAISE EXCEPTION USING ERRCODE = 'LZ422', MESSAGE = 'Unsupported snapshot type';
  END IF;
  IF draft_key IS NOT NULL THEN
    INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id, locale)
      VALUES (actor, 'draft_discard', entity, draft_key, lang);
  END IF;
  INSERT INTO admin_audit_log(actor_admin_id, action, target_entity, target_id, locale)
    VALUES (actor, 'purge', entity, revision_key, lang);
END;
$$;

-- Table grants keep publication pointers, slug history, sealing and revocation out of ordinary DML.
GRANT SELECT, INSERT, UPDATE, DELETE ON category, category_translation, tag, tag_translation, project_tag,
  project_revision_media, admin_session, admin_sign_in_attempt TO lanzo_app;
GRANT SELECT, INSERT ON project, testimonial, project_translation, testimonial_translation,
  project_revision, testimonial_revision, media_asset TO lanzo_app;
GRANT SELECT ON project_slug, admin_user, admin_audit_log TO lanzo_app;
GRANT UPDATE(updated_at) ON admin_user TO lanzo_app;
GRANT INSERT ON admin_audit_log TO lanzo_app;
GRANT UPDATE(category_id, sort_order, version, updated_at) ON project TO lanzo_app;
GRANT UPDATE(sort_order, version, updated_at) ON testimonial TO lanzo_app;
GRANT UPDATE(version, updated_at) ON project_translation, testimonial_translation TO lanzo_app;
GRANT UPDATE(base_published_revision_id, slug, title, summary, body, seo_title, seo_description, updated_at)
  ON project_revision TO lanzo_app;
GRANT UPDATE(base_published_revision_id, quote_text, author_name, author_context,
  portrait_media_id, approved_at, approval_reference, updated_at) ON testimonial_revision TO lanzo_app;
GRANT UPDATE(state, mime_type, byte_size, width, height, version, updated_at) ON media_asset TO lanzo_app;
GRANT DELETE ON project_revision, testimonial_revision TO lanzo_app;

GRANT SELECT ON project, project_translation, project_revision, project_slug, project_revision_media,
  category, category_translation, tag, tag_translation, project_tag, media_asset,
  testimonial, testimonial_translation, testimonial_revision, admin_user, admin_session TO lanzo_revision_writer;
GRANT INSERT ON project_slug, admin_audit_log TO lanzo_revision_writer;
GRANT UPDATE(archived_at, version, updated_at) ON project TO lanzo_revision_writer;
GRANT UPDATE(withdrawn_at, version, updated_at) ON testimonial TO lanzo_revision_writer;
GRANT UPDATE(published_revision_id, published_at, version, updated_at) ON project_translation, testimonial_translation TO lanzo_revision_writer;
GRANT UPDATE(sealed_at, base_published_revision_id) ON project_revision TO lanzo_revision_writer;
GRANT UPDATE(sealed_at, base_published_revision_id, approval_revoked_at) ON testimonial_revision TO lanzo_revision_writer;
GRANT UPDATE(state, version, updated_at) ON media_asset TO lanzo_revision_writer;
GRANT UPDATE(updated_at) ON category, tag, admin_user TO lanzo_revision_writer;
GRANT UPDATE(disabled_at) ON admin_user TO lanzo_revision_writer;
GRANT UPDATE(revoked_at) ON admin_session TO lanzo_revision_writer;

GRANT SELECT ON project, project_translation, project_revision, project_revision_media, testimonial,
  testimonial_translation, testimonial_revision, admin_user TO lanzo_purge_writer;
GRANT INSERT ON admin_audit_log TO lanzo_purge_writer;
GRANT DELETE ON project_revision, project_revision_media, testimonial_revision TO lanzo_purge_writer;
GRANT UPDATE(updated_at) ON project, project_revision, testimonial, testimonial_revision, admin_user TO lanzo_purge_writer;
GRANT UPDATE(published_revision_id, published_at, version, updated_at) ON project_translation, testimonial_translation TO lanzo_purge_writer;

ALTER FUNCTION lanzo_apply_project_revision(uuid, uuid, locale, uuid, integer, integer, jsonb, boolean) OWNER TO lanzo_revision_writer;
ALTER FUNCTION lanzo_apply_testimonial_revision(uuid, uuid, locale, uuid, integer, integer, boolean) OWNER TO lanzo_revision_writer;
ALTER FUNCTION lanzo_revoke_testimonial(uuid, uuid, integer, jsonb, uuid) OWNER TO lanzo_revision_writer;
ALTER FUNCTION lanzo_unpublish(uuid, text, uuid, locale, integer) OWNER TO lanzo_revision_writer;
ALTER FUNCTION lanzo_archive_project(uuid, uuid, integer, jsonb, boolean) OWNER TO lanzo_revision_writer;
ALTER FUNCTION lanzo_restrict_asset(uuid, uuid, integer, jsonb) OWNER TO lanzo_revision_writer;
ALTER FUNCTION lanzo_disable_admin(uuid, uuid) OWNER TO lanzo_revision_writer;
ALTER FUNCTION lanzo_purge_revision(uuid, text, uuid, integer, boolean) OWNER TO lanzo_purge_writer;

REVOKE ALL ON FUNCTION
  lanzo_assert_actor(uuid),
  lanzo_apply_project_revision(uuid, uuid, locale, uuid, integer, integer, jsonb, boolean),
  lanzo_apply_testimonial_revision(uuid, uuid, locale, uuid, integer, integer, boolean),
  lanzo_revoke_testimonial(uuid, uuid, integer, jsonb, uuid),
  lanzo_unpublish(uuid, text, uuid, locale, integer),
  lanzo_archive_project(uuid, uuid, integer, jsonb, boolean),
  lanzo_restrict_asset(uuid, uuid, integer, jsonb),
  lanzo_disable_admin(uuid, uuid),
  lanzo_purge_revision(uuid, text, uuid, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lanzo_assert_actor(uuid) TO lanzo_revision_writer, lanzo_purge_writer;
GRANT EXECUTE ON FUNCTION
  lanzo_apply_project_revision(uuid, uuid, locale, uuid, integer, integer, jsonb, boolean),
  lanzo_apply_testimonial_revision(uuid, uuid, locale, uuid, integer, integer, boolean),
  lanzo_revoke_testimonial(uuid, uuid, integer, jsonb, uuid),
  lanzo_unpublish(uuid, text, uuid, locale, integer),
  lanzo_archive_project(uuid, uuid, integer, jsonb, boolean),
  lanzo_restrict_asset(uuid, uuid, integer, jsonb),
  lanzo_disable_admin(uuid, uuid) TO lanzo_app;
GRANT EXECUTE ON FUNCTION lanzo_purge_revision(uuid, text, uuid, integer, boolean) TO lanzo_purge_operator;
REVOKE CREATE ON SCHEMA public FROM lanzo_revision_writer, lanzo_purge_writer;

COMMIT;
