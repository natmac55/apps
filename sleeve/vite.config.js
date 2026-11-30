import { defineConfig } from "vite";

const userAgent = "Sleeve/0.1 (personal music diary; https://nathanmcalinden.chat)";

export default defineConfig({
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      "/mb": {
        target: "https://musicbrainz.org",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/mb/, ""),
        configure(proxy) {
          proxy.on("proxyReq", (proxyReq) => {
            proxyReq.setHeader("User-Agent", userAgent);
            proxyReq.setHeader("Accept", "application/json");
          });
        },
      },
    },
  },
});
