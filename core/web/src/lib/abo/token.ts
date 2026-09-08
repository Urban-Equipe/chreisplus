import { createHmac, timingSafeEqual } from "node:crypto";

export type TokenPurpose = "confirm" | "manage" | "unsubscribe" | "bounce";

export type AboSigningKey = {
  id: string;
  secret: string;
};

export type AboKeyRing = {
  current: AboSigningKey;
  previous?: AboSigningKey;
};

export type SignAboTokenInput = {
  aboId: string;
  purpose: TokenPurpose;
  issuedAt: Date;
  expiresAt?: Date;
  deliveryKey?: string;
};

export type VerifyTokenResult =
  | {
      ok: true;
      payload: {
        aboId: string;
        purpose: TokenPurpose;
        issuedAt: Date;
        expiresAt: Date | null;
        deliveryKey: string | null;
      };
    }
  | {
      ok: false;
      reason: "format" | "key" | "signature" | "purpose" | "expired";
    };

const TOKEN_VERSION = 1;
const TOKEN_PREFIX = "v1";
const HMAC_LENGTH = 32;

const PURPOSE_TO_CODE: Record<TokenPurpose, string> = {
  confirm: "c",
  manage: "m",
  unsubscribe: "u",
  bounce: "b",
};

const CODE_TO_PURPOSE = Object.fromEntries(
  Object.entries(PURPOSE_TO_CODE).map(([purpose, code]) => [code, purpose]),
) as Record<string, TokenPurpose>;

function base64UrlEncode(value: string | Buffer): string {
  const buffer = typeof value === "string" ? Buffer.from(value, "utf8") : value;
  return buffer
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }

  const padding = (4 - (value.length % 4)) % 4;
  const normalized =
    value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat(padding);

  try {
    return Buffer.from(normalized, "base64");
  } catch {
    return null;
  }
}

function signPayload(payloadPart: string, secret: string): string {
  return base64UrlEncode(
    createHmac("sha256", secret)
      .update(`${TOKEN_PREFIX}.${payloadPart}`)
      .digest(),
  );
}

function isIntegerTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function parsePayload(raw: unknown): VerifyTokenResult {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, reason: "format" };
  }

  const payload = raw as Record<string, unknown>;
  if (payload.v !== TOKEN_VERSION) {
    return { ok: false, reason: "format" };
  }

  if (typeof payload.kid !== "string" || payload.kid === "") {
    return { ok: false, reason: "format" };
  }

  if (typeof payload.sub !== "string" || payload.sub === "") {
    return { ok: false, reason: "format" };
  }

  if (typeof payload.p !== "string" || !(payload.p in CODE_TO_PURPOSE)) {
    return { ok: false, reason: "format" };
  }

  if (!isIntegerTimestamp(payload.iat)) {
    return { ok: false, reason: "format" };
  }

  let expiresAt: Date | null = null;
  if (payload.exp !== undefined) {
    if (!isIntegerTimestamp(payload.exp)) {
      return { ok: false, reason: "format" };
    }
    expiresAt = new Date(payload.exp * 1000);
  }

  let deliveryKey: string | null = null;
  if (payload.d !== undefined) {
    if (typeof payload.d !== "string" || payload.d === "") {
      return { ok: false, reason: "format" };
    }
    deliveryKey = payload.d;
  }

  return {
    ok: true,
    payload: {
      aboId: payload.sub,
      purpose: CODE_TO_PURPOSE[payload.p],
      issuedAt: new Date(payload.iat * 1000),
      expiresAt,
      deliveryKey,
    },
  };
}

function lookupKey(keyRing: AboKeyRing, keyId: string): AboSigningKey | null {
  if (keyRing.current.id === keyId) {
    return keyRing.current;
  }
  if (keyRing.previous?.id === keyId) {
    return keyRing.previous;
  }
  return null;
}

export function signAboToken(
  input: SignAboTokenInput,
  keyRing: Pick<AboKeyRing, "current">,
): string {
  const payload: Record<string, string | number> = {
    v: TOKEN_VERSION,
    kid: keyRing.current.id,
    sub: input.aboId,
    p: PURPOSE_TO_CODE[input.purpose],
    iat: Math.floor(input.issuedAt.getTime() / 1000),
  };

  if (input.expiresAt !== undefined) {
    payload.exp = Math.floor(input.expiresAt.getTime() / 1000);
  }

  if (input.deliveryKey !== undefined) {
    payload.d = input.deliveryKey;
  }

  const payloadPart = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(payloadPart, keyRing.current.secret);
  return `${TOKEN_PREFIX}.${payloadPart}.${signature}`;
}

export function verifyAboToken(
  token: string,
  expectedPurpose: TokenPurpose,
  keyRing: AboKeyRing,
  now: Date,
): VerifyTokenResult {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) {
      return { ok: false, reason: "format" };
    }

    const [, payloadPart, signaturePart] = parts;
    if (!payloadPart || !signaturePart) {
      return { ok: false, reason: "format" };
    }

    const payloadBytes = base64UrlDecode(payloadPart);
    if (payloadBytes === null) {
      return { ok: false, reason: "format" };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(payloadBytes.toString("utf8"));
    } catch {
      return { ok: false, reason: "format" };
    }

    const parsed = parsePayload(parsedJson);
    if (!parsed.ok) {
      return parsed;
    }

    const payload = parsed.payload;
    const key = lookupKey(keyRing, (parsedJson as { kid: string }).kid);
    if (key === null) {
      return { ok: false, reason: "key" };
    }

    const expectedSignature = signPayload(payloadPart, key.secret);
    const actualBytes = base64UrlDecode(signaturePart);
    const expectedBytes = base64UrlDecode(expectedSignature);
    if (
      actualBytes === null ||
      expectedBytes === null ||
      actualBytes.length !== HMAC_LENGTH ||
      expectedBytes.length !== HMAC_LENGTH
    ) {
      return { ok: false, reason: "signature" };
    }

    if (!timingSafeEqual(actualBytes, expectedBytes)) {
      return { ok: false, reason: "signature" };
    }

    if (payload.purpose !== expectedPurpose) {
      return { ok: false, reason: "purpose" };
    }

    if (
      payload.expiresAt !== null &&
      now.getTime() > payload.expiresAt.getTime()
    ) {
      return { ok: false, reason: "expired" };
    }

    return { ok: true, payload };
  } catch {
    return { ok: false, reason: "format" };
  }
}
