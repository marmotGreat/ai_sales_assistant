import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import jiti from "jiti";
import transform from "jiti/dist/babel.js";

const load = jiti(import.meta.url, {
  extensions:[".ts",".tsx",".js",".json"],
  transform:options=>transform({...options,ts:options.ts||options.filename.endsWith(".tsx")}),
});
const {catalogVariants, variantLabel} = load("../src/lib/productVariants.ts");
const {blankOrder, carryRoomFinishes, withLayoutMaterials, orderFromLayout, orderFromQuote, rateFor, quoteTotal} = load("../src/concepts/ordering.ts");
const products = JSON.parse(readFileSync(new URL("../../backend/data/catalog.json",import.meta.url),"utf8"));
const catalog = Object.fromEntries(products.map(p=>[p.id,p]));
const choices = id => catalogVariants(catalog[id],catalog);

test("each product offers all sibling records in its catalog category and series", () => {
  for (const product of products) {
    const ids = new Set(choices(product.id).map(p=>p.id));
    const siblings = products.filter(p=>p.name===product.name && p.category===product.category);
    for (const p of siblings) assert.ok(ids.has(p.id), product.id+" is missing "+p.id);
  }
  const faucet = choices("FLO-410");
  assert.deepEqual(faucet.map(p=>p.id), ["FLO-410","FLO-4105"]);
  assert.deepEqual(choices("FLO-4105"), faucet);
  assert.match(variantLabel(faucet[0],"en"), /3-1\/2” Gooseneck Spout/);
  assert.match(variantLabel(faucet[1],"en"), /\$142\.00.*5” Gooseneck Spout/);
  assert.deepEqual(choices("MET-UBBS-1824").map(p=>p.id), ["MET-UBBS-1824"]);
});

test("work tables retain material alternatives alongside all sizes", () => {
  const tables = choices("MET-WTH-2430");
  for (const id of ["MET-WT-2430","MET-WTE-2430","MET-WT-3072","MET-WTH-3096"]) {
    assert.ok(tables.some(p=>p.id===id),id);
    assert.deepEqual(choices(id),tables);
  }
  assert.ok(tables.every(p=>!p.name.includes("Backsplash")));
  assert.match(variantLabel(catalog["MET-WT-3072"],"zh-CN"),/W72”.*430 不锈钢/);
});

test("duplicate printed SKUs can be selected separately by specification", () => {
  const solid=catalog["LIT-AEHP36-ISDD"], clear=catalog["LIT-AEHP36-ISDD#2"];
  assert.equal(solid.sku,clear.sku);
  assert.ok(choices(solid.id).includes(clear));
  assert.match(variantLabel(solid,"en"),/Solid Dutch/);
  assert.match(variantLabel(clear,"en"),/Clear Polycarbonate/);
  assert.ok(!choices("FLO-122").some(p=>p.id==="FLO-122#2"));
});

test("new families are discovered from the supplied catalog", () => {
  const base={...catalog["FLO-410"],id:"NEW-SHORT",sku:"NEW-SHORT",name:"New product series"};
  const longer={...base,id:"NEW-LONG",sku:"NEW-LONG",widthIn:24};
  const unrelated={...base,id:"OTHER",category:"Another category"};
  const entries=Object.fromEntries([base,longer,unrelated].map(p=>[p.id,p]));
  assert.deepEqual(catalogVariants(base,entries),[base,longer]);
});

test("new room orders share intake's buyer discount and keep the selected equipment quantities", () => {
  const product="MET-WTH-2430";
  const roomOrder=orderFromLayout({room:{furniture:[{product:"chair"}]},items:[{product},{product}]});
  assert.deepEqual(roomOrder.cart,[{key:"LX-CH-BCH",requested:"LX-CH-BCH",product:"LX-CH-BCH",qty:1},
    {key:product,requested:product,product,qty:2}]);
  assert.equal(roomOrder.buyer,blankOrder().buyer);
  assert.equal(rateFor(roomOrder),10);
  assert.equal(quoteTotal([{...roomOrder.cart[1],unit:54400}],rateFor(roomOrder)),97920);
  assert.equal(rateFor({...roomOrder,buyer:"dealer"}),30);
});

test("all room presets expand to priced materials, and edited rooms retain finishes at their new quantities", () => {
  const {readyMadeRooms, templateRoom, templateItems, presetSubtotal}=load("../src/lib/readyMadeRooms.ts");
  const {families}=JSON.parse(readFileSync(new URL("../../shared/room-materials.json",import.meta.url),"utf8"));
  const materials=Object.entries(families).flatMap(([family,{prices}])=>Object.entries(prices).map(([code,priceCents])=>
    [family+"-"+code,{roomMaterial:{family},priceCents}]));
  const all={...catalog,...Object.fromEntries(materials)};
  for(const preset of readyMadeRooms){
    const plan={room:templateRoom(preset),items:templateItems(preset)};
    const draft=orderFromLayout(plan), chairs=draft.cart.find(r=>r.product==="LX-CH-BCH");
    assert.equal(chairs.qty,{cafe:11,diner:24,grill:12}[preset.id]);
    assert.deepEqual(presetSubtotal(preset,all),draft.cart.reduce((n,r)=>n+all[r.product].priceCents*r.qty,0));
    const previous={...draft,cart:draft.cart.map(r=>r===chairs?{...r,product:"LX-CH-OAT"}:r)};
    const more=orderFromLayout({...plan,room:{...plan.room,furniture:[...plan.room.furniture,{product:"chair"}]}});
    const selected=carryRoomFinishes(more,previous,all).cart.find(r=>r.requested==="LX-CH-BCH");
    assert.equal(selected.product,"LX-CH-OAT");assert.equal(selected.qty,chairs.qty+1);
    const old={buyer:"dealer",cart:draft.cart.filter(r=>!all[r.product].roomMaterial)};
    assert.deepEqual(withLayoutMaterials(old,plan).cart.map(r=>r.key).sort(),draft.cart.map(r=>r.key).sort());
    assert.equal(withLayoutMaterials({...previous,cart:[]},plan).cart.length,0);
  }
  assert.equal(presetSubtotal(readyMadeRooms[0],all),789500);
});

test("the three editable layouts fit the catalog footprints and leave room in front of the worktable", () => {
  const {readyMadeRooms, templateRoom, templateItems}=load("../src/lib/readyMadeRooms.ts");
  const {seatsIn,planPieces}=load("../src/lib/diningFurniture.ts");
  const {pieceExtent,roomChecks,worktableClearance}=load("../src/lib/model.ts");
  for (const preset of readyMadeRooms) {
    const plan={room:templateRoom(preset),items:templateItems(preset)};
    const pieces=planPieces(plan);
    const table=plan.items.find(p=>p.product==="MET-WTHB-3024");
    const {start,end}=worktableClearance(table,pieces,plan.room,catalog);
    assert.equal(Math.hypot(end.x-start.x,end.y-start.y),preset.id==="diner"?54:48);
    assert.deepEqual(pieceExtent(table,catalog),preset.id==="grill"?{w:30,h:24}:{w:24,h:30});
    assert.equal(seatsIn(plan.room),{cafe:17,diner:32,grill:44}[preset.id]);
    assert.equal(new Set(pieces.map(p=>p.key)).size,pieces.length);
    assert.deepEqual(roomChecks(plan,catalog),[],preset.id);
  }
});

test("only an exact unsaved former preset qualifies for a new layout", () => {
  const {readyMadeRooms,editablePlan,upgradeStarter,templateRoom,templateItems}=load("../src/lib/readyMadeRooms.ts");
  const cafe=readyMadeRooms[0];
  const old=editablePlan({room:{template:"cafe",width:240,depth:360,door:"bottom",position:.5},items:[]});
  assert.equal(old.room.furniture.length,11);
  assert.deepEqual(upgradeStarter(old),{room:templateRoom(cafe),items:templateItems(cafe)});
  const moved=structuredClone(old);
  moved.room.furniture[0].x+=1;
  assert.equal(upgradeStarter(moved),moved);
  const cleared={room:{...old.room,furniture:[]},items:[]};
  assert.equal(upgradeStarter(cleared),cleared);
  assert.equal(editablePlan(old),old);
  const next={room:templateRoom(cafe),items:templateItems(cafe)};
  assert.equal(upgradeStarter(next),next);
});

test("reopening an existing full-price or negotiated quotation retains its saved discount", () => {
  const previous={id:"Q-ROOM",rows:[{product:"MET-WTH-2430",qty:2,unit:54400}],discount:0};
  assert.equal(rateFor(orderFromQuote(previous)),0);
  assert.equal(rateFor(orderFromQuote({...previous,buyer:"contractor",discount:18})),18);
});
