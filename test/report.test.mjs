import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  link, lstat, mkdtemp, readFile, readdir, rename, rm, symlink, unlink, writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { createReportStore, parseInventory } from '../src/report.mjs';

const rows = [{ sku: 'A', qty: 3 }, { sku: 'B', qty: 0 }];
const csv = 'sku,qty\nA,3\nB,0\n';

function receiptFor(content) {
  return {
    name: 'report.csv',
    bytes: Buffer.byteLength(content),
    sha256: createHash('sha256').update(content).digest('hex'),
  };
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'report-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const output = join(root, 'reports');
  const store = await createReportStore(output);
  return { ...store, output, path: join(store.directory, 'report.csv') };
}

test('inventory accepts a BOM, CRLF, optional final newline and repeated SKUs', () => {
  assert.deepEqual(parseInventory('\uFEFFsku,qty\r\nB,0\r\nA,01\r\nA,2\r\n'), rows);
  assert.deepEqual(parseInventory(csv.trimEnd()), rows);
  const skus = ['A', 'A-9', 'A0', 'AZ', 'A_', 'Z'.repeat(32)];
  const text = skus.toReversed().map(sku => `${sku},1`).join('\n');
  assert.deepEqual(parseInventory('sku,qty\n' + text), skus.map(sku => ({ sku, qty: 1 })));
});

test('inventory rejects malformed headers, blank lines, extra fields and non-decimal values', () => {
  for (const value of [
    null, Buffer.from(csv), '', 'sku,qty', 'sku,qty\n', 'SKU,qty\nA,1',
    'sku,qty,price\nA,1,2', 'sku,qty\rA,1', '\uFEFF\uFEFF' + csv,
    csv + '\n', csv + '\nC,1', csv + 'C,1\r', csv + '\uFEFFC,1',
  ]) {
    assert.throws(() => parseInventory(value), Error);
  }
  for (const line of [
    'A', 'A,', ',1', ' A,1', 'A ,1', 'a,1', '0A,1', 'A.B,1', 'A,1,', 'A,1,2',
    'A'.repeat(33) + ',1', '"A",1', 'A,"1"', 'A, 1', 'A,1 ', 'A,-1', 'A,+1',
    'A,1.0', 'A,1e3', 'A,0x10', 'A,NaN', 'A,Infinity', 'A,1\0',
  ]) {
    assert.throws(() => parseInventory('sku,qty\n' + line), Error, line);
  }
});

test('inventory checks safe integers both before and after aggregation', () => {
  const limit = Number.MAX_SAFE_INTEGER;
  const largest = `sku,qty\nA,${limit}`;
  assert.deepEqual(parseInventory(largest + '\nA,0'), [{ sku: 'A', qty: limit }]);
  assert.throws(() => parseInventory(largest + '\nA,1'), /overflow/);
  assert.throws(() => parseInventory(`sku,qty\nA,${limit + 1}`), /overflow/);
});

test('inventory caps raw rows before aggregation and counts bytes including the BOM', () => {
  const repeated = 'sku,qty\n' + 'A,1\n'.repeat(10_000);
  assert.deepEqual(parseInventory(repeated), [{ sku: 'A', qty: 10_000 }]);
  assert.throws(() => parseInventory(repeated + 'A,1\n'), /10000/);
  const prefix = '\uFEFFsku,qty\nA,';
  const full = prefix + '0'.repeat(1024 * 1024 - Buffer.byteLength(prefix));
  assert.deepEqual(parseInventory(full), [{ sku: 'A', qty: 0 }]);
  assert.throws(() => parseInventory(full + '0'), /1 MiB/);
});

test('tasks get distinct directories and write canonical CSV with a portable receipt', async t => {
  const first = await fixture(t);
  const second = await createReportStore(first.output);
  assert.equal(dirname(first.directory), first.output);
  assert.equal(dirname(second.directory), first.output);
  assert.notEqual(first.directory, second.directory);
  const input = structuredClone(rows);
  const pending = first.write(input);
  input[0].qty = 100;
  const receipt = await pending;
  assert.deepEqual(receipt, receiptFor(csv));
  assert.deepEqual(await readdir(first.directory), ['report.csv']);
  assert.equal(await readFile(first.path, 'utf8'), csv);
  assert.equal(await first.verify(JSON.parse(JSON.stringify(receipt)), rows), true);
  assert.deepEqual(await readdir(second.directory), []);
  await assert.rejects(second.verify(receipt, rows), Error);
});

test('write rejects invalid model rows before creating a file', async t => {
  const { write, directory } = await fixture(t);
  const inherited = Object.create(rows[0]);
  const invalid = [
    null, {}, [], [null], [inherited], [{ sku: 'A' }], [{ sku: 42, qty: 1 }],
    [{ ...rows[0], path: '../outside.csv' }], [{ ...rows[0], [Symbol()]: 1 }],
    [{ get sku() { return 'A'; }, qty: 3 }], [rows[0], rows[0]], rows.toReversed(),
    Array(10_001).fill(rows[0]),
    ...['', '../A', 'A\nB', 'A,B', 'a', '1', 'X'.repeat(33)].map(sku => [{ sku, qty: 1 }]),
    ...['3', null, false, -1, 1.5, NaN, Infinity, 2 ** 53].map(qty => [{ sku: 'A', qty }]),
  ];
  for (const candidate of invalid) await assert.rejects(write(candidate), Error);
  assert.deepEqual(await readdir(directory), []);
  assert.deepEqual(await write(rows), receiptFor(csv));
});

test('exclusive creation preserves a pre-existing file and rejects an unissued receipt', async t => {
  const { path, write, verify } = await fixture(t);
  await writeFile(path, csv);
  await assert.rejects(write([{ sku: 'Z', qty: 1 }]), { code: 'EEXIST' });
  assert.equal(await readFile(path, 'utf8'), csv);
  await assert.rejects(verify(receiptFor(csv), rows), Error);
});

test('concurrent writes allow a single winner and never overwrite it', async t => {
  const { write, verify, path } = await fixture(t);
  const results = await Promise.allSettled([write(rows), write(rows)]);
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  await assert.rejects(write([{ sku: 'A', qty: 9 }]), Error);
  assert.equal(await readFile(path, 'utf8'), csv);
  assert.equal(await verify(receiptFor(csv), rows), true);
});

test('verify rejects false receipts, incorrect totals, missing SKUs and reordered rows', async t => {
  const { write, verify } = await fixture(t);
  const receipt = await write(rows);
  for (const fake of [
    null, {}, { ...receipt, path: 'other.csv' }, { ...receipt, name: '../report.csv' },
    { ...receipt, bytes: String(receipt.bytes) }, { ...receipt, bytes: receipt.bytes + 1 },
    { ...receipt, sha256: '0'.repeat(64) },
  ]) {
    await assert.rejects(verify(fake, rows), Error);
  }
  for (const expected of [
    [{ sku: 'A', qty: 4 }, rows[1]], [rows[0]], rows.toReversed(), [rows[0], rows[0]],
  ]) {
    await assert.rejects(verify(receipt, expected), Error);
  }
  receipt.sha256 = '0'.repeat(64);
  assert.equal(await verify(receiptFor(csv), rows), true);
});

test('verify rejects changed bytes even if the caller forges matching rows and a digest', async t => {
  const { write, verify, path } = await fixture(t);
  const receipt = await write(rows);
  const changed = csv.replace('A,3', 'A,4');
  await writeFile(path, changed);
  await assert.rejects(verify(receipt, rows), Error);
  await assert.rejects(verify(receiptFor(changed), parseInventory(changed)), Error);
  await writeFile(path, csv + '\n');
  await assert.rejects(verify(receipt, rows), Error);
  await unlink(path);
  await assert.rejects(verify(receipt, rows), Error);
  await assert.rejects(write(rows), Error);
});

test('verify rejects a hard link or a replacement with identical bytes', async t => {
  const { write, verify, path } = await fixture(t);
  const receipt = await write(rows);
  await link(path, path + '.alias');
  await assert.rejects(verify(receipt, rows), Error);
  await unlink(path);
  await writeFile(path, csv);
  await assert.rejects(verify(receipt, rows), Error);
});

test('verify rejects a symbolic link or junction at the report path', async t => {
  const { directory, write, verify, path } = await fixture(t);
  const receipt = await write(rows);
  await rename(path, path + '.saved');
  try {
    await symlink(path + '.saved', path, 'file');
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    t.diagnostic('File symlink privilege unavailable. Exercising a Windows junction instead.');
    const target = await mkdtemp(join(dirname(directory), 'target-'));
    await symlink(target, path, 'junction');
  }
  assert.equal((await lstat(path)).isSymbolicLink(), true);
  await assert.rejects(verify(receipt, rows), /regular file/);
});

test('verify rejects a redirected task directory even when it points at the original', async t => {
  const { directory, write, verify } = await fixture(t);
  const receipt = await write(rows);
  await rename(directory, directory + '.saved');
  await symlink(directory + '.saved', directory, 'junction');
  await assert.rejects(verify(receipt, rows), Error);
});
