/* eslint-disable no-bitwise */
const ENCODING = "0123456789abcdefghjkmnpqrstvwxyz";

const TIME_CHARS = 10;

const RANDOM_CHARS = 16;

const TIME_BASE = 32n;

const encodeTime = (time: number): string => {
  let value = BigInt(Math.max(0, Math.trunc(time)));
  const chars: string[] = Array.from({ length: TIME_CHARS }, () => "0");
  for (let index = TIME_CHARS - 1; index >= 0; index -= 1) {
    chars[index] = ENCODING[Number(value % TIME_BASE)] ?? "0";
    value /= TIME_BASE;
  }
  return chars.join("");
};

const encodeRandom = (): string => {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(10));
  let bits = 0n;
  for (const byte of bytes) {
    bits = (bits << 8n) | BigInt(byte);
  }
  const chars: string[] = Array.from({ length: RANDOM_CHARS }, () => "0");
  for (let index = RANDOM_CHARS - 1; index >= 0; index -= 1) {
    chars[index] = ENCODING[Number(bits & 31n)] ?? "0";
    bits >>= 5n;
  }
  return chars.join("");
};

/** Lowercase Crockford base32 ULID: 10 time chars + 16 random chars. */
export const ulid = (now: number = Date.now()): string =>
  `${encodeTime(now)}${encodeRandom()}`;

export const isUlid = (value: string): boolean =>
  /^[0-9a-hjkmnp-tv-z]{26}$/u.test(value);
