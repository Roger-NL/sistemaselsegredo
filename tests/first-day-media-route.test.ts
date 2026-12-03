import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/first-day/[...asset]/route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("returns a noncacheable gateway error when the art transport fails", async () => {
  vi.stubEnv("FIRST_DAY_READ_WRITE_TOKEN", "test-token");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
  const asset = ["art-v2", "capa-gibi-desktop.webp"];
  const request = new NextRequest(`https://basedspeak.test/first-day/${asset.join("/")}`);

  const response = await GET(request, { params: Promise.resolve({ asset }) });

  expect(response.status).toBe(502);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
});
