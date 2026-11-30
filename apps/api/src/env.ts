import { isIP } from "node:net";
import { siteModes } from "@lanzo/shared";
import { z } from "zod";

// Private runtime configuration. Never import this from browser code.
const runtimeEnv = z
  .object({
    LANZO_HOST: z
      .string()
      .refine((value) => isIP(value) !== 0, "Expected an IP address")
      .default("127.0.0.1"),
    API_PORT: z
      .string()
      .regex(/^\d+$/, "Expected a decimal port number")
      .transform(Number)
      .pipe(z.number().int().min(0).max(65535))
      .prefault("4000"),
    LANZO_SITE_MODE: z.enum(siteModes).default("local"),
    LANZO_STAGING_PASSWORD: z.string().min(24).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.LANZO_SITE_MODE === "staging" && !env.LANZO_STAGING_PASSWORD) {
      ctx.addIssue({
        code: "custom",
        path: ["LANZO_STAGING_PASSWORD"],
        message: "Required in staging mode",
      });
    }
    if (
      env.LANZO_SITE_MODE === "local" &&
      env.LANZO_HOST !== "127.0.0.1" &&
      env.LANZO_HOST !== "::1"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["LANZO_HOST"],
        message: "Local mode requires a loopback binding",
      });
    }
  });

export function readRuntimeEnv(env: NodeJS.ProcessEnv) {
  const result = runtimeEnv.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map(
      ({ path, message }) => `${path.join(".")} (${message})`,
    );
    throw new Error(`Invalid runtime configuration: ${issues.join(", ")}`);
  }

  return {
    host: result.data.LANZO_HOST,
    port: result.data.API_PORT,
    siteMode: result.data.LANZO_SITE_MODE,
    stagingPassword: result.data.LANZO_STAGING_PASSWORD,
  };
}
