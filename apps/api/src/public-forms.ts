import { createHmac, randomBytes } from "node:crypto";
import express, { Router } from "express";
import type { ErrorRequestHandler } from "express";
import { z } from "zod";

const controls = /\p{Cc}/u;
const fields = {
  locale: z.enum(["sk", "en"]),
  email: z.string().trim().max(254).pipe(z.email()),
  website: z.string().max(300).optional(),
};

const contact = z.strictObject({
  ...fields,
  submissionId: z.uuid(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine((name) => !controls.test(name)),
  message: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .transform((message) => message.replace(/\r\n?/g, "\n"))
    .refine((message) => !controls.test(message.replace(/[\t\n]/g, ""))),
});

const newsletter = z.strictObject({
  ...fields,
  optIn: z.literal(true),
});

type Submission<T> = Omit<T, "website">;
type FormSettings = {
  origin: string;
  contact?: (input: Submission<z.output<typeof contact>>) => Promise<void>;
  newsletter?: (
    input: Submission<z.output<typeof newsletter>>,
  ) => Promise<void>;
};

// Each action has its own fixed window and bounded process-local budget.
function requestBudget() {
  const secret = randomBytes(32);
  const attempts = new Map<string, number>();
  const windowMs = 15 * 60 * 1000;
  let resetAt = 0;
  let total = 0;

  return (address: string, now: number) => {
    if (now >= resetAt) {
      attempts.clear();
      total = 0;
      resetAt = now + windowMs;
    }
    if (total >= 120) return Math.ceil((resetAt - now) / 1000);
    const key = createHmac("sha256", secret)
      .update(address)
      .digest("base64url");
    const count = attempts.get(key) ?? 0;
    if (count >= 5) return Math.ceil((resetAt - now) / 1000);
    attempts.set(key, count + 1);
    total++;
    return 0;
  };
}

export function publicForms(settings?: FormSettings) {
  const router = Router();

  function register<T extends { website?: string }>(
    path: string,
    schema: z.ZodType<T>,
    submit?: (input: Submission<T>) => Promise<void>,
  ) {
    router.post(path, (_req, res, next) => {
      res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
      next();
    });
    if (!settings || !submit) {
      router.post(path, (_req, res) =>
        res.status(503).json({ error: "form_unavailable" }),
      );
      return;
    }

    const origin = settings.origin;
    const limit = requestBudget();
    router.post(
      path,
      (req, res, next) => {
        if (req.get("origin") !== origin) {
          res.status(403).json({ error: "invalid_origin" });
          return;
        }
        if (!req.is("application/json")) {
          res.status(415).json({ error: "unsupported_body" });
          return;
        }
        const retryAfter = limit(req.ip ?? "", Date.now());
        if (retryAfter) {
          res
            .set("Retry-After", String(retryAfter))
            .status(429)
            .json({ error: "rate_limited" });
          return;
        }
        next();
      },
      express.json({ limit: "32kb", inflate: false }),
      async (req, res) => {
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "invalid_submission" });
          return;
        }
        const { website, ...input } = parsed.data;
        try {
          if (!website) await submit(input);
          res.status(202).json({ status: "accepted" });
        } catch {
          res.status(503).json({ error: "form_unavailable" });
        }
      },
    );
  }

  register("/contact", contact, settings?.contact);
  register("/newsletter/subscribe", newsletter, settings?.newsletter);
  const bodyError: ErrorRequestHandler = (error, _req, res, next) => {
    if (error.type === "entity.too.large") {
      res.status(413).json({ error: "body_too_large" });
    } else if (error.type === "entity.parse.failed") {
      res.status(400).json({ error: "invalid_submission" });
    } else if (
      error.type === "encoding.unsupported" ||
      error.type === "charset.unsupported"
    ) {
      res.status(415).json({ error: "unsupported_body" });
    } else {
      next(error);
    }
  };
  router.use(bodyError);
  return router;
}
