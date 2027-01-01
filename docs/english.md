<p align="center">
  <a href="https://steven0089.github.io/vision-agent-lab/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/vision-dark.svg">
      <img src="assets/vision.svg" width="212" alt="VISION">
    </picture>
  </a>
</p>

<p align="center"><strong>VISION is a general-purpose desktop AI agent for Windows.</strong><br>
Connect your model and ask VISION to research a topic, work with local files, analyze data, or build a small app.</p>

<p align="center">
  <a href="https://github.com/steven0089/vision-desktop-releases/releases/download/v0.1.40/VISION-Setup-0.1.40-x64.exe"><strong>Download for Windows x64</strong></a> &nbsp;·&nbsp;
  <a href="#first-task">First task</a> &nbsp;·&nbsp;
  <a href="https://github.com/steven0089/vision-desktop-releases/releases/tag/v0.1.40">Release notes and checksum</a> &nbsp;·&nbsp;
  <a href="../README.md">简体中文</a>
</p>

<p align="center">v0.1.40 · Start with your own API key · Provider charges may apply</p>

[![VISION turning meeting notes into an action list and checking the saved file](assets/workbench.png)](https://steven0089.github.io/vision-agent-lab/#try)

*This desktop session used fictional meeting notes and a simulated model. The app read and wrote real files.*

## What can I ask it to do?

- **Research** — Compare the latest releases of two projects. Link each change to the official release notes.
- **Analyze data** — Group refunds by channel across two CSV files. Save rows with missing order IDs separately.
- **Build something** — Create a keyboard-controlled timer in a single HTML file. Add a full-screen mode and keep both versions.

Inspect tool activity, stop a task, or search local conversations to pick up where you left off. Open **发现** (Discover) to add MCP tools and Skills.

## First task

1. [Install VISION](https://github.com/steven0089/vision-desktop-releases/releases/download/v0.1.40/VISION-Setup-0.1.40-x64.exe). On the [连接幻视 screen](assets/login.png), choose the API type and enter your provider’s endpoint and API key. To use a platform account instead, click **账号登录** at the bottom.
2. Click **获取模型** and choose a model with tool calling, or enter its ID manually. Use **测试模型** for an optional connection test, then **保存并进入** to open the workspace. You can reuse a saved profile next time.
3. Save [meeting.md](https://steven0089.github.io/vision-agent-lab/examples/meeting.md) in a new folder. Click **选择目录** below the message box to select that folder. Send this request.

> Read meeting.md and save a launch checklist to launch-plan.md. Include the owner and deadline of each action. Mark missing details as unconfirmed. List deferred work separately. Leave the original file intact.

Open the new file. Did the model leave the release notes unassigned? Compare with the [sample output in Chinese](examples/launch-plan.md). Your model may produce different wording.

## Data, permissions and updates

VISION automatically handles the output allowance. There is no token-limit setting to configure. If a reply is cut short, its partial text stays visible. Select **继续回答** to request the next part. This may incur provider charges and uses the original task's remaining call budget. Continuation can recall this chat and cannot repeat file operations or commands.

With your own key, credentials and text history are stored locally. Prompts, relevant conversation history, file contents and command output may be sent to the provider you select. Testing a model may incur charges.

You can chat without a workspace. Selecting a folder grants permission to read, write, move and delete files there. Start with copies. Remove access under **会话详情 → 工作区**. Bash commands run with your OS account's permissions and can access the network and files outside the folder. Keep **操作前询问** enabled and review commands.

Select **检查更新** to check for updates. Downloads run in the background and you can schedule a restart after your tasks finish. No GitHub token is required. The Windows installer has no Authenticode signature. Compare its SHA-256 with the [official release](https://github.com/steven0089/vision-desktop-releases/releases/tag/v0.1.40).

## Memory and knowledge

Open **设置 → 能力与资源 → 记忆 → 知识库工作台** to inspect topic pages, indexes, experience and source links. Authorized memory is shared across local conversations and model profiles. Corrections and forgetting update what can be recalled. Short-term memory lasts 48 hours, medium-term memory lasts 30 days, and long-term memory lasts until correction or forgetting.

Automatic organization can call the selected model and incur provider charges. Pause it in memory settings. Storage remains encrypted locally; source views are not a permanent full chat archive and cannot restore tool permissions. The new page hashes cannot be read by older clients. See the [0.1.40 notes](https://github.com/steven0089/vision-desktop-releases/releases/tag/v0.1.40) before downgrading.

## For developers

This repository hosts the desktop guide and a separate [open-source file delivery lab](lab-en.md). The [MIT license](../LICENSE) covers the lab code. The desktop app ships as a Windows installer. Its full source is currently private.

[Replay the lab scenarios in Chinese](https://steven0089.github.io/vision-agent-lab/replay.html) · [Report an issue](https://github.com/steven0089/vision-agent-lab/issues)
