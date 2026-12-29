import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runAgent } from './loop.mjs';
import { inventoryTask } from './task.mjs';
import { createReportStore } from './report.mjs';

const rows = [{ sku: 'DEMO-A', qty: 12 }, { sku: 'DEMO-B', qty: 4 }, { sku: 'DEMO-C', qty: 0 }];
const read = ['read_inventory'];
const recall = ['recall'];
const write = ['write_report', { rows }];
const finish = 'I saved report.csv.';

export const scenarios = {
  success: { script: [read, write, finish], expected: 'VERIFIED' },
  claim: { script: [finish], expected: 'MISSING_RECEIPT' },
  wrong: {
    script: [read, ['write_report', { rows: [{ sku: 'DEMO-A', qty: 16 }] }]],
    expected: 'TOTALS_MISMATCH',
  },
  retry: { script: [read, read, write, finish], fault: 'EBUSY', expected: 'VERIFIED' },
  unrelated: { script: [read, recall, write], fault: 'EBUSY', expected: 'INPUT_REQUIRED' },
  denied: { script: [read, read], fault: 'EACCES', expected: 'READ_DENIED' },
  optional: { script: [recall, read, write, finish], expected: 'VERIFIED' },
  tamper: { script: [read, write, finish], tamper: true, expected: 'VERIFICATION_FAILED' },
};

export function replay(script) {
  let index = 0;
  return async () => {
    const item = script[index++];
    if (!item) throw new Error('Replay exhausted');
    if (typeof item === 'string') return { text: item, calls: [] };
    const [name, args = {}] = item;
    return { text: '', calls: [{ id: 'step-' + index, name, args: structuredClone(args) }] };
  };
}

export const sample = () => readFile(new URL('../examples/inventory.csv', import.meta.url), 'utf8');

export async function runScenario(name, outputRoot) {
  if (!Object.hasOwn(scenarios, name)) throw new Error('Unknown scenario');
  const { script, fault, tamper } = scenarios[name];
  const store = await createReportStore(outputRoot);
  let first = true;
  const read = async () => {
    if (first && fault) {
      first = false;
      throw Object.assign(new Error('Injected read failure'), { code: fault });
    }
    return sample();
  };
  const next = replay(script);
  const model = async () => {
    const reply = await next();
    if (tamper && !reply.calls.length) {
      // Change a digit without changing file length, after the write receipt.
      const file = join(store.directory, 'report.csv');
      const original = await readFile(file, 'utf8');
      await writeFile(file, original.replace('DEMO-A,12', 'DEMO-A,13'), { flag: 'r+' });
    }
    return reply;
  };
  return runAgent({ model, task: inventoryTask({ read, store }) });
}
