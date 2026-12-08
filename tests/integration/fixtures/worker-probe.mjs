import express from "express";
import { ApiError } from "../../../apps/api/src/api-error.ts";
import {
  createWorker,
  getWorkerRequest,
} from "../../../apps/api/src/worker-runtime.ts";

const probe = express.Router();
let active = 0;
probe.post(
  "/runtime-probe",
  express.raw({
    type: "application/octet-stream",
    limit: "1kb",
    inflate: false,
  }),
  async (req, res) => {
    const before = getWorkerRequest();
    const scope = res.locals.workerRequest;
    const activeAtStart = ++active;
    try {
      await new Promise((resolve) => globalThis.setTimeout(resolve, 25));
      const after = getWorkerRequest();
      if (req.query.error === "known")
        throw new ApiError(422, "probe_rejected");
      if (req.query.error === "unexpected")
        throw new Error("internal probe detail");
      res.cookie("probe-one", "one", { httpOnly: true, secure: true });
      res.cookie("probe-two", "two", { sameSite: "lax", secure: true });
      res.json({
        before: before?.id,
        after: after?.id,
        scope: scope?.id,
        sameScope: before === scope && after === scope,
        activeAtStart,
        body: req.body.toString("hex"),
        cookie: req.get("cookie"),
      });
    } finally {
      active--;
    }
  },
);

const worker = createWorker(
  () => ({
    render() {
      throw new Error("The runtime probe cannot render public pages");
    },
    sitemap: () => "",
  }),
  probe,
);

export default {
  async fetch(request, env, ctx) {
    if (getWorkerRequest()) throw new Error("Scope present before dispatch");
    const response = await worker.fetch(request, env, ctx);
    if (getWorkerRequest()) throw new Error("Scope present after dispatch");
    return response;
  },
};
