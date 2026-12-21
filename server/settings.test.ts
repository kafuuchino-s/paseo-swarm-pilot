import assert from "node:assert/strict";
import { it } from "node:test";
import { autoEffort, effortKey, modelKey, patchSlot, slotKey, type Model } from "../shared/children";
import { key, selection } from "../shared/pilot";
import {
  applyDefaultsPatch, clearConversationOverridesPatch, defaultsSchema, defaultsSettings, defaultsToMetadata,
  emptyDefaults, encodeOverridePatch, encodeStrategyOverride, followDefault, hasConfiguredDefaults,
  hasConversationOverrides, isSlotUnboundInSettings, mergeDefaults, resetRolesOverridePatch,
} from "../shared/settings";

const models: Model[] = [
  { id: "pi/pro", label: "Pro", levels: [{ id: "high", label: "High" }, { id: "xhigh", label: "XHigh" }] },
  { id: "pi/fast", label: "Fast", levels: [{ id: "low", label: "Low" }, { id: "medium", label: "Medium" }] },
  { id: "pi/plain", label: "Plain", levels: [] },
];

it("defines host-scoped defaults schema where parsing {} yields a complete document", () => {
  assert.equal(defaultsSettings.id, "defaults");
  assert.equal(defaultsSettings.scope, "host");
  assert.equal(defaultsSettings.version, 1);
  assert.deepEqual(defaultsSchema.parse({}), {
    strategy: "off",
    childModel: null,
    childThinking: null,
    executorModel: null,
    executorThinking: null,
    reviewerModel: null,
    reviewerThinking: null,
    researcherModel: null,
    researcherThinking: null,
  });
  assert.equal(hasConfiguredDefaults(emptyDefaults), false);
  // Reject sentinel values inside persisted host defaults.
  assert.equal(defaultsSchema.safeParse({ childModel: followDefault }).success, false);
  assert.equal(defaultsSchema.safeParse({ childThinking: autoEffort }).success, false);
  assert.equal(defaultsSchema.safeParse({ childThinking: followDefault }).success, false);
  assert.equal(defaultsSchema.safeParse({ executorThinking: followDefault }).success, false);
  // Role thinking allows @auto so roles can opt out of a pinned host childThinking.
  assert.equal(defaultsSchema.safeParse({ childThinking: "high", executorThinking: autoEffort }).success, true);
});

it("inherits fallback strategy when metadata is unset and honors explicit off or invalid values", () => {
  assert.equal(selection(undefined, "ultra"), "ultra");
  assert.equal(selection(null, "smart"), "smart");
  assert.equal(selection("off", "ultra"), "off");
  assert.equal(selection("boost", "ultra"), "boost");
  assert.equal(selection("bogus", "ultra"), "off");
  assert.equal(selection(123, "ultra"), "off");
});

it("merges host defaults with per-conversation overrides and sentinel clears", () => {
  const defaults = defaultsSchema.parse({
    strategy: "ultra",
    childModel: "pi/fast",
    childThinking: "medium",
    executorModel: "pi/fast",
    executorThinking: "low",
    reviewerModel: "pi/pro",
    reviewerThinking: "xhigh",
  });
  assert.equal(hasConfiguredDefaults(defaults), true);

  // Untouched conversation inherits everything.
  assert.deepEqual(mergeDefaults({}, defaults), defaultsToMetadata(defaults));

  // Explicit @default / @auto clear inherited host pins while preserving other inherited slots.
  const overridden = mergeDefaults({
    [modelKey]: followDefault,
    [effortKey]: autoEffort,
    [slotKey("executor", "model")]: followDefault,
    [slotKey("executor", "effort")]: followDefault,
    [slotKey("reviewer", "effort")]: "high",
  }, defaults);
  assert.equal(overridden[modelKey], undefined);
  assert.equal(overridden[effortKey], undefined);
  assert.equal(overridden[slotKey("executor", "model")], undefined);
  assert.equal(overridden[slotKey("executor", "effort")], undefined);
  assert.equal(overridden[slotKey("reviewer", "model")], "pi/pro");
  assert.equal(overridden[slotKey("reviewer", "effort")], "high");

  // Corrupt metadata values are preserved so server/UI fail closed instead of falling back.
  const corrupt = mergeDefaults({ [slotKey("reviewer", "model")]: 42 }, defaults);
  assert.equal(corrupt[slotKey("reviewer", "model")], 42);
});

it("encodes minimal per-conversation patches relative to host defaults", () => {
  const defaults = defaultsSchema.parse({
    strategy: "ultra",
    childModel: "pi/fast",
    childThinking: "medium",
    executorModel: "pi/pro",
    executorThinking: "high",
  });

  // Strategy overrides: matching host default writes null; turning off writes explicit "off".
  assert.deepEqual(encodeStrategyOverride("ultra", defaults), { [key]: null });
  assert.deepEqual(encodeStrategyOverride("off", defaults), { [key]: "off" });
  assert.deepEqual(encodeStrategyOverride("smart", defaults), { [key]: "smart" });

  // Clearing a host-pinned model/effort writes @default / @auto; matching host default writes null.
  assert.deepEqual(
    encodeOverridePatch({ [modelKey]: null, [effortKey]: null }, defaults),
    { [modelKey]: followDefault, [effortKey]: autoEffort },
  );
  assert.deepEqual(
    encodeOverridePatch({ [modelKey]: "pi/fast", [effortKey]: "medium" }, defaults),
    { [modelKey]: null, [effortKey]: null },
  );
  assert.deepEqual(
    encodeOverridePatch({ [slotKey("executor", "model")]: null, [slotKey("executor", "effort")]: null }, defaults),
    { [slotKey("executor", "model")]: followDefault, [slotKey("executor", "effort")]: followDefault },
  );

  // Resetting role overrides clears non-host roles to null and host-pinned roles to @default.
  assert.deepEqual(resetRolesOverridePatch(defaults), {
    [slotKey("executor", "model")]: followDefault,
    [slotKey("executor", "effort")]: followDefault,
    [slotKey("reviewer", "model")]: null,
    [slotKey("reviewer", "effort")]: null,
    [slotKey("researcher", "model")]: null,
    [slotKey("researcher", "effort")]: null,
  });

  // Clear all conversation overrides back to global defaults.
  assert.equal(hasConversationOverrides({}), false);
  assert.equal(hasConversationOverrides({ [key]: "off" }), true);
  assert.equal(hasConversationOverrides({ [slotKey("executor", "model")]: followDefault }), true);
  const cleared = clearConversationOverridesPatch();
  assert.equal(cleared[key], null);
  assert.equal(cleared[modelKey], null);
  assert.equal(cleared[effortKey], null);
  assert.equal(cleared[slotKey("researcher", "effort")], null);
});

it("applies patches to host defaults and resets unbound thinking when clearing models in Settings", () => {
  const pinned = defaultsSchema.parse({
    strategy: "smart",
    childModel: "pi/pro",
    childThinking: "xhigh",
    executorModel: "pi/fast",
    executorThinking: autoEffort,
  });
  assert.equal(isSlotUnboundInSettings("default", pinned), false);
  assert.equal(isSlotUnboundInSettings("researcher", pinned), false);

  // Clearing default child model in Settings (main = undefined) also clears pinned childThinking & stale role @auto.
  const clearDefault = patchSlot("default", "model", "", defaultsToMetadata(pinned), models, undefined, true);
  assert.deepEqual(clearDefault, {
    [modelKey]: null,
    [effortKey]: null,
    [slotKey("executor", "effort")]: null,
  });
  const next = applyDefaultsPatch(pinned, clearDefault);
  assert.equal(next.childModel, null);
  assert.equal(next.childThinking, null);
  assert.equal(next.executorThinking, null);
  assert.equal(next.executorModel, "pi/fast");
  assert.equal(isSlotUnboundInSettings("default", next), true);
  assert.equal(isSlotUnboundInSettings("researcher", next), true);
  assert.equal(isSlotUnboundInSettings("executor", next), false);

  // Clearing executor model when default model is also null resets executor thinking.
  const withExecEffort = applyDefaultsPatch(next, { [slotKey("executor", "effort")]: "low" });
  const clearExec = patchSlot("executor", "model", "", defaultsToMetadata(withExecEffort), models, undefined, true);
  assert.deepEqual(clearExec, {
    [slotKey("executor", "model")]: null,
    [slotKey("executor", "effort")]: null,
  });
});
