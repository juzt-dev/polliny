import { describe, expect, it } from "vitest";
import { buttonClass } from "@/components/ui/buttonClass";

describe("buttonClass", () => {
  it("defaults to a primary medium button", () => {
    expect(buttonClass({})).toBe("pl-btn pl-btn--primary");
  });

  it("adds the size modifier for sm and xs only", () => {
    expect(buttonClass({ variant: "secondary", size: "sm" })).toBe("pl-btn pl-btn--secondary pl-btn--sm");
    expect(buttonClass({ size: "xs", className: "x" })).toBe("pl-btn pl-btn--primary pl-btn--xs x");
  });
});
