<p align="center">
  <a href="https://steven0089.github.io/vision-agent-lab/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/vision-dark.svg">
      <img src="docs/assets/vision.svg" width="212" alt="VISION">
    </picture>
  </a>
</p>

<p align="center"><strong>幻视是一款 Windows 通用桌面 AI Agent。</strong><br>
接入你自己的模型，用一句话让它查资料、整理文件、分析数据，或写一个能打开的小应用。</p>

<p align="center">
  <a href="https://github.com/steven0089/vision-desktop-releases/releases/download/v0.1.40/VISION-Setup-0.1.40-x64.exe"><strong>下载 Windows x64 版</strong></a> &nbsp;·&nbsp;
  <a href="https://steven0089.github.io/vision-agent-lab/#try">试一个任务</a> &nbsp;·&nbsp;
  <a href="https://github.com/steven0089/vision-desktop-releases/releases/tag/v0.1.40">版本说明与校验</a> &nbsp;·&nbsp;
  <a href="docs/english.md">English</a>
</p>

<p align="center">v0.1.40 · 直接使用自己的 API Key，无需注册 · 模型用量由服务商计费</p>

[![幻视桌面版将会议记录整理成行动清单，标出待确认事项并回读交付文件](docs/assets/workbench.png)](https://steven0089.github.io/vision-agent-lab/#try)

*上图是幻视桌面版的演示会话。使用虚构的会议记录和模拟模型，客户端实际读取并保存了文件。*

## 你可以把什么交给幻视？

| 想做的事 | 试着这样说 |
| --- | --- |
| 查资料 | “查一下这两个项目最近一次更新，列出影响我升级的变化，附上官方原文链接。” |
| 做数据分析 | “比较文件夹里的两份订单 CSV，按渠道汇总退款率。单独列出缺少订单号的行，另存一份报告。” |
| 写一个小应用 | “做一个能用键盘控制的计时器，保存为一个 HTML 文件，双击就能用。” |
| 接着改 | “保留刚才的计时器，再加一个全屏模式。把新版另存一份。” |

你可以在会话里查看工具执行记录，随时停止任务，或从本机历史里找到上次的对话。需要连接其他服务时，打开 **发现**，添加 MCP 工具或安装 Skill。

## 快速开始

1. [下载安装程序](https://github.com/steven0089/vision-desktop-releases/releases/download/v0.1.40/VISION-Setup-0.1.40-x64.exe)。首次启动会看到 **连接幻视**。选择 API 类型，填写服务商提供的接口地址和 API Key。
2. 点击 **获取模型**，选择支持工具调用的模型，或手动填写模型 ID。需要确认连接时点 **测试模型**，再点 **保存并进入**。测试可能产生费用，保存不会自动测试。
3. [下载练习文件并复制任务](https://steven0089.github.io/vision-agent-lab/#try)。把 `meeting.md` 单独放入一个新文件夹，在输入框下方点 **选择目录**，选中这个文件夹，发送下面这段话。

> 读取 meeting.md，把这次上线前要做的事整理成行动清单，列出负责人和截止时间。没定的写“待确认”，延期的单独注明。把结果保存为 launch-plan.md，保留原文件。

打开文件夹，看看新文件里有没有把发布说明的负责人留为“待确认”。可以对照[示例结果](docs/examples/launch-plan.md)。不同模型的输出会有差异。

<details>
<summary>查看启动界面和账号登录入口</summary>

![连接幻视首屏，直接配置 API，账号登录位于卡片底部](docs/assets/login.png)

下次打开时，在 **本机配置** 中选择已保存的模型，点击 **进入幻视**。如需使用平台账号，点卡片底部的 **账号登录**。

</details>

## 使用自己的模型时

- **长回答会怎样？** 自动处理输出额度，无需配置 Token 上限。达到服务端上限时会保留已生成的正文，可点 **继续回答** 接着写。续写会产生新的模型请求并沿用原任务剩余预算，只能回读当前对话，不会重跑文件操作或命令。
- **数据发送到哪里？** API Key 和文字会话保存在本机。提问、相关对话、工具读到的内容和命令输出可能发给你选择的模型服务。测试模型也可能产生费用。
- **哪些操作需要授权？** 聊天无需选择目录。选择目录即允许读写、移动和删除其中的文件，首次体验建议使用副本。在 **会话详情 → 工作区** 可移除目录。Bash 命令以当前用户权限运行，可访问目录外文件和网络。请保留默认的 **操作前询问** 并检查命令。
- **如何更新？** 点击 **检查更新**。客户端可在后台下载，等任务结束再重启安装。下载和更新均无需 GitHub 令牌。当前安装程序尚无 Windows 代码签名，请核对[官方发布页的 SHA-256](https://github.com/steven0089/vision-desktop-releases/releases/tag/v0.1.40)。

## 记忆与知识库

在「设置 → 能力与资源 → 记忆 → 知识库工作台」查看主题页面、目录、经验和来源。已授权的记忆可以跨本机会话和模型配置复用；规则更正与遗忘会更新可召回内容。短期 48 小时、中期 30 天，长期保留至更正或遗忘。

自动整理可能使用当前模型并产生费用，可在记忆页暂停。记忆仍加密保存在本机；来源视图不等于完整聊天归档，也不会恢复文件或工具权限。新版页面哈希不能由旧版客户端直接读取，回退限制见[0.1.40 说明](https://github.com/steven0089/vision-desktop-releases/releases/tag/v0.1.40)。

## 开发者入口

本仓库提供桌面版下载、使用文档和独立的[文件交付验收实验](docs/lab.md)。实验代码采用 [MIT 许可证](LICENSE)。桌面客户端目前以安装包发布，完整源码尚未公开。

[回放 8 个实验](https://steven0089.github.io/vision-agent-lab/replay.html) · [实验架构](docs/architecture.md) · [问题反馈](https://github.com/steven0089/vision-agent-lab/issues)
