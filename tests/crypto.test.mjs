import test from "node:test";
import assert from "node:assert/strict";
import {
  generateSalt,
  buildSelfRegistrationBundle,
  sealParticipantEnvelope,
  openParticipantEnvelope,
  sealAdminVault,
  openAdminVault,
} from "../src/crypto.js";

test("participant envelope can only be opened with matching username and password", async () => {
  const globalSalt = generateSalt();
  const mario = {
    id: "p1",
    username: "Mario.Rossi",
    displayName: "Mario Rossi",
    password: "pass-mario",
    wishlistHint: "Caffè specialty",
  };
  const giulia = {
    id: "p2",
    username: "giulia",
    displayName: "Giulia Bianchi",
    password: "pass-giulia",
    wishlistHint: "Libri di fantascienza",
  };

  const envMario = await sealParticipantEnvelope(mario, giulia, globalSalt, "2026-11-28T12:00:00Z");
  const envGiulia = await sealParticipantEnvelope(giulia, mario, globalSalt, "2026-11-28T12:00:00Z");

  const data = {
    initialized: true,
    globalSalt,
    envelopes: [envMario, envGiulia],
  };

  // Case-insensitive & trimmed username works
  const openedMario = await openParticipantEnvelope(data, "  mario.rossi ", "pass-mario");
  assert.equal(openedMario.status, "drawn");
  assert.equal(openedMario.giverName, "Mario Rossi");
  assert.equal(openedMario.receiverName, "Giulia Bianchi");
  assert.equal(openedMario.receiverHint, "Libri di fantascienza");

  // Wrong password fails
  await assert.rejects(
    () => openParticipantEnvelope(data, "mario.rossi", "wrong-pass"),
    /non validi/
  );

  // Giulia's password cannot open Mario's envelope
  await assert.rejects(
    () => openParticipantEnvelope(data, "mario.rossi", "pass-giulia"),
    /non validi/
  );

  // Unknown username fails with identical message
  await assert.rejects(
    () => openParticipantEnvelope(data, "sconosciuto", "pass-mario"),
    /non validi/
  );
});

test("waiting envelope before draw tells participant draw is pending", async () => {
  const globalSalt = generateSalt();
  const luca = {
    id: "p3",
    username: "luca",
    displayName: "Luca Verdi",
    password: "secret",
    wishlistHint: "",
  };

  const env = await sealParticipantEnvelope(luca, null, globalSalt, null);
  const opened = await openParticipantEnvelope(
    { initialized: true, globalSalt, envelopes: [env] },
    "luca",
    "secret"
  );
  assert.equal(opened.status, "waiting");
  assert.equal(opened.receiverName, null);
});

test("adminVault seals and unseals only with correct admin credentials", async () => {
  const state = {
    adminUsername: "admin",
    event: { name: "Natale in Ufficio", budget: "25€" },
    participants: [{ id: "1", username: "u1", displayName: "U1", password: "p1" }],
    exclusions: [],
    assignments: { "1": "2" },
  };

  const vault = await sealAdminVault(state, "admin", "SuperSegreta123");
  const unsealed = await openAdminVault(vault, "ADMIN", "SuperSegreta123");
  assert.deepEqual(unsealed, state);

  await assert.rejects(
    () => openAdminVault(vault, "admin", "sbagliata"),
    /non valide/
  );
});

test("self-registered keypair flow works without exposing password to admin", async () => {
  const globalSalt = generateSalt();
  const bundleMario = await buildSelfRegistrationBundle({
    displayName: "Mario Rossi",
    username: "Mario",
    password: "MiaPasswordSegreta",
    wishlistHint: "Vinili rock",
    globalSalt,
  });

  // Waiting state immediately after self-registration
  const waitingView = await openParticipantEnvelope(
    {
      initialized: true,
      globalSalt,
      envelopes: [],
      pendingEnvelopes: [bundleMario.waitingEnvelope],
    },
    "mario",
    "MiaPasswordSegreta"
  );
  assert.equal(waitingView.status, "waiting");
  assert.equal(waitingView.giverName, "Mario Rossi");

  // Admin stores ONLY publicKeyJwk + encryptedPrivateKey (no plaintext password!)
  const marioAdminRecord = {
    id: "reg_1",
    displayName: bundleMario.displayName,
    username: bundleMario.username,
    password: "",
    wishlistHint: bundleMario.wishlistHint,
    selfRegistered: true,
    publicKeyJwk: bundleMario.publicKeyJwk,
    encryptedPrivateKey: bundleMario.encryptedPrivateKey,
  };
  const giulia = {
    id: "reg_2",
    displayName: "Giulia Bianchi",
    username: "giulia",
    password: "pwd",
    wishlistHint: "Libro di cucina",
  };

  const drawnEnvelope = await sealParticipantEnvelope(
    marioAdminRecord,
    giulia,
    globalSalt,
    "2026-11-28T15:00:00.000Z"
  );

  const opened = await openParticipantEnvelope(
    { initialized: true, globalSalt, envelopes: [drawnEnvelope] },
    "mario",
    "MiaPasswordSegreta"
  );
  assert.equal(opened.status, "drawn");
  assert.equal(opened.receiverName, "Giulia Bianchi");
  assert.equal(opened.receiverHint, "Libro di cucina");

  await assert.rejects(
    () =>
      openParticipantEnvelope(
        { initialized: true, globalSalt, envelopes: [drawnEnvelope] },
        "mario",
        "PasswordErrata"
      ),
    /non validi/
  );
});
