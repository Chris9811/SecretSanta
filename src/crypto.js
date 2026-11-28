/**
 * Client-side Web Crypto utilities for Secret Santa.
 * Uses PBKDF2-HMAC-SHA256 + AES-GCM-256 so each participant can decrypt
 * ONLY their own envelope, and only the Admin can decrypt the adminVault.
 */

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export const DEFAULT_PBKDF2_ITERATIONS = 120_000;

/**
 * Ensures Web Crypto subtle API is available (HTTPS or localhost).
 */
export function assertWebCryptoAvailable() {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error(
      "Web Crypto API non disponibile. Apri l'app tramite HTTPS (es. GitHub Pages) oppure su http://localhost."
    );
  }
}

export function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function generateSalt(length = 16) {
  return bytesToBase64(randomBytes(length));
}

export function generateId(prefix = "p") {
  const raw = Array.from(randomBytes(6))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${prefix}_${raw}`;
}

/**
 * Generates a readable, ambiguous-free random password for participants.
 */
export function generateReadablePassword(length = 8) {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function normalizeUsername(username) {
  return String(username ?? "").trim().toLowerCase();
}

export function formatCredentialSecret(username, password) {
  return `${normalizeUsername(username)}:${String(password ?? "")}`;
}

/**
 * Computes an opaque lookup hash for a username so usernames are not exposed
 * in plaintext inside data/santa-data.json.
 */
export async function computeLookupHash(globalSalt, username) {
  assertWebCryptoAvailable();
  const normalized = normalizeUsername(username);
  const data = TEXT_ENCODER.encode(`${globalSalt}:${normalized}`);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return bytesToBase64(new Uint8Array(digest));
}

async function deriveAesKey(secret, saltBytes, iterations = DEFAULT_PBKDF2_ITERATIONS) {
  assertWebCryptoAvailable();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    TEXT_ENCODER.encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Encrypts an arbitrary JSON-serializable object with PBKDF2 + AES-GCM.
 */
export async function encryptJson(payload, secret, iterations = DEFAULT_PBKDF2_ITERATIONS) {
  const saltBytes = randomBytes(16);
  const ivBytes = randomBytes(12);
  const key = await deriveAesKey(secret, saltBytes, iterations);
  const plaintext = TEXT_ENCODER.encode(JSON.stringify(payload));
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: ivBytes },
    key,
    plaintext
  );

  return {
    salt: bytesToBase64(saltBytes),
    iv: bytesToBase64(ivBytes),
    iterations,
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

/**
 * Decrypts a sealed JSON object. Throws on wrong secret or tampered data.
 */
export async function decryptJson(sealed, secret) {
  if (!sealed || !sealed.salt || !sealed.iv || !sealed.ciphertext) {
    throw new Error("Dati cifrati non validi.");
  }
  const saltBytes = base64ToBytes(sealed.salt);
  const ivBytes = base64ToBytes(sealed.iv);
  const cipherBytes = base64ToBytes(sealed.ciphertext);
  const iterations = sealed.iterations || DEFAULT_PBKDF2_ITERATIONS;
  const key = await deriveAesKey(secret, saltBytes, iterations);

  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: ivBytes },
    key,
    cipherBytes
  );
  return JSON.parse(TEXT_DECODER.decode(decrypted));
}

/**
 * Seals a single participant's envelope using their normalized username + password.
 */
export async function sealParticipantEnvelope(participant, receiver, globalSalt, drawTimestamp = null) {
  const lookupHash = await computeLookupHash(globalSalt, participant.username);
  const secret = formatCredentialSecret(participant.username, participant.password);

  const payload = receiver
    ? {
        status: "drawn",
        giverName: participant.displayName,
        giverUsername: normalizeUsername(participant.username),
        receiverName: receiver.displayName,
        receiverUsername: normalizeUsername(receiver.username),
        receiverHint: receiver.wishlistHint || "",
        drawTimestamp,
      }
    : {
        status: "waiting",
        giverName: participant.displayName,
        giverUsername: normalizeUsername(participant.username),
        receiverName: null,
        receiverUsername: null,
        receiverHint: "",
        drawTimestamp: null,
      };

  const sealed = await encryptJson(payload, secret);
  return {
    lookupHash,
    ...sealed,
  };
}

/**
 * Attempts to unlock a participant's envelope from the public santa-data.json.
 * Returns the decrypted payload, or throws a generic authentication error.
 */
export async function openParticipantEnvelope(data, username, password) {
  const normalized = normalizeUsername(username);
  if (!normalized || !password) {
    throw new Error("Inserisci username e password.");
  }
  if (!data || !data.initialized || !Array.isArray(data.envelopes)) {
    throw new Error("Evento non ancora inizializzato.");
  }

  const lookupHash = await computeLookupHash(data.globalSalt, normalized);
  const envelope = data.envelopes.find((env) => env.lookupHash === lookupHash);
  if (!envelope) {
    throw new Error("Username o password non validi.");
  }

  try {
    return await decryptJson(envelope, formatCredentialSecret(normalized, password));
  } catch {
    throw new Error("Username o password non validi.");
  }
}

/**
 * Seals the full admin state (participants, exclusions, assignments) with admin credentials.
 */
export async function sealAdminVault(adminState, adminUsername, adminPassword) {
  const secret = formatCredentialSecret(adminUsername, adminPassword);
  return encryptJson(adminState, secret);
}

/**
 * Opens the admin vault using admin credentials.
 */
export async function openAdminVault(adminVault, adminUsername, adminPassword) {
  if (!adminUsername || !adminPassword) {
    throw new Error("Inserisci username e password amministratore.");
  }
  try {
    return await decryptJson(adminVault, formatCredentialSecret(adminUsername, adminPassword));
  } catch {
    throw new Error("Credenziali amministratore non valide.");
  }
}
