import {
  assertWebCryptoAvailable,
  generateId,
  generateReadablePassword,
  generateSalt,
  normalizeUsername,
  openAdminVault,
} from "./crypto.js";
import { checkDrawFeasibility, solveSecretSanta, validateAssignment } from "./draw.js";
import {
  deleteRegistrationOnGas,
  fetchGasRegistrations,
  generateGasCodeSnippet,
  isValidGasUrl,
  normalizeGasUrl,
  pingGas,
  publishStateToGas,
} from "./gas.js";
import {
  buildPublicDataFromAdminState,
  clearLocalOverrideData,
  downloadJsonFile,
  extractPublicStateForGas,
  loadActiveData,
  loadSavedGitHubConfig,
  publishToGitHub,
  saveGitHubConfig,
  saveLocalOverrideData,
} from "./storage.js";

const el = {
  adminHeaderTitle: document.getElementById("admin-header-title"),
  adminLogoutBtn: document.getElementById("admin-logout-btn"),
  adminLoading: document.getElementById("admin-loading"),
  setupCard: document.getElementById("setup-card"),
  setupError: document.getElementById("setup-error"),
  setupForm: document.getElementById("setup-form"),
  setupEventName: document.getElementById("setup-event-name"),
  setupUsername: document.getElementById("setup-username"),
  setupPassword: document.getElementById("setup-password"),
  loadDemoBtn: document.getElementById("load-demo-btn"),
  setupImportFile: document.getElementById("setup-import-file"),
  adminLoginCard: document.getElementById("admin-login-card"),
  adminLoginError: document.getElementById("admin-login-error"),
  adminLoginForm: document.getElementById("admin-login-form"),
  adminLoginUsername: document.getElementById("admin-login-username"),
  adminLoginPassword: document.getElementById("admin-login-password"),
  adminLoginSubmit: document.getElementById("admin-login-submit"),
  adminDashboard: document.getElementById("admin-dashboard"),
  syncStatusText: document.getElementById("sync-status-text"),
  syncStatusDetail: document.getElementById("sync-status-detail"),
  quickSyncGasBtn: document.getElementById("quick-sync-gas-btn"),
  quickDownloadBtn: document.getElementById("quick-download-btn"),
  tabButtons: Array.from(document.querySelectorAll(".tab-btn")),
  tabPanels: {
    participants: document.getElementById("tab-participants"),
    exclusions: document.getElementById("tab-exclusions"),
    draw: document.getElementById("tab-draw"),
    registration: document.getElementById("tab-registration"),
    publish: document.getElementById("tab-publish"),
    settings: document.getElementById("tab-settings"),
  },
  countParticipants: document.getElementById("count-participants"),
  countExclusions: document.getElementById("count-exclusions"),
  syncGasBtn: document.getElementById("sync-gas-btn"),
  gasNotConfiguredHint: document.getElementById("gas-not-configured-hint"),
  participantFormError: document.getElementById("participant-form-error"),
  participantForm: document.getElementById("participant-form"),
  pEditId: document.getElementById("p-edit-id"),
  pName: document.getElementById("p-name"),
  pUsername: document.getElementById("p-username"),
  pPasswordField: document.getElementById("p-password-field"),
  pPassword: document.getElementById("p-password"),
  pGenPwdBtn: document.getElementById("p-gen-pwd-btn"),
  pHint: document.getElementById("p-hint"),
  pSubmitBtn: document.getElementById("p-submit-btn"),
  pCancelEditBtn: document.getElementById("p-cancel-edit-btn"),
  participantsTbody: document.getElementById("participants-tbody"),
  copyAllInvitesBtn: document.getElementById("copy-all-invites-btn"),
  bulkImportText: document.getElementById("bulk-import-text"),
  bulkImportBtn: document.getElementById("bulk-import-btn"),
  feasibilityBanner: document.getElementById("feasibility-banner"),
  exclusionForm: document.getElementById("exclusion-form"),
  exFrom: document.getElementById("ex-from"),
  exTo: document.getElementById("ex-to"),
  exBidirectional: document.getElementById("ex-bidirectional"),
  exclusionsList: document.getElementById("exclusions-list"),
  exclusionMatrixWrap: document.getElementById("exclusion-matrix-wrap"),
  drawFeasibilityAlert: document.getElementById("draw-feasibility-alert"),
  avoidMutualPairs: document.getElementById("avoid-mutual-pairs"),
  closeRegOnDrawWrap: document.getElementById("close-reg-on-draw-wrap"),
  closeRegOnDraw: document.getElementById("close-reg-on-draw"),
  runDrawBtn: document.getElementById("run-draw-btn"),
  drawPublishGasBtn: document.getElementById("draw-publish-gas-btn"),
  clearDrawBtn: document.getElementById("clear-draw-btn"),
  drawStatusBox: document.getElementById("draw-status-box"),
  spoilerSection: document.getElementById("spoiler-section"),
  toggleSpoilersBtn: document.getElementById("toggle-spoilers-btn"),
  spoilersTableWrap: document.getElementById("spoilers-table-wrap"),
  spoilersTbody: document.getElementById("spoilers-tbody"),
  cfgRegistrationOpen: document.getElementById("cfg-registration-open"),
  copyGasCodeBtn: document.getElementById("copy-gas-code-btn"),
  gasCodePreview: document.getElementById("gas-code-preview"),
  gasTestStatus: document.getElementById("gas-test-status"),
  gasConfigForm: document.getElementById("gas-config-form"),
  cfgGasUrl: document.getElementById("cfg-gas-url"),
  saveGasBtn: document.getElementById("save-gas-btn"),
  publishGasNowBtn: document.getElementById("publish-gas-now-btn"),
  liveGasPublishBox: document.getElementById("live-gas-publish-box"),
  publishLiveGasBtn: document.getElementById("publish-live-gas-btn"),
  downloadJsonBtn: document.getElementById("download-json-btn"),
  copyJsonBtn: document.getElementById("copy-json-btn"),
  importJsonInput: document.getElementById("import-json-input"),
  githubPublishForm: document.getElementById("github-publish-form"),
  githubPublishStatus: document.getElementById("github-publish-status"),
  ghRepo: document.getElementById("gh-repo"),
  ghBranch: document.getElementById("gh-branch"),
  ghPath: document.getElementById("gh-path"),
  ghToken: document.getElementById("gh-token"),
  ghPublishBtn: document.getElementById("gh-publish-btn"),
  discardLocalBtn: document.getElementById("discard-local-btn"),
  resetAllBtn: document.getElementById("reset-all-btn"),
  eventSettingsForm: document.getElementById("event-settings-form"),
  cfgEventName: document.getElementById("cfg-event-name"),
  cfgEventBudget: document.getElementById("cfg-event-budget"),
  cfgEventDate: document.getElementById("cfg-event-date"),
  cfgEventNotes: document.getElementById("cfg-event-notes"),
  adminCredsForm: document.getElementById("admin-creds-form"),
  cfgAdminUser: document.getElementById("cfg-admin-user"),
  cfgAdminPwd: document.getElementById("cfg-admin-pwd"),
  toast: document.getElementById("toast"),
};

let loadedInfo = null;
let publicDataset = null;
let sessionAdminPassword = null;
let adminState = null;
let spoilersVisible = false;
let toastTimer = null;

function generateGasAdminKey() {
  return generateSalt(24).replace(/[^a-zA-Z0-9]/g, "").slice(0, 28);
}

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add("hidden");
  }, 3400);
}

function showMainView(view) {
  el.adminLoading.classList.add("hidden");
  el.setupCard.classList.add("hidden");
  el.adminLoginCard.classList.add("hidden");
  el.adminDashboard.classList.add("hidden");
  view.classList.remove("hidden");
}

function switchTab(tabName) {
  for (const btn of el.tabButtons) {
    btn.classList.toggle("is-active", btn.dataset.tab === tabName);
  }
  for (const [key, panel] of Object.entries(el.tabPanels)) {
    panel.classList.toggle("hidden", key !== tabName);
  }
}

function suggestUsername(name) {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

function createDemoState() {
  const p = [
    { id: generateId(), displayName: "Mario Rossi", username: "mario", password: generateReadablePassword(), wishlistHint: "Caffè specialty o libri gialli" },
    { id: generateId(), displayName: "Giulia Bianchi", username: "giulia", password: generateReadablePassword(), wishlistHint: "Tè matcha, candele profumate" },
    { id: generateId(), displayName: "Luca Verdi", username: "luca", password: generateReadablePassword(), wishlistHint: "Giochi da tavolo o calzini divertenti" },
    { id: generateId(), displayName: "Anna Neri", username: "anna", password: generateReadablePassword(), wishlistHint: "Cioccolato fondente o quaderni" },
    { id: generateId(), displayName: "Paolo Conti", username: "paolo", password: generateReadablePassword(), wishlistHint: "Accessori bici o gadget tech" },
    { id: generateId(), displayName: "Sara Galli", username: "sara", password: generateReadablePassword(), wishlistHint: "Piante grasse o sciarpe" },
  ];
  return {
    adminUsername: "admin",
    gasUrl: "",
    gasAdminKey: generateGasAdminKey(),
    registrationOpen: true,
    event: {
      name: "Secret Santa Demo 2026",
      budget: "20€",
      date: "2026-12-23",
      notes: "Consegna dei regali alla cena di Natale!",
    },
    participants: p,
    exclusions: [
      { fromId: p[0].id, toId: p[1].id, bidirectional: true },
      { fromId: p[2].id, toId: p[3].id, bidirectional: true },
    ],
    assignments: null,
    avoidMutualPairs: false,
    drawTimestamp: null,
  };
}

async function persistAdminState(reason = "Modifiche salvate nella bozza locale") {
  publicDataset = await buildPublicDataFromAdminState({
    adminUsername: adminState.adminUsername,
    adminPassword: sessionAdminPassword,
    globalSalt: publicDataset?.globalSalt || generateSalt(16),
    gasUrl: adminState.gasUrl,
    gasAdminKey: adminState.gasAdminKey,
    registrationOpen: adminState.registrationOpen,
    event: adminState.event,
    participants: adminState.participants,
    exclusions: adminState.exclusions,
    assignments: adminState.assignments,
    avoidMutualPairs: adminState.avoidMutualPairs,
    drawTimestamp: adminState.drawTimestamp,
  });
  saveLocalOverrideData(publicDataset);
  loadedInfo = await loadActiveData();
  renderAll();
  if (reason) showToast(reason);
}

async function publishLiveToGasWithFeedback() {
  if (!isValidGasUrl(adminState.gasUrl)) {
    throw new Error("Configura prima un URL Google Apps Script valido.");
  }
  await publishStateToGas(adminState.gasUrl, adminState.gasAdminKey, {
    publicState: extractPublicStateForGas(publicDataset),
    registrationOpen: Boolean(adminState.registrationOpen),
  });
}

async function syncRegistrationsFromGas({ silentIfEmpty = false } = {}) {
  if (!isValidGasUrl(adminState.gasUrl)) {
    showToast("Configura prima l'URL Google Apps Script.");
    return;
  }

  const res = await fetchGasRegistrations(adminState.gasUrl, adminState.gasAdminKey);
  const remoteRegs = Array.isArray(res.registrations) ? res.registrations : [];
  const existingByUsername = new Map(
    adminState.participants.map((p) => [normalizeUsername(p.username), p])
  );

  let added = 0;
  let updated = 0;

  for (const reg of remoteRegs) {
    const uname = normalizeUsername(reg.username);
    if (!uname) continue;
    const existing = existingByUsername.get(uname);

    if (!existing) {
      adminState.participants.push({
        id: reg.id || generateId("reg"),
        displayName: reg.displayName,
        username: uname,
        password: "",
        wishlistHint: reg.wishlistHint || "",
        selfRegistered: true,
        publicKeyJwk: reg.publicKeyJwk,
        encryptedPrivateKey: reg.encryptedPrivateKey,
      });
      added++;
    } else if (existing.selfRegistered && !existing.publicKeyJwk && reg.publicKeyJwk) {
      existing.publicKeyJwk = reg.publicKeyJwk;
      existing.encryptedPrivateKey = reg.encryptedPrivateKey;
      updated++;
    }
  }

  if (added > 0) {
    invalidateDrawIfStale();
    await persistAdminState(`Importati ${added} nuovi iscritti da Google!`);
  } else if (updated > 0) {
    await persistAdminState(`Aggiornati ${updated} partecipanti.`);
  } else if (!silentIfEmpty) {
    showToast(`Nessun nuovo iscritto (totale su Google: ${remoteRegs.length}).`);
  }
}

function invalidateDrawIfStale() {
  if (!adminState.assignments) return;
  const ids = adminState.participants.map((p) => p.id);
  const valid = validateAssignment(ids, adminState.exclusions, adminState.assignments, {
    avoidMutualPairs: adminState.avoidMutualPairs,
  });
  if (!valid) {
    adminState.assignments = null;
    adminState.drawTimestamp = null;
    spoilersVisible = false;
  }
}

function getParticipantName(id) {
  return adminState.participants.find((p) => p.id === id)?.displayName || "Sconosciuto";
}

function isPairBlocked(fromId, toId) {
  if (fromId === toId) return true;
  return adminState.exclusions.some(
    (ex) =>
      (ex.fromId === fromId && ex.toId === toId) ||
      (ex.bidirectional && ex.fromId === toId && ex.toId === fromId)
  );
}

function renderSyncStatus() {
  el.adminHeaderTitle.textContent = adminState.event.name || "Secret Santa";
  const hasGas = isValidGasUrl(adminState.gasUrl);
  el.quickSyncGasBtn.classList.toggle("hidden", !hasGas);
  el.syncGasBtn.classList.toggle("hidden", !hasGas);
  el.gasNotConfiguredHint.classList.toggle("hidden", hasGas);
  el.liveGasPublishBox.classList.toggle("hidden", !hasGas);
  el.closeRegOnDrawWrap.classList.toggle("hidden", !hasGas);
  el.drawPublishGasBtn.classList.toggle("hidden", !hasGas || !adminState.assignments);

  if (loadedInfo?.source === "local" && loadedInfo.hasUnsyncedChanges) {
    el.syncStatusText.textContent = "⚠️ Bozza locale con modifiche non ancora pubblicate";
    el.syncStatusDetail.textContent = hasGas
      ? "Clicca 'Pubblica Stato Live su Google' oppure aggiorna santa-data.json su GitHub."
      : "Esporta santa-data.json o usa 'Pubblica su GitHub' per condividerle con tutti.";
  } else if (loadedInfo?.source === "local") {
    el.syncStatusText.textContent = "✅ Dati salvati localmente e allineati";
    el.syncStatusDetail.textContent = "";
  } else {
    el.syncStatusText.textContent = "✅ Dati caricati da santa-data.json";
    el.syncStatusDetail.textContent = "";
  }
}

function renderParticipants() {
  const list = adminState.participants;
  el.countParticipants.textContent = String(list.length);
  el.participantsTbody.innerHTML = "";

  if (list.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.className = "muted";
    td.textContent =
      "Nessun partecipante ancora. Sincronizza gli iscritti da Google o aggiungili qui sopra.";
    tr.appendChild(td);
    el.participantsTbody.appendChild(tr);
    return;
  }

  for (const p of list) {
    const tr = document.createElement("tr");

    const tdName = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = p.displayName;
    tdName.appendChild(strong);
    if (p.selfRegistered) {
      const badge = document.createElement("span");
      badge.className = "meta-badge";
      badge.style.marginLeft = "8px";
      badge.style.padding = "2px 8px";
      badge.style.fontSize = "0.74rem";
      badge.textContent = "Autoregistrato";
      tdName.appendChild(badge);
    }

    const tdUser = document.createElement("td");
    const userCode = document.createElement("span");
    userCode.className = "code-chip";
    userCode.textContent = p.username;
    tdUser.appendChild(userCode);

    const tdPwd = document.createElement("td");
    if (p.selfRegistered || p.publicKeyJwk) {
      const priv = document.createElement("span");
      priv.className = "muted";
      priv.textContent = "🔐 Password privata dell'utente";
      tdPwd.appendChild(priv);
    } else {
      const pwdCode = document.createElement("span");
      pwdCode.className = "code-chip";
      pwdCode.textContent = p.password;
      tdPwd.appendChild(pwdCode);
    }

    const tdHint = document.createElement("td");
    tdHint.className = "muted";
    tdHint.textContent = p.wishlistHint || "—";

    const tdActions = document.createElement("td");
    const row = document.createElement("div");
    row.className = "btn-row";

    if (!p.selfRegistered && p.password) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-secondary btn-sm";
      copyBtn.textContent = "📋";
      copyBtn.title = "Copia credenziali";
      copyBtn.addEventListener("click", async () => {
        const link = new URL("./index.html", window.location.href).href;
        const text = `🎁 ${adminState.event.name}\nLink: ${link}\nUsername: ${p.username}\nPassword: ${p.password}`;
        await navigator.clipboard.writeText(text);
        showToast(`Credenziali di ${p.displayName} copiate!`);
      });
      row.appendChild(copyBtn);
    }

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-sm";
    editBtn.textContent = "✏️";
    editBtn.title = "Modifica";
    editBtn.addEventListener("click", () => startEditParticipant(p));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.textContent = "🗑️";
    delBtn.title = "Elimina";
    delBtn.addEventListener("click", () => deleteParticipant(p));

    row.append(editBtn, delBtn);
    tdActions.appendChild(row);
    tr.append(tdName, tdUser, tdPwd, tdHint, tdActions);
    el.participantsTbody.appendChild(tr);
  }
}

function renderExclusions() {
  const participants = adminState.participants;
  const exclusions = adminState.exclusions;
  el.countExclusions.textContent = String(exclusions.length);

  el.exFrom.innerHTML = "";
  el.exTo.innerHTML = "";
  for (const p of participants) {
    const opt1 = document.createElement("option");
    opt1.value = p.id;
    opt1.textContent = p.displayName;
    el.exFrom.appendChild(opt1);

    const opt2 = document.createElement("option");
    opt2.value = p.id;
    opt2.textContent = p.displayName;
    el.exTo.appendChild(opt2);
  }
  if (participants.length >= 2) {
    el.exTo.selectedIndex = 1;
  }

  el.exclusionsList.innerHTML = "";
  if (exclusions.length === 0) {
    const empty = document.createElement("span");
    empty.className = "muted";
    empty.textContent =
      "Nessuna esclusione impostata (chiunque può pescare chiunque tranne se stesso).";
    el.exclusionsList.appendChild(empty);
  } else {
    exclusions.forEach((ex, index) => {
      const chip = document.createElement("span");
      chip.className = "exclusion-chip";
      const arrow = ex.bidirectional ? "↔" : "↛";
      chip.appendChild(
        document.createTextNode(
          `${getParticipantName(ex.fromId)} ${arrow} ${getParticipantName(ex.toId)}`
        )
      );
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.textContent = "×";
      rmBtn.title = "Rimuovi esclusione";
      rmBtn.addEventListener("click", async () => {
        adminState.exclusions.splice(index, 1);
        invalidateDrawIfStale();
        await persistAdminState("Esclusione rimossa");
      });
      chip.appendChild(rmBtn);
      el.exclusionsList.appendChild(chip);
    });
  }

  el.exclusionMatrixWrap.innerHTML = "";
  if (participants.length < 2) {
    el.exclusionMatrixWrap.innerHTML = `<p class="muted" style="padding: 12px;">Aggiungi almeno 2 partecipanti per visualizzare la matrice.</p>`;
  } else {
    const table = document.createElement("table");
    table.className = "matrix-table";
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.textContent = "Chi ↓ / A →";
    headRow.appendChild(corner);

    for (const colP of participants) {
      const th = document.createElement("th");
      th.textContent = colP.displayName.split(" ")[0];
      th.title = colP.displayName;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const rowP of participants) {
      const tr = document.createElement("tr");
      const nameTd = document.createElement("td");
      nameTd.textContent = rowP.displayName;
      tr.appendChild(nameTd);

      for (const colP of participants) {
        const td = document.createElement("td");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "matrix-cell-btn";

        if (rowP.id === colP.id) {
          btn.classList.add("is-self");
          btn.textContent = "—";
          btn.disabled = true;
        } else {
          const blocked = isPairBlocked(rowP.id, colP.id);
          if (blocked) {
            btn.classList.add("is-blocked");
            btn.textContent = "✕";
            btn.title = `${rowP.displayName} NON può pescare ${colP.displayName} (clicca per consentire)`;
          } else {
            btn.textContent = "✓";
            btn.title = `${rowP.displayName} può pescare ${colP.displayName} (clicca per bloccare)`;
          }
          btn.addEventListener("click", () => toggleDirectExclusion(rowP.id, colP.id));
        }
        td.appendChild(btn);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    el.exclusionMatrixWrap.appendChild(table);
  }

  const check = checkDrawFeasibility(participants, exclusions, {
    avoidMutualPairs: adminState.avoidMutualPairs,
  });
  el.feasibilityBanner.className = `alert ${check.feasible ? "alert-success" : "alert-error"}`;
  el.feasibilityBanner.textContent = `${check.feasible ? "✅" : "⚠️"} ${check.reason}`;
}

async function toggleDirectExclusion(fromId, toId) {
  const currentlyBlocked = isPairBlocked(fromId, toId);
  if (!currentlyBlocked) {
    adminState.exclusions.push({ fromId, toId, bidirectional: false });
    invalidateDrawIfStale();
    await persistAdminState("Esclusione aggiunta");
    return;
  }

  const updated = [];
  for (const ex of adminState.exclusions) {
    if (ex.fromId === fromId && ex.toId === toId) {
      if (ex.bidirectional) {
        updated.push({ fromId: toId, toId: fromId, bidirectional: false });
      }
    } else if (ex.bidirectional && ex.fromId === toId && ex.toId === fromId) {
      updated.push({ fromId: toId, toId: fromId, bidirectional: false });
    } else {
      updated.push(ex);
    }
  }
  adminState.exclusions = updated;
  invalidateDrawIfStale();
  await persistAdminState("Esclusione aggiornata");
}

function renderDrawTab() {
  el.avoidMutualPairs.checked = Boolean(adminState.avoidMutualPairs);
  const check = checkDrawFeasibility(adminState.participants, adminState.exclusions, {
    avoidMutualPairs: adminState.avoidMutualPairs,
  });

  el.drawFeasibilityAlert.className = `alert ${check.feasible ? "alert-info" : "alert-error"}`;
  el.drawFeasibilityAlert.textContent = `${check.feasible ? "ℹ️" : "⚠️"} ${check.reason}`;
  el.runDrawBtn.disabled = !check.feasible;

  const hasDraw = Boolean(adminState.assignments);
  el.runDrawBtn.textContent = hasDraw
    ? "🔄 Ripeti Estrazione Casuale"
    : "🎲 Esegui Estrazione Casuale";
  el.clearDrawBtn.classList.toggle("hidden", !hasDraw);
  el.drawStatusBox.classList.toggle("hidden", !hasDraw);
  el.spoilerSection.classList.toggle("hidden", !hasDraw);
  el.drawPublishGasBtn.classList.toggle(
    "hidden",
    !hasDraw || !isValidGasUrl(adminState.gasUrl)
  );

  if (hasDraw) {
    const dt = adminState.drawTimestamp
      ? new Date(adminState.drawTimestamp).toLocaleString("it-IT")
      : "";
    el.drawStatusBox.innerHTML = `<strong>✅ Estrazione completata!</strong> ${
      dt ? `Eseguita il ${dt}. ` : ""
    }${
      isValidGasUrl(adminState.gasUrl)
        ? "Clicca <strong>☁️ Pubblica Estrazione su Google</strong> per renderla subito visibile ai partecipanti."
        : "Ricorda di pubblicare o esportare <code>santa-data.json</code>."
    }`;

    el.spoilersTableWrap.classList.toggle("hidden", !spoilersVisible);
    el.toggleSpoilersBtn.textContent = spoilersVisible
      ? "🙈 Nascondi Abbinamenti"
      : "👁️ Mostra Abbinamenti (Attenzione: Spoiler!)";

    el.spoilersTbody.innerHTML = "";
    if (spoilersVisible) {
      for (const giver of adminState.participants) {
        const receiverId = adminState.assignments[giver.id];
        const tr = document.createElement("tr");
        const td1 = document.createElement("td");
        td1.textContent = giver.displayName;
        const td2 = document.createElement("td");
        td2.textContent = getParticipantName(receiverId);
        tr.append(td1, td2);
        el.spoilersTbody.appendChild(tr);
      }
    }
  }
}

function renderRegistrationTab() {
  if (!adminState.gasAdminKey) {
    adminState.gasAdminKey = generateGasAdminKey();
  }
  el.cfgRegistrationOpen.checked = adminState.registrationOpen !== false;
  el.cfgGasUrl.value = adminState.gasUrl || "";
  el.gasCodePreview.textContent = generateGasCodeSnippet(adminState.gasAdminKey);
}

function renderSettingsTab() {
  el.cfgEventName.value = adminState.event.name || "";
  el.cfgEventBudget.value = adminState.event.budget || "";
  el.cfgEventDate.value = adminState.event.date || "";
  el.cfgEventNotes.value = adminState.event.notes || "";
  el.cfgAdminUser.value = adminState.adminUsername || "admin";
  el.cfgAdminPwd.value = "";
}

function renderAll() {
  renderSyncStatus();
  renderParticipants();
  renderExclusions();
  renderDrawTab();
  renderRegistrationTab();
  renderSettingsTab();
}

function startEditParticipant(p) {
  el.pEditId.value = p.id;
  el.pName.value = p.displayName;
  el.pUsername.value = p.username;
  el.pHint.value = p.wishlistHint || "";
  if (p.selfRegistered || p.publicKeyJwk) {
    el.pPasswordField.classList.add("hidden");
    el.pPassword.value = "";
    el.pUsername.readOnly = true;
  } else {
    el.pPasswordField.classList.remove("hidden");
    el.pPassword.value = p.password;
    el.pUsername.readOnly = false;
  }
  el.pSubmitBtn.textContent = "💾 Salva Modifica";
  el.pCancelEditBtn.classList.remove("hidden");
  el.pName.focus();
}

function resetParticipantForm() {
  el.pEditId.value = "";
  el.participantForm.reset();
  el.pPasswordField.classList.remove("hidden");
  el.pUsername.readOnly = false;
  el.pPassword.value = generateReadablePassword();
  el.pSubmitBtn.textContent = "➕ Aggiungi Partecipante";
  el.pCancelEditBtn.classList.add("hidden");
  el.participantFormError.classList.add("hidden");
}

async function deleteParticipant(p) {
  if (!confirm(`Vuoi rimuovere ${p.displayName} dai partecipanti?`)) return;

  if (p.selfRegistered && isValidGasUrl(adminState.gasUrl)) {
    try {
      await deleteRegistrationOnGas(adminState.gasUrl, adminState.gasAdminKey, {
        id: p.id,
        username: p.username,
      });
    } catch (err) {
      showToast(`Nota: rimosso localmente, ma non da Google (${err.message})`);
    }
  }

  adminState.participants = adminState.participants.filter((item) => item.id !== p.id);
  adminState.exclusions = adminState.exclusions.filter(
    (ex) => ex.fromId !== p.id && ex.toId !== p.id
  );
  if (adminState.assignments) {
    adminState.assignments = null;
    adminState.drawTimestamp = null;
    spoilersVisible = false;
  }
  await persistAdminState(`${p.displayName} rimosso`);
}

async function enterDashboard() {
  el.adminLogoutBtn.classList.remove("hidden");
  const ghCfg = loadSavedGitHubConfig();
  el.ghRepo.value = ghCfg.ownerRepo || "Chris9811/SecretSanta";
  el.ghBranch.value = ghCfg.branch || "main";
  el.ghPath.value = ghCfg.filePath || "data/santa-data.json";
  resetParticipantForm();
  renderAll();
  showMainView(el.adminDashboard);

  if (isValidGasUrl(adminState.gasUrl)) {
    try {
      await syncRegistrationsFromGas({ silentIfEmpty: true });
    } catch {
      // Non-blocking on initial open
    }
  }
}

async function init() {
  try {
    assertWebCryptoAvailable();
  } catch (err) {
    showMainView(el.setupCard);
    el.setupError.textContent = err.message;
    el.setupError.classList.remove("hidden");
    return;
  }

  loadedInfo = await loadActiveData();
  publicDataset = loadedInfo.data;

  if (!publicDataset || !publicDataset.initialized || !publicDataset.adminVault) {
    showMainView(el.setupCard);
    return;
  }

  el.adminHeaderTitle.textContent = publicDataset.event?.name || "Secret Santa";
  showMainView(el.adminLoginCard);
}

// Event Listeners
el.tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

el.setupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  el.setupError.classList.add("hidden");
  const eventName = el.setupEventName.value.trim();
  const username = normalizeUsername(el.setupUsername.value);
  const password = el.setupPassword.value;
  if (!eventName || !username || !password) {
    el.setupError.textContent = "Compila tutti i campi richiesti.";
    el.setupError.classList.remove("hidden");
    return;
  }

  sessionAdminPassword = password;
  adminState = {
    adminUsername: username,
    gasUrl: "",
    gasAdminKey: generateGasAdminKey(),
    registrationOpen: true,
    event: { name: eventName, budget: "", date: "", notes: "" },
    participants: [],
    exclusions: [],
    assignments: null,
    avoidMutualPairs: false,
    drawTimestamp: null,
  };
  await persistAdminState("Evento creato!");
  await enterDashboard();
});

el.loadDemoBtn.addEventListener("click", async () => {
  const pwd = prompt("Scegli una password Admin per l'evento demo (username: admin):", "admin123");
  if (!pwd) return;
  sessionAdminPassword = pwd;
  adminState = createDemoState();
  await persistAdminState("Evento demo caricato!");
  await enterDashboard();
});

el.setupImportFile.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed.initialized || !parsed.adminVault) {
      throw new Error("Il file selezionato non contiene un evento Secret Santa valido.");
    }
    publicDataset = parsed;
    saveLocalOverrideData(parsed);
    loadedInfo = await loadActiveData();
    showMainView(el.adminLoginCard);
    showToast("File importato! Effettua il login Admin.");
  } catch (err) {
    el.setupError.textContent = err.message;
    el.setupError.classList.remove("hidden");
  }
});

el.adminLoginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  el.adminLoginError.classList.add("hidden");
  const username = el.adminLoginUsername.value;
  const password = el.adminLoginPassword.value;

  el.adminLoginSubmit.disabled = true;
  el.adminLoginSubmit.textContent = "Decifratura in corso…";
  try {
    const unlocked = await openAdminVault(publicDataset.adminVault, username, password);
    adminState = {
      adminUsername: unlocked.adminUsername || normalizeUsername(username),
      gasUrl: unlocked.gasUrl || publicDataset.gasUrl || "",
      gasAdminKey: unlocked.gasAdminKey || generateGasAdminKey(),
      registrationOpen:
        typeof unlocked.registrationOpen === "boolean" ? unlocked.registrationOpen : true,
      event: unlocked.event || { name: "Secret Santa", budget: "", date: "", notes: "" },
      participants: Array.isArray(unlocked.participants) ? unlocked.participants : [],
      exclusions: Array.isArray(unlocked.exclusions) ? unlocked.exclusions : [],
      assignments: unlocked.assignments || null,
      avoidMutualPairs: Boolean(unlocked.avoidMutualPairs),
      drawTimestamp: unlocked.drawTimestamp || null,
    };
    sessionAdminPassword = password;
    el.adminLoginPassword.value = "";
    await enterDashboard();
  } catch (err) {
    el.adminLoginError.textContent = err.message;
    el.adminLoginError.classList.remove("hidden");
  } finally {
    el.adminLoginSubmit.disabled = false;
    el.adminLoginSubmit.textContent = "Sblocca Pannello Admin";
  }
});

el.adminLogoutBtn.addEventListener("click", () => {
  sessionAdminPassword = null;
  adminState = null;
  spoilersVisible = false;
  el.adminLogoutBtn.classList.add("hidden");
  showMainView(el.adminLoginCard);
});

async function handleSyncClick(btn) {
  const prev = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Sincronizzazione…";
  try {
    await syncRegistrationsFromGas();
  } catch (err) {
    showToast(`Errore sincronizzazione: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = prev;
  }
}

el.syncGasBtn.addEventListener("click", () => handleSyncClick(el.syncGasBtn));
el.quickSyncGasBtn.addEventListener("click", () => handleSyncClick(el.quickSyncGasBtn));

el.pName.addEventListener("input", () => {
  if (!el.pEditId.value && !el.pUsername.dataset.touched) {
    el.pUsername.value = suggestUsername(el.pName.value);
  }
});

el.pUsername.addEventListener("input", () => {
  el.pUsername.dataset.touched = el.pUsername.value ? "1" : "";
});

el.pGenPwdBtn.addEventListener("click", () => {
  el.pPassword.value = generateReadablePassword();
});

el.pCancelEditBtn.addEventListener("click", () => {
  delete el.pUsername.dataset.touched;
  resetParticipantForm();
});

el.participantForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  el.participantFormError.classList.add("hidden");

  const editId = el.pEditId.value;
  const displayName = el.pName.value.trim();
  const username = normalizeUsername(el.pUsername.value);
  const password = el.pPassword.value.trim();
  const wishlistHint = el.pHint.value.trim();

  const target = editId ? adminState.participants.find((p) => p.id === editId) : null;
  const isSelfRegEdit = Boolean(target?.selfRegistered || target?.publicKeyJwk);

  if (!displayName || !username || (!isSelfRegEdit && !password)) {
    el.participantFormError.textContent = "Compila tutti i campi obbligatori.";
    el.participantFormError.classList.remove("hidden");
    return;
  }

  const duplicate = adminState.participants.find(
    (p) => normalizeUsername(p.username) === username && p.id !== editId
  );
  if (duplicate) {
    el.participantFormError.textContent = `Lo username '${username}' è già utilizzato da ${duplicate.displayName}.`;
    el.participantFormError.classList.remove("hidden");
    return;
  }

  if (target) {
    target.displayName = displayName;
    if (!isSelfRegEdit) {
      target.username = username;
      target.password = password;
    }
    target.wishlistHint = wishlistHint;
    delete el.pUsername.dataset.touched;
    resetParticipantForm();
    await persistAdminState("Partecipante aggiornato");
  } else {
    adminState.participants.push({
      id: generateId(),
      displayName,
      username,
      password,
      wishlistHint,
      selfRegistered: false,
    });
    adminState.assignments = null;
    adminState.drawTimestamp = null;
    spoilersVisible = false;
    delete el.pUsername.dataset.touched;
    resetParticipantForm();
    await persistAdminState("Partecipante aggiunto");
  }
});

el.copyAllInvitesBtn.addEventListener("click", async () => {
  const link = new URL("./index.html", window.location.href).href;
  const manualUsers = adminState.participants.filter((p) => !p.selfRegistered && p.password);

  if (manualUsers.length === 0 && isValidGasUrl(adminState.gasUrl)) {
    await navigator.clipboard.writeText(
      `🎁 ${adminState.event.name}\nRegistrati da solo qui: ${link}`
    );
    showToast("Link di registrazione copiato negli appunti!");
    return;
  }

  if (manualUsers.length === 0) {
    showToast("Nessun partecipante con password manuale da copiare.");
    return;
  }

  const lines = manualUsers.map(
    (p) =>
      `👤 ${p.displayName}\n   Link: ${link}\n   Username: ${p.username}\n   Password: ${p.password}`
  );
  await navigator.clipboard.writeText(`🎁 ${adminState.event.name}\n\n${lines.join("\n\n")}`);
  showToast("Messaggi di invito copiati negli appunti!");
});

el.bulkImportBtn.addEventListener("click", async () => {
  const raw = el.bulkImportText.value.trim();
  if (!raw) return;

  const existingUsernames = new Set(
    adminState.participants.map((p) => normalizeUsername(p.username))
  );
  let added = 0;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/[;,]/).map((s) => s.trim());
    const displayName = parts[0];
    if (!displayName) continue;
    const username = normalizeUsername(parts[1] || suggestUsername(displayName));
    if (!username || existingUsernames.has(username)) continue;
    const password = parts[2] || generateReadablePassword();
    const wishlistHint = parts.slice(3).join(", ");

    existingUsernames.add(username);
    adminState.participants.push({
      id: generateId(),
      displayName,
      username,
      password,
      wishlistHint,
      selfRegistered: false,
    });
    added++;
  }

  if (added > 0) {
    adminState.assignments = null;
    adminState.drawTimestamp = null;
    el.bulkImportText.value = "";
    await persistAdminState(`Importati ${added} partecipanti`);
  } else {
    showToast("Nessun nuovo partecipante valido trovato.");
  }
});

el.exclusionForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fromId = el.exFrom.value;
  const toId = el.exTo.value;
  const bidirectional = el.exBidirectional.checked;

  if (!fromId || !toId) return;
  if (fromId === toId) {
    showToast("Un partecipante è già escluso automaticamente da se stesso.");
    return;
  }

  const exists = adminState.exclusions.some(
    (ex) =>
      (ex.fromId === fromId && ex.toId === toId) ||
      (bidirectional && ex.fromId === toId && ex.toId === fromId)
  );
  if (exists) {
    showToast("Questa esclusione è già presente.");
    return;
  }

  adminState.exclusions.push({ fromId, toId, bidirectional });
  invalidateDrawIfStale();
  await persistAdminState("Esclusione salvata");
});

el.avoidMutualPairs.addEventListener("change", async () => {
  adminState.avoidMutualPairs = el.avoidMutualPairs.checked;
  invalidateDrawIfStale();
  await persistAdminState("Opzione estrazione aggiornata");
});

el.runDrawBtn.addEventListener("click", async () => {
  if (
    adminState.assignments &&
    !confirm("Esiste già un'estrazione. Vuoi generarne una nuova e sostituire la precedente?")
  ) {
    return;
  }

  const ids = adminState.participants.map((p) => p.id);
  const solution = solveSecretSanta(ids, adminState.exclusions, {
    avoidMutualPairs: adminState.avoidMutualPairs,
  });

  if (!solution) {
    showToast("Impossibile eseguire l'estrazione con le esclusioni attuali.");
    return;
  }

  adminState.assignments = solution;
  adminState.drawTimestamp = new Date().toISOString();
  if (isValidGasUrl(adminState.gasUrl) && el.closeRegOnDraw.checked) {
    adminState.registrationOpen = false;
  }
  spoilersVisible = false;
  await persistAdminState("🎉 Estrazione casuale completata!");
});

el.clearDrawBtn.addEventListener("click", async () => {
  if (!confirm("Vuoi azzerare l'estrazione attuale?")) return;
  adminState.assignments = null;
  adminState.drawTimestamp = null;
  spoilersVisible = false;
  await persistAdminState("Estrazione azzerata");
});

el.toggleSpoilersBtn.addEventListener("click", () => {
  spoilersVisible = !spoilersVisible;
  renderDrawTab();
});

el.copyGasCodeBtn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(generateGasCodeSnippet(adminState.gasAdminKey));
  showToast("Codice Google Apps Script copiato!");
});

el.cfgRegistrationOpen.addEventListener("change", async () => {
  adminState.registrationOpen = el.cfgRegistrationOpen.checked;
  await persistAdminState(
    adminState.registrationOpen ? "Registrazioni impostate su Aperte" : "Registrazioni Chiuse"
  );
});

el.gasConfigForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  el.gasTestStatus.classList.add("hidden");
  const url = normalizeGasUrl(el.cfgGasUrl.value);

  if (!url) {
    adminState.gasUrl = "";
    await persistAdminState("Collegamento Google rimosso");
    return;
  }

  if (!isValidGasUrl(url)) {
    el.gasTestStatus.className = "alert alert-error";
    el.gasTestStatus.textContent =
      "URL non valido. Deve terminare con /exec (es. https://script.google.com/macros/s/.../exec).";
    el.gasTestStatus.classList.remove("hidden");
    return;
  }

  el.saveGasBtn.disabled = true;
  el.saveGasBtn.textContent = "Verifica connessione…";
  try {
    await pingGas(url);
    adminState.gasUrl = url;
    await persistAdminState("");
    await publishLiveToGasWithFeedback();

    el.gasTestStatus.className = "alert alert-success";
    el.gasTestStatus.innerHTML =
      "✅ Connessione riuscita e stato iniziale inviato a Google! Ora pubblica una volta <code>data/santa-data.json</code> su GitHub (scheda <strong>🚀 Pubblica</strong>) per attivare le registrazioni sul sito.";
    el.gasTestStatus.classList.remove("hidden");
  } catch (err) {
    el.gasTestStatus.className = "alert alert-error";
    el.gasTestStatus.textContent = `❌ Impossibile raggiungere Google Apps Script: ${err.message}`;
    el.gasTestStatus.classList.remove("hidden");
  } finally {
    el.saveGasBtn.disabled = false;
    el.saveGasBtn.textContent = "🔌 Testa e Salva URL Google Script";
  }
});

async function handlePublishGasButton(btn) {
  const prev = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Invio a Google…";
  try {
    await publishLiveToGasWithFeedback();
    showToast("✅ Stato pubblicato live su Google Apps Script!");
  } catch (err) {
    showToast(`❌ ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = prev;
  }
}

el.publishGasNowBtn.addEventListener("click", () => handlePublishGasButton(el.publishGasNowBtn));
el.publishLiveGasBtn.addEventListener("click", () => handlePublishGasButton(el.publishLiveGasBtn));
el.drawPublishGasBtn.addEventListener("click", () => handlePublishGasButton(el.drawPublishGasBtn));

el.quickDownloadBtn.addEventListener("click", () => {
  downloadJsonFile(publicDataset);
  showToast("File santa-data.json scaricato!");
});

el.downloadJsonBtn.addEventListener("click", () => {
  downloadJsonFile(publicDataset);
  showToast("File santa-data.json scaricato! Mettilo in data/santa-data.json su GitHub.");
});

el.copyJsonBtn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(JSON.stringify(publicDataset, null, 2));
  showToast("JSON copiato negli appunti!");
});

el.importJsonInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed.initialized || !parsed.adminVault) {
      throw new Error("File santa-data.json non valido.");
    }
    const unlocked = await openAdminVault(
      parsed.adminVault,
      adminState.adminUsername,
      sessionAdminPassword
    );
    publicDataset = parsed;
    adminState = {
      ...unlocked,
      gasUrl: unlocked.gasUrl || parsed.gasUrl || "",
      gasAdminKey: unlocked.gasAdminKey || generateGasAdminKey(),
      registrationOpen:
        typeof unlocked.registrationOpen === "boolean" ? unlocked.registrationOpen : true,
    };
    saveLocalOverrideData(parsed);
    loadedInfo = await loadActiveData();
    renderAll();
    showToast("Dati importati dal file!");
  } catch (err) {
    showToast(err.message || "Impossibile importare il file (credenziali diverse?)");
  }
});

el.githubPublishForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  el.githubPublishStatus.classList.add("hidden");
  const ownerRepo = el.ghRepo.value;
  const branch = el.ghBranch.value;
  const filePath = el.ghPath.value;
  const token = el.ghToken.value;

  saveGitHubConfig({ ownerRepo, branch, filePath });
  el.ghPublishBtn.disabled = true;
  el.ghPublishBtn.textContent = "Pubblicazione in corso…";

  try {
    await publishToGitHub({
      ownerRepo,
      branch,
      filePath,
      token,
      data: publicDataset,
    });
    el.githubPublishStatus.className = "alert alert-success";
    el.githubPublishStatus.textContent =
      "✅ Pubblicato su GitHub! GitHub Pages si aggiornerà in circa 30-60 secondi.";
    el.githubPublishStatus.classList.remove("hidden");
  } catch (err) {
    el.githubPublishStatus.className = "alert alert-error";
    el.githubPublishStatus.textContent = `❌ ${err.message}`;
    el.githubPublishStatus.classList.remove("hidden");
  } finally {
    el.ghPublishBtn.disabled = false;
    el.ghPublishBtn.textContent = "🚀 Pubblica ora su GitHub";
  }
});

el.discardLocalBtn.addEventListener("click", async () => {
  if (!confirm("Vuoi scartare la bozza locale del browser e ricaricare i dati pubblicati?")) {
    return;
  }
  clearLocalOverrideData();
  window.location.reload();
});

el.resetAllBtn.addEventListener("click", () => {
  if (!confirm("Attenzione: questo cancellerà la bozza locale dell'evento. Continuare?")) {
    return;
  }
  clearLocalOverrideData();
  sessionAdminPassword = null;
  adminState = null;
  window.location.reload();
});

el.eventSettingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  adminState.event = {
    name: el.cfgEventName.value.trim() || "Secret Santa",
    budget: el.cfgEventBudget.value.trim(),
    date: el.cfgEventDate.value,
    notes: el.cfgEventNotes.value.trim(),
  };
  await persistAdminState("Dettagli evento salvati");
});

el.adminCredsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const newUser = normalizeUsername(el.cfgAdminUser.value);
  const newPwd = el.cfgAdminPwd.value;
  if (!newUser) {
    showToast("Inserisci uno username admin valido.");
    return;
  }
  adminState.adminUsername = newUser;
  if (newPwd) {
    sessionAdminPassword = newPwd;
  }
  await persistAdminState("Credenziali admin aggiornate");
});

init();
