import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import process from "node:process";
import { setTimeout } from "node:timers/promises";

const database = "lanzo_phase5_disposable";

function command(executable, args, options = {}) {
  const result = spawnSync(executable, args, {
    encoding: "utf8",
    timeout: 90_000,
    ...options,
  });
  if (result.status !== 0)
    throw new Error(
      executable +
        " failed: " +
        (result.stderr || result.error?.message || result.stdout),
    );
  return result.stdout.trim();
}

export async function disposablePostgres(t) {
  // The test owns this container and never accepts an external database URL.
  const suffix = randomBytes(6).toString("hex");
  const container = "lanzo-phase5-" + suffix;
  const ownerPassword = randomBytes(24).toString("hex");
  command(
    "docker",
    [
      "run",
      "--rm",
      "--detach",
      "--name",
      container,
      "--publish",
      "127.0.0.1::5432",
      "--env",
      "POSTGRES_PASSWORD",
      "--env",
      "POSTGRES_DB=" + database,
      "postgres:16",
    ],
    {
      env: { ...process.env, POSTGRES_PASSWORD: ownerPassword },
    },
  );
  t.after(() => command("docker", ["stop", "--time", "2", container]));

  const psql = (input) =>
    command(
      "docker",
      [
        "exec",
        "-i",
        container,
        "psql",
        "-U",
        "postgres",
        "-d",
        database,
        "-v",
        "ON_ERROR_STOP=1",
      ],
      { input },
    );
  for (let attempt = 0; attempt < 50; attempt++) {
    const result = spawnSync(
      "docker",
      ["exec", container, "pg_isready", "-h", "127.0.0.1"],
      { timeout: 5_000 },
    );
    if (result.status === 0) break;
    if (attempt === 49)
      assert.fail("Disposable PostgreSQL did not become ready");
    await setTimeout(250);
  }
  psql(readFileSync("prisma/roles.sql", "utf8"));
  const port = command("docker", ["port", container, "5432/tcp"]).match(
    /^127\.0\.0\.1:(\d+)$/,
  )?.[1];
  assert.ok(port, "Disposable database must bind only to loopback");

  const credentials = Object.fromEntries(
    ["migrate", "app", "purge", "guest"].map((name) => [
      name,
      randomBytes(24).toString("hex"),
    ]),
  );
  psql(
    Object.entries(credentials)
      .map(
        ([name, password]) =>
          `CREATE ROLE test_${name} LOGIN PASSWORD '${password}';`,
      )
      .join("\n") +
      `
    ALTER DATABASE ${database} OWNER TO test_migrate;
    GRANT lanzo_revision_writer, lanzo_purge_writer TO test_migrate;
    GRANT lanzo_app TO test_app;
    GRANT lanzo_purge_operator TO test_purge;
  `,
  );
  const url = (name, password, target = database) =>
    `postgresql://${name}:${password}@127.0.0.1:${port}/${target}`;
  command(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    {
      env: {
        ...process.env,
        LANZO_MIGRATION_DATABASE_URL: url("test_migrate", credentials.migrate),
      },
    },
  );
  return {
    owner: url("postgres", ownerPassword),
    app: url("test_app", credentials.app),
    purge: url("test_purge", credentials.purge),
    guest: url("test_guest", credentials.guest),
    restore() {
      const target = database + "_restore";
      const archive = "/tmp/lanzo-restore-check.dump";
      const pg = (args) => command("docker", ["exec", container, ...args]);
      pg([
        "pg_dump",
        "-U",
        "postgres",
        "--format=custom",
        "--file",
        archive,
        database,
      ]);
      pg(["createdb", "-U", "postgres", "--owner=test_migrate", target]);
      pg([
        "pg_restore",
        "-U",
        "postgres",
        "--exit-on-error",
        "--dbname",
        target,
        archive,
      ]);
      return url("test_app", credentials.app, target);
    },
  };
}
