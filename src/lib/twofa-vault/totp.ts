import { createHmac } from "crypto";

const timeStepSeconds = 30;
const codeDigits = 6;
const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpCode(secret: string, timestampMs = Date.now()) {
  const key = decodeBase32Secret(secret);
  const counter = Math.floor(timestampMs / 1000 / timeStepSeconds);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));

  const digest = createHmac("sha1", key).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binaryCode =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  const code = String(binaryCode % 10 ** codeDigits).padStart(codeDigits, "0");
  const secondsRemaining =
    timeStepSeconds - (Math.floor(timestampMs / 1000) % timeStepSeconds);

  return {
    code,
    secondsRemaining,
  };
}

function decodeBase32Secret(secret: string) {
  const normalizedSecret = secret
    .replace(/\s+/g, "")
    .replace(/=+$/g, "")
    .toUpperCase();

  if (!normalizedSecret || /[^A-Z2-7]/.test(normalizedSecret)) {
    throw new Error("Invalid TOTP secret.");
  }

  let bits = "";

  for (const character of normalizedSecret) {
    const value = base32Alphabet.indexOf(character);

    if (value < 0) {
      throw new Error("Invalid TOTP secret.");
    }

    bits += value.toString(2).padStart(5, "0");
  }

  const bytes: number[] = [];

  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }

  if (!bytes.length) {
    throw new Error("Invalid TOTP secret.");
  }

  return Buffer.from(bytes);
}
