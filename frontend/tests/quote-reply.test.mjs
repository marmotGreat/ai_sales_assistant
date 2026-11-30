import assert from "node:assert/strict";
import test from "node:test";
import jiti from "jiti";

const { quoteBreakdown, quoteReply } = jiti(import.meta.url)("../src/concepts/quoteReply.ts");
const inquiry = { project: "First_Project", owner: "Alex Morgan", sender: "buyer@example.com" };
const catalog = {
  "MET-LQD-12": { name: "Liquor Display", detail: "12 inches wide", category: "Underbar Equipment" },
  "MET-LQD-18": { name: "Liquor Display", detail: "18 inches wide", category: "Underbar Equipment" },
  TABLE: { name: "Prep table", detail: "", category: "Work Tables & Stands" },
};
const quote = {
  rows: [
    { product: "MET-LQD-12", qty: 2, unit: 97200 },
    { product: "MET-LQD-18", qty: 6, unit: 101900 },
  ],
  discount: 10,
  total: 725220,
};

test("customer lines identify each variant by name and specifications and reconcile to the quoted total", () => {
  const lines = quoteReply(inquiry, quote, "en", catalog).split("\n");
  assert.deepEqual(lines.slice(4, 7), [
    "Product name | Specifications | Qty | Net amount",
    "Liquor Display | 12 inches wide | 2 | $1,749.60",
    "Liquor Display | 18 inches wide | 6 | $5,502.60",
  ]);
  assert.ok(!lines.some(line => /MET-LQD|Model/.test(line)));
  assert.deepEqual(quoteBreakdown(quote, "en", catalog).lines.map(r => r.modelId), ["MET-LQD-12", "MET-LQD-18"]);
  assert.deepEqual(lines.slice(lines.indexOf("Category totals after discount")), [
    "Category totals after discount", "Bar equipment: $7,252.20", "",
    "Subtotal before discount: $8,058.00", "Discount (10%): -$805.80",
    "Quotation total (USD): $7,252.20", "Freight is quoted separately.", "", "Alex Morgan",
  ]);
});

test("all reply languages start with Dear Customer and localize category labels", () => {
  for (const [lang, label, name, specHeading] of [
    ["en", "Bar equipment", "Liquor Display", "Specifications"],
    ["zh-CN", "吧台设备", "酒瓶展示架", "规格描述"],
    ["zh-TW", "吧檯設備", "酒瓶展示架", "規格描述"],
    ["es", "Equipos de bar", "Expositor de botellas", "Especificaciones"],
  ]) {
    const body = quoteReply(inquiry, quote, lang, catalog);
    assert.equal(body.split("\n")[0], "Dear Customer,");
    assert.ok(body.includes(label + ": $7,252.20"));
    assert.equal(body.split("\n")[4].split(" | ")[1], specHeading);
    assert.ok(body.includes(name + " | 12 inches wide | 2 | $1,749.60"));
    assert.ok(!body.includes(inquiry.sender));
  }
});

test("category totals use rounded net unit prices, including products missing from the catalog", () => {
  const rows = [
    { product: "TABLE", qty: 3, unit: 105 },
    { product: "MISC", qty: 1, unit: 200 },
  ];
  const body = quoteReply(inquiry, { rows, discount: 10, total: 465 }, "en", catalog);
  assert.ok(body.includes("Prep table | — | 3 | $2.85"));
  assert.ok(body.includes("— | — | 1 | $1.80"));
  assert.doesNotMatch(body, /TABLE|MISC/);
  assert.ok(body.includes("Work tables & stands: $2.85\nOther items: $1.80"));
  assert.ok(body.includes("Discount (10%): -$0.50\nQuotation total (USD): $4.65"));

  const fullPrice = quoteReply(inquiry, { rows, discount: 0, total: 515 }, "en", catalog);
  assert.ok(fullPrice.includes("Discount (0%): $0.00\nQuotation total (USD): $5.15"));
});

test("saved item text takes precedence over a changed or missing catalog entry", () => {
  const rows = [{...quote.rows[0], name:"Custom display", description:"Brushed steel", modelId:"RETIRED-MODEL"}];
  const body = quoteReply(inquiry, {...quote, rows, total:174960}, "en", catalog);
  assert.ok(body.includes("Custom display | Brushed steel | 2 | $1,749.60"));
  assert.doesNotMatch(body, /RETIRED-MODEL|MET-LQD|12 inches wide/);
});

test("an old generated table upgrades inside a saved draft and keeps the salesperson's text", () => {
  const oldDraft = [
    "Dear Pat,", "", "Model | Qty | Unit price | Line subtotal | After discount",
    "MET-LQD-12 | 2 | $972.00 | $1,944.00 | $1,749.60",
    "MET-LQD-18 | 6 | $1,019.00 | $6,114.00 | $5,502.60", "", "Delivery on Friday.",
  ].join("\r\n");
  const body = quoteReply(inquiry, quote, "en", catalog, oldDraft);
  assert.ok(body.startsWith("Dear Pat,\r\n\r\nProduct name | Specifications | Qty | Net amount"));
  assert.ok(body.endsWith("Liquor Display | 18 inches wide | 6 | $5,502.60\r\n\r\nDelivery on Friday."));
  assert.doesNotMatch(body, /MET-LQD/);
  assert.equal(quoteReply(inquiry, quote, "en", catalog, "My own message."), "My own message.");
  assert.equal(quoteReply(inquiry, quote, "en", catalog, ""), "");
});
