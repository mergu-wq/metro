import assert from "node:assert/strict";
import { fetchWithRetry } from "./lib/fetch-retry.mjs";

const originalFetch = globalThis.fetch;
try {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls < 3) throw new TypeError("simulated transient socket reset");
    return new Response("ok", { status: 200 });
  };
  const networkRetry = await fetchWithRetry("https://gis.example.test/roads", {}, {
    attempts: 3, timeoutMs: 1000, baseDelayMs: 0, label: "network retry test"
  });
  assert.equal(networkRetry.status, 200);
  assert.equal(calls, 3);

  calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return calls === 1
      ? new Response("busy", { status: 503 })
      : new Response("ok", { status: 200 });
  };
  const httpRetry = await fetchWithRetry("https://gis.example.test/parcels", {}, {
    attempts: 2, timeoutMs: 1000, baseDelayMs: 0, label: "HTTP retry test"
  });
  assert.equal(httpRetry.status, 200);
  assert.equal(calls, 2);

  calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response("not found", { status: 404 });
  };
  const permanent = await fetchWithRetry("https://gis.example.test/missing", {}, {
    attempts: 4, timeoutMs: 1000, baseDelayMs: 0, label: "permanent HTTP test"
  });
  assert.equal(permanent.status, 404);
  assert.equal(calls, 1);

  calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new TypeError("simulated outage");
  };
  await assert.rejects(
    fetchWithRetry("https://gis.example.test/offline", {}, {
      attempts: 3, timeoutMs: 1000, baseDelayMs: 0, label: "exhaustion test"
    }),
    /failed after 3 attempts/
  );
  assert.equal(calls, 3);
  console.log("[GIS retry tests] transient network errors, retryable HTTP statuses and permanent HTTP errors passed.");
} finally {
  globalThis.fetch = originalFetch;
}
