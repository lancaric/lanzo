import { databaseHandler, type RunDatabase } from "./database-handler.ts";
import express, { Router } from "express";
import type { ErrorRequestHandler } from "express";
import { z, ZodError } from "zod";
import {
  ApiError,
  serializable,
  translateDatabaseError,
} from "../database/client.ts";

import type { OidcSettings } from "./config.ts";
import { contentRoutes } from "./content-routes.ts";
import type { AdminMedia } from "./media-routes.ts";
import { mediaRoutes } from "./media-routes.ts";
import { oidcRouter } from "./oidc.ts";
import type { OidcTransport } from "./oidc.ts";
import {
  authenticate,
  csrfToken,
  endSession,
  requireCsrf,
  secureCookie,
  sessionCookie,
} from "./sessions.ts";

export function adminRouter(
  run: RunDatabase,
  origin: string,
  oidc?: OidcSettings,
  oidcTransport?: OidcTransport,
  media?: AdminMedia,
  requestLocalProvider = false,
) {
  const router = Router();
  const withDb = databaseHandler(run);
  router.use((_req, res, next) => {
    res.set({
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    });
    next();
  });
  router.use(
    "/auth",
    oidcRouter(run, origin, oidc, oidcTransport, requestLocalProvider),
  );
  router.use(
    withDb(async (database, req, res, next) => {
      const session = await authenticate(database, req);
      if (!["GET", "HEAD"].includes(req.method))
        requireCsrf(req, origin, session.raw);
      res.locals.session = session;
      next();
    }),
  );
  router.get("/session", (_req, res) => {
    const { adminId, raw } = res.locals.session as Awaited<
      ReturnType<typeof authenticate>
    >;
    res.json({ adminId, csrfToken: csrfToken(raw) });
  });
  router.post(
    "/auth/logout",
    withDb(async (database, _req, res) => {
      await endSession(database, res.locals.session);
      res.clearCookie(sessionCookie, secureCookie);
      res.sendStatus(204);
    }),
  );
  router.post(
    "/accounts/:id/disable",
    withDb(async (database, req, res) => {
      const id = z.uuid().parse(req.params.id);
      const { adminId } = res.locals.session as Awaited<
        ReturnType<typeof authenticate>
      >;
      await serializable(
        database,
        (tx) =>
          tx.$queryRaw`SELECT lanzo_disable_admin(${adminId}::uuid, ${id}::uuid)::text`,
      );
      if (id.toLowerCase() === adminId)
        res.clearCookie(sessionCookie, secureCookie);
      res.sendStatus(204);
    }),
  );

  router.use(mediaRoutes(run, media));
  router.use(express.json({ limit: "128kb" }));
  router.use((req, res, next) => {
    res.locals.actor = res.locals.session.adminId;
    if (!["GET", "HEAD"].includes(req.method) && !req.is("application/json")) {
      throw new ApiError(415, "json_required");
    }
    next();
  });
  router.delete(
    "/media/:id",
    withDb(async (db, req, res) => {
      if (!media) throw new ApiError(503, "media_storage_unavailable");
      const id = z.uuid().parse(req.params.id).toLowerCase();
      const { version } = z
        .object({ version: z.number().int().positive() })
        .strict()
        .parse(req.body);
      await media.remove(db, res.locals.actor, id, version);
      res.sendStatus(204);
    }),
  );
  router.use(contentRoutes(run, (req) => req.res!.locals.actor));

  const handleError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const failure =
      error instanceof ZodError || error.type === "entity.parse.failed"
        ? new ApiError(400, "invalid_request")
        : error.type === "entity.too.large"
          ? new ApiError(413, "payload_too_large")
          : error.type === "encoding.unsupported"
            ? new ApiError(415, "unsupported_encoding")
            : translateDatabaseError(error);
    if (failure.status === 500) console.error("Admin request failed");
    res.status(failure.status).json({ error: { code: failure.code } });
  };
  router.use(handleError);
  return router;
}
