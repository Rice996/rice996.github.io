import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker/index.js";

const origin = "https://studio.example.test";
const owner = {
    "oai-authenticated-user-id": "fixture-owner",
    "oai-authenticated-user-email": "author@example.test",
};
const config = { ADMIN_EMAIL: owner["oai-authenticated-user-email"] };

test("writer and manager links retain the selected layout through authentication", async () => {
    for (const layout of ["write", "manage"]) {
        const path = "/studio?layout=" + layout + "&article=welcome";
        for (const env of [config, { AUTH_MODE: "password" }]) {
            const result = await worker.fetch(new Request(origin + path), env);
            assert.equal(result.status, 302);
            const login = new URL(result.headers.get("Location"), origin);
            assert.equal(login.searchParams.get("return_to"), path);
        }
        const page = await worker.fetch(new Request(origin + path, {headers: owner}), config);
        assert.equal(page.status, 200);
        assert.ok((await page.text()).includes('data-layout="' + layout + '"'));
    }
});

test("unrecognized layouts use the writing view", async () => {
    for (const path of ["/studio", "/studio?layout=unknown"]) {
        const page = await worker.fetch(new Request(origin + path, {headers: owner}), config);
        assert.equal(page.status, 200);
        assert.ok((await page.text()).includes('data-layout="write"'));
    }
});
