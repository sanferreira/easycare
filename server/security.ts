import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from "crypto";

const HASH_PREFIX = "pbkdf2_sha256";
const HASH_ITERATIONS = 310000;
const KEY_LENGTH = 32;

/** Comparação em tempo constante para strings (chaves de API, etc.). */
export function safeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(String(a ?? ""), "utf8");
  const right = Buffer.from(String(b ?? ""), "utf8");
  if (left.length !== right.length) {
    // Evita short-circuit óbvio: compara hashes de tamanho fixo.
    const leftHash = createHash("sha256").update(left).digest();
    const rightHash = createHash("sha256").update(right).digest();
    timingSafeEqual(leftHash, rightHash);
    return false;
  }
  return timingSafeEqual(left, right);
}

const PUSH_ENDPOINT_HOST_ALLOWLIST = [
  /(^|\.)fcm\.googleapis\.com$/i,
  /(^|\.)android\.googleapis\.com$/i,
  /(^|\.)push\.apple\.com$/i,
  /(^|\.)push\.services\.mozilla\.com$/i,
  /(^|\.)notify\.windows\.com$/i,
  /(^|\.)wns\.windows\.com$/i,
  /(^|\.)updates\.push\.services\.mozilla\.com$/i,
];

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost"
    || host === "127.0.0.1"
    || host === "0.0.0.0"
    || host === "::1"
    || host.endsWith(".local")
    || host.endsWith(".internal")
  ) {
    return true;
  }
  // IPv4 privado / link-local
  if (/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)) {
    return true;
  }
  return false;
}

/** Valida endpoint Web Push (HTTPS + hosts conhecidos; bloqueia SSRF interno). */
export function assertSafePushEndpoint(endpoint: string): string {
  let url: URL;
  try {
    url = new URL(String(endpoint || "").trim());
  } catch {
    throw new Error("Endpoint Push inválido.");
  }
  if (url.protocol !== "https:") {
    throw new Error("Endpoint Push deve usar HTTPS.");
  }
  if (isPrivateOrLocalHostname(url.hostname)) {
    throw new Error("Endpoint Push não permitido.");
  }
  if (!PUSH_ENDPOINT_HOST_ALLOWLIST.some((pattern) => pattern.test(url.hostname))) {
    throw new Error("Endpoint Push de provedor não reconhecido.");
  }
  return url.toString();
}

/** Campos que nunca devem ser aceitos em updates vindos do cliente. */
const IMMUTABLE_RESOURCE_KEYS = [
  "id",
  "organizationId",
  "organization_id",
  "createdAt",
  "created_at",
] as const;

/**
 * Remove chaves imutáveis (id/tenant/timestamps) de payloads de update.
 * Defesa em profundidade contra mass assignment / troca de tenant.
 */
export function omitImmutableResourceFields<T extends Record<string, unknown>>(
  input: T | null | undefined,
): Partial<T> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const result: Record<string, unknown> = { ...input };
  for (const key of IMMUTABLE_RESOURCE_KEYS) {
    delete result[key];
  }
  return result as Partial<T>;
}

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

/** Valida data URL de documento: MIME allowlist (bloqueia HTML/SVG/scripts). */
export function assertSafeDocumentDataUrl(fileData: string): string {
  const match = String(fileData || "").match(/^data:([^;,]+)(;base64)?,/i);
  if (!match) {
    throw new Error("Arquivo inválido.");
  }
  const mime = match[1].trim().toLowerCase();
  if (!ALLOWED_DOCUMENT_MIME_TYPES.has(mime)) {
    throw new Error("Tipo de arquivo não permitido. Use PDF, imagem ou Word.");
  }
  return mime;
}

export function isAllowedDocumentMimeType(value: string | null | undefined): boolean {
  if (!value) return false;
  return ALLOWED_DOCUMENT_MIME_TYPES.has(value.trim().toLowerCase());
}

function deriveKey(password: string, salt: string, iterations: number): Buffer {
  return pbkdf2Sync(password, salt, iterations, KEY_LENGTH, "sha256");
}

export function isPasswordHash(value: string): boolean {
  return value.startsWith(`${HASH_PREFIX}$`);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = deriveKey(password, salt, HASH_ITERATIONS).toString("hex");
  return `${HASH_PREFIX}$${HASH_ITERATIONS}$${salt}$${key}`;
}

export function verifyPassword(password: string, storedValue: string): { valid: boolean; needsRehash: boolean } {
  if (!storedValue) return { valid: false, needsRehash: false };

  // Legado: senha em texto puro — compara via hash SHA-256 (tempo constante) e força rehash.
  if (!isPasswordHash(storedValue)) {
    const left = createHash("sha256").update(`legacy:${storedValue}`).digest();
    const right = createHash("sha256").update(`legacy:${password}`).digest();
    const valid = timingSafeEqual(left, right);
    return { valid, needsRehash: valid };
  }

  const [prefix, iterText, salt, storedHex] = storedValue.split("$");
  if (!prefix || !iterText || !salt || !storedHex) return { valid: false, needsRehash: false };

  const iterations = Number(iterText);
  if (!Number.isFinite(iterations) || iterations <= 0) return { valid: false, needsRehash: false };

  const expected = Buffer.from(storedHex, "hex");
  const derived = deriveKey(password, salt, iterations);
  if (expected.length !== derived.length) return { valid: false, needsRehash: false };

  const valid = timingSafeEqual(expected, derived);
  const needsRehash = valid && iterations < HASH_ITERATIONS;
  return { valid, needsRehash };
}
