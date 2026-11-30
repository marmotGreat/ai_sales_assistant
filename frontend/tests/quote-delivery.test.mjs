import assert from "node:assert/strict";
import test from "node:test";
import { quoteDeliveryNotice, sentQuotation } from "../src/concepts/quoteDelivery.ts";

const quote = { id:"Q-1", rows:[{product:"item",qty:2,unit:400}], discount:0, total:800,
  recipient:"draft@example.test", order:{cart:[]}, verification:{id:"check-1"} };
const message = { method:"SMTP", stamp:1000, body:"Sent copy", snapshot:{
  id:quote.id, rows:quote.rows, total:800, discount:0, version:1, recipient:"buyer@example.test", replyLanguage:"es"} };
const en = (...words) => words[0];

test("a successful result uses the confirmed recipient, transport and timestamp", () => {
  const saved = sentQuotation(quote,message);
  assert.equal(saved.sent,true);
  assert.equal(saved.sentAt,message.stamp);
  assert.equal(saved.recipient,message.snapshot.recipient);
  assert.equal(saved.sentLanguage,"es");
  assert.equal(saved.verification,quote.verification);
  assert.equal(quoteDeliveryNotice(en,saved.sentMethod,saved.recipient),"Quotation sent successfully · buyer@example.test");
});

test("a retry restores the original sent version and simulation keeps its own notice", () => {
  const otherDraft = {...quote, rows:[{product:"item",qty:4,unit:500}], total:2000};
  const saved = sentQuotation(otherDraft,{...message,method:"quote"});
  assert.equal(saved.total,message.snapshot.total);
  assert.deepEqual(saved.rows,message.snapshot.rows);
  assert.equal(saved.verification,undefined);
  assert.equal(quoteDeliveryNotice(en,saved.sentMethod,saved.recipient),"Quotation email simulated · buyer@example.test");
  assert.equal(quoteDeliveryNotice(en,undefined),"Quotation marked as sent");
});
