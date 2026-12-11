import { buildDynamicRules, countApplicableRules } from "./rules.js";
import { t } from "./i18n.js";
import { applyStatePatch, expireAutoOff, normalizeState, STORAGE_KEY } from "./state.js";
import { LANGUAGE_KEY } from "./storage.js";

const AUTO_OFF_ALARM = "header-patch:auto-off";
let queue = Promise.resolve();
let appliedState = null;

function enqueue(operation) {
  const result = queue.then(operation);
  queue = result.catch(() => undefined);
  return result;
}

async function updateBadge(state) {
  const stored = await chrome.storage.local.get(LANGUAGE_KEY);
  const locale = stored[LANGUAGE_KEY];
  const count = countApplicableRules(state);
  await chrome.action.setBadgeBackgroundColor({ color: state.active ? "#20242c" : "#7b8492" });
  await chrome.action.setBadgeText({ text: state.active ? (count ? String(count) : "") : "OFF" });
  await chrome.action.setTitle({
    title: state.active ? t("badgeActive", count, locale) : t("badgePaused", undefined, locale)
  });
}

async function applyState(state) {
  const currentRules = await chrome.declarativeNetRequest.getDynamicRules();
  const dynamicRules = buildDynamicRules(state);

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: currentRules.map((rule) => rule.id),
    addRules: dynamicRules
  });
  await updateBadge(state);
}

function sameRules(saved, rules) {
  return Array.isArray(saved) && saved.length === rules.length && rules.every((rule, index) => {
    const other = saved[index];
    return other?.id === rule.id && other.enabled === rule.enabled && other.key === rule.key && other.value === rule.value;
  });
}

async function syncAlarm(deadline) {
  const alarm = await chrome.alarms.get(AUTO_OFF_ALARM);
  if (deadline === null) {
    if (alarm) await chrome.alarms.clear(AUTO_OFF_ALARM);
  } else if (!alarm || Math.abs(alarm.scheduledTime - deadline) > 1) {
    await chrome.alarms.create(AUTO_OFF_ALARM, { when: deadline });
  }
}

function retryAutoOff() {
  return chrome.alarms.create(AUTO_OFF_ALARM, { delayInMinutes: 1 }).catch(console.error);
}

async function syncState(patch) {
  const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
  const current = normalizeState(stored);
  const now = Date.now();
  const next = patch ? applyStatePatch(current, patch, now) : expireAutoOff(current, now);
  const deadline = next.autoOffAt;

  if (deadline !== null) await syncAlarm(deadline);
  if (stored?.active !== next.active || stored?.autoOffAt !== deadline ||
      stored?.autoOffMinutes !== next.autoOffMinutes || !sameRules(stored?.rules, next.rules)) {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: next });
    } catch (error) {
      if (current.autoOffAt !== null && current.autoOffAt <= now) {
        await retryAutoOff();
      } else if (deadline !== null && deadline !== current.autoOffAt) {
        await syncAlarm(current.autoOffAt).catch(console.error);
      }
      throw error;
    }
  }

  if (!appliedState || appliedState.active !== next.active || (next.active && !sameRules(appliedState.rules, next.rules))) {
    try {
      await applyState(next);
      appliedState = next;
    } catch (error) {
      if (!next.active) await retryAutoOff();
      throw error;
    }
  }
  if (deadline === null) await syncAlarm(null);
  return next;
}

function reconcileStoredState() {
  enqueue(() => syncState()).catch(console.error);
}

chrome.runtime.onInstalled.addListener(reconcileStoredState);
chrome.runtime.onStartup.addListener(reconcileStoredState);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === AUTO_OFF_ALARM) reconcileStoredState();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[LANGUAGE_KEY]) {
    enqueue(async () => updateBadge(await syncState())).catch(console.error);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const isRead = message?.type === "GET_STATE";
  if (!isRead && message?.type !== "SAVE_STATE") return false;

  enqueue(() => syncState(isRead ? undefined : message.state))
    .then((state) => sendResponse(isRead ? { ok: true, state } : { ok: true }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

reconcileStoredState();
