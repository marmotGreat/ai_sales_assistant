import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

// Mirror the application's bundler resolution for bare TypeScript and JSON imports.
registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier,context); }
    catch (error) {
      if (error.code!=="ERR_MODULE_NOT_FOUND" || !specifier.startsWith(".")) throw error;
      return next(specifier+".ts",context);
    }
  },
  load(url,context,next) {
    return next(url,url.endsWith(".json")?{...context,importAttributes:{type:"json"}}:context);
  },
});
const {demands}=await import("../src/concepts/sources.ts");
const {modelOptionLabel,catalogDescription}=await import("../src/lib/productText.ts");
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),"utf8"));
const products=read("../../backend/data/catalog.json");
const catalog=Object.fromEntries(products.map(p=>[p.id,p]));
const text=(message,edits={})=>demands([{kind:"text",name:"",lang:"zh-CN",text:message}],edits,catalog);

test("category and named or metric dimensions narrow the real price book",()=>{
  assert.deepEqual(text("吧台设备，宽36英寸、深25英寸、高30英寸")[0].choices,["MET-LQDR-3625"]);
  assert.equal(text("2 台重型不锈钢工作台，长762毫米 宽609.6毫米 高889毫米")[0].product,"MET-WTH-2430");
  assert.equal(text("2 个酒瓶展示架，宽36英寸，深度不能超过22英寸")[0].product,"MET-LQD-36");
  assert.deepEqual(text("2 个酒瓶展示架，宽36英寸，深度必须为50英寸")[0]?.choices??[],[]);
  assert.equal(text("36 × 25 × 30 in Liquor Display")[0].qty,null);
});
test("default and edited models retain distinct catalog ids and original quantities",()=>{
  const message="吧台想放两个展示酒瓶的架子，每个宽 36 英寸。";
  const [first]=text(message);
  assert.deepEqual(first.choices,["MET-LQD-36","MET-LQDR-3625"]);
  assert.equal(first.product,first.choices[0]); assert.equal(first.qty,2);
  const [switched]=text(message,{["sku:"+first.key]:"MET-LQDR-3625"});
  assert.equal(switched.product,"MET-LQDR-3625"); assert.equal(switched.qty,2);
  assert.equal(switched.evidence[0].quote,message);
  const duplicate=text("2 个 FLO-122")[0];
  assert.deepEqual(duplicate.choices,["FLO-122","FLO-122#2"]);
  assert.equal(text("2 个 FLO-122#2")[0].product,"FLO-122#2");
  const item=catalog["MET-LQDR-3625"], label=modelOptionLabel(item,"zh-CN");
  for(const part of [item.id,"吧台设备","酒瓶展示架",item.detail]) assert.ok(label.includes(part),part);
  assert.ok(catalogDescription(item,"en").includes("Liquor Display"));
});
test("workbook specifications keep different sizes of the same requested item separate",()=>{
  const sheet={name:"清单",mapping:{header:0,sku:-1,description:0,qty:4},merges:[],
    rows:[["品名","大类","面宽(mm)","深度(mm)","数量"],["酒瓶展示架","吧台设备","914.4","635","2"],["酒瓶展示架","吧台设备","609.6","622.3","3"]]};
  const items=demands([{kind:"workbook",name:"询价.xlsx",lang:"zh-CN",sheets:[sheet]}],{},catalog);
  assert.deepEqual(items.map(i=>[i.product,i.qty]),[["MET-LQDR-3625",2],["MET-LQD-24",3]]);
});
test("the four existing sample emails still identify eight lines each",()=>{
  const examples=read("../../shared/inquiry-emails.json").manual.bodies;
  for(const [lang,lines] of Object.entries(examples)){
    const items=demands([{kind:"text",name:"",lang,text:lines.join("\n")}],{},catalog);
    assert.equal(items.length,8,lang);
    assert.deepEqual(items.map(i=>i.qty),[2,6,10,4,20,1,40,30]);
    assert.ok(items.every(i=>i.product===i.label),lang);
  }
});
test("different configurations printed with one SKU stay on separate quote lines",()=>{
  const sku="LIT-AEHP36-ISDD";
  const sheet={name:"Models",mapping:{header:0,sku:0,description:1,qty:2},merges:[],
    rows:[["Model","Description","Qty"],[sku,"Solid Dutch", "1"],[sku,"Clear Polycarbonate","3"]]};
  const items=demands([{kind:"workbook",name:"variants",lang:"en",sheets:[sheet]}],{},catalog);
  assert.deepEqual(items.map(r=>[r.key,r.product,r.qty]),[[sku,sku,1],[sku+"#2",sku+"#2",3]]);
});
test("a stored extraction can be matched alongside a new description without a quantity",()=>{
  const body="1 个 MET-LQD-12\n酒瓶展示架 宽36英寸 深25英寸";
  const [existing]=text("1 个 MET-LQD-12");
  const rows=demands([{kind:"text",name:"",lang:"zh-CN",text:body,extractionVersion:1,extracted:existing.evidence}],{},catalog);
  assert.deepEqual(rows.map(r=>[r.product,r.qty]),[["MET-LQD-12",1],["MET-LQDR-3625",null]]);
});
