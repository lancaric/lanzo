// The Worker uses only the Node HTTP bridge from the Workers runtime.
declare module "cloudflare:node" {
  export function httpServerHandler(server: import("node:http").Server): {
    fetch(request: Request): Promise<Response>;
  };
}

// Build inputs resolved by scripts/build-worker.mjs.
declare module "lanzo:worker-ssr" {
  export const renderPublicPage: import("@lanzo/shared").RenderPublicPage;
  export const renderSitemap: import("@lanzo/shared").RenderSitemap;
}

declare module "lanzo:worker-html" {
  const template: string;
  export default template;
}

declare module "lanzo:worker-assets" {
  export const manifest: import("./worker-assets.ts").WorkerAssets;
  export const preview: boolean;
}
