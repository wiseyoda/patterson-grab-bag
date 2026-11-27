import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Secrets at rest and in cookies.
 *
 * `Sealer` encrypts small secrets (an OAuth refresh token, the OAuth flow state) with
 * AES-256-GCM. Three properties matter:
 *
 *   - Key separation. Each purpose gets its own key, derived from the master key with HKDF, so a
 *     value sealed for one purpose can never be opened as another.
 *   - Binding. The caller supplies a context string (for example the event id) that is
 *     authenticated with the ciphertext. Copying a sealed token onto a different event's row
 *     makes it fail to open.
 *   - Versioning. The envelope starts with a version, so the format can change without guessing.
 *
 * Envelope formats:
 *
 *   v2.<iv>.<tag>.<ciphertext>   base64url, 12-byte IV, HKDF-derived key, context as AAD
 *   v1.<iv>.<tag>.<ciphertext>   base64, 16-byte IV, master key used directly, no AAD. Read-only:
 *                                written by version 1 of the app and assembled by migration 0003.
 */

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;

/** What a sealed value is for. Part of the key derivation, so purposes cannot be mixed up. */
export type SealPurpose = "gmail-refresh-token" | "oauth-state";

export class SealError extends Error {
  override readonly name = "SealError";
}

export class Sealer {
  readonly #masterKey: Buffer;

  constructor(masterKey: Buffer) {
    if (masterKey.length !== KEY_BYTES) {
      throw new SealError(`The master key must be ${KEY_BYTES} bytes`);
    }
    this.#masterKey = masterKey;
  }

  seal(plaintext: string, purpose: SealPurpose, context = ""): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.#keyFor(purpose), iv);
    cipher.setAAD(Buffer.from(context, "utf8"));
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);

    return ["v2", iv, cipher.getAuthTag(), ciphertext]
      .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
      .join(".");
  }

  /** Throws `SealError` if the value is malformed, was tampered with, or was sealed for a
   *  different purpose or context. */
  open(envelope: string, purpose: SealPurpose, context = ""): string {
    const [version, iv, tag, ciphertext, ...extra] = envelope.split(".");
    if (!version || !iv || !tag || ciphertext === undefined || extra.length > 0) {
      throw new SealError("Malformed sealed value");
    }

    try {
      if (version === "v2") {
        const decipher = createDecipheriv(
          ALGORITHM,
          this.#keyFor(purpose),
          Buffer.from(iv, "base64url"),
        );
        decipher.setAAD(Buffer.from(context, "utf8"));
        decipher.setAuthTag(Buffer.from(tag, "base64url"));
        return Buffer.concat([
          decipher.update(Buffer.from(ciphertext, "base64url")),
          decipher.final(),
        ]).toString("utf8");
      }
      if (version === "v1" && purpose === "gmail-refresh-token") {
        const decipher = createDecipheriv(ALGORITHM, this.#masterKey, Buffer.from(iv, "base64"));
        decipher.setAuthTag(Buffer.from(tag, "base64"));
        return Buffer.concat([
          decipher.update(Buffer.from(ciphertext, "base64")),
          decipher.final(),
        ]).toString("utf8");
      }
    } catch (cause) {
      throw new SealError("The sealed value could not be opened", { cause });
    }
    throw new SealError(`Unsupported sealed value version "${version}"`);
  }

  /** True for values written by version 1, which should be re-sealed when next used. */
  static isLegacy(envelope: string): boolean {
    return envelope.startsWith("v1.");
  }

  #keyFor(purpose: SealPurpose): Buffer {
    const derived = hkdfSync(
      "sha256",
      this.#masterKey,
      Buffer.alloc(0),
      `grab-bag/${purpose}`,
      KEY_BYTES,
    );
    return Buffer.from(derived);
  }
}

/**
 * A new secret token for an organizer or participant link: 24 random bytes (192 bits) as 32
 * URL-safe characters. Far beyond guessing, and short enough to survive being pasted into a text.
 */
export function generateToken(): string {
  return randomBytes(24).toString("base64url");
}

/** PKCE (RFC 7636) verifier and its S256 challenge for the OAuth authorization code flow. */
export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Compares two strings without leaking, through timing, where they first differ. */
export function constantTimeEqual(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}
