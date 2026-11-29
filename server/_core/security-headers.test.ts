import { describe, expect, it, vi } from "vitest";
import { cspReportHandler, securityHeaders } from "./security-headers";

describe("securityHeaders", () => {
  it("sets baseline headers and continues", () => {
    const headers: Record<string, string> = {};
    const res = { setHeader: (k: string, v: string) => { headers[k] = v; } };
    const next = vi.fn();
    securityHeaders({} as never, res as never, next);
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(headers["Strict-Transport-Security"]).toContain("max-age=");
    expect(headers["Permissions-Policy"]).toContain("camera=(self)");
    expect(next).toHaveBeenCalledOnce();
  });

  it("sends the CSP in report-only mode so nothing is blocked yet", () => {
    const headers: Record<string, string> = {};
    securityHeaders({} as never, { setHeader: (k: string, v: string) => { headers[k] = v; } } as never, vi.fn());
    expect(headers["Content-Security-Policy"]).toBeUndefined();
    expect(headers["Content-Security-Policy-Report-Only"]).toContain("object-src 'none'");
    expect(headers["Content-Security-Policy-Report-Only"]).toContain("report-uri /api/csp-report");
  });

  it("answers CSP reports with 204", () => {
    const status = vi.fn(() => ({ end: vi.fn() }));
    cspReportHandler({ body: { "csp-report": { "blocked-uri": "https://x.test", "violated-directive": "script-src" } } } as never, { status } as never, vi.fn());
    expect(status).toHaveBeenCalledWith(204);
  });
});
