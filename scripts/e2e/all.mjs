// Serves dist-e2e and runs the end-to-end scripts against it: npm run e2e
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { extname, join, normalize } from "node:path";

const dir = join(import.meta.dirname, "../../dist-e2e");
const types = { ".woff2": "font/woff2", ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  try { res.setHeader("content-type", types[extname(path)] ?? "application/octet-stream"); res.end(await readFile(join(dir, path))); }
  catch { res.statusCode = 404; res.end(); }
}).listen(8765, "127.0.0.1");
let failed = false;
for (const script of ["run.mjs", "regressions.mjs", "features.mjs", "sound.mjs", "gear.mjs", "deck.mjs", "layout.mjs"]) {
  const code = await new Promise((r) => spawn(process.execPath, [join(import.meta.dirname, script)], { stdio: "inherit" }).on("exit", r));
  failed ||= code !== 0;
}
server.close();
process.exit(failed ? 1 : 0);
