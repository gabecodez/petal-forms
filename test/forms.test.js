import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { decodeForm, encodeForm, sample } from "../public/assets/schema.js";

test("preview links preserve the complete form definition", () => {
  assert.deepEqual(decodeForm(encodeForm(sample)), sample);
  assert.throws(() => decodeForm("not-a-form"));
});

test("owner publishes a form, receives responses, and exports them after restart", { timeout: 15000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), "petal-test-"));
  let child;
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const ended = once(child, "exit");
    child.kill();
    await ended;
  }
  t.after(async () => {
    await stop();
    await rm(directory, { recursive: true, force: true });
  });
  async function start() {
    child = spawn(process.execPath, ["src/server.js"], {
      env: { ...process.env, PETAL_DB: join(directory, "test.db"), PORT: "0",
        PETAL_ADMIN_PASSWORD: "test-password", PETAL_HOST: "127.0.0.1" }
    });
    const url = await new Promise((resolve, reject) => {
      let stdout = "";
      child.stdout.on("data", data => {
        stdout += data;
        const address = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (address) resolve(address[0]);
      });
      child.on("error", reject);
      child.on("exit", code => reject(new Error(`Server exited with code ${code}`)));
    });
    return url;
  }

  const admin = { authorization: `Basic ${Buffer.from("petal:test-password").toString("base64")}` };
  const post = (body, headers) => ({
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body)
  });

  let url = await start();
  assert.equal((await fetch(url + "/")).status, 200);
  assert.equal((await fetch(url + "/assets/style.css")).status, 200);
  assert.equal((await fetch(url + "/builder/")).status, 401);
  assert.equal((await fetch(url + "/builder/", { headers: admin })).status, 200);
  assert.equal((await fetch(url + "/api/admin/forms", post(sample))).status, 401);
  assert.equal((await fetch(url + "/api/admin/forms", post({}, admin))).status, 400);

  const created = await fetch(url + "/api/admin/forms", post(sample, admin));
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const endpoint = `/api/forms/${id}`;
  assert.deepEqual(await (await fetch(url + endpoint)).json(), sample);
  assert.equal((await fetch(url + endpoint + "/responses", post({ answers: ["", "", ""] }))).status, 400);
  assert.equal((await fetch(url + endpoint + "/responses", post({ answers: ["Loved it", "Design", '=example,"CSV"'] }))).status, 201);

  await stop();
  url = await start();
  const exportPath = `/api/admin/forms/${id}/responses.csv`;
  assert.equal((await fetch(url + exportPath)).status, 401);
  const result = await fetch(url + exportPath, { headers: admin });
  assert.equal(result.status, 200);
  const csv = await result.text();
  assert.match(csv, /"How was your experience\?"/);
  assert.ok(csv.includes(`"Loved it","Design","'=example,""CSV"""\r\n`));
  assert.equal(csv.trim().split("\r\n").length, 2);
});

