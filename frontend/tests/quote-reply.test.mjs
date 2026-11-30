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

test("each category shows its net total and each item has its own specification and unit-price calculation", () => {
  const body = quoteReply(inquiry, quote, "en", catalog);
  assert.equal(body, [
    "Dear Customer,", "", "Our quotation for First_Project is attached.", "",
    "Unit prices and category totals include your 10% discount.", "",
    "Bar equipment — $7,252.20",
    "• Liquor Display", "  12 inches wide", "  2 × $874.80 = $1,749.60", "",
    "• Liquor Display", "  18 inches wide", "  6 × $917.10 = $5,502.60", "",
    "Subtotal before discount: $8,058.00", "Discount (10%): -$805.80",
    "Quotation total (USD): $7,252.20", "Freight is quoted separately.", "", "Alex Morgan",
  ].join("\n"));
  assert.doesNotMatch(body, /MET-LQD|Model|\|/);
  assert.deepEqual(quoteBreakdown(quote, "en", catalog).lines.map(r => r.modelId), ["MET-LQD-12", "MET-LQD-18"]);
});

test("all four reply languages use the same greeting and localize the product, category and price basis", () => {
  for (const [lang, group, name, priceNote] of [
    ["en", "Bar equipment", "Liquor Display", "include your 10% discount"],
    ["zh-CN", "吧台设备", "酒瓶展示架", "单价和品类小计"],
    ["zh-TW", "吧檯設備", "酒瓶展示架", "單價和品類小計"],
    ["es", "Equipos de bar", "Expositor de botellas", "descuento del 10%"],
  ]) {
    const body = quoteReply(inquiry, quote, lang, catalog);
    assert.equal(body.split("\n")[0], "Dear Customer,");
    assert.ok(body.includes(priceNote));
    assert.ok(body.includes(group + " — $7,252.20\n• " + name));
    assert.ok(body.includes("  12 inches wide\n  2 × $874.80 = $1,749.60"));
    assert.ok(!body.includes(inquiry.sender));
  }
});

test("the calculation rounds the discounted unit first and omits empty specification lines", () => {
  const rows = [{ product:"TABLE", qty:3, unit:105 }, { product:"MISC", qty:1, unit:200 }];
  const body = quoteReply(inquiry, {rows, discount:10, total:465}, "en", catalog);
  assert.ok(body.includes("Work tables & stands — $2.85\n• Prep table\n  3 × $0.95 = $2.85"));
  assert.ok(body.includes("Other items — $1.80\n• Quoted item\n  1 × $1.80 = $1.80"));
  assert.doesNotMatch(body, /TABLE|MISC/);
  assert.ok(body.includes("Discount (10%): -$0.50\nQuotation total (USD): $4.65"));
  const fullPrice = quoteReply(inquiry, {rows, discount:0, total:515}, "en", catalog);
  assert.ok(fullPrice.includes("3 × $1.05 = $3.15"));
  assert.ok(fullPrice.includes("Discount (0%): $0.00\nQuotation total (USD): $5.15"));
  assert.doesNotMatch(fullPrice, /include your 0%/);
});

test("grouping interleaved categories preserves source order within each and frozen product details", () => {
  const rows = [{...quote.rows[0], name:"Custom display", description:"Brushed steel", modelId:"RETIRED-MODEL"},
    {product:"TABLE", qty:1, unit:200}, quote.rows[1]];
  const body = quoteReply(inquiry, {...quote, rows, total:725400}, "en", catalog);
  assert.ok(body.includes("Bar equipment — $7,252.20\n• Custom display\n  Brushed steel"));
  assert.ok(body.indexOf("• Liquor Display") < body.indexOf("Work tables & stands"));
  assert.equal(body.split("Bar equipment —").length, 2);
  assert.doesNotMatch(body, /RETIRED-MODEL|MET-LQD|12 inches wide/);
});

test("both historical tables upgrade in saved drafts, preserving notes, line endings and manual changes", () => {
  const oldTables = [
    ["Model | Qty | Unit price | Line subtotal | After discount",
      "MET-LQD-12 | 2 | $972.00 | $1,944.00 | $1,749.60", "MET-LQD-18 | 6 | $1,019.00 | $6,114.00 | $5,502.60"],
    ["Product name | Specifications | Qty | Net amount",
      "Liquor Display | 12 inches wide | 2 | $1,749.60", "Liquor Display | 18 inches wide | 6 | $5,502.60"],
  ];
  for (const table of oldTables) {
    const oldDraft = ["Dear Pat,", "", ...table, "", "Delivery on Friday.", "",
      "Category totals after discount", "Bar equipment: $7,252.20", "", "Call Sam before delivery."].join("\r\n");
    const body = quoteReply(inquiry, quote, "en", catalog, oldDraft);
    assert.ok(body.startsWith("Dear Pat,\r\n\r\nUnit prices"));
    assert.ok(body.includes("Bar equipment — $7,252.20\r\n• Liquor Display"));
    assert.ok(body.endsWith("6 × $917.10 = $5,502.60\r\n\r\nDelivery on Friday.\r\n\r\nCall Sam before delivery."));
    assert.doesNotMatch(body, /MET-LQD|Category totals after discount|\|/);
    assert.equal(quoteReply(inquiry, quote, "en", catalog, body), body);
    const edited = oldDraft.replace("$1,749.60", "$1,745.00");
    assert.equal(quoteReply(inquiry, quote, "en", catalog, edited), edited);
  }
  assert.equal(quoteReply(inquiry, quote, "en", catalog, "My own message."), "My own message.");
  assert.equal(quoteReply(inquiry, quote, "en", catalog, ""), "");
});

test("a historical table using an internal variant ID upgrades with its saved product identity", () => {
  const row={product:"FLO-122#2",modelId:"FLO-122",name:"Deck faucet",description:"12-inch spout",category:"Faucets",qty:2,unit:10000};
  const old="Model | Qty | Unit price | Line subtotal | After discount\nFLO-122#2 | 2 | $100.00 | $200.00 | $180.00";
  const body=quoteReply(inquiry,{rows:[row],discount:10,total:18000},"en",{},old);
  assert.ok(body.includes("• Deck faucet\n  12-inch spout\n  2 × $90.00 = $180.00"));
  assert.doesNotMatch(body, /FLO-122|\|/);
});
