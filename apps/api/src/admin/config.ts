import type { SiteMode } from "@lanzo/shared";
import { z } from "zod";

const modeKeys = {
  local: "LANZO_LOCAL_DATABASE_URL",
  staging: "LANZO_STAGING_DATABASE_URL",
  public: "LANZO_PUBLIC_DATABASE_URL",
} as const;

function postgresUrl(value: string) {
  const url = new URL(value);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    url.pathname.length < 2
  ) {
    throw new Error("Expected PostgreSQL URL");
  }
  return url;
}

const httpsUrl = z.url({ protocol: /^https$/ }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password && !url.search && !url.hash;
}, "Expected a configured HTTPS URL");

const oidcConfig = z.object({
  issuer: httpsUrl,
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  requiredAcr: z.string().min(1),
  algorithm: z.enum(["RS256", "PS256", "ES256", "EdDSA"]),
});

export type OidcSettings = z.infer<typeof oidcConfig>;

export function readAdminConfig(env: NodeJS.ProcessEnv, mode: SiteMode) {
  const databaseUrl = env[modeKeys[mode]];
  if (!databaseUrl) return;

  const targets = new Set<string>();
  try {
    for (const name of Object.values(modeKeys)) {
      const value = env[name];
      if (!value) continue;
      const url = postgresUrl(value);
      const target = JSON.stringify([
        url.hostname.toLowerCase(),
        url.port || "5432",
        decodeURIComponent(url.pathname),
      ]);
      if (targets.has(target)) throw new Error("Duplicate database target");
      targets.add(target);
    }
  } catch {
    throw new Error(
      "Admin database settings require valid, distinct PostgreSQL targets",
    );
  }

  const origin = httpsUrl.safeParse(env.LANZO_ADMIN_ORIGIN);
  if (!origin.success || origin.data !== new URL(origin.data).origin) {
    throw new Error("LANZO_ADMIN_ORIGIN must be an exact HTTPS origin");
  }
  const settings = {
    issuer: env.LANZO_OIDC_ISSUER,
    clientId: env.LANZO_OIDC_CLIENT_ID,
    clientSecret: env.LANZO_OIDC_CLIENT_SECRET,
    requiredAcr: env.LANZO_OIDC_REQUIRED_ACR,
    algorithm: env.LANZO_OIDC_ID_TOKEN_ALG,
  };
  if (!Object.values(settings).some((value) => value !== undefined)) {
    return { databaseUrl, origin: origin.data };
  }
  const oidc = oidcConfig.safeParse(settings);
  if (!oidc.success) {
    throw new Error(
      "OIDC requires issuer, client ID, client secret, MFA assurance and ID token algorithm",
    );
  }
  return { databaseUrl, origin: origin.data, oidc: oidc.data };
}
