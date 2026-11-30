import assert from "node:assert/strict";
import test from "node:test";
import jiti from "jiti";

const { quoteReply } = jiti(import.meta.url)("../src/concepts/quoteReply.ts");
const inquiry = { project: "First_Project", owner: "Alex Morgan", sender: "buyer@example.com" };
const catalog = {
  "MET-LQD-12": { category: "Underbar Equipment" },
  "MET-LQD-18": { category: "Underbar Equipment" },
  TABLE: { category: "Work Tables & Stands" },
};
const quote = {
  rows: [
    { product: "MET-LQD-12", qty: 2, unit: 97200 },
    { product: "MET-LQD-18", qty: 6, unit: 101900 },
  ],
  discount: 10,
  total: 725220,
};

test("the customer can reconcile each model, category and discount to the quoted total", () => {
  const lines = quoteReply(inquiry, quote, "en", catalog).split("\n");
  assert.ok(lines.includes("MET-LQD-12 | 2 | $972.00 | $1,944.00 | $1,749.60"));
  assert.ok(lines.includes("MET-LQD-18 | 6 | $1,019.00 | $6,114.00 | $5,502.60"));
  assert.deepEqual(lines.slice(lines.indexOf("Category totals after discount")), [
    "Category totals after discount", "Bar equipment: $7,252.20", "",
    "Subtotal before discount: $8,058.00", "Discount (10%): -$805.80",
    "Quotation total (USD): $7,252.20", "Freight is quoted separately.", "", "Alex Morgan",
  ]);
});

test("all reply languages start with Dear Customer and localize category labels", () => {
  for (const [lang, label] of Object.entries({ en: "Bar equipment", "zh-CN": "吧台设备", "zh-TW": "吧檯設備", es: "Equipos de bar" })) {
    const body = quoteReply(inquiry, quote, lang, catalog);
    assert.equal(body.split("\n")[0], "Dear Customer,");
    assert.ok(body.includes(label + ": $7,252.20"));
    assert.ok(!body.includes(inquiry.sender));
  }
});

test("category totals use rounded net unit prices, including products missing from the catalog", () => {
  const rows = [
    { product: "TABLE", qty: 3, unit: 105 },
    { product: "MISC", qty: 1, unit: 200 },
  ];
  const body = quoteReply(inquiry, { rows, discount: 10, total: 465 }, "en", catalog);
  assert.ok(body.includes("TABLE | 3 | $1.05 | $3.15 | $2.85"));
  assert.ok(body.includes("Work tables & stands: $2.85\nOther items: $1.80"));
  assert.ok(body.includes("Discount (10%): -$0.50\nQuotation total (USD): $4.65"));

  const fullPrice = quoteReply(inquiry, { rows, discount: 0, total: 515 }, "en", catalog);
  assert.ok(fullPrice.includes("Discount (0%): $0.00\nQuotation total (USD): $5.15"));
});
