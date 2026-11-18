import { afterEach, describe, expect, it, vi } from "vitest";
import { assertOrigin } from "@/server/http/origin";

afterEach(() => vi.unstubAllEnvs());

function request(origin?: string) {
  return new Request("http://localhost:3000/api/platform/auth/challenge", {
    method: "POST",
    headers: origin ? { origin } : {},
  });
}

describe("platform origin validation", () => {
  it("accepts local aliases on the configured port during development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_ORIGIN", "http://127.0.0.1:3000");
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(() => assertOrigin(request(`http://${host}:3000`))).not.toThrow();
    }
    for (const origin of [
      undefined,
      "null",
      "http://localhost:3001",
      "https://localhost:3000",
      "http://localhost.evil.test:3000",
      "http://localhost:3000/path",
    ]) {
      expect(() => assertOrigin(request(origin))).toThrow("请求来源不匹配");
    }
  });

  it("requires the exact configured origin in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ORIGIN", "http://127.0.0.1:3000");
    expect(() => assertOrigin(request("http://127.0.0.1:3000"))).not.toThrow();
    expect(() => assertOrigin(request("http://localhost:3000"))).toThrow();
  });

  it("does not allow local aliases for a configured remote site", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_ORIGIN", "http://example.com:3000");
    expect(() => assertOrigin(request("http://localhost:3000"))).toThrow();
  });
});
