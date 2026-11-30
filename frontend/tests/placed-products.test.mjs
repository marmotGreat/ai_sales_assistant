import assert from "node:assert/strict";
import test from "node:test";
import jiti from "jiti";

const { matchStoredPlan, placedProducts } = jiti(import.meta.url)("../src/lib/placedProducts.ts");
const table = { id: "MET-WT-2430", sku: "MET-WT-2430", name: "Work Table", priceCents: 40200 };
const solid = { id: "LIT-AEHP36-ISDD", sku: "LIT-AEHP36-ISDD", name: "Solid door", priceCents: 12000 };
const clear = { ...solid, id: solid.id + "#2", name: "Clear door", priceCents: 16000 };
const catalog = Object.fromEntries([table, solid, clear].map(p => [p.id, p]));
const piece = (product, key) => ({ product, key, rotation: 0, x: 0, y: 0 });

test("saved models match a unique catalog entry and retain their numbered positions", () => {
  const plan = { room: {}, items: [piece("met–wt-2430 ", "a"), piece(table.id, "b"), piece("unknown", "c")] };
  const matched = matchStoredPlan(plan, catalog);
  const groups = placedProducts([piece("table-four", "f"), ...matched.items], catalog);
  assert.equal(groups.products.get(table.id).product, table);
  assert.deepEqual(groups.products.get(table.id).pieces, [{ key: "a", number: 2 }, { key: "b", number: 3 }]);
  assert.deepEqual([...groups.furniture.keys()], ["table-four"]);
  assert.deepEqual([...groups.unknown.keys()], ["unknown"]);
  assert.equal(matched.items[0].product, table.id);
});

test("distinct configurations keep their own prices and an ambiguous legacy SKU remains unresolved", () => {
  const plan = { room: {}, items: [piece(solid.id, "a"), piece(clear.id, "b"), piece(solid.sku.toLowerCase(), "c")] };
  const matched = matchStoredPlan(plan, catalog);
  const {products, unknown} = placedProducts(matched.items, catalog);
  assert.deepEqual(Array.from(products.values(), group => group.product.priceCents), [12000, 16000]);
  assert.deepEqual([...unknown.keys()], [solid.sku.toLowerCase()]);
});
