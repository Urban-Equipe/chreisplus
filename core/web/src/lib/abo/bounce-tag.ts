import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { ABO_BOUNCE_TTL_MS, type AboKeyRing } from "./token";

export const BOUNCE_TAG_VERSION = 1;
export const BOUNCE_TAG_MAC_BYTES = 12;
export const BOUNCE_TAG_DELIVERY_HASH_BYTES = 8;
export const BOUNCE_TAG_MAX_LOCAL_OCTETS = 64;
export const BOUNCE_TAG_MAX_ADDRESS_OCTETS = 254;
export const BOUNCE_TAG_ISSUED_AT_MAX_SECONDS = 0xffff_ffff;

export type SignBounceTagInput = {
  aboId: string;
  issuedAt: Date;
  expiresAt: Date;
  deliveryKey: string;
};

export type VerifyBounceTagResult =
  | {
      ok: true;
      payload: {
        aboId: string;
        issuedAt: Date;
        expiresAt: Date;
        deliveryKey: string;
      };
    }
  | {
      ok: false;
      reason: "format" | "key" | "signature" | "expired" | "future";
    };

const TAG_PREFIX = "b1.";
const MAX_TAG_LENGTH = 128;
const ABO_ID_PATTERN = /^[a-z0-9]{15}$/;
const BOUNCE_MAC_DOMAIN = "chreisplus:abo:bounce:v1\0";

function base64UrlEncode(buffer: Buffer): string {
  return buffer
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeCanonicalBase64Url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  const padding = (4 - (value.length % 4)) % 4;
  const normalized =
    value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat(padding);
  try {
    const decoded = Buffer.from(normalized, "base64");
    if (base64UrlEncode(decoded) !== value) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function hashDeliveryKeyMaterial(
  aboId: string,
  afterIso: string,
  buildInstantIso: string,
): Buffer {
  return createHash("sha256")
    .update(`${aboId}\x00${afterIso}\x00${buildInstantIso}`, "utf8")
    .digest()
    .subarray(0, BOUNCE_TAG_DELIVERY_HASH_BYTES);
}

export function compactDeliveryKey(
  aboId: string,
  after: Date,
  buildInstant: Date,
): string {
  return base64UrlEncode(
    hashDeliveryKeyMaterial(
      aboId,
      after.toISOString(),
      buildInstant.toISOString(),
    ),
  );
}

function keyForSlot(keyRing: AboKeyRing, slot: number): string | null {
  if (slot === 0) {
    return keyRing.current.secret;
  }
  if (slot === 1 && keyRing.previous) {
    return keyRing.previous.secret;
  }
  return null;
}

const BOUNCE_TAG_PAYLOAD_BYTES = 1 + 4 + 15 + BOUNCE_TAG_DELIVERY_HASH_BYTES;

function encodePayload(
  keySlot: number,
  issuedAt: number,
  aboId: string,
  deliveryHash: Buffer,
): Buffer {
  const payload = Buffer.alloc(BOUNCE_TAG_PAYLOAD_BYTES);
  payload.writeUInt8((BOUNCE_TAG_VERSION << 4) | (keySlot & 0x0f), 0);
  payload.writeUInt32BE(issuedAt, 1);
  payload.write(aboId, 5, 15, "ascii");
  deliveryHash.copy(payload, 20);
  return payload;
}

function bounceExpiryFromIssuedAt(issuedAtSeconds: number): Date {
  return new Date(issuedAtSeconds * 1000 + ABO_BOUNCE_TTL_MS);
}

function signPayload(payload: Buffer, secret: string): Buffer {
  return createHmac("sha256", secret)
    .update(BOUNCE_MAC_DOMAIN)
    .update(payload)
    .digest()
    .subarray(0, BOUNCE_TAG_MAC_BYTES);
}

function unixSeconds(value: Date): number | null {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    return null;
  }
  const seconds = Math.floor(value.getTime() / 1000);
  if (
    !Number.isInteger(seconds) ||
    seconds < 0 ||
    seconds > BOUNCE_TAG_ISSUED_AT_MAX_SECONDS
  ) {
    return null;
  }
  return seconds;
}

function worstCaseBounceTag(keyRing: Pick<AboKeyRing, "current">): string {
  return signBounceTag(
    {
      aboId: "zzzzzzzzzzzzzzz",
      issuedAt: new Date("2099-01-01T00:00:00.000Z"),
      expiresAt: new Date("2099-01-15T00:00:00.000Z"),
      deliveryKey: base64UrlEncode(
        Buffer.alloc(BOUNCE_TAG_DELIVERY_HASH_BYTES, 0xff),
      ),
    },
    keyRing,
  );
}

/** Maximum ASCII octets for ABO_BOUNCE_LOCAL with the current compact tag wire format. */
export function maxBounceLocalOctets(keyRing: AboKeyRing): number {
  const tagOctets = Buffer.byteLength(worstCaseBounceTag(keyRing), "utf8");
  return BOUNCE_TAG_MAX_LOCAL_OCTETS - 1 - tagOctets;
}

export function signBounceTag(
  input: SignBounceTagInput,
  keyRing: Pick<AboKeyRing, "current">,
): string {
  if (!ABO_ID_PATTERN.test(input.aboId)) {
    throw new Error("aboId must be a 15-character PocketBase id");
  }
  const issuedAt = unixSeconds(input.issuedAt);
  const expiresAt = unixSeconds(input.expiresAt);
  if (issuedAt === null || expiresAt === null) {
    throw new Error("issuedAt and expiresAt must be finite dates");
  }
  const expectedExpirySeconds = issuedAt + ABO_BOUNCE_TTL_MS / 1000;
  if (expiresAt !== expectedExpirySeconds) {
    throw new Error("expiresAt must be exactly 14 days after issuedAt");
  }
  const deliveryHash = decodeCanonicalBase64Url(input.deliveryKey);
  if (
    deliveryHash === null ||
    deliveryHash.length !== BOUNCE_TAG_DELIVERY_HASH_BYTES
  ) {
    throw new Error("deliveryKey must be a canonical compact delivery hash");
  }

  const payload = encodePayload(0, issuedAt, input.aboId, deliveryHash);
  const mac = signPayload(payload, keyRing.current.secret);
  return `${TAG_PREFIX}${base64UrlEncode(Buffer.concat([payload, mac]))}`;
}

export function verifyBounceTag(
  token: unknown,
  keyRing: AboKeyRing,
  now: Date,
): VerifyBounceTagResult {
  try {
    if (
      typeof token !== "string" ||
      token.length === 0 ||
      token.length > MAX_TAG_LENGTH
    ) {
      return { ok: false, reason: "format" };
    }
    if (!token.startsWith(TAG_PREFIX)) {
      return { ok: false, reason: "format" };
    }

    const encoded = token.slice(TAG_PREFIX.length);
    const raw = decodeCanonicalBase64Url(encoded);
    const expectedPayloadLength = BOUNCE_TAG_PAYLOAD_BYTES;
    if (
      raw === null ||
      raw.length !== expectedPayloadLength + BOUNCE_TAG_MAC_BYTES
    ) {
      return { ok: false, reason: "format" };
    }

    const payload = raw.subarray(0, expectedPayloadLength);
    const mac = raw.subarray(expectedPayloadLength);
    const version = payload.readUInt8(0) >> 4;
    const keySlot = payload.readUInt8(0) & 0x0f;
    if (version !== BOUNCE_TAG_VERSION || keySlot > 1) {
      return { ok: false, reason: "format" };
    }

    const secret = keyForSlot(keyRing, keySlot);
    if (secret === null) {
      return { ok: false, reason: "key" };
    }

    const expectedMac = signPayload(payload, secret);
    const alternateSecret =
      keySlot === 0 ? keyForSlot(keyRing, 1) : keyForSlot(keyRing, 0);
    const alternateMac =
      alternateSecret === null ? null : signPayload(payload, alternateSecret);
    const macMatches =
      (mac.length === expectedMac.length &&
        timingSafeEqual(mac, expectedMac)) ||
      (alternateMac !== null &&
        mac.length === alternateMac.length &&
        timingSafeEqual(mac, alternateMac));
    if (!macMatches) {
      return { ok: false, reason: "signature" };
    }

    const issuedAtSeconds = payload.readUInt32BE(1);
    if (issuedAtSeconds > BOUNCE_TAG_ISSUED_AT_MAX_SECONDS) {
      return { ok: false, reason: "format" };
    }
    const issuedAt = new Date(issuedAtSeconds * 1000);
    const expiresAt = bounceExpiryFromIssuedAt(issuedAtSeconds);
    if (!Number.isFinite(issuedAt.getTime())) {
      return { ok: false, reason: "format" };
    }

    const aboId = payload.subarray(5, 20).toString("ascii");
    if (!ABO_ID_PATTERN.test(aboId)) {
      return { ok: false, reason: "format" };
    }

    const nowMs = now.getTime();
    if (nowMs > expiresAt.getTime()) {
      return { ok: false, reason: "expired" };
    }
    if (nowMs < issuedAt.getTime()) {
      return { ok: false, reason: "future" };
    }

    const deliveryKey = base64UrlEncode(
      payload.subarray(20, 20 + BOUNCE_TAG_DELIVERY_HASH_BYTES),
    );
    return {
      ok: true,
      payload: { aboId, issuedAt, expiresAt, deliveryKey },
    };
  } catch {
    return { ok: false, reason: "format" };
  }
}

export function describeBounceEnvelopeRejection(
  local: string,
  domain: string,
  tag: string,
): string | null {
  if (local === "") {
    return "empty bounce local part";
  }
  if (domain === "") {
    return "empty bounce domain";
  }
  if (tag === "") {
    return "empty bounce tag";
  }
  if (/[\r\n\s@]/.test(local)) {
    return "bounce local part contains whitespace or at-sign";
  }
  if (/[\r\n\s@]/.test(domain)) {
    return "bounce domain contains whitespace or at-sign";
  }
  if (/[\r\n\s@+]/.test(tag)) {
    return "bounce tag contains whitespace, at-sign, or plus";
  }
  const localPart = `${local}+${tag}`;
  if (Buffer.byteLength(localPart, "utf8") > BOUNCE_TAG_MAX_LOCAL_OCTETS) {
    return "bounce envelope local part exceeds 64 octets";
  }
  const address = `${localPart}@${domain}`;
  if (Buffer.byteLength(address, "utf8") > BOUNCE_TAG_MAX_ADDRESS_OCTETS) {
    return "bounce envelope address exceeds 254 octets";
  }
  return null;
}

export function composeBounceEnvelopeAddress(
  local: string,
  domain: string,
  tag: string,
): string | null {
  if (describeBounceEnvelopeRejection(local, domain, tag) !== null) {
    return null;
  }
  const localPart = `${local}+${tag}`;
  return `${localPart}@${domain}`;
}

export function assertBounceEnvelopeCapacity(
  local: string,
  domain: string,
  keyRing: AboKeyRing,
): void {
  const address = composeBounceEnvelopeAddress(
    local,
    domain,
    worstCaseBounceTag(keyRing),
  );
  if (address === null) {
    throw new Error(
      "ABO_BOUNCE_LOCAL/ABO_BOUNCE_DOMAIN cannot fit a worst-case bounce tag within RFC 5321 limits",
    );
  }
}
