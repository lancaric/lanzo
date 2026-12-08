import { defineConfig } from "vite";

export default defineConfig(({ isSsrBuild }) => ({
  appType: "custom",
  build: {
    copyPublicDir: !isSsrBuild,
    manifest: !isSsrBuild,
  },
  plugins: [
    {
      name: "production-ssr-fixture-boundary",
      generateBundle(_output, bundle) {
        const chunks = Object.values(bundle).filter(
          (entry) => entry.type === "chunk",
        );
        if (
          !chunks.some(
            (chunk) =>
              chunk.isEntry &&
              chunk.facadeModuleId?.endsWith("/entry-server.tsx"),
          )
        )
          return;
        const fixture = chunks
          .flatMap((chunk) => Object.keys(chunk.modules))
          .some((id) =>
            /\/(?:entry-preview|projects\.server|project-fixtures)\.[jt]sx?(?:\?|$)/.test(
              id,
            ),
          );
        if (fixture)
          this.error("Fixture module reached the production SSR graph");
      },
    },
  ],
}));
