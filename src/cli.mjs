import { relative, resolve } from 'node:path';
import { chatModel } from './chat.mjs';
import { runScenario, scenarios } from './demo.mjs';
import { runAgent } from './loop.mjs';
import { createReportStore } from './report.mjs';
import { inventoryTask } from './task.mjs';

const out = resolve('.runs');
const [command = 'success', ...rest] = process.argv.slice(2);
function print(name, result) {
  console.log(name.padEnd(10) + '  ' + result.status.padEnd(10) + '  ' + result.code);
  for (const step of result.trace) {
    console.log('  ' + step.turn + '  ' + step.action.padEnd(16) + step.code);
  }
  if (result.artifact) {
    console.log('  ' + relative(process.cwd(), result.artifact.path));
    console.log('  SHA-256 ' + result.artifact.sha256);
  }
}

async function main() {
  if (command === 'live' && rest.length === 1 && rest[0] === '--send-sample') {
    const model = chatModel({
      baseURL: process.env.LAB_BASE_URL, apiKey: process.env.LAB_API_KEY, model: process.env.LAB_MODEL,
    });
    // Never transmit a user's edits to examples/inventory.csv.
    const read = () => 'sku,qty\nDEMO-B,4\nDEMO-A,8\nDEMO-C,0\nDEMO-A,4\n';
    const task = inventoryTask({ read, store: await createReportStore(out) });
    const result = await runAgent({ model, task });
    print('live', result);
    return result.status === 'completed' ? 0 : 1;
  }
  if (rest.length || !(command === 'all' || Object.hasOwn(scenarios, command))) {
    console.error('Usage: node src/cli.mjs [all|' + Object.keys(scenarios).join('|') + '|live --send-sample]');
    return 2;
  }
  if (command !== 'all') {
    const result = await runScenario(command, out);
    print(command, result);
    return result.status === 'completed' ? 0 : 1;
  }

  let passed = 0;
  for (const [name, { expected }] of Object.entries(scenarios)) {
    const result = await runScenario(name, out);
    print(name, result);
    if (result.code === expected) passed++;
  }
  const total = Object.keys(scenarios).length;
  console.log(passed + '/' + total + ' scenarios matched expectations (scripted model, real files).');
  return passed === total ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch {
  console.error('Could not start the lab. Check the output directory and live configuration, if used.');
  process.exitCode = 2;
}
