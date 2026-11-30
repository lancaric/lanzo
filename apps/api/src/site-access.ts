import { createHash, timingSafeEqual } from "node:crypto";
import { canonicalOrigin } from "@lanzo/shared";
import type { SiteMode } from "@lanzo/shared";
import type { Express } from "express";

const privateRobots = "User-agent: *\nDisallow: /\n";
const publicRobots = [
  "User-agent: *",
  "Disallow: /api/",
  `Sitemap: ${canonicalOrigin}/sitemap.xml`,
  "",
].join("\n");

const localHosts = new Set(["127.0.0.1", "[::1]", "localhost"]);
const digest = (value: string) => createHash("sha256").update(value).digest();

export function configureSiteAccess(
  app: Express,
  mode: SiteMode,
  stagingPassword?: string,
) {
  if (mode !== "public") {
    app.use((_req, res, next) => {
      res.set({
        "X-Robots-Tag": "noindex",
        "Cache-Control": "private, no-store",
      });
      next();
    });
  }

  app.get("/robots.txt", (_req, res) => {
    res
      .type("text/plain")
      .send(mode === "public" ? publicRobots : privateRobots);
  });

  if (mode === "local") {
    app.use((req, res, next) => {
      if (localHosts.has(req.hostname)) next();
      else res.sendStatus(404);
    });
  } else if (mode === "staging") {
    if (!stagingPassword) throw new Error("Staging password is required");
    const expected = digest(
      Buffer.from(`lanzo:${stagingPassword}`).toString("base64"),
    );

    app.use((req, res, next) => {
      const supplied = req
        .get("authorization")
        ?.match(/^Basic +([^ ]+)$/i)?.[1];
      if (supplied && timingSafeEqual(expected, digest(supplied))) {
        next();
        return;
      }
      res
        .set("WWW-Authenticate", 'Basic realm="LANZO staging", charset="UTF-8"')
        .sendStatus(401);
    });
  }
}
