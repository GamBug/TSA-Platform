import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createPrototypeHandler, legacyStudentRedirect } from "../server.mjs";
import { privateQuestionFixture, privateTrueFalseGroupFixture } from "../src/private-question-fixture.mjs";

const privateExplanationSentinels = [privateQuestionFixture, privateTrueFalseGroupFixture]
  .map((fixture) => fixture.private.explanation.map((part) => part.text).join("\n"));

function assertNoPrivateExplanations(response, path) {
  const body = response.body.toString("utf8");
  for (const sentinel of privateExplanationSentinels) {
    assert.equal(body.includes(sentinel), false, `${path} exposed a private explanation`);
  }
}

describe("local static server public-file boundary", () => {
  it("opens the React student app from the home page and the retired student links", async () => {
    const handler = createPrototypeHandler();
    for (const [url, location] of [
      ["/", "/student/"], ["/index.html", "/student/"], ["/?student=other", "/student/"],
      ["/?student=postgres-v2", "/student/?mode=numeric"], ["/index.html?student=postgres-v3", "/student/?mode=simulation"],
    ]) {
      const response = await handler({ method: "GET", url });
      assert.equal(response.status, 303, url);
      assert.equal(response.headers.Location, location, url);
      assert.equal(response.body, "", url);
    }
    // The public demo serves the student app only; its reverse proxy redirects the bare home itself.
    assert.equal((await createPrototypeHandler({ studentOnly: true })({ method: "GET", url: "/" })).status, 404);
  });

  it("serves no file outside the student build, neither private sources nor the retired screens", async () => {
    const handler = createPrototypeHandler();
    assert.equal((await handler({ method: "GET", url: "/local-auth/session" })).status, 404);
    for (const path of [
      "/src/private-question-fixture.mjs",
      "/private-question-fixture.mjs",
      "/../src/private-question-fixture.mjs",
      "/%2e%2e/src/private-question-fixture.mjs",
      "/apps/practice-prototype/src/private-question-fixture.mjs",
      "/tools/question-factory/cli.mjs",
      "/tools/question-factory/reading.mjs",
      "/data/research/reading_questions.txt",
      "/data/research/reading_questions.progress.json",
      "/app/nonexistent.js",
      "/app/main.js", "/app/staff.js", "/app/api.js", "/app/persistent-api.js", "/app/demo-notice.js",
      "/styles.css", "/fonts.css", "/vendor/katex.mjs", "/node_modules/katex/package.json",
    ]) {
      const response = await handler({ method: "GET", url: path });
      assert.equal(response.status, 404, path);
      assertNoPrivateExplanations(response, path);
      assert.doesNotMatch(String(response.body), /answerKey|Subtract 2 from each side/);
    }
    assert.equal((await handler({ method: "POST", url: "/" })).status, 404);
  });

  it("maps retired student UI links to React student app modes only", () => {
    assert.equal(legacyStudentRedirect("/?student=postgres"), "/student/");
    assert.equal(legacyStudentRedirect("/?student=postgres-v2"), "/student/?mode=numeric");
    assert.equal(legacyStudentRedirect("/index.html?student=postgres-v4"), "/student/?mode=interactions");
    assert.equal(legacyStudentRedirect("/?student=postgres-v3"), "/student/?mode=simulation");
    for (const url of ["/", "/?student=other", "/?student=__proto__", "/app/main.js?student=postgres", "/student/?student=postgres"]) {
      assert.equal(legacyStudentRedirect(url), null, url);
    }
  });

  it("serves the React student app only from its build index and flat asset files", async () => {
    const handler = createPrototypeHandler();
    const redirect = await handler({ method: "GET", url: "/student" });
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.Location, "/student/");
    const index = await handler({ method: "GET", url: "/student/" });
    // A missing build is reported plainly instead of falling back to another page.
    assert.ok([200, 503].includes(index.status));
    if (index.status === 200) {
      assert.equal(index.headers["Content-Type"], "text/html; charset=utf-8");
      const script = /src="(\/student\/assets\/[^"]+\.js)"/.exec(index.body.toString("utf8"))?.[1];
      assert.ok(script, "index references a script bundle");
      const bundle = await handler({ method: "GET", url: script });
      assert.equal(bundle.status, 200);
      assert.equal(bundle.headers["Content-Type"], "text/javascript; charset=utf-8");
    } else {
      assert.match(index.body.toString("utf8"), /npm run build:student/);
    }
    for (const url of [
      "/student/../server.mjs", "/student/assets/%2e%2e/package.json", "/student/package.json",
      "/student/src/main.tsx", "/student/assets/missing.js", "/student/assets/notes.txt", "/student/assets/.hidden.js",
    ]) {
      assert.equal((await handler({ method: "GET", url })).status, 404, url);
    }
  });

  it("routes mock APIs without exposing source files or accepting non-mock server paths", async () => {
    const handler = createPrototypeHandler();
    const catalog = await handler({ method: "GET", url: "/mock/catalog" });
    assert.equal(catalog.status, 200);
    assert.deepEqual(JSON.parse(catalog.body).domains.map((domain) => domain.domain), ["MATH", "READING", "SCIENCE"]);
    const privatePath = await handler({ method: "GET", url: "/src/private-question-fixture.mjs" });
    assert.equal(privatePath.status, 404);
  });
});
