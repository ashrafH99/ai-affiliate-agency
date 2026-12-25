// Dry run only: puts the login, data and file services behind one address, as a Supabase project does.
import http from "node:http";
const to = { auth: ["auth", 9999], rest: ["rest", 3000], storage: ["storage", 5000] };
http.createServer((req, res) => {
  const m = req.url.match(/^\/(auth|rest|storage)\/v1(\/.*)?$/);
  if (!m) return void res.writeHead(404).end();
  const [host, port] = to[m[1]];
  const up = http.request({ host, port, path: m[2] ?? "/", method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(up);
}).listen(54321);
