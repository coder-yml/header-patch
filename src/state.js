import { enforceExclusiveEnabledRules } from "./rules.js";

export const STORAGE_KEY = "header-patch:state:v1";
export const MAX_AUTO_OFF_MINUTES = 1440;
const DEFAULT_AUTO_OFF_MINUTES = 30;

export const DEFAULT_STATE = {
  active: true,
  autoOffAt: null,
  autoOffMinutes: DEFAULT_AUTO_OFF_MINUTES,
  rules: []
};

export function cloneDefaultState() {
  return structuredClone(DEFAULT_STATE);
}

export function makeRuleId() {
  return `rule-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeRule(rule, fallbackId) {
  return {
    id: typeof rule?.id === "string" ? rule.id : fallbackId,
    enabled: rule?.enabled === true,
    key: typeof rule?.key === "string" ? rule.key : "",
    value: typeof rule?.value === "string" ? rule.value : ""
  };
}

export function isAutoOffDuration(value) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_AUTO_OFF_MINUTES;
}

export function normalizeState(value) {
  if (!value || typeof value !== "object") return cloneDefaultState();

  const savedRules = Array.isArray(value.rules)
    ? value.rules
    : Array.isArray(value.rules?.request) ? value.rules.request : null;

  const active = value.active !== false;
  return {
    active,
    autoOffAt: active && Number.isSafeInteger(value.autoOffAt) && value.autoOffAt > 0 ? value.autoOffAt : null,
    autoOffMinutes: isAutoOffDuration(value.autoOffMinutes) ? value.autoOffMinutes : DEFAULT_AUTO_OFF_MINUTES,
    rules: savedRules
      ? enforceExclusiveEnabledRules(savedRules
        .map((rule, index) => normalizeRule(rule, `req-${index + 1}`))
        .filter((rule) => {
          const legacyDefault = /^req-[1-5]$/.test(rule.id);
          return !(legacyDefault && !rule.key.trim() && !rule.value.trim());
        }))
      : cloneDefaultState().rules
  };
}

export function expireAutoOff(state, now = Date.now()) {
  if (state.autoOffAt === null || state.autoOffAt > now) return state;
  return { ...state, active: false, autoOffAt: null };
}

export function applyStatePatch(state, patch, now = Date.now()) {
  const current = expireAutoOff(state, now);
  const setsDuration = Object.hasOwn(patch, "autoOffMinutes");
  if (setsDuration && !isAutoOffDuration(patch.autoOffMinutes)) throw new Error("Invalid auto-off duration");

  const next = normalizeState({
    ...current,
    active: typeof patch.active === "boolean" ? patch.active : current.active,
    autoOffMinutes: setsDuration ? patch.autoOffMinutes : current.autoOffMinutes,
    rules: Object.hasOwn(patch, "rules") ? patch.rules : current.rules
  });

  if (next.active && (!current.active || setsDuration)) {
    next.autoOffAt = now + next.autoOffMinutes * 60_000;
  }
  return next;
}
