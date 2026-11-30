import { describe, expect, it } from "vitest";
import { cadCodeInRange, cadCodeNumber, cadCodePrefix, cadCodeSeriesKey, compareCadCodes } from "@/lib/cad-codes";

describe("design code parsing", () => {
  it("reads the series letters, tolerating case and stray spaces", () => {
    expect(cadCodePrefix("LRS-0012")).toBe("LRS");
    expect(cadCodePrefix("MR-001")).toBe("MR");
    expect(cadCodePrefix("Le-0652")).toBe("LE");
    expect(cadCodePrefix(" LP -0495")).toBe("LP");
    expect(cadCodePrefix("1190 (VGD)")).toBe("");
    expect(cadCodeSeriesKey("luxe", "LRS-001")).toBe("luxe:LRS");
  });

  it("reads the design number ignoring separators, zero padding and variants", () => {
    expect(cadCodeNumber("LRS-0012")).toBe(12);
    expect(cadCodeNumber("LRS-001")).toBe(1);
    expect(cadCodeNumber("LR- 0624")).toBe(624);
    expect(cadCodeNumber("NS-0049-B")).toBe(49);
    expect(cadCodeNumber("SBWR(10)")).toBe(10);
    expect(cadCodeNumber("EX")).toBeNull();
  });

  it("orders codes by number, not as text", () => {
    const codes = ["LRS-0011", "LRS-002", "LRS-0010", "LRS-001", "NS-0049-B", "NS-0049"];
    expect([...codes].sort((a, b) => compareCadCodes(a, b))).toEqual([
      "LRS-001", "LRS-002", "LRS-0010", "LRS-0011", "NS-0049", "NS-0049-B",
    ]);
  });

  it("orders series as requested, then the rest alphabetically", () => {
    const codes = ["LRS-002", "MR-001", "BN-0003", "LRS-001", "LE-001"];
    expect([...codes].sort((a, b) => compareCadCodes(a, b, ["MR", "LRS"]))).toEqual([
      "MR-001", "LRS-001", "LRS-002", "BN-0003", "LE-001",
    ]);
  });

  it("checks a number range with either bound open", () => {
    expect(cadCodeInRange("LRS-0050", 1, 100)).toBe(true);
    expect(cadCodeInRange("LRS-0150", 1, 100)).toBe(false);
    expect(cadCodeInRange("LRS-0150", 100)).toBe(true);
    expect(cadCodeInRange("LRS-0050", undefined, 49)).toBe(false);
    expect(cadCodeInRange("EX", 1, 100)).toBe(false);
    expect(cadCodeInRange("EX")).toBe(true);
  });
});
