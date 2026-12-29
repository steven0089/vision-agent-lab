# VISION Agent Lab

**模型说“文件已保存”，应用凭什么显示“已完成”？**

把同一份库存表交给 Agent。它读对了数据，写出了正确的报告，也拿到了写入回执。交付前，另一个操作把 `DEMO-A,12` 改成了 `DEMO-A,13`。文件名、行数和字节数都没变。此时，应用能发现吗？

[在线回放 8 个案例](https://steven0089.github.io/vision-agent-lab/) · [下载 v0.1.0](https://github.com/steven0089/vision-agent-lab/releases/tag/v0.1.0) · [架构与取舍](docs/architecture.md) · [English](docs/english.md)

[![四种执行轨迹与最终判定](docs/receipts.svg)](docs/traces.json)

图中实心点表示运行时收到了对应事件。第一行与第四行经过相同的步骤，最终判定不同。区别在于最后一次回读的文件内容。

这个项目把幻视桌面开发中遇到的文件交付问题，独立实现为一套可复现实验。实验只依赖 Node.js 标准库。你能替换模型适配器、修改测试数据，也能沿着每一步找到拒绝交付的原因。

## 在本机运行

准备 Node.js 22 或更高版本。默认演示使用脚本提供模型决策，实际创建文件并回读。无需安装依赖、配置密钥或访问外部模型。

```bash
git clone https://github.com/steven0089/vision-agent-lab.git
cd vision-agent-lab
node src/cli.mjs all
node --test
```

预期最后一行是 `8/8 scenarios matched expectations (scripted model, real files).`。其中 3 次交付成功，5 次被正确拦截。这个数字衡量程序的验收行为，无法衡量模型能力。

### 复现一次交付失败

```bash
node src/cli.mjs tamper
```

```text
tamper      blocked     VERIFICATION_FAILED
  1  read_inventory  INPUT_READ
  2  write_report    FILE_WRITTEN
  3  final           MODEL_STOP
```

单独运行这个反例会返回退出码 `1`。对照运行 `node src/cli.mjs success`，终端会打印已验收文件的相对路径和 SHA-256。对比[原始库存](examples/inventory.csv)与[预期报告](examples/expected.csv)，两条 DEMO-A 应合为 12，数量为 0 的 DEMO-C 仍需保留。

## 八个可重复的实验

| 参数 | 注入的情况 | 预期判定 |
| --- | --- | --- |
| `success` | 读取、汇总、写入和回读一致 | `VERIFIED` |
| `claim` | 模型直接声称已经交付 | `MISSING_RECEIPT` |
| `wrong` | 总数相同，分组和行数错误 | `TOTALS_MISMATCH` |
| `retry` | 第一次读文件遇到占用，第二次成功 | `VERIFIED` |
| `unrelated` | 读库存失败后改查项目备注，随即尝试写报告 | `INPUT_REQUIRED` |
| `denied` | 文件读取被拒绝 | `READ_DENIED` |
| `optional` | 没有项目备注，必需的库存数据仍可读 | `VERIFIED` |
| `tamper` | 写入后同长度改动一位数字 | `VERIFICATION_FAILED` |

每个任务使用独立的 `.runs/task-*/`。失败现场可能留有文件。下游只接收 `completed` 返回的 `artifact`，请勿遍历目录取最新文件。

## 读代码

| 想弄清楚的问题 | 阅读入口 |
| --- | --- |
| 模型怎样看到上一轮的工具结果，什么时候停止？ | [runAgent](src/loop.mjs) |
| 为什么可选查询失败能继续，必需读取失败会阻止写入？ | [inventoryTask](src/task.mjs) |
| 如何识别假回执、硬链接、文件替换和内容变化？ | [createReportStore](src/report.mjs) |
| 如何切换脚本与 Chat Completions 接口？ | [离线脚本](src/demo.mjs) · [协议适配](src/chat.mjs) · [使用说明](docs/live.md) |
| 换一组数据或写入结果未知时会发生什么？ | [端到端测试](test/loop.test.mjs) · [文件测试](test/report.test.mjs) |

运行 `node scripts/evidence.mjs --check` 可重新执行八组实验，并比对已提交的 [JSON 记录](docs/traces.json)、概览图和回放页。网页展示本次运行记录，不会向模型发请求。

## 适用边界

当前实现面向结构明确的单文件任务。它有意限制为一轮一个工具、一次写入、一个固定报告路径。CSV 方言只允许表头 `sku,qty` 和受限值域。它没有通用 Shell、操作系统级沙箱、完整桌面客户端或持久化工作流。现有校验也不能保证验收后文件永远不再变化。

欢迎用合成数据提交能让错误报告通过验收的最小案例。请先阅读[贡献指南](CONTRIBUTING.md)和[安全边界](SECURITY.md)。本仓库采用 [MIT 许可证](LICENSE)。
