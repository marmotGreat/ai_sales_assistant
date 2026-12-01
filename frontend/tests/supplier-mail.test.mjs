import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import jiti from "jiti";

const { extractSupplierAnswers, proposal, replaceSupplierItems, supplierItems, upgradeSupplierDraft } = jiti(import.meta.url)("../src/concepts/supplierMail.ts");
const { businessDay, supplierInquiryGroups } = jiti(import.meta.url)("../src/concepts/shortages.ts");
const products = JSON.parse(readFileSync(new URL("../../backend/data/catalog.json", import.meta.url), "utf8"));
const catalog = Object.fromEntries(products.map(p => [p.id, p]));
const shortage = (product, gap) => ({ product, needed: 10 + gap, onHand: 10 });
const cabinet = "LIT-AEHP36-ISDD";
const variants = [shortage(cabinet, 3), shortage(cabinet + "#2", 7)];

test("a faucet for A and a shelf for B produce two independent emails with descriptions only", () => {
  const now = Date.now(), faucet = "FLO-410", shelf = "MET-WS-1424";
  const checks = [shortage(faucet, 3), shortage(shelf, 7)].map(line => ({...line, checked:now, project:"P", inquiry:"I"}));
  const workspace = { manufacturers:[{id:"A",name:"Supplier A"},{id:"B",name:"Supplier B"}], productManufacturers:{[faucet]:"A",[shelf]:"B"} };
  const { groups } = supplierInquiryGroups(checks, {}, workspace, businessDay(now));
  assert.equal(groups.size, 2);
  for (const [owner, own, other, qty] of [["A", faucet, shelf, 3], ["B", shelf, faucet, 7]]) {
    const { subject, body } = proposal(groups.get(owner), "en", catalog);
    const item = catalog[own].name + " · " + catalog[own].detail + " × " + qty;
    assert.equal(subject, own===faucet ? "Stock inquiry · Goose-Neck Wall-mounted Faucet" : "Stock inquiry · Wall Shelf");
    assert.ok(body.includes("\n"+item+"\n"));
    for (const absent of [faucet, shelf, catalog[other].name]) assert.ok(!(subject+body).includes(absent));
  }
});

test("variants of a model retain distinct descriptions and individual shortages", () => {
  const { subject, body } = proposal(variants, "zh-CN", catalog);
  const lines = variants.map(({ product, needed }) =>
    "保温醒发柜 · " + catalog[product].detail + " × " + (needed - 10));
  assert.equal(subject, "询货 · 保温醒发柜等 2 款");
  assert.ok(body.includes(lines.join("\n")));
  assert.ok(!(subject + body).includes(cabinet));
  const single = proposal([variants[1]], "zh-CN", catalog);
  assert.equal(single.subject, "询货 · 保温醒发柜");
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
    assert.ok(Array.from(subject).length <= 60);
    assert.ok(subject.includes(String(lang.startsWith("zh") ? items.length : items.length - 1)));
    assert.ok(!subject.includes("×"));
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

test("open drafts from the SKU plus description format lose the code and keep notes, recipient and language", () => {
  const items = supplierItems(variants, "zh-CN", catalog);
  const oldItems = items.map(item => cabinet + " · " + item);
  const old = { to:"a@example.test", itemLanguage:"zh-CN", subject:"厂家询货 · "+oldItems.join(" / "),
    body:"周五开工，请优先处理。\r\n"+oldItems.join("\r\n")+"\r\n谢谢。" };
  const upgraded = upgradeSupplierDraft(old, variants, "en", catalog);
  assert.equal(upgraded.subject, proposal(variants, "zh-CN", catalog).subject);
  assert.equal(upgraded.body, ["周五开工，请优先处理。", ...items, "谢谢。"].join("\r\n"));
  assert.equal(upgraded.to, old.to);
  assert.equal(upgraded.itemLanguage, "zh-CN");
  assert.equal(upgradeSupplierDraft({...old,subject:"加急 · "+oldItems[1]},variants,"en",catalog).subject, "加急 · "+items[1]);
  const unknown = proposal([shortage("DISCONTINUED-001", 2)], "en", {});
  assert.ok(unknown.body.includes("Item 1 × 2"));
  assert.ok(!(unknown.subject + unknown.body).includes("DISCONTINUED-001"));
});

test("previous descriptive subjects shorten on reopen without touching edits or sent mail", () => {
  const lines = [shortage("FLO-410",20),shortage("MET-WTH-3048",10)];
  const items = supplierItems(lines,"zh-CN",catalog);
  const old = {to:"a@example.test",itemLanguage:"zh-CN",itemFormat:"description",
    subject:"厂家询货 · "+items.join(" / "), body:"请周五前回复。\n"+items.join("\n")};
  const updated = upgradeSupplierDraft(old,lines,"en",catalog);
  assert.equal(updated.subject,"询货 · 壁挂鹅颈龙头等 2 款");
  assert.equal(updated.body,old.body);
  assert.equal(updated.to,old.to);
  const custom = {...old,subject:"厨房开业前到货 · 请周五回复"};
  assert.equal(upgradeSupplierDraft(custom,lines,"en",catalog).subject,custom.subject);
  const edited = {...updated,subject:old.subject};
  assert.strictEqual(upgradeSupplierDraft(edited,lines,"en",catalog),edited);
  const sent = {...old,sentAt:1};
  assert.strictEqual(upgradeSupplierDraft(sent,lines,"en",catalog),sent);
  assert.equal(proposal(lines.slice(1),"en",catalog).subject,"Stock inquiry · Work Table");
  const many = Array.from({length:12}, () => lines[0]);
  const first = supplierItems(many,"en",catalog)[0];
  const longDraft = {...old,itemLanguage:"en",subject:"Availability request · "+first+" (+11 more)"};
  assert.equal(upgradeSupplierDraft(longDraft,many,"en",catalog).subject,
    "Stock inquiry · Goose-Neck Wall-mounted Faucet +11 more");
});

test("long names stay within 60 Unicode characters, with space for the item count", () => {
  const name = "Commercial modular stainless steel equipment cabinet for large kitchens";
  const longCatalog = {ONE:{name,detail:"genuine full specification"}, TWO:{name:"Wall Shelf",detail:"24 inch"}};
  const {subject,body} = proposal([shortage("ONE",3),shortage("TWO",7)],"en",longCatalog);
  assert.ok(subject.endsWith("… +1 more"));
  assert.ok(Array.from(subject).length<=60);
  assert.ok(!subject.includes("specification"));
  assert.ok(body.includes(name+" · genuine full specification × 3"));
  const wide = {ONE:{name:"装配🍽".repeat(40),detail:"尺寸见附件"}};
  const single = proposal([shortage("ONE",2)],"zh-CN",wide).subject;
  assert.equal(Array.from(single).length,60);
  assert.ok(single.endsWith("…"));
});

test("a direct reply fills one model and can inform a later shortage without expiry", () => {
  const {latestSupplierAvailability}=jiti(import.meta.url)("../src/concepts/supplierMail.ts");
  const model="MET-HS-1512BS", shelf="MET-WS-1424";
  const lines=[shortage(model,20),shortage(shelf,30)];
  const answers=extractSupplierAnswers(model+" 有 12 件，预计 12 月 8 日到货。\n> "+shelf+" available 30",lines);
  assert.equal(answers[model].available,12);
  assert.equal(answers[model].eta,"12 月 8 日");
  assert.equal(answers[shelf],undefined);
  const threads={one:{manufacturer:{id:"A",name:"Supplier A"},replies:[{receivedAt:1,answers}]}};
  assert.deepEqual(latestSupplierAvailability(threads,model,"A").answer,answers[model]);
  assert.equal(latestSupplierAvailability(threads,model,"B"),undefined);
  assert.equal(latestSupplierAvailability(threads,shelf),undefined);
});

test("supplier availability by full description is distinct from delivery to the buyer",()=>{
  const model="MET-WS-1424", lines=[shortage(model,30),shortage("MET-HS-1512BS",20)];
  const body="壁挂置物架 · "+catalog[model].detail+" 预计2026年12月10日有货，300个";
  const answers=extractSupplierAnswers(body,lines,catalog);
  assert.equal(answers[model].availableOn,"2026年12月10日");
  assert.equal(answers[model].available,300);
  assert.equal(answers[model].eta,"");
  assert.equal(answers["MET-HS-1512BS"],undefined);
});

test("switching a supplier email language preserves each edited version and the shared recipient",()=>{
  const {switchSupplierLanguage}=jiti(import.meta.url)("../src/concepts/supplierMail.ts");
  const lines=[shortage("MET-WS-1424",7)];
  const original={...proposal(lines,"zh-CN",catalog),subject:"自定义询货标题",body:"请确认分批供货。",to:"supplier@example.test"};
  let mail=original;
  for(const language of ["en","zh-TW","es"]){
    mail=switchSupplierLanguage(mail,lines,"zh-CN",language,catalog);
    const expected=proposal(lines,language,catalog);
    assert.equal(mail.subject,expected.subject);
    assert.equal(mail.body,expected.body);
    assert.ok(mail.body.includes("× 7"));
    assert.equal(mail.to,original.to);
    if(language==="en")mail={...mail,body:"Please include transit time."};
  }
  mail=switchSupplierLanguage(mail,lines,"es","zh-CN",catalog);
  assert.equal(mail.subject,original.subject);
  assert.equal(mail.body,original.body);
  assert.equal(switchSupplierLanguage(mail,lines,"zh-CN","en",catalog).body,"Please include transit time.");
});

test("reprocess the Blender Station receipt with its original quantity and supplier date",()=>{
  const {restoreSupplierDeliveries}=jiti(import.meta.url)("../src/concepts/supplierMail.ts");
  const sku="MET-UBBS-1824", lines=[shortage(sku,90)];
  const body='Blender Station · D24-3/8” W18” H33”, 10” x 12” x 6”, Item #28. Available on Dec 7, estimated stock: 400 units.';
  const reply={id:"r",body,answers:{},receivedAt:1};
  const thread={lines,replies:[reply]};
  const restored=restoreSupplierDeliveries({supplierThreads:{t:thread}},{t:thread},catalog);
  const a=restored.supplierThreads.t.replies[0].answers[sku];
  assert.deepEqual([a.available,a.availableOn,a.ship,a.eta],[400,"Dec 7","",""]);
  assert.deepEqual(extractSupplierAnswers(body.replace("W18”","W24”"),lines,catalog),{});
  assert.deepEqual(extractSupplierAnswers(body.replace("Item #28","Item #281"),lines,catalog),{});
  assert.strictEqual(restoreSupplierDeliveries(restored,{t:thread},catalog),restored);
});

test("saved replies receive the server AI result on refresh and keep manual edits",()=>{
  const {restoreSupplierDeliveries}=jiti(import.meta.url)("../src/concepts/supplierMail.ts");
  const sku="MET-UBBS-1824", lines=[shortage(sku,90)];
  const answers={[sku]:{available:400,availableOn:"Dec 7",ship:"",eta:"",evidence:"Expected stock 400",reviewed:false}};
  const reply={id:"r",body:"Expected stock 400",receivedAt:1,answers:{}};
  const thread={lines,replies:[reply]};
  const receipt={...thread,replies:[{...reply,answerEngine:"deepseek",answers}]};
  const initial={supplierThreads:{t:thread}};
  const restored=restoreSupplierDeliveries(initial,{t:receipt},catalog);
  assert.deepEqual(restored.supplierThreads.t.replies[0].answers,answers);
  assert.strictEqual(restoreSupplierDeliveries(restored,{t:receipt},catalog),restored);
  const reviewed={...answers[sku],available:380,reviewed:true};
  const manual={supplierThreads:{t:{lines,replies:[{...reply,answers:{[sku]:reviewed}}]}}};
  assert.deepEqual(restoreSupplierDeliveries(manual,{t:receipt},catalog).supplierThreads.t.replies[0].answers[sku],reviewed);
});
