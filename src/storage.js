import { applyStatePatch, expireAutoOff, normalizeState, STORAGE_KEY } from "./state.js";

export const LANGUAGE_KEY = "header-patch:locale:v1";

const hasExtensionStorage = () => Boolean(globalThis.chrome?.storage?.local);
const previewEvents = new EventTarget();

function readPreviewState() {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return normalizeState(null);
  }
}

function savePreviewState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  previewEvents.dispatchEvent(new CustomEvent("change", { detail: state }));
}

async function sendStateMessage(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || `${message.type} failed`);
  return response.state;
}

export async function loadState() {
  if (hasExtensionStorage()) {
    try {
      return await sendStateMessage({ type: "GET_STATE" });
    } catch {
      // Keep saved rules editable if the worker cannot apply them.
      const stored = await chrome.storage.local.get(STORAGE_KEY);
      return expireAutoOff(normalizeState(stored[STORAGE_KEY]));
    }
  }

  const stored = readPreviewState();
  const state = expireAutoOff(stored);
  if (state !== stored) savePreviewState(state);
  return state;
}

export async function persistState(patch) {
  if (hasExtensionStorage()) return sendStateMessage({ type: "SAVE_STATE", state: patch });
  savePreviewState(applyStatePatch(readPreviewState(), patch));
}

export function subscribeToState(listener) {
  if (hasExtensionStorage()) {
    const onChanged = (changes, area) => {
      if (area === "local" && changes[STORAGE_KEY]) listener(normalizeState(changes[STORAGE_KEY].newValue));
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }

  const onChanged = (event) => listener(event.detail);
  previewEvents.addEventListener("change", onChanged);
  return () => previewEvents.removeEventListener("change", onChanged);
}

export async function loadLanguage() {
  if (hasExtensionStorage()) {
    const stored = await chrome.storage.local.get(LANGUAGE_KEY);
    return stored[LANGUAGE_KEY] === "zh-CN" || stored[LANGUAGE_KEY] === "en"
      ? stored[LANGUAGE_KEY]
      : null;
  }
  const value = localStorage.getItem(LANGUAGE_KEY);
  return value === "zh-CN" || value === "en" ? value : null;
}

export async function persistLanguage(language) {
  if (hasExtensionStorage()) {
    await chrome.storage.local.set({ [LANGUAGE_KEY]: language });
    return;
  }
  localStorage.setItem(LANGUAGE_KEY, language);
}
