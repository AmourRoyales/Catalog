import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CadCatalogInput } from "@/lib/cad-catalog";

const mocks = vi.hoisted(() => ({ user: vi.fn(), insertCatalog: vi.fn(), insertItems: vi.fn(), removeItems: vi.fn(), removeCatalog: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.user,
  unauthorized: () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
}));
vi.mock("@/lib/mongo", () => ({
  getDb: async () => ({ collection: (name: string) => name === "cad_catalogs"
    ? { insertOne: mocks.insertCatalog, deleteOne: mocks.removeCatalog }
    : { insertMany: mocks.insertItems, deleteMany: mocks.removeItems } }),
  newId: (() => { let n = 0; return () => `id-${++n}`; })(),
  newShareCode: () => "share-code",
  serialize: ({ _id, ...rest }: { _id: string }) => ({ id: _id, ...rest }),
}));

import { POST } from "./route";

function codeCatalog(): CadCatalogInput {
  return {
    name: "Solitaires & Men's Rings", metals: ["14k", "18k"], extra_percent: 5, show_price: true, show_branding: true,
    filters: { categories: ["Ring"], datasets: ["luxe"], search: "", mode: "AND", priceMin: "", priceMax: "",
      by: "code", codeSeries: ["luxe:LRS", "luxe:MR"], codeFrom: "1", codeTo: "2" },
    items: ["LRS-001", "LRS-002", "MR-001", "MR-002"].map((code, i) => ({
      design_id: `luxe::Ladies Ring::Ring:${code}`, dataset: "luxe", collection: "Ladies Ring", design_code: code,
      design_type: "Ring", cad_url: `https://example.com/${code}.png`, display_order: i,
      prices: { "14k": { price: 100 + i, certifiedSource: null }, "18k": { price: 150 + i, certifiedSource: null } },
    })),
  };
}

const request = (body: unknown) => new Request("http://localhost/api/cad-catalogs", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: "user" });
  mocks.insertCatalog.mockResolvedValue({});
  mocks.insertItems.mockResolvedValue({});
});

describe("CAD catalog create API", () => {
  it("creates a design-code catalog with its series, filters and ordered designs", async () => {
    const response = await POST(request(codeCatalog()));
    expect(response.status).toBe(200);
    const catalog = mocks.insertCatalog.mock.calls[0][0];
    expect(catalog).toMatchObject({
      code: "share-code", status: "active", name: "Solitaires & Men's Rings", categories: ["Ring"], code_series: ["LRS", "MR"],
      filters: { by: "code", codeSeries: ["luxe:LRS", "luxe:MR"], codeFrom: "1", codeTo: "2" },
    });
    const items = mocks.insertItems.mock.calls[0][0];
    expect(items.map((i: { design_code: string }) => i.design_code)).toEqual(["LRS-001", "LRS-002", "MR-001", "MR-002"]);
    expect(items.map((i: { display_order: number }) => i.display_order)).toEqual([0, 1, 2, 3]);
    expect(items.every((i: { catalog_id: string }) => i.catalog_id === catalog._id)).toBe(true);
  });

  it("creates a catalog without metals and without prices", async () => {
    const input = { ...codeCatalog(), metals: [], show_price: true };
    input.items = input.items.map((item) => ({ ...item, prices: {} }));
    const response = await POST(request(input));
    expect(response.status).toBe(200);
    expect(mocks.insertCatalog.mock.calls[0][0]).toMatchObject({ metals: [], show_price: false });
    expect(mocks.insertItems.mock.calls[0][0]).toHaveLength(4);
  });

  it("rejects an empty or unpriced catalog without writing", async () => {
    expect((await POST(request({ ...codeCatalog(), items: [] }))).status).toBe(400);
    expect((await POST(request({ ...codeCatalog(), metals: ["14k", "Platinum"] }))).status).toBe(400);
    expect(mocks.insertCatalog).not.toHaveBeenCalled();
  });

  it("rolls the catalog back when its designs cannot be written", async () => {
    mocks.insertItems.mockRejectedValueOnce(new Error("write failed"));
    expect((await POST(request(codeCatalog()))).status).toBe(500);
    expect(mocks.removeCatalog).toHaveBeenCalledTimes(1);
  });
});
