import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { CookieOptions, Request } from "express";
import { ApiError, serializable } from "../database/client.ts";
import type { Database } from "../database/client.ts";

export const sessionCookie = "__Host-lanzo-admin";
export const signInCookie = "__Host-lanzo-sign-in";
export const secureCookie: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
};

export const token = () => randomBytes(32).toString("base64url");
export const digest = (value: string) =>
  createHash("sha256").update(value).digest();

export function cookie(req: Request, name: string) {
  const values = (req.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name + "="))
    .map((part) => part.slice(name.length + 1));
  if (values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]))
    return values[0];
}

export function csrfToken(session: string) {
  return createHmac("sha256", session)
    .update("lanzo-admin-csrf")
    .digest("base64url");
}

export function requireCsrf(req: Request, origin: string, session: string) {
  const supplied = req.get("x-csrf-token");
  if (
    req.get("origin") !== origin ||
    !supplied ||
    !/^[A-Za-z0-9_-]{43}$/.test(supplied) ||
    !timingSafeEqual(Buffer.from(supplied), Buffer.from(csrfToken(session)))
  ) {
    throw new ApiError(403, "csrf_check_failed");
  }
}

export async function startSession(
  database: Database,
  issuer: string,
  subject: string,
  previous: string | undefined,
) {
  const raw = token();
  const lifetime = 8 * 60 * 60_000;
  await serializable(database, async (tx) => {
    const [admin] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM admin_user WHERE identity_issuer = ${issuer} AND identity_subject = ${subject}
        AND disabled_at IS NULL FOR SHARE
    `;
    if (!admin) throw new ApiError(403, "admin_access_denied");
    const now = new Date();
    if (previous) {
      const rotated = await tx.adminSession.updateManyAndReturn({
        where: { tokenDigest: digest(previous), revokedAt: null },
        data: { revokedAt: now },
        select: { id: true },
      });
      for (const row of rotated) {
        await tx.adminAuditLog.create({
          data: {
            actorAdminId: admin.id,
            action: "session_revoke",
            targetEntity: "admin_session",
            targetId: row.id,
          },
        });
      }
    }
    const session = await tx.adminSession.create({
      data: {
        adminUserId: admin.id,
        tokenDigest: digest(raw),
        createdAt: now,
        lastSeenAt: now,
        idleExpiresAt: new Date(now.getTime() + 30 * 60_000),
        expiresAt: new Date(now.getTime() + lifetime),
      },
    });
    await tx.adminAuditLog.create({
      data: {
        actorAdminId: admin.id,
        action: "session_create",
        targetEntity: "admin_session",
        targetId: session.id,
      },
    });
  });
  return { raw, lifetime };
}

export async function authenticate(database: Database, req: Request) {
  const raw = cookie(req, sessionCookie);
  if (!raw) throw new ApiError(401, "authentication_required");
  const [session] = await database.$queryRaw<{ id: string; adminId: string }[]>`
    UPDATE admin_session AS session SET
      last_seen_at = GREATEST(session.last_seen_at, statement_timestamp()),
      idle_expires_at = LEAST(session.expires_at, GREATEST(session.idle_expires_at, statement_timestamp() + interval '30 min'))
    FROM admin_user AS admin
    WHERE session.token_digest = ${digest(raw)} AND session.admin_user_id = admin.id
      AND session.revoked_at IS NULL AND admin.disabled_at IS NULL
      AND session.idle_expires_at > statement_timestamp() AND session.expires_at > statement_timestamp()
    RETURNING session.id, session.admin_user_id AS "adminId"
  `;
  if (!session) throw new ApiError(401, "authentication_required");
  return { ...session, raw };
}

export async function endSession(
  database: Database,
  session: Awaited<ReturnType<typeof authenticate>>,
) {
  await serializable(database, async (tx) => {
    const revoked = await tx.adminSession.updateMany({
      where: { id: session.id, adminUserId: session.adminId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count)
      await tx.adminAuditLog.create({
        data: {
          actorAdminId: session.adminId,
          action: "session_revoke",
          targetEntity: "admin_session",
          targetId: session.id,
        },
      });
  });
}
