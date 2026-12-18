import test from "node:test";
import assert from "node:assert/strict";
import { readResponseBody, responseMessage } from "../src/lib/httpResponse.ts";
import { safeNextPath } from "../src/lib/safeNextPath.ts";

test("empty, plaintext and HTML failures do not cause JSON parse errors", async () => {
  assert.equal(await readResponseBody(new Response(null, { status: 401 })), null);
  const text = await readResponseBody(new Response("Permission denied", { status: 403 }));
  assert.equal(responseMessage(text, 403), "Permission denied");
  assert.match(responseMessage("<html>proxy failed</html>", 502), /temporarily unavailable/);
  assert.match(responseMessage(null, 401), /session has expired/);
  assert.match(responseMessage(null, 429), /Too many requests/);
});
test("API envelope and validation problems produce useful messages", async () => {
  const body = await readResponseBody(Response.json({ success: false, message: "Invalid username or password." }, { status: 401 }));
  assert.equal(responseMessage(body, 401), "Invalid username or password.");
  assert.equal(responseMessage({ errors: { name: ["Name required"], id: ["Invalid id"] } }, 400), "Name required Invalid id");
  assert.equal(responseMessage({ errors: 2, title: "Bad request" }, 400), "Bad request");
});
test("login redirects stay within the app", () => {
  for (const value of [null, "https://evil.invalid", "//evil.invalid", "/\\evil.invalid", "/\tevil.invalid", "/signin", "/foo/../signin"])
    assert.equal(safeNextPath(value), "/", String(value));
  assert.equal(safeNextPath("/maintenance/mttr?machine=1"), "/maintenance/mttr?machine=1");
});
