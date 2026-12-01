import assert from "node:assert/strict";
import test from "node:test";
import { businessDay, supplierInquiryGroups } from "../src/concepts/shortages.ts";

const now=Date.UTC(2026,10,30,7), day=businessDay(now);
const skus=["FLO-410","MET-WS-1424","MET-WTH-3048"];
const checks=skus.map((product,i)=>({product,needed:[40,40,20][i],onHand:10,checked:now,project:"P",inquiry:"I"}));
const manufacturers=["A","B","C"].map(id=>({id,name:"Supplier "+id}));
function group(owners,threads={}){
  const productManufacturers=Object.fromEntries(skus.map((sku,i)=>[sku,owners[i]]));
  return supplierInquiryGroups(checks,threads,{manufacturers,productManufacturers},day);
}

test("unassigned products stay out of drafts, including a SKU contacted on another order",()=>{
  const previous={manufacturer:manufacturers[0],project:"P2",inquiry:"I2",sentAt:now-1000,
    delivery:"smtp",lines:[checks[0]],replies:[]};
  const result=group([],{previous});
  assert.deepEqual(result.unassigned.map(line=>line.product),skus);
  assert.equal(result.groups.size,0);
  assert.equal(result.covered.length,0);
});

test("each registered supplier gets its own products and shortfalls",()=>{
  for(const [owners,size] of [[["A","A","A"],1],[["A","B","A"],2],[["A","B","C"],3]]){
    const {groups,unassigned,pending}=group(owners);
    assert.deepEqual(pending.map(line=>line.product),skus);
    assert.deepEqual(unassigned,[]);
    assert.equal(groups.size,size);
    for(const [owner,lines] of groups){
      assert.deepEqual(lines.map(l=>[l.product,l.needed-l.onHand]),
        skus.flatMap((sku,i)=>owners[i]===owner?[[sku,[30,30,10][i]]]:[]));
    }
  }
  const mixed=group(["A",undefined,"B"]);
  assert.deepEqual(mixed.pending.map(line=>line.product),skus);
  assert.deepEqual(mixed.unassigned.map(l=>l.product),[skus[1]]);
});

test("a sent inquiry covers its supplier and keeps the historical recipient after reassignment",()=>{
  const receipt={manufacturer:manufacturers[0],project:"P",inquiry:"I",sentAt:now-1000,
    delivery:"smtp",lines:[checks[0]],replies:[]};
  const sent=group(["A"],{receipt});
  assert.equal(sent.covered[0].threadId,"receipt");
  assert.deepEqual(sent.pending.map(line=>line.product),skus.slice(1));
  const reassigned=group(["B"],{receipt});
  assert.equal(reassigned.covered.length,0);
  assert.equal(reassigned.groups.get("B")[0].product,skus[0]);
  assert.equal(receipt.manufacturer.id,"A");
});

test("previously requested models stay out of subsequent drafts even across days",()=>{
  const earlier={manufacturer:manufacturers[0],project:"P",inquiry:"previous",sentAt:day-1000,
    delivery:"smtp",lines:checks.slice(1),replies:[{id:"reply",receivedAt:now-1000,answers:{}}]};
  const result=group(["A","A","A"],{earlier});
  assert.deepEqual(result.groups.get("A").map(l=>l.product),skus.slice(0,1));
  assert.deepEqual(result.covered.map(r=>r.product),skus.slice(1));
  assert.ok(result.covered.every(r=>!r.replied));
  earlier.replies[0].answers[skus[1]]={available:12,eta:"12月8日",ship:""};
  const reused=group(["A","A","A"],{earlier});
  assert.equal(reused.covered[0].eta,"12月8日");
  assert.equal(reused.covered[0].available,12);
  assert.equal(reused.covered[1].replied,false);
  assert.equal(group(["A","A","B"],{earlier}).groups.get("B")[0].product,skus[2]);
});
