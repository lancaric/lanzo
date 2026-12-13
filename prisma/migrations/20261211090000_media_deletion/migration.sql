BEGIN;

-- Serialize new references with the transition to deleting. Existing references
-- are also protected by restrictive foreign keys at final row deletion.
CREATE FUNCTION lanzo_check_media_attachment() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE asset_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'project_revision_media' THEN asset_id := NEW.media_asset_id;
  ELSE asset_id := NEW.portrait_media_id;
  END IF;
  IF asset_id IS NOT NULL THEN
    -- A row write makes a concurrent serializable remover retry its usage snapshot.
    UPDATE media_asset SET updated_at = statement_timestamp() WHERE id = asset_id AND state <> 'deleting';
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Media unavailable'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER project_media_attachment BEFORE INSERT OR UPDATE OF media_asset_id ON project_revision_media
FOR EACH ROW EXECUTE FUNCTION lanzo_check_media_attachment();
CREATE TRIGGER testimonial_media_attachment BEFORE INSERT OR UPDATE OF portrait_media_id ON testimonial_revision
FOR EACH ROW EXECUTE FUNCTION lanzo_check_media_attachment();

CREATE FUNCTION lanzo_check_media_deletion_state() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.state = 'deleting' AND NEW.state <> 'deleting' THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Media removal is in progress';
  END IF;
  IF OLD.state <> 'deleting' AND NEW.state = 'deleting' AND (
    EXISTS (SELECT FROM project_revision_media WHERE media_asset_id = OLD.id) OR
    EXISTS (SELECT FROM testimonial_revision WHERE portrait_media_id = OLD.id)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Media is still used';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER media_deletion_state_guard BEFORE UPDATE OF state ON media_asset
FOR EACH ROW EXECUTE FUNCTION lanzo_check_media_deletion_state();

CREATE FUNCTION lanzo_check_media_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.state <> 'deleting' THEN RAISE EXCEPTION USING ERRCODE = 'LZ409', MESSAGE = 'Media cleanup required'; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER media_delete_guard BEFORE DELETE ON media_asset FOR EACH ROW EXECUTE FUNCTION lanzo_check_media_delete();
GRANT DELETE ON media_asset TO lanzo_app;
COMMIT;
