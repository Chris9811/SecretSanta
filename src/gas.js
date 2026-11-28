/**
 * Google Apps Script client & generator for zero-DB self-registration and live sync.
 * Uses text/plain POST payloads to avoid CORS preflight failures on script.google.com.
 */

export function generateGasCodeSnippet(adminKey) {
  return `/**
 * Google Apps Script per Secret Santa (salvataggio su Google Foglio, senza DB).
 * Deploy: App web -> Esegui come: Me -> Chi ha accesso: Chiunque.
 */
const ADMIN_API_KEY = ${JSON.stringify(adminKey)};
const REGISTRATIONS_SHEET = "Registrations";
const CONFIG_SHEET = "Config";
const CHUNK_SIZE = 40000;

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || "public";
    if (action === "ping") {
      return jsonResponse({ ok: true, service: "secret-santa-gas" });
    }
    if (action === "registrations") {
      const key = (e && e.parameter && e.parameter.adminKey) || "";
      if (!ADMIN_API_KEY || key !== ADMIN_API_KEY) {
        return jsonResponse({ ok: false, error: "Chiave admin non valida." });
      }
      return jsonResponse({
        ok: true,
        registrations: readRegistrations(),
        registrationOpen: getRegistrationOpen(),
      });
    }
    const publicState = readPublicState();
    const registrationOpen = getRegistrationOpen();
    const pendingEnvelopes =
      publicState && publicState.drawCompleted ? [] : readPendingEnvelopes();
    return jsonResponse({
      ok: true,
      registrationOpen: registrationOpen,
      publicState: publicState,
      pendingEnvelopes: pendingEnvelopes,
      registrationCount: countRegistrations(),
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const action = body.action || "";

    if (action === "register") {
      if (!getRegistrationOpen()) {
        return jsonResponse({ ok: false, error: "Le registrazioni sono chiuse dall'organizzatore." });
      }
      const displayName = String(body.displayName || "").trim();
      const username = String(body.username || "").trim().toLowerCase();
      const wishlistHint = String(body.wishlistHint || "").trim();
      const publicKeyJwk = body.publicKeyJwk;
      const encryptedPrivateKey = body.encryptedPrivateKey;
      const waitingEnvelope = body.waitingEnvelope;

      if (!displayName || !username || !publicKeyJwk || !encryptedPrivateKey || !waitingEnvelope) {
        return jsonResponse({ ok: false, error: "Dati di registrazione incompleti." });
      }
      const existing = readRegistrations();
      for (var i = 0; i < existing.length; i++) {
        if (String(existing[i].username).toLowerCase() === username) {
          return jsonResponse({ ok: false, error: "Questo username è già stato scelto da un altro partecipante." });
        }
      }
      const sheet = ensureRegistrationsSheet();
      const id = "reg_" + Utilities.getUuid().slice(0, 12);
      const createdAt = new Date().toISOString();
      sheet.appendRow([
        id,
        displayName,
        username,
        wishlistHint,
        JSON.stringify(publicKeyJwk),
        JSON.stringify(encryptedPrivateKey),
        JSON.stringify(waitingEnvelope),
        createdAt,
      ]);
      return jsonResponse({ ok: true, id: id, username: username, createdAt: createdAt });
    }

    if (action === "publishState") {
      if (!ADMIN_API_KEY || body.adminKey !== ADMIN_API_KEY) {
        return jsonResponse({ ok: false, error: "Chiave admin non valida." });
      }
      if (typeof body.registrationOpen === "boolean") {
        setConfigValue("registrationOpen", body.registrationOpen ? "true" : "false");
      }
      if (body.publicState) {
        writeChunkedConfig("publicState", JSON.stringify(body.publicState));
      }
      return jsonResponse({ ok: true });
    }

    if (action === "deleteRegistration") {
      if (!ADMIN_API_KEY || body.adminKey !== ADMIN_API_KEY) {
        return jsonResponse({ ok: false, error: "Chiave admin non valida." });
      }
      const targetUsername = String(body.username || "").trim().toLowerCase();
      const targetId = String(body.id || "").trim();
      const sheet = ensureRegistrationsSheet();
      const values = sheet.getDataRange().getValues();
      for (var r = values.length - 1; r >= 1; r--) {
        var rowId = String(values[r][0] || "");
        var rowUser = String(values[r][2] || "").toLowerCase();
        if ((targetId && rowId === targetId) || (targetUsername && rowUser === targetUsername)) {
          sheet.deleteRow(r + 1);
        }
      }
      return jsonResponse({ ok: true });
    }

    if (action === "clearRegistrations") {
      if (!ADMIN_API_KEY || body.adminKey !== ADMIN_API_KEY) {
        return jsonResponse({ ok: false, error: "Chiave admin non valida." });
      }
      const sheet = ensureRegistrationsSheet();
      if (sheet.getLastRow() > 1) {
        sheet.deleteRows(2, sheet.getLastRow() - 1);
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: "Azione non supportata." });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function ensureRegistrationsSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(REGISTRATIONS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(REGISTRATIONS_SHEET);
    sheet.appendRow(["id", "displayName", "username", "wishlistHint", "publicKeyJwk", "encryptedPrivateKey", "waitingEnvelope", "createdAt"]);
  }
  return sheet;
}
function ensureConfigSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG_SHEET);
    sheet.appendRow(["key", "value"]);
  }
  return sheet;
}
function getConfigValue(key) {
  const sheet = ensureConfigSheet();
  const rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === key) return rows[i][1];
  }
  return null;
}
function setConfigValue(key, value) {
  const sheet = ensureConfigSheet();
  const rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value]);
}
function writeChunkedConfig(prefix, text) {
  const sheet = ensureConfigSheet();
  const rows = sheet.getDataRange().getValues();
  for (var r = rows.length - 1; r >= 1; r--) {
    if (String(rows[r][0]).indexOf(prefix + "__chunk_") === 0 || rows[r][0] === prefix) {
      sheet.deleteRow(r + 1);
    }
  }
  var idx = 0;
  for (var pos = 0; pos < text.length; pos += CHUNK_SIZE) {
    sheet.appendRow([prefix + "__chunk_" + idx, text.slice(pos, pos + CHUNK_SIZE)]);
    idx++;
  }
}
function readChunkedConfig(prefix) {
  const sheet = ensureConfigSheet();
  const rows = sheet.getDataRange().getValues();
  const chunks = [];
  for (var i = 1; i < rows.length; i++) {
    var k = String(rows[i][0] || "");
    if (k.indexOf(prefix + "__chunk_") === 0) {
      var idx = Number(k.replace(prefix + "__chunk_", ""));
      chunks[idx] = String(rows[i][1] || "");
    }
  }
  return chunks.length ? chunks.join("") : null;
}
function getRegistrationOpen() {
  const val = getConfigValue("registrationOpen");
  if (val === null || val === "") return true;
  return String(val) !== "false";
}
function readPublicState() {
  const raw = readChunkedConfig("publicState");
  return raw ? JSON.parse(raw) : null;
}
function countRegistrations() {
  const sheet = ensureRegistrationsSheet();
  return Math.max(0, sheet.getLastRow() - 1);
}
function readRegistrations() {
  const sheet = ensureRegistrationsSheet();
  const rows = sheet.getDataRange().getValues();
  const list = [];
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue;
    list.push({
      id: String(rows[i][0]),
      displayName: String(rows[i][1]),
      username: String(rows[i][2]),
      wishlistHint: String(rows[i][3] || ""),
      publicKeyJwk: JSON.parse(rows[i][4]),
      encryptedPrivateKey: JSON.parse(rows[i][5]),
      waitingEnvelope: JSON.parse(rows[i][6]),
      createdAt: String(rows[i][7] || ""),
    });
  }
  return list;
}
function readPendingEnvelopes() {
  return readRegistrations().map(function (r) { return r.waitingEnvelope; });
}`;
}

export function normalizeGasUrl(url) {
  return String(url || "").trim();
}

export function isValidGasUrl(url) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(\?.*)?$/.test(
    normalizeGasUrl(url)
  );
}

async function gasGet(gasUrl, params = {}) {
  const url = new URL(normalizeGasUrl(gasUrl));
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  url.searchParams.set("_t", String(Date.now()));
  const res = await fetch(url.toString(), { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Errore Google Apps Script (HTTP ${res.status})`);
  }
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || "Errore risposta Google Apps Script.");
  }
  return data;
}

async function gasPost(gasUrl, payload) {
  const res = await fetch(normalizeGasUrl(gasUrl), {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Errore Google Apps Script (HTTP ${res.status})`);
  }
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || "Operazione non riuscita su Google Apps Script.");
  }
  return data;
}

export function pingGas(gasUrl) {
  return gasGet(gasUrl, { action: "ping" });
}

export function fetchGasPublicState(gasUrl) {
  return gasGet(gasUrl, { action: "public" });
}

export function fetchGasRegistrations(gasUrl, adminKey) {
  return gasGet(gasUrl, { action: "registrations", adminKey });
}

export function registerParticipantOnGas(gasUrl, registrationBundle) {
  return gasPost(gasUrl, {
    action: "register",
    ...registrationBundle,
  });
}

export function publishStateToGas(gasUrl, adminKey, { publicState, registrationOpen }) {
  return gasPost(gasUrl, {
    action: "publishState",
    adminKey,
    publicState,
    registrationOpen,
  });
}

export function deleteRegistrationOnGas(gasUrl, adminKey, { id, username }) {
  return gasPost(gasUrl, {
    action: "deleteRegistration",
    adminKey,
    id,
    username,
  });
}
