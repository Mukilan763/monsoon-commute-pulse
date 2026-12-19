import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  confirmPin,
  createPin,
  fetchWeather,
  getPinsWsUrl,
  resolvePin,
  searchCities,
} from "./api.ts";

describe("api client", () => {
  it("builds WebSocket URL from default API base", () => {
    assert.equal(getPinsWsUrl(), "ws://localhost:8080/ws/pins");
  });

  it("short-circuits searchCities when query is under 2 chars", async () => {
    const res = await searchCities("a");
    assert.deepEqual(res, []);
  });

  it("fetchWeather parses JSON on 200 and throws error message on failure", async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ location: { name: "Chennai" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })) as typeof fetch;

      const ok = await fetchWeather("Chennai");
      assert.equal(ok.location.name, "Chennai");

      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: "City not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        })) as typeof fetch;

      await assert.rejects(() => fetchWeather("Nowhere"), /City not found/);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("createPin, confirmPin, and resolvePin hit expected endpoints", async () => {
    const origFetch = globalThis.fetch;
    const calls: { url: string; method: string }[] = [];
    try {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          url: String(input),
          method: init?.method || "GET",
        });
        return new Response(
          JSON.stringify({
            id: "pin-1",
            lat: 13.08,
            lng: 80.27,
            city: "Chennai",
            severity: "clear",
            note: "Drained",
            confirmations: 2,
            created_at: new Date().toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch;

      await createPin({
        lat: 13.08,
        lng: 80.27,
        city: "Chennai",
        severity: "ankle_deep",
      });
      await confirmPin("pin-1");
      await resolvePin("pin-1");

      assert.equal(calls[0].method, "POST");
      assert.ok(calls[0].url.endsWith("/api/pins"));
      assert.ok(calls[1].url.endsWith("/api/pins/pin-1/confirm"));
      assert.ok(calls[2].url.endsWith("/api/pins/pin-1/resolve"));
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
