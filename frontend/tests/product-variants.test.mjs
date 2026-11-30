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
const {blankOrder, orderFromLayout, orderFromQuote, rateFor, quoteTotal} = load("../src/concepts/ordering.ts");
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
  assert.deepEqual(roomOrder.cart,[{key:product,requested:product,product,qty:2}]);
  assert.equal(roomOrder.buyer,blankOrder().buyer);
  assert.equal(rateFor(roomOrder),10);
  assert.equal(quoteTotal([{...roomOrder.cart[0],unit:54400}],rateFor(roomOrder)),97920);
  assert.equal(rateFor({...roomOrder,buyer:"dealer"}),30);
});

test("reopening an existing full-price or negotiated quotation retains its saved discount", () => {
  const previous={id:"Q-ROOM",rows:[{product:"MET-WTH-2430",qty:2,unit:54400}],discount:0};
  assert.equal(rateFor(orderFromQuote(previous)),0);
  assert.equal(rateFor(orderFromQuote({...previous,buyer:"contractor",discount:18})),18);
});
