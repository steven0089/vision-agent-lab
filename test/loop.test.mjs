import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { replay, runScenario, sample } from '../src/demo.mjs';
import { runAgent } from '../src/loop.mjs';
import { createReportStore } from '../src/report.mjs';
import { inventoryTask } from '../src/task.mjs';
import { chatModel } from '../src/chat.mjs';

async function temp(t) {
  const root = await mkdtemp(join(tmpdir(), 'vision-lab-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

const cases = {
  success: 'VERIFIED',
  claim: 'MISSING_RECEIPT',
  wrong: 'TOTALS_MISMATCH',
  retry: 'VERIFIED',
  unrelated: 'INPUT_REQUIRED',
  denied: 'READ_DENIED',
  optional: 'VERIFIED',
  tamper: 'VERIFICATION_FAILED',
};

for (const [name, expected] of Object.entries(cases)) {
  test('scenario ' + name + ' ends with ' + expected, async t => {
    const root = await temp(t);
    const result = await runScenario(name, root);
    assert.equal(result.code, expected);
    if (expected === 'VERIFIED') {
      assert.equal(result.status, 'completed');
      const csv = await readFile(new URL('../examples/expected.csv', import.meta.url));
      assert.deepEqual(await readFile(result.artifact.path), csv);
    } else {
      assert.equal(result.status, 'blocked');
      assert.equal(result.artifact, undefined);
      const files = await readdir(join(root, (await readdir(root))[0]));
      assert.deepEqual(files, name === 'tamper' ? ['report.csv'] : []);
    }
    if (name === 'denied') assert.equal(result.trace.length, 1);
    if (name === 'retry') assert.deepEqual(result.trace.map(s => s.code),
      ['INPUT_BUSY', 'INPUT_READ', 'FILE_WRITTEN', 'MODEL_STOP']);
  });
}

test('cancellation takes precedence over a simultaneous verification failure', async () => {
  const controller = new AbortController();
  const task = { verify: async () => { controller.abort(); throw new Error('Interrupted'); } };
  const result = await runAgent({ task, model: replay(['Done']), signal: controller.signal });
  assert.equal(result.status, 'cancelled');
});

test('only a verified artifact can result in completion', async () => {
  const task = { verify: () => ({ code: 'VERIFIED' }) };
  const missing = await runAgent({ task, model: replay(['Done']) });
  assert.equal(missing.status, 'blocked');
  const badTool = {
    tools: [{ function: { name: 'bad' } }],
    execute: () => ({ code: 'VERIFIED', stop: true }),
  };
  const unexpected = await runAgent({ task: badTool, model: replay([['bad']]) });
  assert.equal(unexpected.status, 'blocked');
});

test('the last turn is reserved for the final answer, with no further tool call', async () => {
  let reads = 0;
  const task = inventoryTask({ read: () => { reads++; } });
  const result = await runAgent({ task, model: replay([['read_inventory']]), maxTurns: 1 });
  assert.equal(result.code, 'TURN_LIMIT');
  assert.equal(reads, 0);
});

test('malformed, repeated and batched model calls do not execute', async () => {
  const call = { name: 'read_inventory', id: 'one', args: {} };
  for (const [calls, code] of [
    [[call, call], 'BATCH_REJECTED'],
    [[{ ...call, id: '' }], 'INVALID_CALL'],
    [[{ ...call, args: { path: 'other' } }], 'INVALID_ARGUMENTS'],
    [[{ ...call, name: 'other' }], 'UNKNOWN_TOOL'],
    [[call], 'DUPLICATE_CALL'],
  ]) {
    let reads = 0;
    const task = inventoryTask({ read: () => { reads++; return sample(); } });
    const result = await runAgent({ task, model: () => ({ text: '', calls }) });
    assert.equal(result.code, code);
    assert.equal(reads, code === 'DUPLICATE_CALL' ? 1 : 0);
  }
});

test('an uncertain write is never replayed', async () => {
  let writes = 0;
  const task = inventoryTask({
    read: () => 'sku,qty\nNEW,9\n',
    store: { write: () => { writes++; throw new Error('lost receipt'); } },
  });
  const write = ['write_report', { rows: [{ sku: 'NEW', qty: 9 }] }];
  const result = await runAgent({ task, model: replay([['read_inventory'], write, write]) });
  assert.equal(writes, 1);
  assert.equal(result.code, 'WRITE_UNCONFIRMED');
});

test('a second busy read is terminal', async () => {
  const task = inventoryTask({
    read: () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); },
  });
  const model = replay(Array(3).fill(['read_inventory']));
  const result = await runAgent({ model, task });
  assert.equal(result.code, 'READ_FAILED');
  assert.equal(result.trace.length, 2);
});

test('end to end with Chat wire format and different data, no network', async t => {
  const store = await createReportStore(await temp(t));
  const input = 'sku,qty\nKIT,4\nB,0\nKIT,12\n';
  const task = inventoryTask({ read: () => input, store });
  const requests = [];
  const fetchImpl = async (_, init) => {
    const { messages } = JSON.parse(init.body);
    requests.push(messages);
    const [name, args] = requests.length === 1 ? ['read_inventory', {}] :
      ['write_report', { rows: [{ sku: 'B', qty: 0 }, { sku: 'KIT', qty: 16 }] }];
    const message = { role: 'assistant', content: 'Finished' };
    if (requests.length < 3) {
      message.tool_calls = [{ type: 'function', id: 'r' + requests.length,
        function: { name, arguments: JSON.stringify(args) } }];
    }
    return Response.json({ choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }] });
  };
  const model = chatModel({ baseURL: 'https://example.invalid/v1', model: 'fixture', apiKey: 'fake', fetchImpl });
  const result = await runAgent({ model, task });
  assert.equal(result.code, 'VERIFIED');
  assert.equal(requests.length, 3);
  assert.equal(requests[1].at(-1).tool_call_id, 'r1');
  assert.equal(JSON.parse(requests[1].at(-1).content).csv, input);
  assert.equal(requests[2].at(-1).tool_call_id, 'r2');
  assert.equal(JSON.parse(requests[2].at(-1).content).receipt.sha256, result.artifact.sha256);
  assert.deepEqual(await readFile(result.artifact.path, 'utf8'), 'sku,qty\nB,0\nKIT,16\n');
  assert(!JSON.stringify(requests).includes('task-'));
});
