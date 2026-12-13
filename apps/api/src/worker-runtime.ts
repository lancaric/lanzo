import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { httpServerHandler } from "cloudflare:node";
import { canonicalOrigin, siteModes } from "@lanzo/shared";
import type { SiteMode } from "@lanzo/shared";
import express from "express";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { ApiError } from "./api-error.ts";
import { configureApp } from "./app.ts";
import type { WebRuntime } from "./app.ts";
import {
  checkStagingDatabase,
  createWorkerDatabase,
  probeApexDatabase,
} from "./database/worker.ts";
import type { WorkerDatabase } from "./database/worker.ts";
import { assetPath, serveWorkerAsset } from "./worker-assets.ts";
import type { WorkerAssets } from "./worker-assets.ts";

type WorkerRequest = Readonly<{ id: string; database: WorkerDatabase }>;
type WorkerContext = { waitUntil(task: Promise<unknown>): void };
const requests = new AsyncLocalStorage<WorkerRequest>();
export const getWorkerRequest = () => requests.getStore();

const bindings = z
  .object({
    LANZO_SITE_MODE: z.enum(siteModes),
    LANZO_WORKER_ORIGIN: z.url({ protocol: /^https?$/ }),
    LANZO_STAGING_PASSWORD: z.string().min(24).optional(),
    LANZO_APEX_STAGE_DB_PROBE: z.literal("1").optional(),
    LANZO_APEX_DB_PROBE_TOKEN: z.string().optional(),
    HYPERDRIVE: z
      .custom<{ connectionString: string }>(
        (value) =>
          typeof (value as { connectionString?: unknown } | undefined)
            ?.connectionString === "string",
      )
      .optional(),
    ASSETS: z
      .custom<{ fetch(request: Request): Promise<Response> }>(
        (value) =>
          typeof (value as { fetch?: unknown } | undefined)?.fetch ===
          "function",
      )
      .optional(),
  })
  .refine(({ LANZO_WORKER_ORIGIN: origin, LANZO_SITE_MODE: mode }) => {
    if (!URL.canParse(origin)) return false;
    const url = new URL(origin);
    if (url.origin !== origin || url.username || url.password) return false;
    return (
      url.protocol === "https:" ||
      (mode === "local" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    );
  })
  .refine(
    ({ LANZO_SITE_MODE, LANZO_STAGING_PASSWORD }) =>
      LANZO_SITE_MODE !== "staging" || Boolean(LANZO_STAGING_PASSWORD),
  )
  .refine(
    ({ LANZO_APEX_STAGE_DB_PROBE, LANZO_SITE_MODE, LANZO_WORKER_ORIGIN }) =>
      !LANZO_APEX_STAGE_DB_PROBE ||
      (LANZO_SITE_MODE === "public" && LANZO_WORKER_ORIGIN === canonicalOrigin),
  );

function failure(status: number, message: string) {
  return new Response(message, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}

function authorizeApexProbe(request: Request, token: string | undefined) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const supplied = /^Bearer ([a-f0-9]{64})$/i.exec(
    request.headers.get("Authorization") ?? "",
  )?.[1];
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return !!supplied && timingSafeEqual(digest(supplied), digest(token));
}

export function createWorker(
  web: (mode: SiteMode) => WebRuntime,
  adminApi?: RequestHandler,
  staticFiles?: { manifest: WorkerAssets; preview: boolean },
  mountAdminPages?: (app: Express, web: WebRuntime) => void,
) {
  const app = express();
  app.set("env", "production");
  const bridge = httpServerHandler(createServer(app));
  let ready: Promise<void> | undefined;

  return {
    async fetch(request: Request, env: unknown, ctx: WorkerContext) {
      const settings = bindings.safeParse(env);
      if (!settings.success) return failure(503, "Worker unavailable");
      const {
        LANZO_WORKER_ORIGIN,
        LANZO_SITE_MODE,
        LANZO_STAGING_PASSWORD,
        LANZO_APEX_STAGE_DB_PROBE,
        LANZO_APEX_DB_PROBE_TOKEN,
        HYPERDRIVE,
        ASSETS,
      } = settings.data;
      const url = new URL(request.url);
      if (url.origin !== LANZO_WORKER_ORIGIN) {
        return failure(404, "Not found");
      }
      if (
        staticFiles &&
        staticFiles.preview !== (LANZO_SITE_MODE !== "public")
      ) {
        return failure(503, "Worker unavailable");
      }

      try {
        const probe =
          LANZO_APEX_STAGE_DB_PROBE === "1" &&
          (url.pathname === "/api/health/database" ||
            url.pathname === "/api/health/database/timeout");
        if (
          probe &&
          (request.method !== "GET" ||
            !authorizeApexProbe(request, LANZO_APEX_DB_PROBE_TOKEN))
        ) {
          return failure(404, "Not found");
        }
        if (staticFiles && assetPath(url.pathname)) {
          return await serveWorkerAsset(
            request,
            url.pathname,
            staticFiles.manifest,
            ASSETS,
            LANZO_SITE_MODE,
            LANZO_STAGING_PASSWORD,
          );
        }
        ready ??= configureApp(app, {
          siteMode: LANZO_SITE_MODE,
          stagingPassword: LANZO_STAGING_PASSWORD,
          cacheRedirects: true,
          configureWeb: () => web(LANZO_SITE_MODE),
          adminApi,
          mountAdminPages,
          databaseReadiness:
            LANZO_SITE_MODE === "staging"
              ? async (_req, res) => {
                  const scope = getWorkerRequest();
                  if (!scope) throw new ApiError(503, "database_unavailable");
                  await scope.database.run(checkStagingDatabase);
                  res
                    .set("Cache-Control", "no-store")
                    .json({ status: "ready" });
                }
              : undefined,
          requestContext(_req, res, next) {
            const scope = getWorkerRequest();
            if (!scope) {
              res.set("Cache-Control", "no-store");
              next(new ApiError(503, "request_context_unavailable"));
              return;
            }
            res.locals.workerRequest = scope;
            next();
          },
        });
        await ready;
        const signal = request.signal;
        const database = createWorkerDatabase(
          HYPERDRIVE?.connectionString,
          signal,
        );
        const scope = Object.freeze({
          id: crypto.randomUUID(),
          database: database.access,
        });
        let finalized = false;
        const finalize = () => {
          if (finalized) return;
          finalized = true;
          ctx.waitUntil(database.close());
        };
        signal.addEventListener("abort", finalize, { once: true });
        try {
          if (probe) {
            try {
              await database.access.run((db) =>
                probeApexDatabase(
                  db,
                  scope.id,
                  url.pathname.endsWith("/timeout"),
                ),
              );
              return Response.json(
                { status: "ready" },
                {
                  headers: {
                    "Cache-Control": "private, no-store",
                    "X-Robots-Tag": "noindex",
                    "X-Content-Type-Options": "nosniff",
                  },
                },
              );
            } catch (error) {
              return failure(
                503,
                error instanceof ApiError && error.code === "statement_timeout"
                  ? "statement_timeout"
                  : "database_unavailable",
              );
            }
          }
          return await requests.run(scope, () => bridge.fetch(request));
        } finally {
          signal.removeEventListener("abort", finalize);
          finalize();
        }
      } catch {
        console.error("Worker request failed");
        return failure(503, "Worker unavailable");
      }
    },
  };
}
