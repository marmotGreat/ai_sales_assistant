import assert from "node:assert/strict";
import test from "node:test";
import { identifiedInquiryCount, intakeInquiries, intakeStatus, seedUser } from "../src/concepts/model.ts";
import { previousStep, routeSearch, sameStep } from "../src/concepts/stepHistory.ts";

const inquiry = { id: "mail-1", projectId: "project-1" };
const quote = { id: "Q-1", parent: inquiry.id, created: 10 };
const reply = { mail: { byInquiry: { [inquiry.id]: { stamp: 20 } } } };

test("the inbox counts extracted inquiries alongside older inquiry states", () => {
  assert.equal(identifiedInquiryCount({ extracted: 2 }), 2);
  assert.equal(identifiedInquiryCount({ inquiry: 3, revision: 1 }), 4);
  assert.equal(identifiedInquiryCount({ extracted: 2, inquiry: 3, revision: 1, queued: 4, reply: 1, supplier: 1 }), 6);
  assert.equal(identifiedInquiryCount({}), 0);
});

test("choosing a project returns to the same unfiled email when dismissed", () => {
  const review = {variant:"queue", screen:"order", locale:"en", id:"mail-1", pid:"", quote:"", entry:"tasks"};
  const chooser = {...review, mail:review.id};
  assert.equal(new URLSearchParams(routeSearch(review)).has("mail"), false);
  assert.equal(new URLSearchParams(routeSearch(chooser)).get("mail"), review.id);
  assert.equal(sameStep(review, chooser), false);
  assert.equal(routeSearch({...chooser, ...previousStep(chooser, false)}), routeSearch(review));
});

test("filing, reviewing, saving order lines and checking stock keep an inquiry pending", () => {
  const data = seedUser();
  data.orders = { [inquiry.id]: { cart: [{ product: "item", qty: 2 }] } };
  data.history[inquiry.id] = ["assign", "reviewFields", "answer", "checkRow", "draft", "send"]
    .map(action => ({ action, after: quote.id, when: 25 }));
  data.quotes = [{ ...quote, parent: "another-inquiry" }];
  assert.equal(intakeStatus(inquiry, data, null), "pending");
  assert.equal(intakeStatus({ ...inquiry, projectId: undefined }, data, null), "pending");
});

test("a generated quote completes the inquiry before delivery", () => {
  const data = { ...seedUser(), quotes: [quote] };
  assert.equal(intakeStatus(inquiry, data, null), "processed");
  assert.equal(intakeStatus(inquiry, { ...data, quotes: [{ ...quote, sent: true }] }, null), "processed");
});

test("intake lists include unassigned, processing and reopened inquiries and exclude room orders", () => {
  const list = [
    { id: "assigned", projectId: "P" },
    { id: "unassigned" },
    { id: "extracting", awaitingExtraction: true },
    { id: "follow-up", projectId: "P" },
    { id: "draft", projectId: "P" },
    { id: "sent", projectId: "P" },
    { id: "room", projectId: "P", floorPlan: {} },
    { id: "quoted-room", projectId: "P", floorPlan: {} },
  ];
  const data = seedUser();
  data.quotes = ["follow-up", "draft", "sent", "quoted-room"].map(parent => ({
    id: "Q-" + parent, parent, created: 10, sent: parent === "sent",
  }));
  const scenario = { mail: { byInquiry: { "follow-up": { stamp: 20 } } } };
  const ids = status => intakeInquiries(list, status, data, scenario).map(q => q.id);
  assert.deepEqual(ids("pending"), ["assigned", "unassigned", "extracting", "follow-up"]);
  assert.deepEqual(ids("processed"), ["draft", "sent"]);
});

test("a customer reply stays pending until a quote is generated for it", () => {
  const data = { ...seedUser(), quotes: [{ ...quote, sent: true, sentAt: 25 }] };
  assert.equal(intakeStatus(inquiry, data, reply), "pending");
  data.quotes.push({ ...quote, id: "Q-2", created: 23 });
  assert.equal(intakeStatus(inquiry, data, reply), "processed");
  data.quotes = [{ ...quote, generatedAt: 25 }];
  assert.equal(intakeStatus(inquiry, data, reply), "processed");
});

test("a legacy draft regeneration applies only to the recorded quote", () => {
  const data = { ...seedUser(), quotes: [quote] };
  data.history[inquiry.id] = [{ action: "draft", after: "Q-10 · item × 2", when: 25 }];
  assert.equal(intakeStatus(inquiry, data, reply), "pending");
  data.history[inquiry.id].push({ action: "draft", after: "Q-1 · item × 2", when: 25 });
  assert.equal(intakeStatus(inquiry, data, reply), "processed");
});
