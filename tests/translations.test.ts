import assert from "node:assert/strict";
import { test } from "node:test";
import { roles } from "../shared/children.ts";
import { messages, roleHintKey, roleLabelKey, strategyKey } from "../client/messages.ts";

test("runtime translations register valid en and zh-CN resources and validate every key and placeholder", () => {
  assert.ok(messages.resources.en);
  assert.ok(messages.resources["zh-CN"]);

  // Verify plural base keys, interpolated keys, strategy keys, and role keys resolve cleanly.
  assert.ok(messages.message("trigger"));
  assert.ok(messages.message("pillTitle", { value: "Smart" }));
  assert.ok(messages.message("summary.rolesCustomized", { count: 1 }));
  assert.ok(messages.message("summary.rolesUnavailable", { count: 2 }));
  assert.ok(messages.message("picker.warnEffortReset", { effort: "high" }));
  assert.ok(messages.message("page.roleModel", { role: "Executor" }));
  assert.ok(messages.message("page.roleEffort", { role: "Reviewer" }));

  for (const key of Object.values(strategyKey)) {
    assert.ok(messages.message(`strategy.${key}`));
  }
  for (const role of roles) {
    assert.ok(messages.message(roleLabelKey[role]));
    assert.ok(messages.message(roleHintKey[role]));
  }

  // Missing required placeholder must be rejected by Paseo's defineTranslations validator.
  assert.throws(() => (messages.message as (k: string) => unknown)("pillTitle"), /Missing translation value: value/);
});
