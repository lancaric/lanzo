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

export const stagingChallenge = 'Basic realm="LANZO staging", charset="UTF-8"';

export function stagingAccess(password: string) {
  const expected = digest(Buffer.from(`lanzo:${password}`).toString("base64"));
  return (authorization: string | null | undefined) => {
    const supplied = authorization?.match(/^Basic +([^ ]+)$/i)?.[1];
    return Boolean(supplied && timingSafeEqual(expected, digest(supplied)));
  };
}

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
    const authorized = stagingAccess(stagingPassword);

    app.use((req, res, next) => {
      if (authorized(req.get("authorization"))) {
        next();
        return;
      }
      res.set("WWW-Authenticate", stagingChallenge).sendStatus(401);
    });
  }
}
