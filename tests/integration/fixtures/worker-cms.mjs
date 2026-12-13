import cms from "../../../apps/api/src/local-cms-worker.ts";

export default {
  fetch(request, env, ctx) {
    if (
      new globalThis.URL(request.url).pathname.endsWith("/session") &&
      request.headers.has("x-test-deadline")
    ) {
      request = new globalThis.Request(request, {
        signal: globalThis.AbortSignal.any([
          request.signal,
          globalThis.AbortSignal.timeout(600),
        ]),
      });
    }
    return cms.fetch(request, env, ctx);
  },
};
