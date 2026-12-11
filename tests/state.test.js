import assert from "node:assert/strict";
import test from "node:test";
import { applyStatePatch, DEFAULT_STATE, expireAutoOff, normalizeState, STORAGE_KEY } from "../src/state.js";

test("normalizes a saved request-header state", () => {
  const normalized = normalizeState({
    active: false,
    rules: [{ id: "custom", enabled: false, key: "X-Test", value: "value" }]
  });

  assert.deepEqual(normalized, {
    active: false,
    autoOffAt: null,
    autoOffMinutes: 30,
    rules: [{ id: "custom", enabled: false, key: "X-Test", value: "value" }]
  });
});

test("uses clean v1 defaults for invalid state", () => {
  assert.equal(STORAGE_KEY, "header-patch:state:v1");
  assert.deepEqual(normalizeState(null), DEFAULT_STATE);
  assert.deepEqual(normalizeState({ active: true }), DEFAULT_STATE);
  assert.notEqual(normalizeState(null), DEFAULT_STATE);
});

test("removes only untouched legacy blank defaults", () => {
  const normalized = normalizeState({
    active: true,
    rules: [
      { id: "req-1", enabled: true, key: "", value: "" },
      { id: "req-2", enabled: true, key: "X-Keep", value: "" },
      { id: "custom", enabled: false, key: "", value: "" }
    ]
  });

  assert.deepEqual(normalized.rules.map((rule) => rule.id), ["req-2", "custom"]);
});

test("accepts the legacy request rules container", () => {
  const normalized = normalizeState({
    active: true,
    rules: { request: [{ id: "legacy", enabled: true, key: "X-Legacy", value: "yes" }] }
  });
  assert.deepEqual(normalized.rules, [{ id: "legacy", enabled: true, key: "X-Legacy", value: "yes" }]);
});

test("normalization keeps only the last enabled rule for duplicate keys", () => {
  const normalized = normalizeState({
    active: true,
    rules: [
      { id: "first", enabled: true, key: " X-Test ", value: "first" },
      { id: "last", enabled: true, key: "x-test", value: "last" }
    ]
  });

  assert.equal(normalized.rules[0].enabled, false);
  assert.equal(normalized.rules[1].enabled, true);
});

test("uses the stored duration on enable and cancels the pending deadline on pause", () => {
  const now = 100_000;
  const paused = applyStatePatch(DEFAULT_STATE, { active: false }, now);
  const withDefault = applyStatePatch(paused, { active: true }, now);
  assert.equal(withDefault.autoOffAt, now + 30 * 60_000);

  const changed = applyStatePatch(withDefault, { autoOffMinutes: 5 }, now + 1000);
  assert.equal(changed.autoOffAt, now + 1000 + 5 * 60_000);
  assert.equal(expireAutoOff(changed, changed.autoOffAt - 1), changed);

  const canceled = applyStatePatch(changed, { active: false }, now + 2000);
  assert.equal(canceled.autoOffAt, null);
  const configured = applyStatePatch(canceled, { autoOffMinutes: 1 }, now + 2000);
  assert.equal(configured.active, false);
  assert.equal(configured.autoOffAt, null);
  const enabled = applyStatePatch(configured, { active: true }, now + 3000);
  assert.equal(enabled.autoOffAt, now + 3000 + 60_000);
});

test("rule changes preserve the countdown and cannot restore an expired master switch", () => {
  const now = 100_000;
  const running = applyStatePatch(DEFAULT_STATE, { autoOffMinutes: 1 }, now);
  const rules = [{ id: "test", key: "X-Test", value: "updated", enabled: true }];
  const before = applyStatePatch(running, { rules }, running.autoOffAt - 1);
  assert.equal(before.autoOffAt, running.autoOffAt);
  assert.equal(before.active, true);

  const after = applyStatePatch(before, { rules, autoOffAt: running.autoOffAt + 60_000 }, running.autoOffAt);
  assert.equal(after.active, false);
  assert.equal(after.autoOffAt, null);
  assert.deepEqual(after.rules, rules);
});

test("normalizes persisted timer settings and rejects invalid duration updates", () => {
  const active = normalizeState({ active: true, autoOffMinutes: 1440, autoOffAt: 60_000 });
  assert.equal(active.autoOffMinutes, 1440);
  assert.equal(active.autoOffAt, 60_000);
  assert.equal(normalizeState({ ...active, active: false }).autoOffAt, null);
  assert.equal(normalizeState({ ...active, autoOffAt: Infinity }).autoOffAt, null);

  for (const invalid of [0, -1, 1.5, "30", null, NaN, 1441]) {
    assert.equal(normalizeState({ autoOffMinutes: invalid }).autoOffMinutes, 30);
    assert.throws(() => applyStatePatch(active, { autoOffMinutes: invalid }), /Invalid auto-off duration/);
  }
});
