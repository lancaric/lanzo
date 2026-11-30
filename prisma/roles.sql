-- Run as the database administrator on the target environment's cluster.
-- Login roles and their secrets are provisioned separately.
DO $bootstrap$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY[
    'lanzo_app', 'lanzo_revision_writer', 'lanzo_purge_writer', 'lanzo_purge_operator'
  ]
  LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', role_name);
    END IF;
  END LOOP;
END
$bootstrap$;
