import assert from "node:assert/strict";
import test from "node:test";
import { isOrderStep, previousStep, routeSearch, sameStep } from "../src/concepts/stepHistory.ts";

const detail = {variant:"queue", screen:"quotes", locale:"en", id:"I-2401", pid:"P-2401", quote:"Q-123", roomStep:"project"};

test("an old quotation link with an inquiry and order entry opens as a record", () => {
  const record = {...detail, entry:"tasks"};
  assert.equal(isOrderStep(record), false);
  assert.equal(new URLSearchParams(routeSearch(record)).has("entry"), false);
  assert.deepEqual(previousStep(record, false), {quote:"", id:""});
});

test("generating and viewing the same quotation are distinct browser steps", () => {
  const generated = {...detail, compose:true};
  assert.equal(isOrderStep(generated), true);
  assert.deepEqual(previousStep(generated, false), {screen:"verification", quote:""});
  assert.equal(routeSearch(generated), routeSearch(detail));
  assert.equal(sameStep(generated, detail), false);
  assert.equal(sameStep(generated, {...generated, locale:"zh-CN"}), true);
});
