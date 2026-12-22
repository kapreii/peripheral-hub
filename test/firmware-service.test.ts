import { describe, expect, test } from "vitest";
import { createFirmwareService } from "../src/core/firmware-service.ts";

const page = (body: string) => `${body}<p>Latest Version</p><a>v5.4.0 - Release</a>`;

describe("firmware service (runs in the desktop app's main process)", () => {
  test("returns the parsed latest firmware", async () => {
    const svc = createFirmwareService(async (url) => (url.endsWith("5.4.0") ? page("Firmware 2.14.0") : page("")));
    expect((await svc.latest()).firmware).toBe("2.14.0");
  });

  test("caches a good answer instead of refetching", async () => {
    let calls = 0;
    const svc = createFirmwareService(async (url) => { calls++; return url.endsWith("5.4.0") ? page("Firmware 2.14.0") : page(""); });
    await svc.latest();
    const first = calls;
    expect(first).toBeGreaterThan(0);
    await svc.latest();
    expect(calls).toBe(first);
  });

  test("retries after a failure instead of caching it", async () => {
    let online = false;
    const svc = createFirmwareService(async (url) => {
      if (!online) throw new Error("offline");
      return url.endsWith("5.4.0") ? page("Firmware 2.14.0") : page("");
    });
    expect((await svc.latest()).firmware).toBeNull();
    online = true;
    expect((await svc.latest()).firmware).toBe("2.14.0");
  });

  test("refetches once the cache is older than an hour", async () => {
    let t = 0, calls = 0;
    const svc = createFirmwareService(async (url) => { calls++; return url.endsWith("5.4.0") ? page("Firmware 2.14.0") : page(""); }, { now: () => t });
    await svc.latest();
    const first = calls;
    t = 61 * 60 * 1000;
    await svc.latest();
    expect(calls).toBeGreaterThan(first);
  });
});
