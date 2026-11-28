/**
 * Data persistence layer for Secret Santa without a database.
 * - Reads static ./data/santa-data.json for GitHub Pages deployment
 * - Stores local working draft in localStorage for instant preview & edits
 * - Supports JSON export/import and direct publishing via GitHub Contents API
 */

import {
  generateSalt,
  sealAdminVault,
  sealParticipantEnvelope,
} from "./crypto.js";
import { fetchGasPublicState, isValidGasUrl } from "./gas.js";

export const LOCAL_DATA_KEY = "secret_santa_published_override_v1";
export const LOCAL_GITHUB_CFG_KEY = "secret_santa_github_cfg_v1";

export function createEmptyPublicData() {
  return {
    version: 1,
    initialized: false,
    globalSalt: "",
    gasUrl: "",
    registrationOpen: true,
    event: {
      name: "Secret Santa",
      budget: "",
      date: "",
      notes: "",
    },
    drawCompleted: false,
    updatedAt: null,
    adminVault: null,
    envelopes: [],
  };
}

export function getLocalOverrideData() {
  try {
    const raw = localStorage.getItem(LOCAL_DATA_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveLocalOverrideData(data) {
  localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
}

export function clearLocalOverrideData() {
  localStorage.removeItem(LOCAL_DATA_KEY);
}

/**
 * Fetches ./data/santa-data.json with cache busting so updated draws appear immediately.
 */
export async function fetchRemoteData(url = "./data/santa-data.json") {
  const separator = url.includes("?") ? "&" : "?";
  const res = await fetch(`${url}${separator}t=${Date.now()}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Impossibile caricare ${url} (HTTP ${res.status})`);
  }
  return res.json();
}

/**
 * Loads the active dataset: prefers localStorage override if present and initialized
 * (useful during Admin editing/testing), otherwise falls back to ./data/santa-data.json.
 */
export async function loadActiveData() {
  const local = getLocalOverrideData();
  let remote = null;
  let remoteError = null;

  try {
    remote = await fetchRemoteData();
  } catch (err) {
    remoteError = err;
  }

  const remoteTime = remote?.updatedAt ? Date.parse(remote.updatedAt) : 0;
  const localTime = local?.updatedAt ? Date.parse(local.updatedAt) : 0;

  if (local && local.initialized) {
    // If remote santa-data.json is newer or equal, discard stale local override so updates take effect immediately
    if (remote && remote.initialized && remoteTime >= localTime) {
      clearLocalOverrideData();
      return {
        data: remote,
        source: "remote",
        hasUnsyncedChanges: false,
        remote,
        remoteError: null,
      };
    }

    return {
      data: local,
      source: "local",
      hasUnsyncedChanges: true,
      remote,
      remoteError,
    };
  }

  if (remote) {
    return {
      data: remote,
      source: "remote",
      hasUnsyncedChanges: false,
      remote,
      remoteError: null,
    };
  }

  return {
    data: createEmptyPublicData(),
    source: "empty",
    hasUnsyncedChanges: false,
    remote: null,
    remoteError,
  };
}

/**
 * Loads the live dataset for participants (index.html), merging ./data/santa-data.json,
 * any local preview override, and live state/registrations from Google Apps Script.
 */
export async function loadParticipantViewData() {
  const base = await loadActiveData();
  let dataset = { ...base.data, pendingEnvelopes: [], gasConnected: false, gasError: null };

  // Also check if ?gas=... override is passed in URL (useful for quick testing)
  const gasUrl = dataset.gasUrl || "";
  if (gasUrl && isValidGasUrl(gasUrl)) {
    try {
      const gasRes = await fetchGasPublicState(gasUrl);
      const remotePublic = gasRes.publicState;
      const baseTime = dataset.updatedAt ? Date.parse(dataset.updatedAt) : 0;
      const gasTime = remotePublic?.updatedAt ? Date.parse(remotePublic.updatedAt) : 0;

      if (remotePublic && remotePublic.initialized && gasTime >= baseTime) {
        dataset = {
          ...dataset,
          ...remotePublic,
          gasUrl,
        };
      }
      dataset.registrationOpen =
        typeof gasRes.registrationOpen === "boolean"
          ? gasRes.registrationOpen
          : dataset.registrationOpen !== false;
      dataset.pendingEnvelopes = Array.isArray(gasRes.pendingEnvelopes)
        ? gasRes.pendingEnvelopes
        : [];
      dataset.registrationCount = gasRes.registrationCount || 0;
      dataset.gasConnected = true;
    } catch (err) {
      dataset.gasError = err.message || "Impossibile contattare Google Apps Script.";
    }
  }

  return {
    ...base,
    data: dataset,
  };
}

/**
 * Extracts the lightweight public payload (without adminVault) for Google Apps Script.
 */
export function extractPublicStateForGas(fullData) {
  return {
    version: fullData.version || 1,
    initialized: Boolean(fullData.initialized),
    globalSalt: fullData.globalSalt || "",
    gasUrl: fullData.gasUrl || "",
    registrationOpen: fullData.registrationOpen !== false,
    event: fullData.event || { name: "Secret Santa", budget: "", date: "", notes: "" },
    drawCompleted: Boolean(fullData.drawCompleted),
    updatedAt: fullData.updatedAt || new Date().toISOString(),
    envelopes: Array.isArray(fullData.envelopes) ? fullData.envelopes : [],
  };
}

/**
 * Compiles the full encrypted santa-data.json document from the admin state.
 */
export async function buildPublicDataFromAdminState({
  adminUsername,
  adminPassword,
  globalSalt,
  gasUrl = "",
  gasAdminKey = "",
  registrationOpen = true,
  event,
  participants,
  exclusions,
  assignments,
  avoidMutualPairs,
  drawTimestamp,
}) {
  const salt = globalSalt || generateSalt(16);
  const participantById = new Map(participants.map((p) => [p.id, p]));
  const drawCompleted =
    Boolean(assignments) &&
    participants.length >= 2 &&
    participants.every((p) => Boolean(assignments[p.id]));

  const envelopes = [];
  for (const giver of participants) {
    const receiver = drawCompleted ? participantById.get(assignments[giver.id]) : null;
    const envelope = await sealParticipantEnvelope(
      giver,
      receiver || null,
      salt,
      drawCompleted ? drawTimestamp : null
    );
    envelopes.push(envelope);
  }

  // Shuffle envelopes so array order doesn't correlate with participant insertion order
  for (let i = envelopes.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [envelopes[i], envelopes[j]] = [envelopes[j], envelopes[i]];
  }

  const adminState = {
    adminUsername,
    gasUrl: gasUrl || "",
    gasAdminKey: gasAdminKey || "",
    registrationOpen: Boolean(registrationOpen),
    event,
    participants,
    exclusions,
    assignments: drawCompleted ? assignments : null,
    avoidMutualPairs: Boolean(avoidMutualPairs),
    drawTimestamp: drawCompleted ? drawTimestamp : null,
  };

  const adminVault = await sealAdminVault(adminState, adminUsername, adminPassword);

  return {
    version: 1,
    initialized: true,
    globalSalt: salt,
    gasUrl: gasUrl || "",
    registrationOpen: Boolean(registrationOpen),
    event: {
      name: event.name || "Secret Santa",
      budget: event.budget || "",
      date: event.date || "",
      notes: event.notes || "",
    },
    drawCompleted,
    updatedAt: new Date().toISOString(),
    adminVault,
    envelopes,
  };
}

export function downloadJsonFile(data, filename = "santa-data.json") {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Encodes UTF-8 string to base64 safely (supports accented characters & emoji).
 */
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Publishes data/santa-data.json directly to a GitHub repository via GitHub REST API.
 */
export async function publishToGitHub({
  ownerRepo,
  branch = "main",
  filePath = "data/santa-data.json",
  token,
  data,
  commitMessage = "Aggiorna dati Secret Santa",
}) {
  const cleanedRepo = String(ownerRepo || "").trim().replace(/^https?:\/\/github\.com\//, "").replace(/\/+$/, "");
  if (!/^[^/\s]+\/[^/\s]+$/.test(cleanedRepo)) {
    throw new Error("Inserisci il repository nel formato 'utente/nome-repo'.");
  }
  if (!token || !token.trim()) {
    throw new Error("Inserisci un GitHub Personal Access Token valido.");
  }

  const cleanPath = String(filePath || "data/santa-data.json").replace(/^\/+/, "");
  const apiBase = `https://api.github.com/repos/${cleanedRepo}/contents/${cleanPath}`;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token.trim()}`,
    "Content-Type": "application/json",
  };

  let existingSha = null;
  const getRes = await fetch(`${apiBase}?ref=${encodeURIComponent(branch)}`, { headers });
  if (getRes.ok) {
    const existing = await getRes.json();
    existingSha = existing.sha;
  } else if (getRes.status !== 404) {
    const errBody = await getRes.json().catch(() => ({}));
    throw new Error(errBody.message || `Errore GitHub API (${getRes.status})`);
  }

  const content = utf8ToBase64(JSON.stringify(data, null, 2) + "\n");
  const putBody = {
    message: commitMessage,
    content,
    branch,
    ...(existingSha ? { sha: existingSha } : {}),
  };

  const putRes = await fetch(apiBase, {
    method: "PUT",
    headers,
    body: JSON.stringify(putBody),
  });

  if (!putRes.ok) {
    const errBody = await putRes.json().catch(() => ({}));
    throw new Error(errBody.message || `Pubblicazione fallita (HTTP ${putRes.status})`);
  }

  return putRes.json();
}

export function loadSavedGitHubConfig() {
  const defaults = {
    ownerRepo: "Chris9811/SecretSanta",
    branch: "main",
    filePath: "data/santa-data.json",
  };
  try {
    const raw = localStorage.getItem(LOCAL_GITHUB_CFG_KEY);
    return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
  } catch {
    return defaults;
  }
}

export function saveGitHubConfig(cfg) {
  localStorage.setItem(
    LOCAL_GITHUB_CFG_KEY,
    JSON.stringify({
      ownerRepo: cfg.ownerRepo || "",
      branch: cfg.branch || "main",
      filePath: cfg.filePath || "data/santa-data.json",
    })
  );
}
