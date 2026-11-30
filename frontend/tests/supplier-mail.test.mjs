import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import jiti from "jiti";

const { extractSupplierAnswers, proposal, replaceSupplierItems, supplierItems, upgradeSupplierDraft } = jiti(import.meta.url)("../src/concepts/supplierMail.ts");
const products = JSON.parse(readFileSync(new URL("../../backend/data/catalog.json", import.meta.url), "utf8"));
const catalog = Object.fromEntries(products.map(p => [p.id, p]));
const shortage = (product, gap) => ({ product, needed: 10 + gap, onHand: 10 });
const cabinet = "LIT-AEHP36-ISDD";
const variants = [shortage(cabinet, 3), shortage(cabinet + "#2", 7)];

test("both variants use their public model, actual description and individual shortage", () => {
  const { subject, body } = proposal(variants, "zh-CN", catalog);
  const lines = variants.map(({ product, needed }) =>
    cabinet + " · 保温醒发柜 · " + catalog[product].detail + " × " + (needed - 10));
  assert.equal(subject, "厂家询货 · " + lines.join(" / "));
  assert.ok(body.includes(lines.join("\n")));
  assert.ok(!body.includes("#2"));
  const single = proposal([variants[1]], "zh-CN", catalog);
  assert.equal(single.subject, "厂家询货 · " + lines[1]);
  assert.ok(single.body.includes(lines[1]));
  const edited = body + "\n请在周五前回复。";
  assert.equal(replaceSupplierItems(edited, lines, [lines[1]]), single.body + "\n请在周五前回复。");
  const reply = cabinet + " available 4";
  assert.equal(extractSupplierAnswers(reply, [variants[1]])[cabinet + "#2"].available, 4);
  assert.deepEqual(extractSupplierAnswers(reply, variants), {});
});

test("a long combined inquiry keeps the rest of the models in the message", () => {
  const lines = products.map(p => shortage(p.id, 1));
  for (const lang of ["en", "zh-CN", "zh-TW", "es"]) {
    const { subject, body } = proposal(lines, lang, catalog);
    const items = supplierItems(lines, lang, catalog);
    assert.ok(subject.startsWith(proposal([lines[0]], lang, catalog).subject));
    assert.ok(subject.length <= 200);
    const shown = items.filter(item => subject.includes(item)).length;
    assert.ok(subject.includes(String(items.length - shown)));
    assert.ok(body.includes(items.join("\n")));
    assert.ok(body.length <= 60000);
    assert.ok(!body.includes("undefined"));
  }
});

test("old default lines upgrade in place and custom text and sent copies survive", () => {
  const saved = { to: "sales@example.test", subject: "厂家询货 · 2 个型号",
    body: "请确认交期\r\n" + cabinet + " × 3\r\n" + cabinet + "#2 × 7\r\n周五前回复。" };
  const updated = upgradeSupplierDraft(saved, variants, "en", catalog);
  const items = supplierItems(variants, "zh-CN", catalog);
  assert.equal(updated.subject, proposal(variants, "zh-CN", catalog).subject);
  assert.equal(updated.body, ["请确认交期", ...items, "周五前回复。"].join("\r\n"));
  assert.equal(updated.to, saved.to);
  const custom = { ...saved, subject: "Kitchen opening on Monday", body: "Please call us." };
  const restored = upgradeSupplierDraft(custom, variants, "en", catalog);
  assert.equal(restored.subject, custom.subject);
  assert.equal(restored.body, custom.body);
  const edited = { ...updated, body: saved.body };
  assert.strictEqual(upgradeSupplierDraft(edited, variants, "en", catalog), edited);
  const sent = { ...saved, sentAt: 1 };
  assert.strictEqual(upgradeSupplierDraft(sent, variants, "zh-CN", catalog), sent);
});
