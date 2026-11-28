import {
  assertWebCryptoAvailable,
  buildSelfRegistrationBundle,
  normalizeUsername,
  openParticipantEnvelope,
} from "./crypto.js";
import { isValidGasUrl, registerParticipantOnGas } from "./gas.js";
import { loadParticipantViewData } from "./storage.js";

const REVEALED_STORAGE_PREFIX = "secret_santa_revealed_";

const el = {
  eventTitle: document.getElementById("event-title"),
  loadingCard: document.getElementById("loading-card"),
  uninitializedCard: document.getElementById("uninitialized-card"),
  authCard: document.getElementById("auth-card"),
  authCardTitle: document.getElementById("auth-card-title"),
  authCardSubtitle: document.getElementById("auth-card-subtitle"),
  authModeTabs: document.getElementById("auth-mode-tabs"),
  modeLoginBtn: document.getElementById("mode-login-btn"),
  modeRegisterBtn: document.getElementById("mode-register-btn"),
  gasWarningBanner: document.getElementById("gas-warning-banner"),
  panelLogin: document.getElementById("panel-login"),
  panelRegister: document.getElementById("panel-register"),
  eventMetaLogin: document.getElementById("event-meta-login"),
  eventNotesLogin: document.getElementById("event-notes-login"),
  eventMetaUser: document.getElementById("event-meta-user"),
  eventNotesUser: document.getElementById("event-notes-user"),
  loginForm: document.getElementById("login-form"),
  loginUsername: document.getElementById("login-username"),
  loginPassword: document.getElementById("login-password"),
  togglePasswordBtn: document.getElementById("toggle-password-btn"),
  loginSubmitBtn: document.getElementById("login-submit-btn"),
  loginError: document.getElementById("login-error"),
  loginSuccess: document.getElementById("login-success"),
  registerClosedBox: document.getElementById("register-closed-box"),
  registerError: document.getElementById("register-error"),
  registerForm: document.getElementById("register-form"),
  regName: document.getElementById("reg-name"),
  regUsername: document.getElementById("reg-username"),
  regPassword: document.getElementById("reg-password"),
  regPasswordConfirm: document.getElementById("reg-password-confirm"),
  regHint: document.getElementById("reg-hint"),
  regSubmitBtn: document.getElementById("reg-submit-btn"),
  participantCard: document.getElementById("participant-card"),
  welcomeHeading: document.getElementById("welcome-heading"),
  welcomeSubtext: document.getElementById("welcome-subtext"),
  logoutBtn: document.getElementById("logout-btn"),
  waitingBox: document.getElementById("waiting-box"),
  giftStage: document.getElementById("gift-stage"),
  giftClosed: document.getElementById("gift-closed"),
  giftOpened: document.getElementById("gift-opened"),
  revealBtn: document.getElementById("reveal-btn"),
  hideGiftBtn: document.getElementById("hide-gift-btn"),
  receiverName: document.getElementById("receiver-name"),
  receiverHintBox: document.getElementById("receiver-hint-box"),
  receiverHintText: document.getElementById("receiver-hint-text"),
  confettiCanvas: document.getElementById("confetti-canvas"),
};

let activeDataset = null;
let currentEnvelopePayload = null;

function suggestUsername(name) {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

function formatDateItalian(dateStr) {
  if (!dateStr) return "";
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function renderEventMetadata(event, metaContainer, notesContainer) {
  metaContainer.innerHTML = "";
  if (event?.budget) {
    const badge = document.createElement("span");
    badge.className = "meta-badge meta-badge--gold";
    badge.textContent = `💶 Budget: ${event.budget}`;
    metaContainer.appendChild(badge);
  }
  if (event?.date) {
    const badge = document.createElement("span");
    badge.className = "meta-badge";
    badge.textContent = `📅 Scambio: ${formatDateItalian(event.date)}`;
    metaContainer.appendChild(badge);
  }
  if (event?.notes) {
    notesContainer.textContent = event.notes;
    notesContainer.classList.remove("hidden");
  } else {
    notesContainer.classList.add("hidden");
  }
}

function showSection(section) {
  el.loadingCard.classList.add("hidden");
  el.uninitializedCard.classList.add("hidden");
  el.authCard.classList.add("hidden");
  el.participantCard.classList.add("hidden");
  section.classList.remove("hidden");
}

function switchAuthMode(mode) {
  const isRegister = mode === "register";
  el.modeLoginBtn.classList.toggle("is-active", !isRegister);
  el.modeRegisterBtn.classList.toggle("is-active", isRegister);
  el.panelLogin.classList.toggle("hidden", isRegister);
  el.panelRegister.classList.toggle("hidden", !isRegister);

  if (isRegister) {
    const canRegister =
      activeDataset &&
      isValidGasUrl(activeDataset.gasUrl) &&
      activeDataset.registrationOpen !== false &&
      !activeDataset.drawCompleted;
    el.registerClosedBox.classList.toggle("hidden", canRegister);
    el.registerForm.classList.toggle("hidden", !canRegister);
  }
}

function showLoginError(msg) {
  el.loginSuccess.classList.add("hidden");
  if (!msg) {
    el.loginError.classList.add("hidden");
    el.loginError.textContent = "";
    return;
  }
  el.loginError.textContent = msg;
  el.loginError.classList.remove("hidden");
}

function showRegisterError(msg) {
  if (!msg) {
    el.registerError.classList.add("hidden");
    el.registerError.textContent = "";
    return;
  }
  el.registerError.textContent = msg;
  el.registerError.classList.remove("hidden");
}

function getRevealKey(payload) {
  const ts = payload.drawTimestamp || "nodate";
  return `${REVEALED_STORAGE_PREFIX}${payload.giverUsername}_${ts}`;
}

function renderOpenedGift(payload, animateConfetti = false) {
  el.giftClosed.classList.add("hidden");
  el.giftOpened.classList.remove("hidden");
  el.receiverName.textContent = payload.receiverName;

  if (payload.receiverHint && payload.receiverHint.trim()) {
    el.receiverHintText.textContent = payload.receiverHint.trim();
    el.receiverHintBox.classList.remove("hidden");
  } else {
    el.receiverHintBox.classList.add("hidden");
  }

  localStorage.setItem(getRevealKey(payload), "1");
  if (animateConfetti) {
    launchConfetti();
  }
}

function renderClosedGift() {
  el.giftOpened.classList.add("hidden");
  el.giftClosed.classList.remove("hidden");
}

function launchConfetti() {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = el.confettiCanvas;
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.classList.remove("hidden");

  const colors = ["#b82937", "#1b5e43", "#c9922e", "#fffdf8", "#e86a76"];
  const pieces = Array.from({ length: 90 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * canvas.height * 0.4,
    w: 7 + Math.random() * 6,
    h: 4 + Math.random() * 6,
    vy: 2.8 + Math.random() * 3.5,
    vx: (Math.random() - 0.5) * 2.5,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.2,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));

  let frame = 0;
  function tick() {
    frame++;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (frame < 130) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.classList.add("hidden");
    }
  }
  requestAnimationFrame(tick);
}

function openParticipantDashboard(payload) {
  currentEnvelopePayload = payload;
  el.welcomeHeading.textContent = `Ciao, ${payload.giverName}!`;
  renderEventMetadata(activeDataset.event, el.eventMetaUser, el.eventNotesUser);

  if (payload.status === "drawn" && payload.receiverName) {
    el.welcomeSubtext.textContent =
      "L'estrazione è completata. Solo tu puoi visualizzare il tuo destinatario.";
    el.waitingBox.classList.add("hidden");
    el.giftStage.classList.remove("hidden");

    const alreadyRevealed = localStorage.getItem(getRevealKey(payload)) === "1";
    if (alreadyRevealed) {
      renderOpenedGift(payload, false);
    } else {
      renderClosedGift();
    }
  } else {
    el.welcomeSubtext.textContent = "Sei iscritto correttamente all'evento.";
    el.waitingBox.classList.remove("hidden");
    el.giftStage.classList.add("hidden");
  }

  showSection(el.participantCard);
}

async function init() {
  try {
    assertWebCryptoAvailable();
  } catch (err) {
    showSection(el.authCard);
    showLoginError(err.message);
    el.loginSubmitBtn.disabled = true;
    return;
  }

  const loaded = await loadParticipantViewData();
  activeDataset = loaded.data;

  const eventName = activeDataset?.event?.name || "Secret Santa";
  el.eventTitle.textContent = eventName;
  document.title = `${eventName} — Area Partecipanti`;

  if (!activeDataset || !activeDataset.initialized) {
    showSection(el.uninitializedCard);
    return;
  }

  renderEventMetadata(activeDataset.event, el.eventMetaLogin, el.eventNotesLogin);

  const hasGas = isValidGasUrl(activeDataset.gasUrl);
  if (hasGas) {
    el.authModeTabs.classList.remove("hidden");
    const registrationOpen =
      activeDataset.registrationOpen !== false && !activeDataset.drawCompleted;
    // Default to Register tab if registrations are open and draw hasn't happened yet
    switchAuthMode(registrationOpen ? "register" : "login");
    if (activeDataset.gasError) {
      el.gasWarningBanner.textContent = `⚠️ Connessione live temporaneamente non raggiungibile (${activeDataset.gasError}).`;
      el.gasWarningBanner.classList.remove("hidden");
    }
  } else {
    el.authModeTabs.classList.add("hidden");
    switchAuthMode("login");
  }

  showSection(el.authCard);
}

el.modeLoginBtn.addEventListener("click", () => switchAuthMode("login"));
el.modeRegisterBtn.addEventListener("click", () => switchAuthMode("register"));

el.togglePasswordBtn.addEventListener("click", () => {
  const isPwd = el.loginPassword.type === "password";
  el.loginPassword.type = isPwd ? "text" : "password";
});

el.regName.addEventListener("input", () => {
  if (!el.regUsername.dataset.touched) {
    el.regUsername.value = suggestUsername(el.regName.value);
  }
});

el.regUsername.addEventListener("input", () => {
  el.regUsername.dataset.touched = el.regUsername.value ? "1" : "";
});

el.registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  showRegisterError("");

  const displayName = el.regName.value.trim();
  const username = normalizeUsername(el.regUsername.value);
  const password = el.regPassword.value;
  const confirmPwd = el.regPasswordConfirm.value;
  const wishlistHint = el.regHint.value.trim();

  if (!displayName || !username || !password) {
    showRegisterError("Compila nome, username e password.");
    return;
  }
  if (password !== confirmPwd) {
    showRegisterError("Le due password non coincidono.");
    return;
  }

  el.regSubmitBtn.disabled = true;
  el.regSubmitBtn.textContent = "Creazione chiavi e invio…";
  try {
    const bundle = await buildSelfRegistrationBundle({
      displayName,
      username,
      password,
      wishlistHint,
      globalSalt: activeDataset.globalSalt,
    });

    await registerParticipantOnGas(activeDataset.gasUrl, bundle);

    // Keep waiting envelope locally in memory so immediate login test works without reload
    activeDataset.pendingEnvelopes = [
      ...(activeDataset.pendingEnvelopes || []),
      bundle.waitingEnvelope,
    ];

    el.registerForm.reset();
    delete el.regUsername.dataset.touched;
    el.loginUsername.value = username;
    switchAuthMode("login");
    el.loginSuccess.innerHTML = `✅ Registrazione completata per <strong>${displayName}</strong> (username: <code>${username}</code>)! Puoi già accedere ora o tornare dopo l'estrazione.`;
    el.loginSuccess.classList.remove("hidden");
  } catch (err) {
    showRegisterError(err.message || "Errore durante la registrazione.");
  } finally {
    el.regSubmitBtn.disabled = false;
    el.regSubmitBtn.textContent = "📝 Registrati al Secret Santa";
  }
});

el.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  showLoginError("");
  const username = el.loginUsername.value;
  const password = el.loginPassword.value;

  el.loginSubmitBtn.disabled = true;
  el.loginSubmitBtn.textContent = "Verifica in corso…";
  try {
    const payload = await openParticipantEnvelope(activeDataset, username, password);
    el.loginPassword.value = "";
    openParticipantDashboard(payload);
  } catch (err) {
    showLoginError(err.message || "Errore durante l'accesso.");
  } finally {
    el.loginSubmitBtn.disabled = false;
    el.loginSubmitBtn.textContent = "Accedi";
  }
});

el.revealBtn.addEventListener("click", () => {
  if (!currentEnvelopePayload) return;
  renderOpenedGift(currentEnvelopePayload, true);
});

el.hideGiftBtn.addEventListener("click", () => {
  renderClosedGift();
});

el.logoutBtn.addEventListener("click", () => {
  currentEnvelopePayload = null;
  el.loginForm.reset();
  showLoginError("");
  showSection(el.authCard);
});

init();
