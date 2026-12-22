import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { basename, dirname, extname, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { validateAnswer, validateForm } from "../public/assets/schema.js";

const publicDir = fileURLToPath(new URL("../public", import.meta.url));
const databasePath = resolve(process.env.PETAL_DB || "data/petal.db");
const host = process.env.PETAL_HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const configuredPassword = process.env.PETAL_ADMIN_PASSWORD;
if (!configuredPassword && !["127.0.0.1", "::1", "localhost"].includes(host)) {
  throw new Error("Set PETAL_ADMIN_PASSWORD before listening on a public interface.");
}

const password = configuredPassword || randomBytes(18).toString("base64url");
const credential = Buffer.from(`petal:${password}`);
await mkdir(dirname(databasePath), { recursive: true });
const db = new DatabaseSync(databasePath);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS forms (
    id TEXT PRIMARY KEY,
    definition TEXT NOT NULL,
    created TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS responses (
    id INTEGER PRIMARY KEY,
    form_id TEXT NOT NULL REFERENCES forms(id),
    answers TEXT NOT NULL,
    submitted TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS response_form ON responses(form_id, id);
`);
const findForm = db.prepare("SELECT definition FROM forms WHERE id = ?");
const newForm = db.prepare("INSERT INTO forms (id, definition, created) VALUES (?, ?, ?)");
const listForms = db.prepare("SELECT id, json_extract(definition, '$.title') AS title, created FROM forms ORDER BY created DESC, id DESC");
const saveResponse = db.prepare("INSERT INTO responses (form_id, answers, submitted) VALUES (?, ?, ?)");
const formResponses = db.prepare("SELECT submitted, answers FROM responses WHERE form_id = ? ORDER BY id");

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};
const idPattern = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const publicFormPath = new RegExp(`^/api/forms/(${idPattern})(/responses)?$`);
const csvPath = new RegExp(`^/api/admin/forms/(${idPattern})/responses\\.csv$`);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function authorized(req) {
  const match = req.headers.authorization?.match(/^Basic ([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) return false;
  const actual = Buffer.from(match[1], "base64");
  return actual.length === credential.length && timingSafeEqual(actual, credential);
}

function json(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    throw new HttpError(415, "Send JSON with Content-Type: application/json.");
  }
  const limit = 1024 * 1024;
  if (Number(req.headers["content-length"]) > limit) throw new HttpError(413, "Request is too large.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "Request is too large.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Request body contains invalid JSON.");
  }
}

function csvCell(value) {
  const safe = /^[\t\r\n]|^\s*[=+@-]/u.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function getForm(id) {
  const row = findForm.get(id);
  if (!row) throw new HttpError(404, "Form not found.");
  return JSON.parse(row.definition);
}

async function sendCsv(res, id) {
  const form = getForm(id);
  const header = ["Submitted at (UTC)", ...form.questions.map(q => q.prompt)].map(csvCell).join(",");
  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="petal-responses.csv"',
    "Cache-Control": "no-store"
  });
  res.write(`\uFEFF${header}\r\n`);
  for (const row of formResponses.iterate(id)) {
    if (res.destroyed) break;
    const line = [row.submitted, ...JSON.parse(row.answers)].map(csvCell).join(",");
    if (!res.write(`${line}\r\n`)) {
      await new Promise(resolveWrite => {
        const done = () => {
          res.off("close", done);
          res.off("drain", done);
          resolveWrite();
        };
        res.once("close", done);
        res.once("drain", done);
      });
    }
  }
  res.end();
}

async function serve(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const { pathname } = new URL(req.url, "http://localhost");
  const method = req.method;
  if ((pathname === "/builder" || pathname === "/builder/" || pathname === "/builder/index.html" ||
      pathname.startsWith("/api/admin/")) && !authorized(req)) {
    res.setHeader("WWW-Authenticate", 'Basic realm="Petal Forms", charset="UTF-8"');
    return json(res, 401, { error: "Sign in to manage forms." });
  }

  if (method === "GET" && pathname === "/api/mode") return json(res, 200, { collection: true });
  if (pathname === "/api/admin/forms") {
    if (method === "GET") return json(res, 200, listForms.all());
    if (method === "POST") {
      const input = await readJson(req);
      let form;
      try {
        form = validateForm(input);
      } catch (error) {
        throw new HttpError(400, error.message);
      }
      const id = randomUUID();
      newForm.run(id, JSON.stringify(form), new Date().toISOString());
      return json(res, 201, { id });
    }
  }

  const csv = pathname.match(csvPath);
  if (csv && method === "GET") return sendCsv(res, csv[1]);

  const publicForm = pathname.match(publicFormPath);
  if (publicForm) {
    const [, id, responses] = publicForm;
    if (!responses && method === "GET") return json(res, 200, getForm(id));
    if (responses && method === "POST") {
      const form = getForm(id);
      const input = await readJson(req);
      if (!Array.isArray(input?.answers) || input.answers.length !== form.questions.length) {
        throw new HttpError(400, "Provide one answer for each question.");
      }
      let answers;
      try {
        answers = form.questions.map((question, index) => validateAnswer(question, input.answers[index]));
      } catch (error) {
        throw new HttpError(400, error.message);
      }
      saveResponse.run(id, JSON.stringify(answers), new Date().toISOString());
      return json(res, 201, { saved: true });
    }
  }

  if (method !== "GET" && method !== "HEAD") throw new HttpError(405, "Method not allowed.");
  if (pathname === "/builder" || pathname === "/form") {
    res.writeHead(308, { Location: `${pathname}/${new URL(req.url, "http://localhost").search}` });
    return res.end();
  }
  const entry = ["/", "/builder/", "/form/"].includes(pathname) ? `${pathname}index.html` : pathname;
  if (!["/index.html", "/builder/index.html", "/form/index.html"].includes(entry) &&
      !/^\/assets\/[\w.-]+$/.test(entry)) throw new HttpError(404, "Page not found.");
  const file = resolve(publicDir, `.${entry}`);
  if (!file.startsWith(publicDir + sep) || !mime[extname(file)] || basename(file).startsWith(".")) {
    throw new HttpError(404, "Page not found.");
  }
  let body;
  try {
    body = await readFile(file);
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code)) throw new HttpError(404, "Page not found.");
    throw error;
  }
  res.writeHead(200, { "Content-Type": mime[extname(file)], "Content-Length": body.length });
  res.end(method === "HEAD" ? undefined : body);
}

const server = createServer({ requestTimeout: 30000 }, (req, res) => {
  serve(req, res).catch(error => {
    if (!(error instanceof HttpError)) console.error(error);
    if (res.headersSent) {
      res.destroy();
      return;
    }
    json(res, error.status || 500, { error: error.status ? error.message : "Something went wrong." });
  });
});
server.listen(port, host, () => {
  const displayHost = host.includes(":") ? `[${host}]` : host;
  console.log(`Petal Forms is listening at http://${displayHost}:${server.address().port}`);
  if (!configuredPassword) console.log(`Builder sign-in: petal / ${password}`);
});

