// Products sync: Supabase (where the team maintains products) -> MongoDB (what the app reads).
//
//   npm run sync:products                 check only — prints what differs, writes nothing
//   npm run sync:products -- --add        add products that are in Supabase but not in MongoDB
//   npm run sync:products -- --update     apply Supabase's changes to products in both
//   ... --only=LE-1251,JR-052             limit --add/--update to these product codes
//
// Products are matched by id (the Supabase id is the MongoDB _id). Nothing is
// ever deleted, catalogues are never touched, and products that exist only in
// MongoDB are left alone. Photos/videos are not copied: both sides point at
// the same R2 bucket, so only the media references are written.
import { MongoClient } from "mongodb";

const args = process.argv.slice(2);
const ADD = args.includes("--add");
const UPDATE = args.includes("--update");
const ONLY = new Set(
  (args.find((a) => a.startsWith("--only="))?.slice("--only=".length) ?? "")
    .split(",").map((c) => c.trim().toUpperCase()).filter(Boolean)
);
const unknown = args.filter((a) => !["--add", "--update"].includes(a) && !a.startsWith("--only="));
if (unknown.length) throw new Error(`Unknown option(s): ${unknown.join(" ")}`);

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB || !KEY || !process.env.MONGODB_URI) throw new Error("Supabase/MongoDB env vars missing — run with --env-file=.env");
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };

async function fetchAll(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${SB}/rest/v1/${table}?select=*&order=id.asc`, { headers: { ...headers, Range: `${from}-${from + 999}` } });
    if (!res.ok) throw new Error(`Supabase ${table}: ${res.status} ${await res.text()}`);
    const chunk = await res.json();
    rows.push(...chunk);
    if (chunk.length < 1000) break;
  }
  return rows;
}

const FIELDS = ["product_code", "name", "category", "subcategory", "stone_shape", "price", "description", "status"];
const code = (p) => String(p.product_code ?? "").trim().toUpperCase();
const sameValue = (a, b) => (a == null && b == null) || (typeof a === "number" || typeof b === "number" ? Number(a) === Number(b) : a === b);
const mediaKey = (list) => list.map((m) => `${m.id}|${m.file_url}|${m.sort_order}`).join("\n");
const short = (v) => (v == null ? "—" : JSON.stringify(v).replace(/\\n/g, " ").slice(0, 70));

// --- read both sides
const [sbProducts, sbMedia] = await Promise.all([fetchAll("products"), fetchAll("product_media")]);
const mediaByProduct = new Map();
for (const m of sbMedia) {
  if (!mediaByProduct.has(m.product_id)) mediaByProduct.set(m.product_id, []);
  mediaByProduct.get(m.product_id).push({ id: m.id, media_type: m.media_type, file_url: m.file_url, r2_key: m.r2_key, sort_order: m.sort_order });
}
for (const list of mediaByProduct.values()) list.sort((a, b) => a.sort_order - b.sort_order);

const client = await new MongoClient(process.env.MONGODB_URI).connect();
try {
  const products = client.db(process.env.DB_NAME || "catalog").collection("products");
  const mgProducts = await products.find({}).toArray();
  const mgById = new Map(mgProducts.map((d) => [String(d._id), d]));
  const mgByCode = new Map(mgProducts.map((d) => [code(d), d]));
  const sbIds = new Set(sbProducts.map((p) => String(p.id)));

  const toDoc = (p) => ({
    _id: p.id,
    ...Object.fromEntries(FIELDS.map((f) => [f, p[f] ?? null])),
    created_by: p.created_by ?? null,
    created_at: p.created_at ? new Date(p.created_at) : new Date(),
    product_media: mediaByProduct.get(p.id) ?? [],
    synced_from_supabase_at: new Date(),
  });

  // --- classify
  const missing = [], conflicts = [], changed = [];
  for (const p of sbProducts) {
    const mg = mgById.get(String(p.id));
    if (!mg) {
      // Same code under a different id: someone created it in the app too. Never overwrite it.
      const clash = mgByCode.get(code(p));
      (clash ? conflicts : missing).push(clash ? { p, clash } : p);
      continue;
    }
    const diff = {};
    for (const f of FIELDS) if (!sameValue(p[f] ?? null, mg[f] ?? null)) diff[f] = { mongo: mg[f] ?? null, supabase: p[f] ?? null };
    const media = mediaByProduct.get(p.id) ?? [];
    if (mediaKey(media) !== mediaKey(mg.product_media ?? [])) {
      diff.product_media = { mongo: `${(mg.product_media ?? []).length} files`, supabase: `${media.length} files` };
    }
    if (Object.keys(diff).length) changed.push({ p, diff });
  }
  const onlyInMongo = mgProducts.filter((d) => !sbIds.has(String(d._id)));
  const selected = (p) => !ONLY.size || ONLY.has(code(p));

  // --- report
  console.log(`Supabase ${sbProducts.length} products · MongoDB ${mgProducts.length} products\n`);
  console.log(`NEW in Supabase, not in MongoDB: ${missing.length}`);
  const byCategory = {};
  for (const p of missing) (byCategory[p.category ?? "—"] ??= []).push(`${p.product_code} (${(mediaByProduct.get(p.id) ?? []).length} media)`);
  for (const [cat, list] of Object.entries(byCategory)) console.log(`  ${cat} (${list.length}): ${list.sort().join(", ")}`);
  if (conflicts.length) {
    console.log(`\nCONFLICTS — code already used by a different MongoDB product (never added automatically): ${conflicts.length}`);
    for (const { p, clash } of conflicts) console.log(`  ${p.product_code}: Supabase id ${p.id} vs MongoDB id ${clash._id}`);
  }
  console.log(`\nCHANGED in Supabase (product in both, details differ): ${changed.length}`);
  for (const { p, diff } of changed) {
    console.log(`  ${p.product_code}: ${Object.entries(diff).map(([f, v]) => `${f} ${short(v.mongo)} → ${short(v.supabase)}`).join(" | ")}`);
  }
  console.log(`\nOnly in MongoDB (left alone): ${onlyInMongo.length}${onlyInMongo.length ? " — " + onlyInMongo.map((d) => d.product_code).join(", ") : ""}`);

  if (!ADD && !UPDATE) {
    console.log("\nCheck only — nothing written. Re-run with --add and/or --update to apply.");
  }

  // --- apply
  if (ADD) {
    const docs = missing.filter(selected).map(toDoc);
    if (docs.length) {
      const res = await products.insertMany(docs, { ordered: false });
      console.log(`\nADDED ${res.insertedCount} products to MongoDB: ${docs.map((d) => d.product_code).join(", ")}`);
    } else console.log("\nADDED 0 products (nothing to add).");
  }
  if (UPDATE) {
    const updates = changed.filter(({ p }) => selected(p));
    for (const { p } of updates) {
      const { _id, created_at, created_by, ...set } = toDoc(p);
      await products.updateOne({ _id }, { $set: set });
    }
    console.log(`\nUPDATED ${updates.length} products in MongoDB${updates.length ? ": " + updates.map(({ p }) => p.product_code).join(", ") : ""}`);
  }
  if (ONLY.size) {
    const known = new Set([...missing, ...changed.map((c) => c.p)].map(code));
    const unmatched = [...ONLY].filter((c) => !known.has(c));
    if (unmatched.length) console.log(`\n--only codes with nothing to sync: ${unmatched.join(", ")}`);
  }
} finally {
  await client.close();
}
