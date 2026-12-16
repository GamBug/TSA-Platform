// Zero-dependency lazy file-backed MMDB v2 reader and 30-day admin-only geographic login history store (Task H, ADR-015).
// Supports DB-IP Lite (CC BY 4.0) and MaxMind GeoLite2 (.mmdb) files supplied outside Git via DEMO_GEOIP_DB_PATH.
// Never preloads the full database into RAM, never records raw IP addresses, and never geolocates students.
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFile, chmod, mkdir, open, readFile, rename, stat } from 'node:fs/promises';
import { isIP } from 'node:net';
import path from 'node:path';
import { csvCell } from '../exam-traffic.mjs';

export const GEO_RETENTION_DAYS = 30;
export const GEO_RETENTION_MS = GEO_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const GEO_MAX_EXPORT_RANGE_DAYS = 30;
export const GEO_MAX_EXPORT_ROWS = 5_000;
export const GEO_EXPORT_TOKEN_TTL_MS = 5 * 60 * 1000;
export const GEO_ACCURACY_NOTE = 'Approximate IP geolocation (Country + Region or Country-only). VPNs, mobile carriers, and CGNAT may be inaccurate; never use for automated account blocking.';

const METADATA_MARKER = Buffer.from([0xab, 0xcd, 0xef, 0x4d, 0x61, 0x78, 0x4d, 0x69, 0x6e, 0x64, 0x2e, 0x63, 0x6f, 0x6d]);
const DATA_SECTION_SEPARATOR = 16;
const MAX_METADATA_SCAN_BYTES = 128 * 1024;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function cleanText(value, maxLen = 120) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
  return cleaned || null;
}

function stripPortAndBrackets(raw) {
  let clean = String(raw).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(clean);
  if (bracketed) clean = bracketed[1];
  else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(clean)) clean = clean.slice(0, clean.lastIndexOf(':'));
  return clean;
}

function parseIpv4Bytes(addr) {
  const parts = addr.split('.');
  if (parts.length !== 4) return null;
  const out = Buffer.alloc(4);
  for (let i = 0; i < 4; i += 1) {
    const n = Number(parts[i]);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out[i] = n;
  }
  return out;
}

function parseIpv6Bytes(addr) {
  let normalized = addr.toLowerCase();
  const mappedV4 = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(normalized);
  if (mappedV4) {
    const v4 = parseIpv4Bytes(mappedV4[2]);
    if (!v4) return null;
    normalized = `${mappedV4[1]}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (missing < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array(missing).fill('0'), ...tail];
  if (groups.length !== 8) return null;
  const out = Buffer.alloc(16);
  for (let i = 0; i < 8; i += 1) {
    const n = parseInt(groups[i], 16);
    if (!Number.isInteger(n) || n < 0 || n > 0xffff) return null;
    out.writeUInt16BE(n, i * 2);
  }
  return out;
}

/** Classify an IP address as local, private, public (with 4- or 16-byte buffer), or invalid. */
export function classifyIpForGeo(rawIp) {
  if (rawIp === undefined || rawIp === null) return { kind: 'LOCAL' };
  const clean = stripPortAndBrackets(rawIp);
  if (!clean || clean === 'local') return { kind: 'LOCAL' };
  if (clean === 'unknown' || clean === 'masked' || clean.includes('/')) {
    // Handle /64 IPv6 limiter keys from resolveClientIp (e.g. 2001:db8:abcd:12::/64) by extracting the prefix IP.
    if (clean.endsWith('/64') && isIP(clean.slice(0, -3)) === 6) {
      return classifyIpForGeo(clean.slice(0, -3));
    }
    return { kind: 'INVALID' };
  }
  const ver = isIP(clean);
  if (ver === 4) {
    const b = parseIpv4Bytes(clean);
    if (!b) return { kind: 'INVALID' };
    if (b[0] === 127 || b[0] === 0) return { kind: 'LOCAL' };
    if (
      b[0] === 10
      || (b[0] === 172 && b[1] >= 16 && b[1] <= 31)
      || (b[0] === 192 && b[1] === 168)
      || (b[0] === 169 && b[1] === 254)
      || (b[0] === 100 && b[1] >= 64 && b[1] <= 127)
    ) {
      return { kind: 'PRIVATE' };
    }
    return { kind: 'PUBLIC', version: 4, bytes: b };
  }
  if (ver === 6) {
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(clean);
    if (mapped && isIP(mapped[1]) === 4) return classifyIpForGeo(mapped[1]);
    const b = parseIpv6Bytes(clean);
    if (!b) return { kind: 'INVALID' };
    const isAllZeroExceptLast = b.subarray(0, 15).every((v) => v === 0);
    if (isAllZeroExceptLast && (b[15] === 0 || b[15] === 1)) return { kind: 'LOCAL' };
    if ((b[0] & 0xfe) === 0xfc || (b[0] === 0xfe && (b[1] & 0xc0) === 0x80)) return { kind: 'PRIVATE' };
    return { kind: 'PUBLIC', version: 6, bytes: b };
  }
  return { kind: 'INVALID' };
}

/** Decode one MMDB v2 value from `buffer` starting at `offset`, resolving pointers relative to `dataBaseOffset`. */
function decodeMmdbValue(buffer, offset, dataBaseOffset, depth = 0) {
  if (depth > 16 || offset < 0 || offset >= buffer.length) {
    throw new Error('MMDB decode out of bounds');
  }
  const ctrl = buffer[offset];
  let type = ctrl >> 5;
  let cursor = offset + 1;

  if (type === 1) {
    // Pointer
    const sizeBits = (ctrl >> 3) & 0x03;
    const valueBits = ctrl & 0x07;
    let pointer;
    if (sizeBits === 0) {
      pointer = (valueBits << 8) | buffer[cursor];
      cursor += 1;
    } else if (sizeBits === 1) {
      pointer = ((valueBits << 16) | (buffer[cursor] << 8) | buffer[cursor + 1]) + 2048;
      cursor += 2;
    } else if (sizeBits === 2) {
      pointer = ((valueBits << 24) | (buffer[cursor] << 16) | (buffer[cursor + 8 - 7] << 8) | buffer[cursor + 2]) + 526336;
      cursor += 3;
    } else {
      pointer = buffer.readUInt32BE(cursor);
      cursor += 4;
    }
    const target = decodeMmdbValue(buffer, dataBaseOffset + pointer, dataBaseOffset, depth + 1);
    return { value: target.value, nextOffset: cursor };
  }

  if (type === 0) {
    type = buffer[cursor] + 7;
    cursor += 1;
  }

  let size = ctrl & 0x1f;
  if (size === 29) {
    size = 29 + buffer[cursor];
    cursor += 1;
  } else if (size === 30) {
    size = 285 + buffer.readUInt16BE(cursor);
    cursor += 2;
  } else if (size === 31) {
    size = 65821 + ((buffer[cursor] << 16) | (buffer[cursor + 1] << 8) | buffer[cursor + 2]);
    cursor += 3;
  }

  if (type === 2) {
    return { value: buffer.subarray(cursor, cursor + size).toString('utf8'), nextOffset: cursor + size };
  }
  if (type === 3) {
    return { value: buffer.readDoubleBE(cursor), nextOffset: cursor + size };
  }
  if (type === 4) {
    return { value: Buffer.from(buffer.subarray(cursor, cursor + size)), nextOffset: cursor + size };
  }
  if (type === 5 || type === 6 || type === 9 || type === 10) {
    let val = 0n;
    for (let i = 0; i < size; i += 1) val = (val << 8n) | BigInt(buffer[cursor + i]);
    return { value: val <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(val) : val.toString(), nextOffset: cursor + size };
  }
  if (type === 8) {
    const val = size === 0 ? 0 : buffer.readIntBE(cursor, size);
    return { value: val, nextOffset: cursor + size };
  }
  if (type === 7) {
    const obj = {};
    for (let i = 0; i < size; i += 1) {
      const keyRes = decodeMmdbValue(buffer, cursor, dataBaseOffset, depth + 1);
      const valRes = decodeMmdbValue(buffer, keyRes.nextOffset, dataBaseOffset, depth + 1);
      obj[String(keyRes.value)] = valRes.value;
      cursor = valRes.nextOffset;
    }
    return { value: obj, nextOffset: cursor };
  }
  if (type === 11) {
    const arr = [];
    for (let i = 0; i < size; i += 1) {
      const itemRes = decodeMmdbValue(buffer, cursor, dataBaseOffset, depth + 1);
      arr.push(itemRes.value);
      cursor = itemRes.nextOffset;
    }
    return { value: arr, nextOffset: cursor };
  }
  if (type === 14) {
    return { value: size !== 0, nextOffset: cursor };
  }
  if (type === 15) {
    return { value: buffer.readFloatBE(cursor), nextOffset: cursor + size };
  }
  return { value: null, nextOffset: cursor + size };
}

/**
 * Lazy file-backed MMDB v2 reader: opens the file handle on first lookup and reads only
 * individual tree nodes (6-8 bytes) and small data records (<= 4 KiB) via positional `read()`.
 * Never loads the full .mmdb file into RAM.
 */
export function createLazyMmdbReader(filePath) {
  let fh = null;
  let fileSize = 0;
  let meta = null;
  let initPromise = null;
  let unavailableReason = null;

  async function readSlice(position, length) {
    const clampedLen = Math.max(0, Math.min(length, fileSize - position));
    const buf = Buffer.alloc(clampedLen);
    let total = 0;
    while (total < clampedLen) {
      const { bytesRead } = await fh.read(buf, total, clampedLen - total, position + total);
      if (bytesRead === 0) break;
      total += bytesRead;
    }
    return total === clampedLen ? buf : buf.subarray(0, total);
  }

  async function ensureOpen() {
    if (meta) return true;
    if (unavailableReason) return false;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      if (!filePath || typeof filePath !== 'string') {
        unavailableReason = 'NO_DB_PATH';
        return false;
      }
      try {
        const info = await stat(filePath);
        if (!info.isFile() || info.size < METADATA_MARKER.length + 16) {
          unavailableReason = 'INVALID_DB_FILE';
          return false;
        }
        fileSize = info.size;
        fh = await open(filePath, 'r');
        const scanLen = Math.min(fileSize, MAX_METADATA_SCAN_BYTES);
        const tail = await readSlice(fileSize - scanLen, scanLen);
        const markerIndex = tail.lastIndexOf(METADATA_MARKER);
        if (markerIndex < 0) {
          await fh.close().catch(() => {});
          fh = null;
          unavailableReason = 'INVALID_MMDB_MARKER';
          return false;
        }
        const metaStart = markerIndex + METADATA_MARKER.length;
        const decoded = decodeMmdbValue(tail, metaStart, metaStart).value;
        const nodeCount = Number(decoded?.node_count);
        const recordSize = Number(decoded?.record_size);
        const ipVersion = Number(decoded?.ip_version ?? 4);
        if (!Number.isSafeInteger(nodeCount) || nodeCount < 1 || ![24, 28, 32].includes(recordSize)) {
          await fh.close().catch(() => {});
          fh = null;
          unavailableReason = 'INVALID_MMDB_METADATA';
          return false;
        }
        const nodeByteSize = (recordSize * 2) / 8;
        const searchTreeSize = nodeCount * nodeByteSize;
        const dataSectionStart = searchTreeSize + DATA_SECTION_SEPARATOR;
        const databaseType = cleanText(decoded?.database_type, 80) ?? 'MMDB';
        meta = Object.freeze({
          nodeCount,
          recordSize,
          ipVersion,
          nodeByteSize,
          searchTreeSize,
          dataSectionStart,
          databaseType,
          buildEpoch: Number(decoded?.build_epoch ?? 0) || null,
          supportsRegion: /city/i.test(databaseType),
        });
        return true;
      } catch {
        if (fh) { await fh.close().catch(() => {}); fh = null; }
        unavailableReason = 'DB_OPEN_FAILED';
        return false;
      } finally {
        initPromise = null;
      }
    })();
    return initPromise;
  }

  async function readNodeRecord(nodeNumber, bit) {
    const offset = nodeNumber * meta.nodeByteSize;
    const nodeBuf = await readSlice(offset, meta.nodeByteSize);
    if (nodeBuf.length < meta.nodeByteSize) throw new Error('Truncated MMDB tree node');
    if (meta.recordSize === 24) {
      return bit === 0
        ? (nodeBuf[0] << 16) | (nodeBuf[1] << 8) | nodeBuf[2]
        : (nodeBuf[3] << 16) | (nodeBuf[4] << 8) | nodeBuf[5];
    }
    if (meta.recordSize === 28) {
      const middle = nodeBuf[3];
      return bit === 0
        ? ((middle >> 4) << 24) | (nodeBuf[0] << 16) | (nodeBuf[1] << 8) | nodeBuf[2]
        : ((middle & 0x0f) << 24) | (nodeBuf[4] << 16) | (nodeBuf[5] << 8) | nodeBuf[6];
    }
    return bit === 0 ? nodeBuf.readUInt32BE(0) : nodeBuf.readUInt32BE(4);
  }

  async function decodeDataAt(fileOffset) {
    // Bounded lazy read: read a small window around the record; follow pointers via positional reads if outside window.
    const cache = new Map();
    const readWindow = async (pos) => {
      const page = Math.floor(pos / 4096) * 4096;
      if (!cache.has(page)) {
        if (cache.size >= 8) cache.delete(cache.keys().next().value);
        cache.set(page, await readSlice(page, 8192));
      }
      return { page, buf: cache.get(page) };
    };

    const decodeAt = async (pos, depth = 0) => {
      if (depth > 16 || pos < meta.dataSectionStart || pos >= fileSize) {
        throw new Error('MMDB data pointer out of bounds');
      }
      const { page, buf } = await readWindow(pos);
      const rel = pos - page;
      const ctrl = buf[rel];
      let type = ctrl >> 5;
      let cursor = pos + 1;

      if (type === 1) {
        const sizeBits = (ctrl >> 3) & 0x03;
        const valueBits = ctrl & 0x07;
        const extra = await readSlice(cursor, 4);
        let pointer;
        if (sizeBits === 0) {
          pointer = (valueBits << 8) | extra[0];
          cursor += 1;
        } else if (sizeBits === 1) {
          pointer = ((valueBits << 16) | (extra[0] << 8) | extra[1]) + 2048;
          cursor += 2;
        } else if (sizeBits === 2) {
          pointer = ((valueBits << 24) | (extra[0] << 16) | (extra[1] << 8) | extra[2]) + 526336;
          cursor += 3;
        } else {
          pointer = extra.readUInt32BE(0);
          cursor += 4;
        }
        const target = await decodeAt(meta.dataSectionStart + pointer, depth + 1);
        return { value: target.value, nextPos: cursor };
      }

      if (type === 0) {
        const ext = await readSlice(cursor, 1);
        type = ext[0] + 7;
        cursor += 1;
      }

      let size = ctrl & 0x1f;
      if (size === 29) {
        size = 29 + (await readSlice(cursor, 1))[0];
        cursor += 1;
      } else if (size === 30) {
        size = 285 + (await readSlice(cursor, 2)).readUInt16BE(0);
        cursor += 2;
      } else if (size === 31) {
        const b = await readSlice(cursor, 3);
        size = 65821 + ((b[0] << 16) | (b[1] << 8) | b[2]);
        cursor += 3;
      }

      if (type === 2) {
        const strBuf = await readSlice(cursor, size);
        return { value: strBuf.toString('utf8'), nextPos: cursor + size };
      }
      if (type === 7) {
        const obj = {};
        for (let i = 0; i < size; i += 1) {
          const k = await decodeAt(cursor, depth + 1);
          const v = await decodeAt(k.nextPos, depth + 1);
          obj[String(k.value)] = v.value;
          cursor = v.nextPos;
        }
        return { value: obj, nextPos: cursor };
      }
      if (type === 11) {
        const arr = [];
        for (let i = 0; i < size; i += 1) {
          const item = await decodeAt(cursor, depth + 1);
          arr.push(item.value);
          cursor = item.nextPos;
        }
        return { value: arr, nextPos: cursor };
      }
      if (type === 14) return { value: size !== 0, nextPos: cursor };
      if (type === 5 || type === 6 || type === 9 || type === 10) {
        const b = await readSlice(cursor, size);
        let val = 0n;
        for (let i = 0; i < b.length; i += 1) val = (val << 8n) | BigInt(b[i]);
        return { value: val <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(val) : val.toString(), nextPos: cursor + size };
      }
      if (type === 8) {
        const b = await readSlice(cursor, size);
        return { value: size === 0 ? 0 : b.readIntBE(0, size), nextPos: cursor + size };
      }
      if (type === 3) {
        const b = await readSlice(cursor, 8);
        return { value: b.readDoubleBE(0), nextPos: cursor + size };
      }
      if (type === 15) {
        const b = await readSlice(cursor, 4);
        return { value: b.readFloatBE(0), nextPos: cursor + size };
      }
      return { value: null, nextPos: cursor + size };
    };

    return (await decodeAt(fileOffset, 0)).value;
  }

  async function lookupRaw(classified) {
    const ok = await ensureOpen();
    if (!ok || !meta) return { ok: false, reason: unavailableReason ?? 'DB_UNAVAILABLE' };
    let bits;
    if (classified.version === 4) {
      if (meta.ipVersion === 6) {
        // IPv4 lives under ::/96 (96 zero bits) in IPv6 MMDB trees.
        bits = Buffer.alloc(16);
        classified.bytes.copy(bits, 12);
      } else {
        bits = classified.bytes;
      }
    } else {
      if (meta.ipVersion !== 6) return { ok: true, record: null };
      bits = classified.bytes;
    }

    let node = 0;
    const totalBits = bits.length * 8;
    for (let i = 0; i < totalBits; i += 1) {
      if (node >= meta.nodeCount) break;
      const bit = (bits[i >> 3] >> (7 - (i & 7))) & 1;
      node = await readNodeRecord(node, bit);
    }
    if (node === meta.nodeCount) return { ok: true, record: null };
    if (node > meta.nodeCount) {
      const dataOffset = (node - meta.nodeCount) - DATA_SECTION_SEPARATOR + meta.dataSectionStart;
      const record = await decodeDataAt(dataOffset);
      return { ok: true, record };
    }
    return { ok: true, record: null };
  }

  async function status() {
    const ok = await ensureOpen();
    return {
      available: ok && Boolean(meta),
      databaseType: meta?.databaseType ?? null,
      precision: meta ? (meta.supportsRegion ? 'COUNTRY_REGION' : 'COUNTRY_ONLY') : null,
      reason: ok ? null : unavailableReason,
    };
  }

  async function close() {
    if (fh) {
      const handle = fh;
      fh = null;
      await handle.close().catch(() => {});
    }
  }

  return Object.freeze({ lookupRaw, status, close });
}

/**
 * Create the admin-only offline GeoIP lookup service with independent kill-switches.
 * Never makes external network calls; never exposes raw IP addresses.
 */
export function createAdminGeoLookup({
  dbPath = null,
  enabled = Boolean(dbPath),
  exportEnabled = true,
  preferRegion = true,
  reader = null,
} = {}) {
  let enrichmentEnabled = Boolean(enabled);
  let allowExport = Boolean(exportEnabled);
  const mmdb = reader ?? (dbPath ? createLazyMmdbReader(dbPath) : null);

  async function lookup(rawIp) {
    if (!enrichmentEnabled) {
      return {
        geoStatus: 'DISABLED',
        precision: null,
        countryCode: null,
        countryName: null,
        regionName: null,
        regionLabel: null,
      };
    }
    const classified = classifyIpForGeo(rawIp);
    if (classified.kind === 'LOCAL') {
      return {
        geoStatus: 'LOCAL',
        precision: null,
        countryCode: null,
        countryName: null,
        regionName: null,
        regionLabel: 'Local / loopback',
      };
    }
    if (classified.kind === 'PRIVATE') {
      return {
        geoStatus: 'PRIVATE',
        precision: null,
        countryCode: null,
        countryName: null,
        regionName: null,
        regionLabel: 'Private network',
      };
    }
    if (classified.kind !== 'PUBLIC') {
      return {
        geoStatus: 'UNAVAILABLE',
        precision: null,
        countryCode: null,
        countryName: null,
        regionName: null,
        regionLabel: 'Unavailable',
      };
    }
    if (!mmdb) {
      return {
        geoStatus: 'UNAVAILABLE',
        precision: null,
        countryCode: null,
        countryName: null,
        regionName: null,
        regionLabel: 'Database unavailable',
      };
    }
    try {
      const res = await mmdb.lookupRaw(classified);
      if (!res?.ok) {
        return {
          geoStatus: 'UNAVAILABLE',
          precision: null,
          countryCode: null,
          countryName: null,
          regionName: null,
          regionLabel: 'Database unavailable',
        };
      }
      const rec = res.record;
      if (!rec || typeof rec !== 'object') {
        return {
          geoStatus: 'UNRELIABLE',
          precision: null,
          countryCode: null,
          countryName: null,
          regionName: null,
          regionLabel: 'Unknown / unmapped network',
        };
      }
      const countryCode = cleanText(rec.country?.iso_code ?? rec.registered_country?.iso_code, 8);
      const countryName = cleanText(
        rec.country?.names?.en ?? rec.registered_country?.names?.en ?? countryCode,
        80,
      );
      const regionName = preferRegion
        ? cleanText(rec.subdivisions?.[0]?.names?.en ?? rec.subdivisions?.[0]?.iso_code, 80)
        : null;
      if (!countryCode && !countryName) {
        return {
          geoStatus: 'UNRELIABLE',
          precision: null,
          countryCode: null,
          countryName: null,
          regionName: null,
          regionLabel: 'Unknown / unmapped network',
        };
      }
      const precision = regionName ? 'COUNTRY_REGION' : 'COUNTRY_ONLY';
      const countryDisplay = countryName && countryCode && countryName !== countryCode
        ? `${countryName} (${countryCode})`
        : (countryName ?? countryCode);
      const regionLabel = regionName ? `${regionName}, ${countryDisplay}` : countryDisplay;
      return {
        geoStatus: 'RESOLVED',
        precision,
        countryCode,
        countryName,
        regionName,
        regionLabel,
      };
    } catch {
      return {
        geoStatus: 'UNAVAILABLE',
        precision: null,
        countryCode: null,
        countryName: null,
        regionName: null,
        regionLabel: 'Lookup unavailable',
      };
    }
  }

  async function status() {
    const db = mmdb ? await mmdb.status() : { available: false, databaseType: null, precision: null, reason: 'NO_DB_PATH' };
    return {
      enrichmentEnabled,
      exportEnabled: allowExport,
      dbAvailable: db.available,
      dbPrecision: db.precision ? (preferRegion ? db.precision : 'COUNTRY_ONLY') : null,
      retentionDays: GEO_RETENTION_DAYS,
      accuracyNote: GEO_ACCURACY_NOTE,
    };
  }

  return Object.freeze({
    lookup,
    status,
    isEnrichmentEnabled: () => enrichmentEnabled,
    isExportEnabled: () => allowExport,
    setEnrichmentEnabled: (v) => { enrichmentEnabled = Boolean(v); },
    setExportEnabled: (v) => { allowExport = Boolean(v); },
    close: () => (mmdb ? mmdb.close() : Promise.resolve()),
  });
}

function parseVnDateRangeBound(value, isEnd) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = DATE_PATTERN.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const utcMidnight = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
    const check = new Date(utcMidnight);
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
    const startMs = utcMidnight - VN_OFFSET_MS;
    return isEnd ? startMs + DAY_MS - 1 : startMs;
  }
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function formatVnIso(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const vn = new Date(ms + VN_OFFSET_MS);
  return `${vn.toISOString().slice(0, 19).replace('T', ' ')}+07:00`;
}

/**
 * 30-day bounded geographic login store (no raw IPs, no secrets, automatic purge).
 */
export function createAdminGeoStore({
  filePath = null,
  retentionMs = GEO_RETENTION_MS,
  now = () => new Date(),
} = {}) {
  const memory = [];
  let writeQueue = Promise.resolve();
  const exportTokens = new Map(); // token -> { sessionToken, expiresAtMs, query, rows }

  function sanitizeEntry(entry) {
    return {
      at: typeof entry.at === 'string' && Number.isFinite(Date.parse(entry.at)) ? entry.at : now().toISOString(),
      actor: cleanText(entry.actor, 64),
      claimedUsername: cleanText(entry.claimedUsername, 64),
      role: cleanText(entry.role, 32),
      host: cleanText(entry.host, 128),
      source: entry.source === 'live' ? 'live' : 'local',
      outcome: cleanText(entry.outcome, 32) ?? 'UNKNOWN',
      geoStatus: cleanText(entry.geoStatus, 32) ?? 'UNAVAILABLE',
      precision: entry.precision === 'COUNTRY_REGION' || entry.precision === 'COUNTRY_ONLY' ? entry.precision : null,
      countryCode: cleanText(entry.countryCode, 8),
      countryName: cleanText(entry.countryName, 80),
      regionName: cleanText(entry.regionName, 80),
      regionLabel: cleanText(entry.regionLabel, 120),
    };
  }

  async function readAllRaw() {
    if (!filePath) return [...memory];
    const raw = await readFile(filePath, 'utf8').catch((err) => (err?.code === 'ENOENT' ? '' : Promise.reject(err)));
    if (!raw.trim()) return [];
    const items = [];
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) items.push(sanitizeEntry(parsed));
      } catch {}
    }
    return items;
  }

  async function writeAllAtomic(entries) {
    if (!filePath) {
      memory.length = 0;
      memory.push(...entries);
      return;
    }
    await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const tmp = `${filePath}.tmp-${randomUUID()}`;
    const payload = entries.length ? `${entries.map((e) => JSON.stringify(e)).join('\n')}\n` : '';
    await writeFileAtomicHelper(tmp, filePath, payload);
  }

  async function writeFileAtomicHelper(tmp, target, payload) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(tmp, payload, { mode: 0o600, encoding: 'utf8' });
    await chmod(tmp, 0o600).catch(() => {});
    await rename(tmp, target);
    await chmod(target, 0o600).catch(() => {});
  }

  function append(input) {
    const entry = sanitizeEntry(input);
    if (!filePath) {
      memory.push(entry);
      return Promise.resolve(entry);
    }
    const line = `${JSON.stringify(entry)}\n`;
    const next = writeQueue.then(async () => {
      await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
      await appendFile(filePath, line, { mode: 0o600, encoding: 'utf8' });
      await chmod(filePath, 0o600).catch(() => {});
      return entry;
    });
    writeQueue = next.catch(() => {});
    return next;
  }

  // Read, filter and rewrite as one queued step so an append that arrives meanwhile is never overwritten.
  function purgeExpired(nowMs = now().getTime()) {
    const cutoff = nowMs - retentionMs;
    const task = writeQueue.then(async () => {
      const all = await readAllRaw();
      const kept = all.filter((item) => {
        const ms = Date.parse(item.at);
        return Number.isFinite(ms) && ms >= cutoff;
      });
      const purged = all.length - kept.length;
      if (purged > 0) await writeAllAtomic(kept);
      return { purged, remaining: kept.length };
    });
    writeQueue = task.catch(() => {});
    return task;
  }

  async function query({ from = '', to = '', account = '', outcome = '', source = 'all' } = {}) {
    const nowMs = now().getTime();
    await purgeExpired(nowMs);
    const defaultToMs = nowMs;
    const defaultFromMs = nowMs - GEO_RETENTION_MS;
    const fromMs = from ? parseVnDateRangeBound(from, false) : defaultFromMs;
    const toMs = to ? parseVnDateRangeBound(to, true) : defaultToMs;
    if (fromMs === null || toMs === null) {
      throw new TypeError('from and to must be valid YYYY-MM-DD dates or ISO timestamps.');
    }
    if (fromMs > toMs) {
      throw new RangeError('from must not be after to.');
    }
    if ((toMs - fromMs) > GEO_MAX_EXPORT_RANGE_DAYS * DAY_MS + DAY_MS) {
      throw new RangeError(`Geographic export range cannot exceed ${GEO_MAX_EXPORT_RANGE_DAYS} days.`);
    }
    const accountNeedle = typeof account === 'string' ? account.trim().toLowerCase() : '';
    const outcomeUpper = typeof outcome === 'string' ? outcome.trim().toUpperCase() : '';
    const sourceFilter = source === 'local' || source === 'live' ? source : 'all';

    const all = await readAllRaw();
    const matched = all
      .filter((entry) => {
        const ms = Date.parse(entry.at);
        if (!Number.isFinite(ms) || ms < fromMs || ms > toMs) return false;
        if (sourceFilter !== 'all' && entry.source !== sourceFilter) return false;
        if (outcomeUpper && entry.outcome.toUpperCase() !== outcomeUpper) return false;
        if (accountNeedle) {
          const a = entry.actor?.toLowerCase().includes(accountNeedle) ?? false;
          const c = entry.claimedUsername?.toLowerCase().includes(accountNeedle) ?? false;
          if (!a && !c) return false;
        }
        return true;
      })
      .reverse();

    const capped = matched.length > GEO_MAX_EXPORT_ROWS;
    const rows = matched.slice(0, GEO_MAX_EXPORT_ROWS);
    return {
      rows,
      totalMatched: matched.length,
      capped,
      range: {
        from: new Date(fromMs).toISOString(),
        to: new Date(toMs).toISOString(),
      },
    };
  }

  function pruneTokens(nowMs = now().getTime()) {
    for (const [token, data] of exportTokens.entries()) {
      if (data.expiresAtMs <= nowMs) exportTokens.delete(token);
    }
  }

  function issueExportToken({ sessionToken, result, filters }) {
    const nowMs = now().getTime();
    pruneTokens(nowMs);
    const token = randomBytes(24).toString('base64url');
    const expiresAtMs = nowMs + GEO_EXPORT_TOKEN_TTL_MS;
    exportTokens.set(token, { sessionToken, expiresAtMs, result, filters });
    return { exportToken: token, expiresAt: new Date(expiresAtMs).toISOString() };
  }

  function consumeExportToken(token, sessionToken) {
    const nowMs = now().getTime();
    pruneTokens(nowMs);
    if (typeof token !== 'string' || !token) return null;
    const entry = exportTokens.get(token);
    if (!entry || entry.sessionToken !== sessionToken || entry.expiresAtMs <= nowMs) return null;
    exportTokens.delete(token);
    return entry;
  }

  return Object.freeze({
    append,
    purgeExpired,
    query,
    issueExportToken,
    consumeExportToken,
  });
}

/**
 * Serialize geographic login rows to formula-safe UTF-8 CSV (with BOM).
 * Columns contain time zone, actor, outcome, host, source, and approximate country/region ONLY.
 * Zero raw IP addresses, zero credentials, zero tokens, zero student data.
 */
export function buildAdminGeoCsv(rows) {
  const header = [
    'timestamp_vn',
    'timezone',
    'actor_verified',
    'claimed_username',
    'outcome',
    'host',
    'source',
    'geo_status',
    'precision',
    'country_code',
    'country_name',
    'region_name',
  ].map(csvCell).join(',');
  const lines = [header];
  for (const row of rows ?? []) {
    lines.push([
      formatVnIso(row.at),
      'Asia/Ho_Chi_Minh',
      row.actor ?? '',
      row.claimedUsername ?? '',
      row.outcome ?? '',
      row.host ?? '',
      row.source ?? '',
      row.geoStatus ?? '',
      row.precision ?? '',
      row.countryCode ?? '',
      row.countryName ?? '',
      row.regionName ?? '',
    ].map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Minimal MMDB v2 binary builder for disposable unit/integration tests (zero external DB files in Git).
 * Supports IPv4 and IPv6 CIDR entries with arbitrary metadata `database_type` (e.g. DBIP-City-Lite or DBIP-Country-Lite).
 */
export function buildTestMmdbBuffer(entries, { databaseType = 'DBIP-City-Lite', ipVersion = 6 } = {}) {
  const encodeValue = (val) => {
    if (typeof val === 'string') {
      const b = Buffer.from(val, 'utf8');
      return encodeTyped(2, b.length, b);
    }
    if (typeof val === 'number' && Number.isInteger(val) && val >= 0) {
      if (val === 0) return Buffer.from([(6 << 5) | 0]);
      const bytes = [];
      let n = val;
      while (n > 0) { bytes.unshift(n & 0xff); n = Math.floor(n / 256); }
      return encodeTyped(6, bytes.length, Buffer.from(bytes));
    }
    if (Array.isArray(val)) {
      const parts = val.map(encodeValue);
      return Buffer.concat([encodeHeader(11, val.length), ...parts]);
    }
    if (val && typeof val === 'object') {
      const keys = Object.keys(val);
      const parts = [];
      for (const k of keys) {
        parts.push(encodeValue(k), encodeValue(val[k]));
      }
      return Buffer.concat([encodeHeader(7, keys.length), ...parts]);
    }
    return Buffer.from([(14 << 5) | 0]);
  };

  const encodeHeader = (type, size) => {
    const isExt = type >= 7;
    const ctrlType = isExt ? 0 : type;
    const out = [];
    if (size < 29) {
      out.push((ctrlType << 5) | size);
      if (isExt) out.push(type - 7);
    } else if (size < 285) {
      out.push((ctrlType << 5) | 29);
      if (isExt) out.push(type - 7);
      out.push(size - 29);
    } else {
      out.push((ctrlType << 5) | 30);
      if (isExt) out.push(type - 7);
      const s = size - 285;
      out.push((s >> 8) & 0xff, s & 0xff);
    }
    return Buffer.from(out);
  };

  const encodeTyped = (type, size, payload) => Buffer.concat([encodeHeader(type, size), payload]);

  // Build binary trie over 32-bit (IPv4) or 128-bit (IPv6) prefixes.
  const nodes = [{ left: null, right: null }];
  const dataChunks = [];
  let dataCursor = 0;

  for (const entry of entries) {
    const classified = classifyIpForGeo(entry.ip);
    let bits;
    if (ipVersion === 6) {
      bits = Buffer.alloc(16);
      if (classified.version === 4) classified.bytes.copy(bits, 12);
      else classified.bytes.copy(bits, 0);
    } else {
      bits = classified.bytes;
    }
    const prefixLen = entry.prefixLen ?? (ipVersion === 6 ? (classified.version === 4 ? 128 : 128) : 32);
    const effectivePrefix = ipVersion === 6 && classified.version === 4 && entry.prefixLen <= 32
      ? 96 + entry.prefixLen
      : prefixLen;
    const encoded = encodeValue(entry.data);
    const dataOffset = dataCursor;
    dataChunks.push(encoded);
    dataCursor += encoded.length;

    let nodeIdx = 0;
    for (let i = 0; i < effectivePrefix; i += 1) {
      const bit = (bits[i >> 3] >> (7 - (i & 7))) & 1;
      const side = bit === 0 ? 'left' : 'right';
      if (i === effectivePrefix - 1) {
        nodes[nodeIdx][side] = { dataOffset };
      } else {
        if (!nodes[nodeIdx][side] || typeof nodes[nodeIdx][side] !== 'number') {
          const nextIdx = nodes.length;
          nodes.push({ left: null, right: null });
          nodes[nodeIdx][side] = nextIdx;
        }
        nodeIdx = nodes[nodeIdx][side];
      }
    }
  }

  const nodeCount = nodes.length;
  const treeBuf = Buffer.alloc(nodeCount * 8); // 32-bit records (8 bytes per node)
  for (let i = 0; i < nodeCount; i += 1) {
    const encodeRef = (ref) => {
      if (ref === null) return nodeCount;
      if (typeof ref === 'number') return ref;
      return nodeCount + DATA_SECTION_SEPARATOR + ref.dataOffset;
    };
    treeBuf.writeUInt32BE(encodeRef(nodes[i].left), i * 8);
    treeBuf.writeUInt32BE(encodeRef(nodes[i].right), i * 8 + 4);
  }

  const separator = Buffer.alloc(DATA_SECTION_SEPARATOR);
  const dataBuf = Buffer.concat(dataChunks);
  const metaBuf = encodeValue({
    binary_format_major_version: 2,
    binary_format_minor_version: 0,
    build_epoch: Math.floor(Date.now() / 1000),
    database_type: databaseType,
    ip_version: ipVersion,
    languages: ['en'],
    node_count: nodeCount,
    record_size: 32,
  });

  return Buffer.concat([treeBuf, separator, dataBuf, METADATA_MARKER, metaBuf]);
}
