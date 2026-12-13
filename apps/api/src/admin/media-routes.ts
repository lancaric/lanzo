import { databaseHandler, type RunDatabase } from "./database-handler.ts";
import express, { Router } from "express";
import { z } from "zod";
import { ApiError } from "../database/client.ts";
import type { Database } from "../database/client.ts";
export type AdminMedia = {
  read(
    db: Database,
    id: string,
    preview: boolean,
    thumb?: boolean,
  ): Promise<Buffer>;
  remove(
    db: Database,
    actor: string,
    id: string,
    version: number,
  ): Promise<void>;
  upload(
    db: Database,
    actor: string,
    data: Buffer,
    type: string,
  ): Promise<unknown>;
};

export function mediaRoutes(run: RunDatabase, media?: AdminMedia) {
  const router = Router();
  const withDb = databaseHandler(run);
  router.get(
    "/media",
    withDb(async (database, _req, res) => {
      const assets = await database.mediaAsset.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        select: {
          id: true,
          state: true,
          width: true,
          height: true,
          version: true,
          placements: {
            where: { projectRevision: { currentFor: { some: {} } } },
            select: {
              projectRevision: {
                select: {
                  currentFor: {
                    select: { projectId: true, locale: true, version: true },
                  },
                },
              },
            },
          },
          portraits: {
            where: { currentFor: { some: {} } },
            select: {
              currentFor: {
                select: { testimonialId: true, locale: true, version: true },
              },
            },
          },
        },
      });
      res.json(
        assets.map(({ placements, portraits, ...asset }) => ({
          ...asset,
          translations: Object.fromEntries([
            ...placements.flatMap(({ projectRevision }) =>
              projectRevision.currentFor.map(
                ({ projectId, locale, version }) => [
                  "project:" + projectId + ":" + locale,
                  version,
                ],
              ),
            ),
            ...portraits.flatMap(({ currentFor }) =>
              currentFor.map(({ testimonialId, locale, version }) => [
                "testimonial:" + testimonialId + ":" + locale,
                version,
              ]),
            ),
          ]),
        })),
      );
    }),
  );
  router.get(
    "/media/:id/content",
    withDb(async (database, req, res) => {
      if (!media) throw new ApiError(404, "not_found");
      const id = z.uuid().parse(req.params.id).toLowerCase();
      res
        .set("Cross-Origin-Resource-Policy", "same-origin")
        .type("image/webp")
        .send(
          await media.read(
            database,
            id,
            true,
            req.query.variant === "thumbnail",
          ),
        );
    }),
  );
  router.post(
    "/media",
    express.raw({ type: () => true, limit: "8mb", inflate: false }),
    withDb(async (database, req, res) => {
      if (!media) throw new ApiError(503, "media_storage_unavailable");
      res
        .status(201)
        .json(
          await media.upload(
            database,
            res.locals.session.adminId,
            req.body,
            req.get("content-type") ?? "",
          ),
        );
    }),
  );
  return router;
}
