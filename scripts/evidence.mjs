import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { runScenario, scenarios } from '../src/demo.mjs';
import { renderPage } from './replay-page.mjs';

const directory = await mkdtemp(join(tmpdir(), 'vision-evidence-'));
const records = [];
try {
  const expected = await readFile(new URL('../examples/expected.csv', import.meta.url));
  for (const [name, spec] of Object.entries(scenarios)) {
    const { status, code, trace, artifact } = await runScenario(name, directory);
    assert.equal(code, spec.expected, name);
    const record = { name, status, code, trace };
    if (status === 'completed') {
      assert.deepEqual(await readFile(artifact.path), expected);
      record.artifact = { name: artifact.name, sha256: artifact.sha256, bytes: artifact.bytes };
    } else {
      assert.equal(artifact, undefined);
    }
    records.push(record);
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}

function diagram() {
  const shown = ['success', 'claim', 'wrong', 'tamper'];
  const labels = ['Correct delivery', 'Claim only', 'Wrong totals', 'Modified on disk'];
  const rows = shown.map((name, i) => {
    const entry = records.find(row => row.name === name);
    const color = entry.status === 'completed' ? '#70ebc9' : '#ffbf86';
    const x = [294, 430, 565];
    const nodes = ['INPUT_READ', 'FILE_WRITTEN', 'MODEL_STOP'].map((step, j) => {
      const passed = entry.trace.some(event => event.code === step);
      return '<circle cx="' + x[j] + '" cy="0" r="9" fill="' + (passed ? '#70ebc9' : '#14222f') +
        '" stroke="' + (passed ? '#70ebc9' : '#5a6d7f') + '" stroke-width="2"/>';
    }).join('');
    return '<g transform="translate(0 ' + (146 + 51 * i) + ')">' +
      '<text x="36" y="6" font-size="18">' + labels[i] + '</text>' +
      '<path d="M294 0H565" stroke="#385062" stroke-width="2"/>' + nodes +
      '<text x="663" y="6" font-family="monospace" font-size="18" fill="' + color + '">' +
      entry.code + '</text></g>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 992 345" role="img" aria-label="Observed tool receipts and final decisions">\n' +
    '<rect width="992" height="345" rx="18" fill="#0e1822"/>' +
    '<g font-family="Arial,sans-serif" fill="#eff6ff">' +
    '<text x="36" y="48" font-weight="700" font-size="25">VISION <tspan fill="#70ebc9">/</tspan> Agent Lab</text>' +
    '<text x="955" y="46" text-anchor="end" font-family="monospace" font-size="14" fill="#a7bdd3">RECORDED RUNS    ·    v0.1.0</text>' +
    '<path stroke="#263b4e" d="M36 72H954 M36 116H954"/>' +
    '<g font-size="14" fill="#a7bdd3" letter-spacing="1.6"><text x="36" y="100">SCENARIO</text>' +
    '<g text-anchor="middle"><text x="294" y="100">READ</text><text x="430" y="100">WRITE</text>' +
    '<text x="565" y="100">MODEL STOP</text></g><text x="663" y="100">HOST VERDICT</text></g>\n' +
    rows.join('\n') + '\n</g></svg>\n';
}

const files = {
  'traces.json': JSON.stringify(records, null, 2) + '\n',
  'receipts.svg': diagram(),
  'replay.html': renderPage(records).trimEnd() + '\n',
};
for (const [name, body] of Object.entries(files)) {
  const path = new URL('../docs/' + name, import.meta.url);
  if (process.argv.includes('--check')) assert.equal(await readFile(path, 'utf8'), body, name);
  else await writeFile(path, body);
}
console.log('Replayed ' + records.length + ' scenarios and checked the accepted files.');
