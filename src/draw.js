/**
 * Secret Santa random draw engine with support for directed & bidirectional exclusions,
 * optional mutual-pair avoidance, and live feasibility diagnostics.
 */

/**
 * Cryptographically unbiased Fisher-Yates shuffle.
 */
export function cryptoShuffle(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function randomInt(maxExclusive) {
  if (maxExclusive <= 1) return 0;
  const maxUint32 = 0x1_0000_0000;
  const limit = maxUint32 - (maxUint32 % maxExclusive);
  const buf = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % maxExclusive;
    }
  }
}

/**
 * Normalizes exclusions into a Map<giverId, Set<excludedReceiverId>>.
 * Supports objects of shape { fromId, toId, bidirectional? }.
 */
export function buildExclusionMap(participantIds, exclusions = []) {
  const idSet = new Set(participantIds);
  const map = new Map();
  for (const id of participantIds) {
    map.set(id, new Set([id])); // self-exclusion is always enforced
  }

  for (const rule of exclusions) {
    if (!rule || !idSet.has(rule.fromId) || !idSet.has(rule.toId)) continue;
    if (rule.fromId === rule.toId) continue;
    map.get(rule.fromId).add(rule.toId);
    if (rule.bidirectional) {
      map.get(rule.toId).add(rule.fromId);
    }
  }
  return map;
}

/**
 * Builds allowed receiver arrays per giver.
 */
export function buildAllowedReceivers(participantIds, exclusions = []) {
  const exclusionMap = buildExclusionMap(participantIds, exclusions);
  const allowed = new Map();
  for (const giverId of participantIds) {
    const blocked = exclusionMap.get(giverId);
    allowed.set(
      giverId,
      participantIds.filter((receiverId) => !blocked.has(receiverId))
    );
  }
  return allowed;
}

/**
 * Solves a valid Secret Santa assignment using MRV backtracking with forward checking.
 *
 * @param {string[]} participantIds
 * @param {Array<{fromId: string, toId: string, bidirectional?: boolean}>} exclusions
 * @param {{ avoidMutualPairs?: boolean, maxSteps?: number, deterministic?: boolean }} options
 * @returns {Record<string, string> | null} Map of giverId -> receiverId, or null if impossible
 */
export function solveSecretSanta(participantIds, exclusions = [], options = {}) {
  const {
    avoidMutualPairs = false,
    maxSteps = 250_000,
    deterministic = false,
  } = options;

  const uniqueIds = [...new Set(participantIds)];
  if (uniqueIds.length < 2) return null;
  if (avoidMutualPairs && uniqueIds.length < 3) return null;

  const allowedMap = buildAllowedReceivers(uniqueIds, exclusions);

  // Quick necessary degree checks
  const inDegree = new Map(uniqueIds.map((id) => [id, 0]));
  for (const giverId of uniqueIds) {
    const allowed = allowedMap.get(giverId);
    if (!allowed || allowed.length === 0) return null;
    for (const r of allowed) {
      inDegree.set(r, inDegree.get(r) + 1);
    }
  }
  for (const id of uniqueIds) {
    if (inDegree.get(id) === 0) return null;
  }

  const unassignedGivers = new Set(uniqueIds);
  const availableReceivers = new Set(uniqueIds);
  const assignment = new Map();
  let steps = 0;

  function search() {
    if (unassignedGivers.size === 0) {
      return true;
    }
    if (++steps > maxSteps) {
      return false;
    }

    // MRV: pick the unassigned giver with fewest valid remaining choices
    let bestGivers = [];
    let bestCandidates = null;
    let minCount = Infinity;

    const receiverReachableCount = new Map();
    for (const r of availableReceivers) {
      receiverReachableCount.set(r, 0);
    }

    for (const g of unassignedGivers) {
      const allowed = allowedMap.get(g);
      const candidates = [];
      for (const r of allowed) {
        if (!availableReceivers.has(r)) continue;
        if (avoidMutualPairs && assignment.get(r) === g) continue;
        candidates.push(r);
        receiverReachableCount.set(r, receiverReachableCount.get(r) + 1);
      }

      if (candidates.length === 0) {
        return false; // Dead end: giver g has no available target
      }

      if (candidates.length < minCount) {
        minCount = candidates.length;
        bestGivers = [{ g, candidates }];
        bestCandidates = candidates;
      } else if (candidates.length === minCount) {
        bestGivers.push({ g, candidates });
      }
    }

    // Forward check: every available receiver must still be reachable by at least one unassigned giver
    for (const count of receiverReachableCount.values()) {
      if (count === 0) {
        return false;
      }
    }

    // Pick randomly among tied MRV givers to avoid structural bias
    const chosenPair =
      deterministic || bestGivers.length === 1
        ? bestGivers[0]
        : bestGivers[randomInt(bestGivers.length)];

    const { g } = chosenPair;
    const orderedCandidates = deterministic
      ? chosenPair.candidates
      : cryptoShuffle(chosenPair.candidates);

    unassignedGivers.delete(g);
    for (const r of orderedCandidates) {
      availableReceivers.delete(r);
      assignment.set(g, r);

      if (search()) {
        return true;
      }

      assignment.delete(g);
      availableReceivers.add(r);
    }
    unassignedGivers.add(g);
    return false;
  }

  const solved = search();
  if (!solved) return null;

  const result = {};
  for (const [giverId, receiverId] of assignment.entries()) {
    result[giverId] = receiverId;
  }
  return result;
}

/**
 * Checks whether a valid Secret Santa draw exists for the given participants and exclusions,
 * returning human-friendly diagnostics in Italian if not feasible.
 */
export function checkDrawFeasibility(participants, exclusions = [], options = {}) {
  const { avoidMutualPairs = false } = options;
  const ids = participants.map((p) => p.id);
  const byId = new Map(participants.map((p) => [p.id, p]));

  if (participants.length < 2) {
    return {
      feasible: false,
      reason: "Servono almeno 2 partecipanti per eseguire l'estrazione.",
    };
  }

  if (avoidMutualPairs && participants.length < 3) {
    return {
      feasible: false,
      reason:
        "Con almeno 3 partecipanti puoi evitare gli scambi diretti (A → B e B → A). Con 2 partecipanti non è possibile.",
    };
  }

  const allowedMap = buildAllowedReceivers(ids, exclusions);
  const inDegree = new Map(ids.map((id) => [id, 0]));

  for (const id of ids) {
    const allowed = allowedMap.get(id);
    if (allowed.length === 0) {
      const name = byId.get(id)?.displayName || id;
      return {
        feasible: false,
        reason: `${name} ha troppe esclusioni: non ha nessun destinatario possibile.`,
      };
    }
    for (const r of allowed) {
      inDegree.set(r, inDegree.get(r) + 1);
    }
  }

  for (const id of ids) {
    if (inDegree.get(id) === 0) {
      const name = byId.get(id)?.displayName || id;
      return {
        feasible: false,
        reason: `Nessuno può pescare ${name} a causa delle esclusioni impostate.`,
      };
    }
  }

  const testSolution = solveSecretSanta(ids, exclusions, {
    avoidMutualPairs,
    deterministic: false,
  });

  if (!testSolution) {
    return {
      feasible: false,
      reason: avoidMutualPairs
        ? "Le esclusioni attuali (insieme al blocco degli scambi diretti A↔B) non consentono un'estrazione valida."
        : "La combinazione attuale di esclusioni non consente un'estrazione valida per tutti i partecipanti.",
    };
  }

  return {
    feasible: true,
    reason: "Estrazione fattibile con le esclusioni attuali.",
  };
}

/**
 * Validates that a generated assignment satisfies all Secret Santa invariants.
 */
export function validateAssignment(participantIds, exclusions, assignment, options = {}) {
  const { avoidMutualPairs = false } = options;
  if (!assignment || typeof assignment !== "object") return false;

  const idSet = new Set(participantIds);
  const exclusionMap = buildExclusionMap(participantIds, exclusions);
  const receiversSeen = new Set();

  for (const giverId of participantIds) {
    const receiverId = assignment[giverId];
    if (!receiverId || !idSet.has(receiverId)) return false;
    if (giverId === receiverId) return false;
    if (exclusionMap.get(giverId)?.has(receiverId)) return false;
    if (receiversSeen.has(receiverId)) return false;
    if (avoidMutualPairs && assignment[receiverId] === giverId) return false;
    receiversSeen.add(receiverId);
  }

  return receiversSeen.size === participantIds.length;
}
