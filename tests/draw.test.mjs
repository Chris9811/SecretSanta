import test from "node:test";
import assert from "node:assert/strict";
import {
  solveSecretSanta,
  checkDrawFeasibility,
  validateAssignment,
} from "../src/draw.js";

test("solveSecretSanta generates valid derangement with no exclusions", () => {
  const ids = ["a", "b", "c", "d", "e"];
  for (let i = 0; i < 20; i++) {
    const result = solveSecretSanta(ids, []);
    assert.ok(result, "Expected a valid assignment");
    assert.equal(validateAssignment(ids, [], result), true);
  }
});

test("solveSecretSanta respects bidirectional and directional exclusions", () => {
  const ids = ["mario", "giulia", "luca", "anna", "paolo", "sara"];
  const exclusions = [
    { fromId: "mario", toId: "giulia", bidirectional: true },
    { fromId: "luca", toId: "anna", bidirectional: true },
    { fromId: "paolo", toId: "sara", bidirectional: false },
  ];

  for (let i = 0; i < 40; i++) {
    const result = solveSecretSanta(ids, exclusions);
    assert.ok(result, "Expected a valid assignment respecting exclusions");
    assert.equal(validateAssignment(ids, exclusions, result), true);
    assert.notEqual(result.mario, "giulia");
    assert.notEqual(result.giulia, "mario");
    assert.notEqual(result.luca, "anna");
    assert.notEqual(result.anna, "luca");
    assert.notEqual(result.paolo, "sara");
  }
});

test("solveSecretSanta supports avoidMutualPairs option", () => {
  const ids = ["a", "b", "c", "d", "e"];
  const exclusions = [{ fromId: "a", toId: "b", bidirectional: true }];

  for (let i = 0; i < 25; i++) {
    const result = solveSecretSanta(ids, exclusions, { avoidMutualPairs: true });
    assert.ok(result);
    assert.equal(validateAssignment(ids, exclusions, result, { avoidMutualPairs: true }), true);
    for (const giver of ids) {
      const receiver = result[giver];
      assert.notEqual(result[receiver], giver, "Mutual pair should be avoided");
    }
  }
});

test("solveSecretSanta handles tightly constrained asymmetric graph", () => {
  // Cycle forced: a->b->c->d->a
  const ids = ["a", "b", "c", "d"];
  const exclusions = [
    { fromId: "a", toId: "c" },
    { fromId: "a", toId: "d" },
    { fromId: "b", toId: "a" },
    { fromId: "b", toId: "d" },
    { fromId: "c", toId: "a" },
    { fromId: "c", toId: "b" },
    { fromId: "d", toId: "b" },
    { fromId: "d", toId: "c" },
  ];
  const result = solveSecretSanta(ids, exclusions);
  assert.deepEqual(result, { a: "b", b: "c", c: "d", d: "a" });
});

test("checkDrawFeasibility detects impossible exclusions accurately", () => {
  const participants = [
    { id: "1", displayName: "Mario" },
    { id: "2", displayName: "Giulia" },
    { id: "3", displayName: "Luca" },
  ];

  // Mario excludes both Giulia and Luca
  const res1 = checkDrawFeasibility(participants, [
    { fromId: "1", toId: "2" },
    { fromId: "1", toId: "3" },
  ]);
  assert.equal(res1.feasible, false);
  assert.match(res1.reason, /Mario/);

  // Nobody can draw Luca
  const res2 = checkDrawFeasibility(participants, [
    { fromId: "1", toId: "3" },
    { fromId: "2", toId: "3" },
  ]);
  assert.equal(res2.feasible, false);
  assert.match(res2.reason, /Luca/);

  // Two people with mutual-pair avoidance enabled
  const res3 = checkDrawFeasibility(participants.slice(0, 2), [], {
    avoidMutualPairs: true,
  });
  assert.equal(res3.feasible, false);

  // 4 people split into 2 mutually exclusive pairs where A & B only can pick C or D? Actually wait:
  // If A & B can only pick C, then Hall's condition fails!
  const four = [
    { id: "a", displayName: "A" },
    { id: "b", displayName: "B" },
    { id: "c", displayName: "C" },
    { id: "d", displayName: "D" },
  ];
  const res4 = checkDrawFeasibility(four, [
    { fromId: "a", toId: "b" },
    { fromId: "a", toId: "d" },
    { fromId: "b", toId: "a" },
    { fromId: "b", toId: "d" },
  ]);
  assert.equal(res4.feasible, false);
});
