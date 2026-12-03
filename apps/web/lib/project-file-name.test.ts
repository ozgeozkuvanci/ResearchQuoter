import { describe, expect, it } from "vitest";

import { projectFileName } from "./project-file-name";

describe("projectFileName", () => {
  it("keeps Turkish letters and removes characters Windows does not allow", () => {
    expect(projectFileName("Tez: Bölüm/1")).toBe("Tez Bölüm 1.rwproje");
    expect(projectFileName("  Makale.  ")).toBe("Makale.rwproje");
    expect(projectFileName("???")).toBe("Project.rwproje");
  });
});
