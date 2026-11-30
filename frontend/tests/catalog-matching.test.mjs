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

const compound="Quote 20 commercial chairs, 5 tables and 2 refrigerated prep tables";
const requested=[["commercial chairs",20],["tables",5],["refrigerated prep tables",2]];
test("recommendations keep source evidence and are distinct from catalog model matches",()=>{
  const glass="stands to hold racks of clean drinking glasses";
  const row=text(glass)[0];
  assert.equal(row.label,glass);
  assert.deepEqual(row.choices,["MET-UBGR-242","MET-UBGR-243"]);
  assert.equal(row.exactProduct,"");
  const chair=text("commercial chairs")[0];
  assert.deepEqual(chair.choices,[]);
  assert.equal(chair.product,"");
  assert.equal(text("2 MET-UBGR-242")[0].exactProduct,"MET-UBGR-242");
  const modeled=(label,family,edits={})=>{
    const e={...row.evidence[0],key:label.toUpperCase(),label,description:label,recommendedFamily:family};
    return demands([{kind:"text",extractionVersion:2,extracted:[e]}],edits,catalog)[0];
  };
  const recommended=modeled("support for clean glassware","Glass Rack Station");
  assert.deepEqual(recommended.choices,row.choices);
  assert.equal(recommended.product,"MET-UBGR-242");
  assert.equal(recommended.exactProduct,"");
  const switched=modeled(recommended.label,"Glass Rack Station",{["sku:"+recommended.key]:"MET-UBGR-243"});
  assert.equal(switched.product,"MET-UBGR-243");
  assert.equal(switched.exactProduct,"");
  assert.deepEqual(modeled("refrigerated equipment","Glass Rack Station").choices,[]);
  assert.deepEqual(modeled("cup support","invented family").choices,[]);
  assert.deepEqual(modeled("cup support",null).choices,[]);
});
const values=rows=>rows.map(r=>[r.label,r.qty]);

test("AI picks the nearest eligible catalog dimensions and keeps hard limits",()=>{
  const label="stands to hold racks of clean drinking glasses";
  const asked=spec=>"Please quote 2 "+label+", "+spec+".";
  const modeled=(spec,qty=2,anchor="p0")=>{
    const quote=asked(spec), start=quote.indexOf(label);
    const at={tab:0,anchor,range:[start,start+label.length]};
    return {key:label.toUpperCase(),label,qty,at,qtyAt:at,descriptionAt:at,quote,recommendedFamily:"Glass Rack Station"};
  };
  const read=(...fields)=>demands([{kind:"text",lang:"en",extracted:fields,extractionVersion:2}],{},catalog);
  for(const spec of ["17 inches wide","width around 17 inches","宽431.8毫米","17 x 21.125 x 33 in"]){
    const [row]=read(modeled(spec));
    assert.deepEqual(row.choices,["MET-UBGR-243","MET-UBGR-242"],spec);
    assert.equal(row.product,"MET-UBGR-243");
    assert.equal(row.exactProduct,"");
  }
  assert.deepEqual(read(modeled("width at most 17 inches"))[0].choices,["MET-UBGR-242"]);
  assert.deepEqual(read(modeled("width must be exactly 17 inches"))[0].choices,[]);
  assert.deepEqual(read(modeled("宽不超过11英寸"))[0].choices,[]);
  assert.deepEqual(read(modeled("at least 17 inches wide"))[0].choices,["MET-UBGR-243"]);
  assert.deepEqual(read(modeled("width 17 inches, depth at most 20 inches"))[0].choices,[]);
  assert.deepEqual(read(modeled("width 12 inches",2),modeled("width 18 inches",3,"p1"))
    .map(r=>[r.product,r.qty]),[["MET-UBGR-242",2],["MET-UBGR-243",3]]);
});

test("saved row additions and removals are scoped to the inquiry and source sheet",()=>{
  const model="MET-UBGR-243", key="MANUAL:"+"F".repeat(32), second="MANUAL:"+"E".repeat(32);
  const docs=[{kind:"text",lang:"en",text:"2 "+model},{kind:"workbook",lang:"en",sheets:[
    {name:"A",rows:[],merges:[],mapping:{header:0,sku:0,description:-1,qty:1}},
    {name:"B",rows:[],merges:[],mapping:{header:0,sku:0,description:-1,qty:1}}]}];
  const marker={tab:1,sheet:1,model,qty:5};
  const edits={["row:"+model]:false,["row:"+key]:marker,["row:"+second]:marker,["qty:"+key]:7};
  const rows=demands(docs,edits,catalog);
  assert.deepEqual(rows.map(r=>[r.key,r.product,r.qty,r.manual,r.evidence[0].at.sheet]),
    [[key,model,7,true,1],[second,model,5,true,1]]);
  assert.deepEqual(demands(docs,{...edits,["row:"+key]:false},catalog).map(r=>r.key),[second]);
  assert.deepEqual(demands(docs,{},catalog).map(r=>r.key),[model]);
});

test("one sentence identifies three quantities independently of any catalog match",()=>{
  const rows=text(compound);
  assert.deepEqual(values(rows),requested);
  for(const row of rows){
    const [e]=row.evidence;
    assert.equal(e.quote.slice(...e.descriptionAt.range),row.label);
    assert.equal(e.quote.slice(...e.qtyAt.range),String(row.qty));
    assert.equal(row.product,"");
  }
  assert.deepEqual(rows[0].choices,[]);
  assert.ok(rows[1].choices.length>1);
  assert.deepEqual(rows[2].choices,[]);
  const choice=rows[1].choices[0];
  const edited=text(compound,{"sku:TABLES":choice});
  assert.equal(edited[1].product,choice);
  assert.deepEqual(values(edited),requested);
  const variant={...catalog["MET-WT-3048"],id:"COLD-1",sku:"COLD-1",name:"Refrigerated Prep Table"};
  const withColdModel=demands([{kind:"text",text:compound}],{},{...catalog,[variant.id]:variant});
  assert.equal(withColdModel[2].product,variant.id);
});

test("listing variants preserve separate unknown counts, dimensions, SKU evidence and freight terms",()=>{
  for(const [body,want] of [
    ["Could you please quote twenty commercial chairs, five tables, and two refrigerated prep tables?",requested],
    ["Quote commercial chairs x 20, tables x 5 and refrigerated prep tables x 2.",requested],
    ["Quote 20 commercial chairs, tables and 2 refrigerated prep tables",[requested[0],["tables",null],requested[2]]],
    ["请报价20把商用椅、5张桌子和2台冷藏备餐台",[["商用椅",20],["桌子",5],["冷藏备餐台",2]]],
    ["Quote 1,000 chairs, 5 tables, 30 x 48, and FLO-410 x 2, freight separately.",[["chairs",1000],["tables, 30 x 48",5],["FLO-410",2]]],
    ["Quote work tables 30 x 48 and 2 hand sinks",[["work tables 30 x 48",null],["hand sinks",2]]],
    ["Quote 3 work tables, MET-WTH-2430 and 4 ice bins",[["MET-WTH-2430",3],["ice bins",4]]],
  ]) assert.deepEqual(values(text(body)),want,body);
});

test("opening saved merged or partial results recovers every item once and retains model-only evidence",()=>{
  const at={tab:0,anchor:"p0"};
  const saved=(label,qty,source=at,quote=compound)=>({key:label.toUpperCase(),label,description:label,qty,at:source,descriptionAt:source,qtyAt:source,quote});
  const prose="Send five Blue Finch units when convenient.";
  const model=saved("Blue Finch",5,{tab:0,anchor:"p1"},prose);
  const readSaved=(version,fields)=>demands([{kind:"text",name:"",lang:"en",text:compound+"\n"+prose,
    extractionVersion:version,extracted:[...fields,model]}],{},catalog);
  for(const fields of [[saved(compound,null)],[saved("tables",null)],text(compound).flatMap(r=>r.evidence)]){
    for(const ver of [undefined,1])assert.deepEqual(values(readSaved(ver,fields)),[...requested,["Blue Finch",5]]);
  }
  assert.deepEqual(values(readSaved(2,text(compound).flatMap(r=>r.evidence))),[...requested,["Blue Finch",5]]);
});

test("saved inquiries use newly available dining and refrigerated catalog families",()=>{
  const template=catalog["MET-WT-3048"];
  const added=[
    ["AT&S-77C-YL","Chair, Side, Indoor","Seating"],
    ["XA-FARM-1-WH-GG","Table Set, Bench","Dining Table Sets"],
    ["GRPZ-2D","Refrigerated Counter, Pizza Prep Table","Refrigerated Prep Tables"],
  ].map(([id,name,category])=>({...template,id,sku:id,name,category,detail:name}));
  const current={...catalog,...Object.fromEntries(added.map(p=>[p.id,p]))};
  const facts=text(compound).flatMap(r=>r.evidence);
  for(const families of [[null,null,null],[undefined,undefined,undefined],[added[0].name,null,added[2].name]]){
    const extracted=facts.map((row,i)=>({...row,recommendedFamily:families[i]}));
    const doc={kind:"text",lang:"en",text:compound,extracted,extractionVersion:2};
    const rows=demands([doc],{},current);
    assert.deepEqual(rows.map(r=>r.product),added.map(p=>p.id));
    assert.deepEqual(rows.map(r=>r.qty),[20,5,2]);
    assert.ok(rows.every(row=>!row.exactProduct));
    assert.equal(demands([doc],{"sku:TABLES":"MET-WT-3048"},current)[1].product,"MET-WT-3048");
  }
});
