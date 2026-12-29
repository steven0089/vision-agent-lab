<p align="center">
  <a href="https://steven0089.github.io/vision-agent-lab/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="../.github/assets/vision-dark.svg">
      <img src="../.github/assets/vision.svg" width="360" alt="VISION Agent Lab">
    </picture>
  </a>
</p>

<p align="center">An open-source toolkit for replaying AI agent tool calls and verifying the files they produce.</p>

<p align="center">
  <a href="https://github.com/steven0089/vision-agent-lab/actions/workflows/test.yml"><img src="https://github.com/steven0089/vision-agent-lab/actions/workflows/test.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/steven0089/vision-agent-lab/releases/latest"><img src="https://img.shields.io/github/v/release/steven0089/vision-agent-lab" alt="Latest release"></a>
  <a href="../package.json"><img src="https://img.shields.io/badge/Node.js-22%2B-2A7757" alt="Node.js 22+"></a>
  <a href="../LICENSE"><img src="https://img.shields.io/github/license/steven0089/vision-agent-lab" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://steven0089.github.io/vision-agent-lab/"><strong>Interactive demo</strong></a> &nbsp;·&nbsp;
  <a href="https://github.com/steven0089/vision-agent-lab/releases/latest">Download</a> &nbsp;·&nbsp;
  <a href="live.md">Connect a model</a> &nbsp;·&nbsp;
  <a href="architecture.md">Architecture</a> &nbsp;·&nbsp;
  <a href="../README.md">简体中文</a>
</p>

[![Interactive replay showing a report edited between write and handoff](../.github/assets/replay.png)](https://steven0089.github.io/vision-agent-lab/)

## Quickstart

[Open the interactive replay](https://steven0089.github.io/vision-agent-lab/) to inspect each tool call, its result and the final verdict. The viewer is in Chinese.

To run the suite locally, use Node.js 22 or later. The default demo needs no dependencies or API key.

```bash
git clone https://github.com/steven0089/vision-agent-lab.git
cd vision-agent-lab
npm run demo
```

Expect `8/8 scenarios matched expectations`. Three runs deliver verified files. Five correctly block delivery. The default demo uses scripted model decisions and real file operations. These results describe the host's behavior under controlled conditions.

## What the lab tests

VISION Agent Lab isolates a file delivery problem encountered while developing the VISION desktop app. Its model adapter, task rules and file checks are separate, so you can change the model and keep the same acceptance criteria.

- **Dependencies.** An optional note can be absent. A report still requires a successful read of its source data.
- **Recovery.** The model can retry a busy read once. Denied reads stop the task. An uncertain write is never replayed automatically.
- **Data quality.** The host independently aggregates the input and checks each row. A correct grand total can hide missing groups.
- **File integrity.** The host reads the file after writing and again at handoff. It checks identity, contents and SHA-256 before releasing a path.

## Reproduce a failed handoff

```bash
node src/cli.mjs success
node src/cli.mjs tamper
```

Both runs read the input, write a report and receive a final model response. In the second run, the script changes `12` to `13` after the initial readback. The file still has 36 bytes. The final check returns `VERIFICATION_FAILED` and exit code `1`.

[![Observed tool events and host verdicts](receipts.svg)](traces.json)

Each run has its own directory under `.runs/`. A rejected run may leave files on disk. Accept only the artifact returned by a completed run.

## Connect a model

Set `LAB_BASE_URL`, `LAB_API_KEY` and `LAB_MODEL` in the process environment. Choose a trusted Chat Completions provider that supports function calling. The live command sends a fixed synthetic sample, messages, tool definitions and results to that provider. Charges may apply.

```bash
node src/cli.mjs live --send-sample
```

## Tests and source

```bash
node --test
node scripts/evidence.mjs --check
```

The second command reruns the scenarios and compares the output to the [expected CSV](../examples/expected.csv), [recorded traces](traces.json), diagram and replay page.

[Agent loop](../src/loop.mjs) · [Model adapter](../src/chat.mjs) · [Task rules](../src/task.mjs) · [File store](../src/report.mjs) · [Scenarios](../src/demo.mjs)

This version covers one CSV report and allows one tool call per turn. It assumes a trusted host and output directory. File checks apply at handoff time and provide no operating system sandbox.

[Security](../SECURITY.md) · [MIT license](../LICENSE)
