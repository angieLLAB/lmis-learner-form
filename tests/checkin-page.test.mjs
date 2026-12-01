// Real-browser tests of public/checkin.html (Chromium via Playwright). The check-in service is simulated by intercepting the request; nothing leaves the machine.
//   run: node --test tests/checkin-page.test.mjs      (needs playwright; set PLAYWRIGHT_PATH if it is not in node_modules)
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url)); const pub = path.join(here, "..", "public");
const req = createRequire(import.meta.url);
let chromium; for (const p of [process.env.PLAYWRIGHT_PATH, "playwright", "/opt/npm-tools/node_modules/playwright"].filter(Boolean)) { try { ({ chromium } = req(p)); break; } catch {} }
const URL_FN = "https://llab-lmis.netlify.app/.netlify/functions/learner-checkin";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const srv = http.createServer((q, r) => { const f = path.join(pub, q.url.split("?")[0].replace(/^\//, "")); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": types[path.extname(f)] || "text/plain" }); r.end(readFileSync(f)); });
await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${srv.address().port}/checkin.html`;
const browser = chromium ? await chromium.launch() : null;
test.after(async () => { await browser?.close(); srv.close(); });

async function page(handler, viewport = { width: 375, height: 700 }) {
  const ctx = await browser.newContext({ viewport }); const p = await ctx.newPage(); const seen = { calls: [], external: [], consoleErrors: [] };
  p.on("console", (m) => { if (m.type() === "error") seen.consoleErrors.push(m.text()); });
  p.on("request", (r) => { const u = r.url(); if (!u.startsWith("http://127.0.0.1") && u !== URL_FN && !u.startsWith("data:")) seen.external.push(u); });
  await p.route(URL_FN, async (route) => { const rq = route.request(); seen.calls.push({ method: rq.method(), body: rq.postData(), headers: rq.headers() }); await handler(route, seen); });
  await p.goto(base); return { p, ctx, seen };
}
const fill = async (p, { code = "k7m2qx", id = "9001015000085", surname = "Nkosi", consent = true } = {}) => { await p.fill("#code", code); await p.fill("#id", id); await p.fill("#surname", surname); if (consent) await p.check("#consent"); };
const ok = (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, status: "recorded", message: "Thank you. Your facilitator will confirm your attendance." }) });
const refuse = (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false, message: "server text that must not be needed" }) });
const skip = browser ? {} : { skip: "playwright/chromium not available" };

test("page makes no third-party requests, has no console errors, and shows the notice version", skip, async () => {
  const { p, ctx, seen } = await page(ok); assert.deepEqual(seen.external, []); assert.deepEqual(seen.consoleErrors, []);
  assert.match(await p.textContent("#notice-version"), /ci-v1\.0-2026-12-01/); assert.match(await p.textContent("#privacy-notice"), /Information Officer/); await ctx.close();
});
test("local validation: nothing is sent until code, ID, surname and consent are all right", skip, async () => {
  const { p, ctx, seen } = await page(ok);
  await fill(p, { code: "AB" }); await p.click("#submit"); assert.match(await p.textContent("#error"), /6-character code/);
  await fill(p, { code: "K7M2QX", id: "123" }); await p.click("#submit"); assert.match(await p.textContent("#error"), /13-digit/);
  await fill(p, { id: "9001015000085", surname: "  " }); await p.click("#submit"); assert.match(await p.textContent("#error"), /surname/);
  await fill(p, { surname: "Nkosi", consent: false }); await p.uncheck("#consent"); await p.click("#submit"); assert.match(await p.textContent("#error"), /tick the box/);
  assert.equal(seen.calls.length, 0); await ctx.close();
});
test("typing is cleaned: code upper-cased and limited to 6, ID digits only and limited to 13", skip, async () => {
  const { p, ctx } = await page(ok);
  await p.locator("#code").pressSequentially("k7-m2 qxzz"); assert.equal(await p.inputValue("#code"), "K7M2QX");
  await p.locator("#id").pressSequentially("90 01-01 5000085999"); assert.equal(await p.inputValue("#id"), "9001015000085"); await ctx.close();
});
test("success: exact request sent, ID number and surname cleared and gone from the page", skip, async () => {
  const { p, ctx, seen } = await page(ok); await fill(p); await p.click("#submit"); await p.waitForSelector("#done-card:not([hidden])");
  assert.equal(seen.calls.length, 1); const c = seen.calls[0]; assert.equal(c.method, "POST"); assert.deepEqual(JSON.parse(c.body), { code: "K7M2QX", idNumber: "9001015000085", surname: "Nkosi" });
  assert.match(await p.textContent("#done-message"), /facilitator will confirm/); assert.equal(await p.isHidden("#form-card"), true);
  assert.ok(!(await p.content()).includes("9001015000085") || (await p.inputValue("#id")) === "", "ID number not left in a field");
  assert.equal(await p.inputValue("#id"), ""); assert.equal(await p.inputValue("#surname"), "");
  assert.equal(await p.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length), 0); await ctx.close();
});
test("refusal: the page shows its own fixed wording (not server text) and the form stays usable", skip, async () => {
  const { p, ctx } = await page(refuse); await fill(p); await p.click("#submit"); await p.waitForSelector("#error:not([hidden])");
  const t = await p.textContent("#error"); assert.match(t, /could not check you in/); assert.ok(!t.includes("server text")); assert.equal(await p.isDisabled("#submit"), false); assert.equal(await p.isVisible("#form-card"), true); await ctx.close();
});
test("service switched off (503), network failure and garbage reply each show a calm message and re-enable the button", skip, async () => {
  for (const [h, re] of [[(r) => r.fulfill({ status: 503, contentType: "application/json", body: '{"ok":false,"error":"not_enabled"}' }), /not available right now/], [(r) => r.abort("failed"), /could not reach/], [(r) => r.fulfill({ status: 200, body: "<html>" }), /could not check you in/]]) {
    const { p, ctx } = await page(h); await fill(p); await p.click("#submit"); await p.waitForSelector("#error:not([hidden])"); assert.match(await p.textContent("#error"), re); assert.equal(await p.isDisabled("#submit"), false); await ctx.close();
  }
});
test("double tap sends only one request", skip, async () => {
  const { p, ctx, seen } = await page(async (route) => { await new Promise((r) => setTimeout(r, 400)); await ok(route); }); await fill(p);
  await p.evaluate(() => { const b = document.getElementById("submit"); b.click(); b.click(); b.click(); }); await p.waitForSelector("#done-card:not([hidden])"); assert.equal(seen.calls.length, 1); await ctx.close();
});
test("server text is never inserted as HTML (script in the message does not run)", skip, async () => {
  const { p, ctx } = await page((r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, message: "<img src=x onerror=window.__pwned=1>hello" }) }));
  await fill(p); await p.click("#submit"); await p.waitForSelector("#done-card:not([hidden])"); assert.equal(await p.evaluate(() => window.__pwned === 1), false); assert.match(await p.textContent("#done-message"), /<img/); await ctx.close();
});
test("content-security policy blocks calls anywhere else", skip, async () => {
  const { p, ctx } = await page(ok);
  await p.route("https://example.com/**", (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, body: "reachable" }));   // would SUCCEED if the policy did not stop it
  const blocked = await p.evaluate(() => fetch("https://example.com/").then(() => "allowed", () => "blocked")); assert.equal(blocked, "blocked");
  await ctx.close();
});
test("phone layout: no sideways scrolling at 320 px and the button is fully visible after scrolling", skip, async () => {
  const { p, ctx } = await page(ok, { width: 320, height: 640 });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
  await p.locator("#submit").scrollIntoViewIfNeeded(); const b = await p.locator("#submit").boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= 320 && b.height >= 40); await ctx.close();
});
