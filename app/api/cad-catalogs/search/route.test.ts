import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.user,
  unauthorized: () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
}));
// Browsing without quotes never reaches the stock database.
vi.mock("@/lib/cad-stock", () => ({ lookupCertifiedRate: vi.fn(), estimateCaratFromMeasurement: vi.fn() }));

import { POST } from "./route";

type Item = { design: { code: string; dataset: string; type: string } };
const search = async (body: Record<string, unknown>) => {
  const res = await POST(new Request("http://localhost/api/cad-catalogs/search", { method: "POST", body: JSON.stringify({ withQuotes: false, ...body }) }));
  return { status: res.status, body: await res.json() as { items: Item[]; total: number; truncated?: boolean } };
};

beforeEach(() => mocks.user.mockResolvedValue({ id: "user" }));

describe("CAD design search by code series", () => {
  it("pages LRS-* designs in code order", async () => {
    const { status, body } = await search({ datasets: ["design", "luxe"], codeSeries: ["luxe:LRS"], orderBy: "code" });
    expect(status).toBe(200);
    expect(body.total).toBeGreaterThan(1000);
    expect(body.items).toHaveLength(40);
    expect(body.items.slice(0, 4).map((i) => i.design.code)).toEqual(["LRS-001", "LRS-002", "LRS-003", "LRS-004"]);
  });

  it("selects all matching designs of several series within a number range", async () => {
    const { body } = await search({ datasets: ["luxe"], codeSeries: ["luxe:MR", "luxe:LRS"], codeFrom: "1", codeTo: "5", orderBy: "code", all: true });
    expect(body.items.map((i) => i.design.code)).toEqual(["MR-001", "MR-002", "MR-003", "MR-004", "MR-005", "LRS-001", "LRS-002", "LRS-003", "LRS-004", "LRS-005"]);
    expect(body.total).toBe(10);
  });

  it("lists designs without prices when no metal is picked", async () => {
    const res = await POST(new Request("http://localhost/api/cad-catalogs/search", {
      method: "POST", body: JSON.stringify({ datasets: ["luxe"], metals: [], codeSeries: ["luxe:MR"], orderBy: "code", priceMin: "100" }),
    }));
    const body = await res.json() as { items: (Item & { quotes: object })[]; total: number };
    expect(res.status).toBe(200);
    expect(body.total).toBeGreaterThan(400); // price range is ignored without a metal
    expect(body.items[0].design.code).toBe("MR-001");
    expect(body.items.every((i) => Object.keys(i.quotes).length === 0)).toBe(true);
  });

  it("ignores malformed series keys and requires a login", async () => {
    const { body } = await search({ datasets: ["luxe"], codeSeries: ["luxe:BN", "luxe:bn; drop", 5], orderBy: "code", all: true });
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.every((i) => i.design.code.toUpperCase().startsWith("BN"))).toBe(true);
    mocks.user.mockResolvedValueOnce(null);
    expect((await search({ codeSeries: ["luxe:LRS"] })).status).toBe(401);
  });
});
