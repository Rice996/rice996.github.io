import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker/index.js";

const origin = "https://studio.example.test";
const env = { ADMIN_EMAIL: "owner@example.test" };
const nonOwner = {
    Origin: origin,
    "oai-authenticated-user-id": "another-person",
    "oai-authenticated-user-email": "reader@example.test",
};

test("readers and other signed-in accounts cannot configure or request a release", async () => {
    for (const path of ["/studio/github/start", "/studio/github/verify", "/studio/github/disconnect", "/api/studio/articles/welcome/publish"]) {
        const send = headers => worker.fetch(new Request(origin + path, {method: "POST", headers}), env);
        assert.equal((await send({Origin: origin})).status, 401);
        assert.equal((await send(nonOwner)).status, 403);
        assert.equal((await send({...nonOwner, "oai-authenticated-user-email": env.ADMIN_EMAIL, Origin: "https://other.example"})).status, 403);
    }
});

test("the GitHub setup page prompts for authentication without forwarding a callback code", async () => {
    const landing = await worker.fetch(new Request(origin + "/studio/github"), env);
    assert.equal(landing.status, 302);
    assert.equal(new URL(landing.headers.get("Location"), origin).searchParams.get("return_to"), "/studio/github");
    const callback = await worker.fetch(new Request(origin + "/studio/github/callback?code=sample&state=example"), env);
    assert.equal(callback.status, 401);
    assert.equal(callback.headers.get("Location"), null);
    assert.equal(callback.headers.get("Referrer-Policy"), "no-referrer");
    assert.ok(!(await callback.text()).includes("sample"));
});
