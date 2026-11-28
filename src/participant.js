import { assertWebCryptoAvailable, openParticipantEnvelope } from "./crypto.js";
import { loadActiveData } from "./storage.js";

const REVEALED_STORAGE_PREFIX = "secret_santa_revealed_";

const el = {
  eventTitle: document.getElementById("event-title"),
  eventSubtitle: document.getElementById("event-subtitle"),
  loadingCard: document.getElementById("loading-card"),
  uninitializedCard: document.getElementById("uninitialized-card"),
  loginCard: document.getElementById("login-card"),
  participantCard: document.getElementById("participant-card"),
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
  el.loginCard.classList.add("hidden");
  el.participantCard.classList.add("hidden");
  section.classList.remove("hidden");
}

function showError(msg) {
  if (!msg) {
    el.loginError.classList.add("hidden");
    el.loginError.textContent = "";
    return;
  }
  el.loginError.textContent = msg;
  el.loginError.classList.remove("hidden");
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
    el.welcomeSubtext.textContent = "Sei registrato correttamente all'evento.";
    el.waitingBox.classList.remove("hidden");
    el.giftStage.classList.add("hidden");
  }

  showSection(el.participantCard);
}

async function init() {
  try {
    assertWebCryptoAvailable();
  } catch (err) {
    showSection(el.loginCard);
    showError(err.message);
    el.loginSubmitBtn.disabled = true;
    return;
  }

  const loaded = await loadActiveData();
  activeDataset = loaded.data;

  const eventName = activeDataset?.event?.name || "Secret Santa";
  el.eventTitle.textContent = eventName;
  document.title = `${eventName} — Area Partecipanti`;

  if (!activeDataset || !activeDataset.initialized) {
    showSection(el.uninitializedCard);
    return;
  }

  renderEventMetadata(activeDataset.event, el.eventMetaLogin, el.eventNotesLogin);
  showSection(el.loginCard);
}

el.togglePasswordBtn.addEventListener("click", () => {
  const isPwd = el.loginPassword.type === "password";
  el.loginPassword.type = isPwd ? "text" : "password";
});

el.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("");
  const username = el.loginUsername.value;
  const password = el.loginPassword.value;

  el.loginSubmitBtn.disabled = true;
  el.loginSubmitBtn.textContent = "Verifica in corso…";
  try {
    const payload = await openParticipantEnvelope(activeDataset, username, password);
    el.loginPassword.value = "";
    openParticipantDashboard(payload);
  } catch (err) {
    showError(err.message || "Errore durante l'accesso.");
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
  showError("");
  showSection(el.loginCard);
});

init();
