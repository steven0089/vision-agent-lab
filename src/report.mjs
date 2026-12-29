import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, mkdtemp, open } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const HEADER = 'sku,qty';
const NAME = 'report.csv';
const SKU = /^[A-Z][A-Z0-9_-]{0,31}$/;
const MAX_BYTES = 1024 * 1024;
const MAX_ROWS = 10_000;

export function parseInventory(text) {
  if (typeof text !== 'string' || text.length > MAX_BYTES || Buffer.byteLength(text) > MAX_BYTES) {
    throw new Error('Inventory must be a UTF-8 string of at most 1 MiB');
  }
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/, MAX_ROWS + 3);
  if (lines.at(-1) === '') lines.pop();
  if (lines[0] !== HEADER) throw new Error('Expected the header sku,qty');
  if (lines.length < 2 || lines.length > MAX_ROWS + 1) {
    throw new Error('Expected 1 to 10000 inventory rows');
  }

  const totals = new Map();
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const comma = line.indexOf(',');
    const sku = line.slice(0, comma);
    const digits = line.slice(comma + 1);
    if (comma < 1 || !SKU.test(sku) || !/^[0-9]+$/.test(digits)) {
      throw new Error(`Invalid inventory row at line ${i + 1}`);
    }
    const qty = (totals.get(sku) ?? 0) + Number(digits);
    if (!Number.isSafeInteger(qty)) throw new Error(`Quantity overflow at line ${i + 1}`);
    totals.set(sku, qty);
  }
  return [...totals.keys()].sort().map(sku => ({ sku, qty: totals.get(sku) }));
}

function requireFields(value, fields) {
  if (value === null || typeof value !== 'object' ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).length !== fields.length ||
      !fields.every(key => {
        const field = Object.getOwnPropertyDescriptor(value, key);
        return field?.enumerable && Object.hasOwn(field, 'value');
      })) {
    throw new Error(`Expected a plain object with exactly ${fields.join(', ')}`);
  }
}

function encodeRows(rows) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_ROWS) {
    throw new Error('Expected 1 to 10000 report rows');
  }
  const lines = [HEADER];
  let previous = '';
  for (const row of rows) {
    requireFields(row, ['sku', 'qty']);
    const { sku, qty } = row;
    if (typeof sku !== 'string' || !SKU.test(sku) || sku <= previous) {
      throw new Error('Expected valid, unique SKUs in ascending order');
    }
    if (!Number.isSafeInteger(qty) || qty < 0) {
      throw new Error('Expected a non-negative safe integer quantity');
    }
    lines.push(`${sku},${qty}`);
    previous = sku;
  }
  return Buffer.from(lines.join('\n') + '\n');
}

function sameEntry(a, b) {
  return a.dev === b.dev && a.ino === b.ino;
}

function checkFile(info, original, size) {
  if (!info.isFile() || info.nlink !== 1n || !sameEntry(info, original) || info.size !== BigInt(size)) {
    throw new Error('Report must be the original regular file with one link and the expected size');
  }
}

// The host controls the root and process. This limits the tool's file operations,
// but cannot isolate the process from other programs with filesystem access.
export async function createReportStore(outputRoot) {
  const root = resolve(outputRoot);
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, 'task-'));
  const dirInfo = await lstat(directory, { bigint: true });
  const path = join(directory, NAME);
  let written;

  async function checkDirectory() {
    const current = await lstat(directory, { bigint: true });
    if (!current.isDirectory() || !sameEntry(current, dirInfo)) {
      throw new Error('Report directory was replaced');
    }
  }

  async function readBack(original, expected) {
    await checkDirectory();
    checkFile(await lstat(path, { bigint: true }), original, expected.length);
    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
    const file = await open(path, flags);
    try {
      checkFile(await file.stat({ bigint: true }), original, expected.length);
      const actual = Buffer.alloc(expected.length);
      let offset = 0;
      while (offset < actual.length) {
        const { bytesRead } = await file.read(actual, offset, actual.length - offset, offset);
        if (!bytesRead) throw new Error('Report was truncated');
        offset += bytesRead;
      }
      if (!actual.equals(expected)) throw new Error('Report contents do not match expected rows');
      await checkDirectory();
      checkFile(await lstat(path, { bigint: true }), original, expected.length);
      return {
        name: NAME,
        bytes: actual.length,
        sha256: createHash('sha256').update(actual).digest('hex'),
      };
    } finally {
      await file.close();
    }
  }

  async function write(rows) {
    const expected = encodeRows(rows);
    if (written) throw new Error('Report already written');
    await checkDirectory();
    const file = await open(path, 'wx', 0o600);
    let original;
    try {
      await file.writeFile(expected);
      original = await file.stat({ bigint: true });
    } finally {
      await file.close();
    }
    const receipt = await readBack(original, expected);
    written = { original, sha256: receipt.sha256 };
    return receipt;
  }

  async function verify(receipt, expectedRows) {
    if (!written) throw new Error('No report was written by this store');
    requireFields(receipt, ['name', 'bytes', 'sha256']);
    const { name, bytes, sha256 } = receipt;
    const actual = await readBack(written.original, encodeRows(expectedRows));
    if (name !== NAME || bytes !== actual.bytes || sha256 !== actual.sha256 ||
        actual.sha256 !== written.sha256) {
      throw new Error('Invalid report receipt');
    }
    return true;
  }

  return { directory, write, verify };
}
