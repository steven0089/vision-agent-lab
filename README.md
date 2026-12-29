<p align="center">
  <a href="https://steven0089.github.io/vision-agent-lab/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/vision-dark.svg">
      <img src=".github/assets/vision.svg" width="360" alt="VISION Agent Lab">
    </picture>
  </a>
</p>

<p align="center">开源的 AI Agent 测试工具，用于回放工具调用、复现故障和验证文件交付。</p>

<p align="center">
  <a href="https://github.com/steven0089/vision-agent-lab/actions/workflows/test.yml"><img src="https://github.com/steven0089/vision-agent-lab/actions/workflows/test.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/steven0089/vision-agent-lab/releases/latest"><img src="https://img.shields.io/github/v/release/steven0089/vision-agent-lab" alt="Latest release"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-22%2B-2A7757" alt="Node.js 22+"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/steven0089/vision-agent-lab" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://steven0089.github.io/vision-agent-lab/"><strong>在线体验</strong></a> &nbsp;·&nbsp;
  <a href="https://github.com/steven0089/vision-agent-lab/releases/latest">下载源码</a> &nbsp;·&nbsp;
  <a href="docs/live.md">接入模型</a> &nbsp;·&nbsp;
  <a href="docs/architecture.md">架构设计</a> &nbsp;·&nbsp;
  <a href="docs/english.md">English</a>
</p>

[![实际运行回放。报告写入后被改动，最终验收拦截了交付](.github/assets/replay.png)](https://steven0089.github.io/vision-agent-lab/)

## 快速开始

[打开在线回放](https://steven0089.github.io/vision-agent-lab/)，选择任一场景，查看 Agent 调用了哪些工具、每一步返回了什么，以及程序为什么允许或拒绝交付。

要在本机运行，准备 Node.js 22 或更高版本。默认演示不需要安装依赖或配置 API Key。

```bash
git clone https://github.com/steven0089/vision-agent-lab.git
cd vision-agent-lab
npm run demo
```

你会看到 `8/8 scenarios matched expectations`。其中 3 个场景成功交付，5 个场景按预期拦截。演示用脚本模拟模型决策，程序实际读写文件。要让模型自己选择工具，请看[接入 Chat Completions](docs/live.md)。

## 它能验证什么

VISION Agent Lab 源于幻视桌面端的文件交付问题。这个独立项目把一次 Agent 任务分成模型决策、工具执行和结果验收。你可以单独替换模型，再用同一套规则检查输出。

- **工具依赖**　Agent 必须先读到源数据才能写报告。缺少可选的项目备注时，任务仍可继续。
- **失败恢复**　文件被占用时允许再读一次。权限拒绝会终止任务。写入结果未知时，程序保留现场，避免重复写入。
- **内容校验**　程序根据输入独立计算预期结果，逐行核对模型提交的数据。即使总数正确，漏掉分组也会被拦截。
- **文件验收**　写入后立即回读，模型结束时再读一次。程序检查文件身份、实际内容和 SHA-256，验收通过才返回交付路径。

## 复现一次交付故障

用同一份[合成数据](examples/inventory.csv)运行两次。第一次正常交付，第二次在交付前改动报告中的一个数字。

```bash
node src/cli.mjs success
node src/cli.mjs tamper
```

两次运行都成功读到库存，写出了报告，也都收到了模型的结束回复。第二次运行把数量从 `12` 改成了 `13`。文件仍是 36 字节，最终回读发现内容不一致，返回 `VERIFICATION_FAILED` 和退出码 `1`。

[![四种执行轨迹与最终判定](docs/receipts.svg)](docs/traces.json)

<details>
<summary>查看全部 8 个场景、运行参数和预期结果</summary>

运行 `node src/cli.mjs <场景名>` 可以单独复现任一场景。

| 场景名 | 输入或故障 | 预期结果 |
| --- | --- | --- |
| `success` | 读取、汇总、写入和回读一致 | `VERIFIED` |
| `claim` | 模型声称完成，没有文件回执 | `MISSING_RECEIPT` |
| `wrong` | 总数相同，分组和行数错误 | `TOTALS_MISMATCH` |
| `retry` | 第一次读取遇到文件占用，第二次成功 | `VERIFIED` |
| `unrelated` | 读库存失败后改查项目备注，随即尝试写报告 | `INPUT_REQUIRED` |
| `denied` | 读取文件被拒绝 | `READ_DENIED` |
| `optional` | 没有项目备注，必需的库存数据仍可读 | `VERIFIED` |
| `tamper` | 写入后改动一位数字 | `VERIFICATION_FAILED` |

</details>

## 开发与测试

```bash
node --test
node scripts/evidence.mjs --check
```

第一条命令运行自动化测试。第二条命令重新执行八个场景，比较交付文件与[预期报告](examples/expected.csv)，再核对仓库里的 [JSON 轨迹](docs/traces.json)、概览图和回放页。

| 模块 | 负责什么 |
| --- | --- |
| [Agent Loop](src/loop.mjs) | 关联工具调用与回执，限制模型轮数，处理取消和终止 |
| [模型适配器](src/chat.mjs) | 解析函数调用，处理超时、截断和异常响应 |
| [任务与工具](src/task.mjs) | 定义数据依赖、重试条件和逐行核对规则 |
| [文件存储](src/report.mjs) | 独占创建文件，核对文件身份和内容 |
| [场景回放](src/demo.mjs) | 提供脚本响应，注入可重复的读写故障 |

## 适用范围

当前版本用单个 CSV 报告演示验收机制，每轮只允许一次工具调用。任务目录 `.runs/task-*/` 可能保留失败现场。下游应当只接收状态为 `completed` 时返回的 `artifact`。

文件检查依赖可信的主机和输出根目录，无法保证交付后文件不再变化。默认测试衡量程序如何处理已知场景，不提供真实模型的准确率评分。

[架构与取舍](docs/architecture.md) · [贡献指南](CONTRIBUTING.md) · [安全边界](SECURITY.md) · [MIT 许可证](LICENSE)
