import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

async function run(t, args, env) {
  const cwd = await mkdtemp(join(tmpdir(), 'cli-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const child = spawn(process.execPath, [file, ...args], {
    cwd, env: { ...process.env, ...env }, windowsHide: true,
  });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log += data; });
  const [code] = await once(child, 'close');
  assert(!log.includes(cwd));
  return { code, log };
}

test('the offline suite does not require credentials or advertise a rejected path', async t => {
  const env = { LAB_BASE_URL: '', LAB_API_KEY: '', LAB_MODEL: '' };
  const result = await run(t, ['all'], env);
  assert.equal(result.code, 0);
  assert.match(result.log, /8\/8 scenarios/);
  const denied = await run(t, ['tamper'], env);
  assert.equal(denied.code, 1);
  assert.match(denied.log, /VERIFICATION_FAILED/);
  assert.doesNotMatch(denied.log, /report\.csv/);
});

test('only an explicit live command sends the fixed synthetic sample to a local endpoint', async t => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const data of req) body += data;
    requests.push(JSON.parse(body).messages);
    const index = requests.length;
    const message = { role: 'assistant', content: 'done' };
    if (index < 3) {
      const rows = [{ sku: 'DEMO-A', qty: 12 }, { sku: 'DEMO-B', qty: 4 }, { sku: 'DEMO-C', qty: 0 }];
      message.tool_calls = [{ type: 'function', id: 'c' + index, function: {
        name: index === 1 ? 'read_inventory' : 'write_report',
        arguments: JSON.stringify(index === 1 ? {} : { rows }),
      } }];
    }
    res.end(JSON.stringify({ choices: [{ message, finish_reason: index < 3 ? 'tool_calls' : 'stop' }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const env = {
    LAB_BASE_URL: 'http://127.0.0.1:' + server.address().port + '/v1',
    LAB_API_KEY: 'fixture-only', LAB_MODEL: 'fixture',
  };
  assert.equal((await run(t, ['live'], env)).code, 2);
  assert.equal(requests.length, 0);
  const result = await run(t, ['live', '--send-sample'], env);
  assert.equal(result.code, 0);
  assert.match(result.log, /VERIFIED/);
  assert.doesNotMatch(result.log, /fixture-only/);
  assert.equal(requests.length, 3);
  const csv = JSON.parse(requests[1].at(-1).content).csv;
  assert.equal(csv, 'sku,qty\nDEMO-B,4\nDEMO-A,8\nDEMO-C,0\nDEMO-A,4\n');
});
