import { defineConfig } from "vite";

const userAgent = "Yards/0.1 (personal playground map; https://nathanmcalinden.chat)";

function withAgent(proxy) {
  proxy.on("proxyReq", (proxyReq) => {
    proxyReq.setHeader("User-Agent", userAgent);
  });
}

export default defineConfig({
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      "/overpass": {
        target: "https://overpass-api.de",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/overpass/, ""),
        configure: withAgent,
      },
      "/osmfr": {
        target: "https://overpass.openstreetmap.fr",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/osmfr/, ""),
        configure: withAgent,
      },
      "/nominatim": {
        target: "https://nominatim.openstreetmap.org",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nominatim/, ""),
        configure: withAgent,
      },
    },
  },
});
