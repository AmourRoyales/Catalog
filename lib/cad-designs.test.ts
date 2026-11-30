import { describe, expect, it } from "vitest";
import { getAllCadDesigns, getCadCodeSeries, searchCadDesigns } from "@/lib/cad-designs";
import { cadCodeNumber, cadCodePrefix } from "@/lib/cad-codes";

describe("CAD category search", () => {
  it("returns the union of bracelet and necklace designs across libraries", () => {
    const datasets = ["design", "luxe"] as const;
    const bracelets = searchCadDesigns({ datasets: [...datasets], category: "Bracelet" });
    const necklaces = searchCadDesigns({ datasets: [...datasets], category: "Necklace" });
    const combined = searchCadDesigns({ datasets: [...datasets], categories: ["Bracelet", "Necklace"] });
    expect(bracelets.length).toBeGreaterThan(0);
    expect(necklaces.length).toBeGreaterThan(0);
    expect(new Set(combined.map((d) => d.id))).toEqual(new Set([...bracelets, ...necklaces].map((d) => d.id)));
    expect(combined).toHaveLength(bracelets.length + necklaces.length);
  });

  it("keeps tag filtering when multiple categories are selected", () => {
    const options = { datasets: ["luxe"] as ["luxe"], search: "Round", mode: "AND" as const };
    const combined = searchCadDesigns({ ...options, categories: ["Bracelet", "Necklace"] });
    expect(combined.length).toBeGreaterThan(0);
    expect(combined.every((d) => ["Bracelet", "Necklace"].includes(d.type) && d.tags.some((t) => /round/i.test(t)))).toBe(true);
  });

  it("an empty category selection browses all categories", () => {
    expect(searchCadDesigns({ datasets: ["luxe"], categories: [] })).toEqual(searchCadDesigns({ datasets: ["luxe"] }));
  });
});

describe("CAD design code series", () => {
  const both = ["design", "luxe"] as ("design" | "luxe")[];

  it("builds a Ladies Solitaire Ring catalog from every LRS-* design, in code order", () => {
    const lrs = searchCadDesigns({ datasets: both, codeSeries: ["luxe:LRS"], orderBy: "code" });
    const expected = getAllCadDesigns("luxe").filter((d) => cadCodePrefix(d.code) === "LRS");
    expect(lrs.length).toBe(expected.length);
    expect(lrs.length).toBeGreaterThan(1000);
    expect(lrs.every((d) => d.dataset === "luxe" && d.code.toUpperCase().startsWith("LRS") && d.type === "Ring")).toBe(true);
    expect(lrs.slice(0, 3).map((d) => d.code)).toEqual(["LRS-001", "LRS-002", "LRS-003"]);
    const numbers = lrs.map((d) => cadCodeNumber(d.code)!);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  });

  it("keeps LR-* apart from LRS-* and from the Design library's LR-* codes", () => {
    const lr = searchCadDesigns({ datasets: both, codeSeries: ["luxe:LR"] });
    expect(lr.length).toBeGreaterThan(0);
    expect(lr.every((d) => d.dataset === "luxe" && cadCodePrefix(d.code) === "LR")).toBe(true);
  });

  it("combines series in the order picked, with a number range", () => {
    const result = searchCadDesigns({ datasets: ["luxe"], codeSeries: ["luxe:MR", "luxe:LRS"], codeFrom: 1, codeTo: 20, orderBy: "code" });
    const prefixes = result.map((d) => cadCodePrefix(d.code));
    expect(prefixes.indexOf("LRS")).toBeGreaterThan(prefixes.lastIndexOf("MR"));
    expect(result.every((d) => { const n = cadCodeNumber(d.code)!; return n >= 1 && n <= 20; })).toBe(true);
    expect(result.filter((d) => cadCodePrefix(d.code) === "MR").length).toBeGreaterThan(0);
  });

  it("still applies the tag search inside a series", () => {
    const oval = searchCadDesigns({ datasets: ["luxe"], codeSeries: ["luxe:LRS"], search: "Oval" });
    expect(oval.length).toBeGreaterThan(0);
    expect(oval.every((d) => cadCodePrefix(d.code) === "LRS" && d.tags.some((t) => /oval/i.test(t)))).toBe(true);
  });

  it("lists named Luxe series, including types the category filter cannot reach", () => {
    const series = getCadCodeSeries();
    const byKey = new Map(series.map((s) => [s.key, s]));
    expect(byKey.get("luxe:LRS")).toMatchObject({ label: "Ladies Solitaire Ring", types: ["Ring"] });
    expect(byKey.get("luxe:MR")).toMatchObject({ label: "Men's Ring" });
    expect(byKey.get("luxe:LRS")!.count).toBe(searchCadDesigns({ datasets: ["luxe"], codeSeries: ["luxe:LRS"] }).length);
    for (const key of ["luxe:BN", "luxe:TS", "luxe:NP"]) {
      expect(searchCadDesigns({ datasets: ["luxe"], codeSeries: [key] }).length).toBe(byKey.get(key)!.count);
    }
    expect(series[0].dataset).toBe("luxe");
  });
});
