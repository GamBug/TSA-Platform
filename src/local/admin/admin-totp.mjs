// RFC 6238 TOTP 2FA, scrypt-hashed recovery codes, AES-256-GCM secret wrapping, and zero-dependency SVG QR encoder.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const RECOVERY_COUNT = 8;

/** Encode bytes into unpadded RFC 4648 Base32. Pure. */
export function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** Decode an RFC 4648 Base32 string into a Buffer. Pure. */
export function base32Decode(text) {
  const clean = String(text ?? '').toUpperCase().replace(/[\s=-]+/g, '');
  if (!clean || !/^[A-Z2-7]+$/.test(clean)) throw new TypeError('Invalid Base32 secret');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Generate a 160-bit Base32 TOTP secret. */
export function generateTotpSecret() {
  return base32Encode(randomBytes(20));
}

/** Compute the 6-digit RFC 6238 TOTP code for `secretBase32` at `timeMs`. Pure. */
export function totpAt(secretBase32, timeMs = Date.now(), { periodSeconds = TOTP_PERIOD_SECONDS, digits = TOTP_DIGITS } = {}) {
  const key = base32Decode(secretBase32);
  const step = Math.floor(timeMs / 1000 / periodSeconds);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);
  return String(binary % (10 ** digits)).padStart(digits, '0');
}

function sameCode(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Verify a 6-digit TOTP code within `±windowSteps` (default ±1 step = ±30s) with replay protection (`lastUsedStep`).
 * Returns `{ ok: true, step }` or `{ ok: false }`.
 */
export function verifyTotpCode(secretBase32, code, {
  timeMs = Date.now(), lastUsedStep = null, windowSteps = 1, periodSeconds = TOTP_PERIOD_SECONDS,
} = {}) {
  const clean = String(code ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return { ok: false };
  const currentStep = Math.floor(timeMs / 1000 / periodSeconds);
  let matchedStep = null;
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const step = currentStep + delta;
    if (step < 0) continue;
    const expected = totpAt(secretBase32, step * periodSeconds * 1000, { periodSeconds });
    if (sameCode(clean, expected)) matchedStep = step;
  }
  if (matchedStep === null) return { ok: false };
  if (typeof lastUsedStep === 'number' && matchedStep <= lastUsedStep) return { ok: false };
  return { ok: true, step: matchedStep };
}

function hashRecoveryToken(normalizedCode, salt = randomBytes(16)) {
  return `scrypt:${salt.toString('hex')}:${scryptSync(normalizedCode, salt, 32).toString('hex')}`;
}

function verifyRecoveryToken(normalizedCode, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split(':');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(normalizedCode, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

/** Generate `count` single-use recovery codes and their scrypt hashes. */
export function generateRecoveryCodes(count = RECOVERY_COUNT) {
  const codes = [];
  const hashes = [];
  for (let i = 0; i < count; i += 1) {
    const raw = Array.from(randomBytes(8), (byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length]).join('');
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
    hashes.push(hashRecoveryToken(raw));
  }
  return { codes, hashes };
}

/** Verify and consume one recovery code against `hashes`. Returns `{ ok, remainingHashes }`. */
export function verifyRecoveryCode(input, hashes = []) {
  const clean = String(input ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!clean || clean.length > 32 || !Array.isArray(hashes) || hashes.length === 0) {
    return { ok: false, remainingHashes: Array.isArray(hashes) ? [...hashes] : [] };
  }
  let matchIndex = -1;
  for (let i = 0; i < hashes.length; i += 1) {
    if (verifyRecoveryToken(clean, hashes[i]) && matchIndex === -1) matchIndex = i;
  }
  if (matchIndex === -1) return { ok: false, remainingHashes: [...hashes] };
  return { ok: true, remainingHashes: hashes.filter((_, idx) => idx !== matchIndex) };
}

function deriveWrapKey(material) {
  return scryptSync(String(material || 'tsa-local-totp-fallback'), 'tsa-totp-wrap-v1', 32);
}

/** Encrypt a Base32 TOTP secret with AES-256-GCM for storage in `admin-accounts.json`. */
export function encryptTotpSecret(secretBase32, wrapMaterial) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveWrapKey(wrapMaterial), iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/** Decrypt a stored TOTP secret, or throw if tampered / wrong wrap material. */
export function decryptTotpSecret(stored, wrapMaterial) {
  const parts = String(stored ?? '').split(':');
  if (parts.length !== 5 || parts[0] !== 'enc' || parts[1] !== 'v1') throw new Error('Invalid encrypted TOTP secret');
  const [, , ivHex, tagHex, cipherHex] = parts;
  const decipher = createDecipheriv('aes-256-gcm', deriveWrapKey(wrapMaterial), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]).toString('utf8');
}

/** Standard `otpauth://totp/...` provisioning URI. Pure. */
export function buildOtpauthUri({ secret, accountName = 'AdminBao', issuer = 'TSA Practice' }) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// ------------------------------------------------------------------ Zero-dep QR Code (Byte mode, ECC L, Versions 1..10)

// [version, totalCodewords, dataCodewords, ecPerBlock, group1Blocks, group1Data, group2Blocks, group2Data, alignCenters]
const QR_VERSIONS = [
  null,
  [1, 26, 19, 7, 1, 19, 0, 0, []],
  [2, 44, 34, 10, 1, 34, 0, 0, [6, 18]],
  [3, 70, 55, 15, 1, 55, 0, 0, [6, 22]],
  [4, 100, 80, 20, 1, 80, 0, 0, [6, 26]],
  [5, 134, 108, 26, 1, 108, 0, 0, [6, 30]],
  [6, 172, 136, 18, 2, 68, 0, 0, [6, 34]],
  [7, 196, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
  [8, 242, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
  [9, 292, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
  [10, 346, 274, 18, 2, 68, 2, 69, [6, 28, 50]],
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const work = new Uint8Array(data.length + ecCount);
  work.set(data);
  for (let i = 0; i < data.length; i += 1) {
    const factor = work[i];
    if (factor === 0) continue;
    for (let j = 0; j < gen.length; j += 1) work[i + j] ^= gfMul(gen[j], factor);
  }
  return Array.from(work.slice(data.length));
}

function bchFormatInfo(mask) {
  // ECC Level L = 01
  const data = (0b01 << 3) | (mask & 7);
  let rem = data << 10;
  const gen = 0b10100110111;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if ((rem >>> bit) & 1) rem ^= gen << (bit - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function bchVersionInfo(version) {
  let rem = version << 12;
  const gen = 0b1111100100101;
  for (let bit = 17; bit >= 12; bit -= 1) {
    if ((rem >>> bit) & 1) rem ^= gen << (bit - 12);
  }
  return (version << 12) | rem;
}

/** Encode UTF-8 string `text` into a QR boolean matrix (ECC L, Versions 1..10). Pure. */
export function encodeQrMatrix(text) {
  const payload = Buffer.from(String(text), 'utf8');
  let spec = null;
  for (let v = 1; v < QR_VERSIONS.length; v += 1) {
    const candidate = QR_VERSIONS[v];
    const headerBits = v <= 9 ? 12 : 20;
    const capacity = Math.floor((candidate[2] * 8 - headerBits) / 8);
    if (payload.length <= capacity) { spec = candidate; break; }
  }
  if (!spec) throw new RangeError('QR payload exceeds version 10 capacity');
  const [version, , dataCodewords, ecPerBlock, g1Count, g1Size, g2Count, g2Size, alignCenters] = spec;

  // Build bit stream: Byte mode (0100), length (8 bits for v1-9, 16 for v10+), bytes, terminator, padding
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1); };
  pushBits(0b0100, 4);
  pushBits(payload.length, version <= 9 ? 8 : 16);
  for (const byte of payload) pushBits(byte, 8);
  const maxBits = dataCodewords * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const pads = [0xec, 0x11];
  for (let i = 0; bits.length < maxBits; i += 1) pushBits(pads[i & 1], 8);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
    codewords.push(b);
  }

  // Split blocks and compute RS ECC
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < g1Count; i += 1) {
    const block = codewords.slice(offset, offset + g1Size);
    offset += g1Size;
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, ecPerBlock));
  }
  for (let i = 0; i < g2Count; i += 1) {
    const block = codewords.slice(offset, offset + g2Size);
    offset += g2Size;
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, ecPerBlock));
  }

  const interleaved = [];
  const maxDataLen = Math.max(g1Size, g2Size);
  for (let col = 0; col < maxDataLen; col += 1) {
    for (const block of dataBlocks) if (col < block.length) interleaved.push(block[col]);
  }
  for (let col = 0; col < ecPerBlock; col += 1) {
    for (const block of ecBlocks) interleaved.push(block[col]);
  }

  const size = 17 + version * 4;
  const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setFixed = (r, c, dark) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      grid[r][c] = dark ? 1 : 0;
      reserved[r][c] = 1;
    }
  };
  const placeFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFixed(r, c, dark);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  for (const r of alignCenters) {
    for (const c of alignCenters) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          setFixed(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    if (!reserved[6][i]) setFixed(6, i, (i & 1) === 0);
    if (!reserved[i][6]) setFixed(i, 6, (i & 1) === 0);
  }

  // Dark module and format/version reservation
  setFixed(size - 8, 8, true);
  for (let i = 0; i < 9; i += 1) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = 1;
    reserved[size - 1 - i][8] = 1;
  }
  if (version >= 7) {
    const vBits = bchVersionInfo(version);
    for (let i = 0; i < 18; i += 1) {
      const dark = Boolean((vBits >>> i) & 1);
      const a = Math.floor(i / 3);
      const b = i % 3;
      setFixed(a, size - 11 + b, dark);
      setFixed(size - 11 + b, a, dark);
    }
  }

  // Place data bits in upward/downward zigzag
  const stream = [];
  for (const byte of interleaved) {
    for (let b = 7; b >= 0; b -= 1) stream.push((byte >>> b) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc;
        if (!reserved[r][c]) {
          grid[r][c] = bitIdx < stream.length ? stream[bitIdx] : 0;
          bitIdx += 1;
        }
      }
    }
    upward = !upward;
  }

  // Evaluate masks 0..7 and choose lowest penalty
  const maskFn = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  const applyMaskAndScore = (maskId) => {
    const m = grid.map((row, r) => row.map((cell, c) => (reserved[r][c] ? cell : (maskFn[maskId](r, c) ? cell ^ 1 : cell))));
    const fmt = bchFormatInfo(maskId);
    for (let i = 0; i < 6; i += 1) m[8][i] = (fmt >>> (14 - i)) & 1;
    m[8][7] = (fmt >>> 8) & 1;
    m[8][8] = (fmt >>> 7) & 1;
    m[7][8] = (fmt >>> 6) & 1;
    for (let i = 0; i < 6; i += 1) m[5 - i][8] = (fmt >>> (5 - i)) & 1;
    for (let i = 0; i < 8; i += 1) m[8][size - 1 - i] = (fmt >>> i) & 1;
    for (let i = 0; i < 7; i += 1) m[size - 1 - i][8] = (fmt >>> (14 - i)) & 1;

    let penalty = 0;
    for (let r = 0; r < size; r += 1) {
      let runLen = 1;
      for (let c = 1; c < size; c += 1) {
        if (m[r][c] === m[r][c - 1]) {
          runLen += 1;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else runLen = 1;
      }
    }
    for (let c = 0; c < size; c += 1) {
      let runLen = 1;
      for (let r = 1; r < size; r += 1) {
        if (m[r][c] === m[r - 1][c]) {
          runLen += 1;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else runLen = 1;
      }
    }
    return { matrix: m, penalty };
  };

  let best = applyMaskAndScore(0);
  for (let id = 1; id < 8; id += 1) {
    const candidate = applyMaskAndScore(id);
    if (candidate.penalty < best.penalty) best = candidate;
  }
  return best.matrix.map((row) => row.map((v) => v === 1));
}

/** Render UTF-8 `text` as a self-contained SVG QR code string. Pure. */
export function renderQrSvg(text, { margin = 4, size = 200 } = {}) {
  const matrix = encodeQrMatrix(text);
  const dim = matrix.length + margin * 2;
  const rects = [];
  for (let r = 0; r < matrix.length; r += 1) {
    for (let c = 0; c < matrix.length; c += 1) {
      if (matrix[r][c]) rects.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><g fill="#111111">${rects.join('')}</g></svg>`;
}
