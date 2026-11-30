import { describe, expect, it } from "vitest";
import { downloadErrorMessage } from "./download-file";

describe("downloadErrorMessage", () => {
  it("explains access problems in plain words", () => {
    expect(downloadErrorMessage(403)).toContain("do not have access");
    expect(downloadErrorMessage(401)).toContain("sign in");
  });
  it("prefers the server's own short message", () => {
    expect(downloadErrorMessage(403, "You can only see your own departments.")).toBe("You can only see your own departments.");
  });
  it("never shows a long or technical message", () => {
    expect(downloadErrorMessage(500, "x".repeat(500))).toContain("try again");
  });
});
