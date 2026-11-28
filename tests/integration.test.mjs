import test from "node:test";
import assert from "node:assert/strict";
import { solveSecretSanta, validateAssignment } from "../src/draw.js";
import { openAdminVault, openParticipantEnvelope } from "../src/crypto.js";
import { buildPublicDataFromAdminState } from "../src/storage.js";

test("end-to-end Secret Santa workflow seals adminVault and isolated participant envelopes", async () => {
  const participants = [
    { id: "p1", displayName: "Mario Rossi", username: "mario", password: "m1", wishlistHint: "Libro" },
    { id: "p2", displayName: "Giulia Bianchi", username: "giulia", password: "g2", wishlistHint: "Tè" },
    { id: "p3", displayName: "Luca Verdi", username: "luca", password: "l3", wishlistHint: "Gioco" },
    { id: "p4", displayName: "Anna Neri", username: "anna", password: "a4", wishlistHint: "Cioccolato" },
  ];
  const exclusions = [
    { fromId: "p1", toId: "p2", bidirectional: true },
    { fromId: "p3", toId: "p4", bidirectional: true },
  ];

  const assignments = solveSecretSanta(
    participants.map((p) => p.id),
    exclusions,
    { avoidMutualPairs: true }
  );
  assert.ok(assignments);
  assert.equal(
    validateAssignment(
      participants.map((p) => p.id),
      exclusions,
      assignments,
      { avoidMutualPairs: true }
    ),
    true
  );

  const publicData = await buildPublicDataFromAdminState({
    adminUsername: "admin",
    adminPassword: "AdminSecretPassword!",
    globalSalt: "",
    event: { name: "Natale 2026", budget: "20€", date: "2026-12-25", notes: "Buone feste!" },
    participants,
    exclusions,
    assignments,
    avoidMutualPairs: true,
    drawTimestamp: "2026-11-28T14:00:00.000Z",
  });

  assert.equal(publicData.initialized, true);
  assert.equal(publicData.drawCompleted, true);
  assert.equal(publicData.envelopes.length, 4);

  // Public JSON must not leak participant names or passwords in plaintext
  const serialized = JSON.stringify(publicData);
  assert.equal(serialized.includes("Mario Rossi"), false);
  assert.equal(serialized.includes("AdminSecretPassword!"), false);
  assert.equal(serialized.includes("Cioccolato"), false);

  // Admin can unseal full state
  const adminUnlocked = await openAdminVault(publicData.adminVault, "admin", "AdminSecretPassword!");
  assert.equal(adminUnlocked.participants.length, 4);
  assert.deepEqual(adminUnlocked.assignments, assignments);

  // Each participant unlocks ONLY their own assignment
  const byId = new Map(participants.map((p) => [p.id, p]));
  for (const giver of participants) {
    const env = await openParticipantEnvelope(publicData, giver.username, giver.password);
    const expectedReceiver = byId.get(assignments[giver.id]);
    assert.equal(env.status, "drawn");
    assert.equal(env.giverName, giver.displayName);
    assert.equal(env.receiverName, expectedReceiver.displayName);
    assert.equal(env.receiverHint, expectedReceiver.wishlistHint);
  }
});
