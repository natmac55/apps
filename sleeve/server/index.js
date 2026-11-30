import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const port = Number(process.env.PORT || 8791);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".webp": "image/webp",
};

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "content-type": type });
  res.end(body);
}

function fileFor(urlPath) {
  const decoded = decodeURIComponent((urlPath || "/").split("?")[0]);
  const resolved = path.resolve(root, `.${decoded}`);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/mb/")) {
      const target = `https://musicbrainz.org${url.pathname.slice(3)}${url.search}`;
      const upstream = await fetch(target, {
        signal: AbortSignal.timeout(20000),
        headers: {
          "user-agent": "Sleeve/0.1 (personal music diary; https://nathanmcalinden.chat)",
          accept: "application/json",
        },
      });
      const body = Buffer.from(await upstream.arrayBuffer());
      send(res, upstream.status, body, upstream.headers.get("content-type") || "application/json");
      return;
    }
    if (!fs.existsSync(root)) {
      send(res, 500, "Build the app first: npm run build\n");
      return;
    }
    let file = fileFor(url.pathname === "/" ? "/index.html" : url.pathname);
    if (!file) {
      send(res, 403, "Forbidden\n");
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      send(res, 404, "Not found\n");
      return;
    }
    send(res, 200, fs.readFileSync(file), types[path.extname(file)] || "application/octet-stream");
  } catch (error) {
    send(res, 502, `${error.message || error}\n`);
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Sleeve running at http://localhost:${port}`);
});
