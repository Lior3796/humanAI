import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("keeps a token text size next to a token text colour", () => {
    expect(cn("text-body text-ink")).toBe("text-body text-ink");
    expect(cn("text-label text-ink", "text-ground")).toBe(
      "text-label text-ground",
    );
  });

  it("lets a later token text size win", () => {
    expect(cn("text-body", "text-small")).toBe("text-small");
  });

  it("treats rounded-pill as a radius", () => {
    expect(cn("rounded-pill", "rounded-sm")).toBe("rounded-sm");
  });
});
