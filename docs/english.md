# VISION Agent Lab

An agent reports that it saved a CSV file. Another process changes one digit before handoff. The path, row count and file size stay the same. Can the application still tell that the report is wrong?

[Explore the recorded runs](https://steven0089.github.io/vision-agent-lab/) · [Source release](https://github.com/steven0089/vision-agent-lab/releases/tag/v0.1.0) · [中文](../README.md)

![Observed tool events and host verdicts](receipts.svg)

## Run it

Use Node.js 22 or later. The default suite uses scripted model decisions, real filesystem operations and no external services.

```bash
git clone https://github.com/steven0089/vision-agent-lab.git
cd vision-agent-lab
node src/cli.mjs all
node --test
node scripts/evidence.mjs --check
```

Eight scenarios should match their expected outcomes. Three produce verified artifacts. Five correctly block delivery. The result measures host behavior under controlled inputs. It does not benchmark a language model.

## Trace a failure

Run `node src/cli.mjs tamper`. The program replaces 12 with 13 after the first readback. The second check fails with `VERIFICATION_FAILED` and exit code 1. Run `node src/cli.mjs success` for comparison. Only accept the path returned by a completed run. A rejected run may leave a file on disk.

- [Loop](../src/loop.mjs) limits turns, correlates calls and propagates cancellation.
- [Task](../src/task.mjs) independently recomputes expected rows, permits one retry on a busy read and blocks unverified writes.
- [Store](../src/report.mjs) creates a new report exclusively and verifies file identity, content and SHA-256.
- [Chat adapter](../src/chat.mjs) supports an opt-in Chat Completions endpoint. The live CLI sends a fixed synthetic sample to your provider. This may cost money. See the [configuration guide](live.md).

The lab implements a narrow CSV format and assumes a trusted host and output root. It has no shell tool or operating system sandbox. The last verification applies at handoff time. See the [recorded traces](traces.json) and [MIT license](../LICENSE).
