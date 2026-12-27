// Serves dist/ on http://127.0.0.1:4173/ for a local look. Stop with Ctrl+C.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";

const dist = join(new URL("..", import.meta.url).pathname, "dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp" };
const port = Number(process.env.PORT || 4173);
createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url || "/", "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  let file = join(dist, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!file.startsWith(dist) || !existsSync(file)) { res.statusCode = 404; return res.end("not found"); }
  res.setHeader("content-type", types[extname(file)] || "application/octet-stream");
  res.end(readFileSync(file));
}).listen(port, "127.0.0.1", () => console.log(`Kerbside Courier at http://127.0.0.1:${port}/`));
