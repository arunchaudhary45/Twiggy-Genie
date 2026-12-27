import assert from "node:assert/strict";
import test from "node:test";
import {
  canPlaceOrderNow,
  isExplicitYesMessage,
} from "../lib/genie-guards";

test("isExplicitYesMessage accepts clear confirmations and rejects negations", () => {
  assert.equal(isExplicitYesMessage("yes"), true);
  assert.equal(isExplicitYesMessage("Yes, please!"), true);
  assert.equal(isExplicitYesMessage("confirm order"), true);
  assert.equal(isExplicitYesMessage("haan go ahead"), true);

  assert.equal(isExplicitYesMessage("no"), false);
  assert.equal(isExplicitYesMessage("yes wait don't place"), false);
  assert.equal(isExplicitYesMessage("cancel"), false);
  assert.equal(isExplicitYesMessage("add masala dosa and place it"), false);
});

test("canPlaceOrderNow blocks same-turn preview_order + place_order", () => {
  const gate = canPlaceOrderNow([
    { role: "user", content: "Add dosa and place the order now" },
    {
      role: "assistant",
      toolInvocations: [
        {
          toolName: "preview_order",
          state: "result",
          result: {
            confirmationId: "conf-1",
            requiresHighValueConfirmation: false,
          },
        },
      ],
    },
  ]);
  assert.equal(gate.allowed, false);
});

test("canPlaceOrderNow blocks when latest user message is not yes", () => {
  const gate = canPlaceOrderNow([
    { role: "user", content: "Preview my order" },
    {
      role: "assistant",
      toolInvocations: [
        {
          toolName: "preview_order",
          state: "result",
          result: {
            confirmationId: "conf-2",
            requiresHighValueConfirmation: false,
          },
        },
      ],
    },
    { role: "user", content: "actually make it two" },
  ]);
  assert.equal(gate.allowed, false);
});

test("canPlaceOrderNow allows normal order after preview + new yes message", () => {
  const gate = canPlaceOrderNow([
    { role: "user", content: "Preview my order" },
    {
      role: "assistant",
      toolInvocations: [
        {
          toolName: "preview_order",
          state: "result",
          result: {
            confirmationId: "conf-3",
            requiresHighValueConfirmation: false,
          },
        },
      ],
    },
    { role: "user", content: "yes" },
  ]);
  assert.equal(gate.allowed, true);
  assert.equal(gate.confirmationId, "conf-3");
  assert.equal(gate.highValueConfirmed, false);
});

test("canPlaceOrderNow enforces extra confirmation for orders above ₹2000", () => {
  const firstYes = canPlaceOrderNow([
    { role: "user", content: "Preview my party box" },
    {
      role: "assistant",
      toolInvocations: [
        {
          toolName: "preview_order",
          state: "result",
          result: {
            confirmationId: "conf-4",
            requiresHighValueConfirmation: true,
          },
        },
      ],
    },
    { role: "user", content: "yes" },
  ]);
  assert.equal(firstYes.allowed, false);
  assert.equal(firstYes.requiresHighValueConfirmation, true);

  const explicitHighValue = canPlaceOrderNow([
    { role: "user", content: "Preview my party box" },
    {
      role: "assistant",
      toolInvocations: [
        {
          toolName: "preview_order",
          state: "result",
          result: {
            confirmationId: "conf-4",
            requiresHighValueConfirmation: true,
          },
        },
      ],
    },
    { role: "user", content: "yes, I confirm the high-value order" },
  ]);
  assert.equal(explicitHighValue.allowed, true);
  assert.equal(explicitHighValue.highValueConfirmed, true);

  const secondYes = canPlaceOrderNow([
    { role: "user", content: "Preview my party box" },
    {
      role: "assistant",
      toolInvocations: [
        {
          toolName: "preview_order",
          state: "result",
          result: {
            confirmationId: "conf-4",
            requiresHighValueConfirmation: true,
          },
        },
      ],
    },
    { role: "user", content: "yes" },
    { role: "assistant", content: "This order is over ₹2000. Confirm again?" },
    { role: "user", content: "yes" },
  ]);
  assert.equal(secondYes.allowed, true);
  assert.equal(secondYes.highValueConfirmed, true);
});
