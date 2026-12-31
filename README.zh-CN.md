# ![海为云组态 MCP 服务器](./docs/showcase/cover.svg)

<div align="center">

**用 AI 助手设计 HMI 画面、检查 PLC 变量并导出海为 XML 文件。**

这是面向 **海为云组态（Haiwell Cloud SCADA Develop 3.50.x）** 的第三方 MCP 服务器。

[![CI](https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp/actions/workflows/ci.yml) [![Version](https://img.shields.io/badge/version-2.14.0-12645e)](./package.json) [![License](https://img.shields.io/badge/license-MIT-42556b)](./LICENSE)

[运行示例](#运行示例) · [画面示例](#画面示例) · [连接客户端](#连接客户端) · [工具指南](./docs/TOOLS.md) · [English](./README.md)

</div>

## 运行示例

用内置的冷水机房工程试一下。只需 **Git、Node.js 20 及以上版本和 npm**，无需 AI 账号、海为组态软件或实体 PLC。

```sh
git clone https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp.git
cd haiwell-cloud-scada-develop-mcp
npm install
npm run demo
```

命令会先构建服务器。[示例客户端](./examples/chiller.mjs) 随后通过标准输入输出（stdio）启动服务器、检查画面布局，并将三个文件保存到新建的 `demo-output/chiller-…` 目录。点击终端打印的链接即可查看。

| 文件 | 示例结果 |
| --- | --- |
| [`overview.svg`](./docs/showcase/overview.svg) | 8 个控件，最小间距 14 像素。供水温度 7.4 °C，回水温度 12.1 °C。 |
| `overview.hwExport` | 海为 XML 文件，包含 1 个画面，绑定 6 个变量。 |
| `project.pdf` | 工程架构图、全部 8 个变量、控制逻辑、报警及审查结果。 |

## 画面示例

以下两张画面由[模板生成脚本](./scripts/generateShowcaseSvgs.ts)生成。运行 `npm run showcase:generate` 即可用示例数据重新生成这两张 SVG 图。

| 冷水机房 · ISA-101 浅色主题 | 装配线 · 中控室深色主题 |
| :---: | :---: |
| [![冷水机房的泵速、流量及温度](./docs/showcase/chiller-plant-isa101.svg)](./docs/showcase/chiller-plant-isa101.svg) | [![上料、伺服压装和视觉检测三工位的输送状态和节拍](./docs/showcase/packing-line-discrete.svg)](./docs/showcase/packing-line-discrete.svg) |

## 连接客户端

运行示例后，选择下方对应的客户端。若只想构建服务器，运行 `npm run build` 即可。配置完成后请保留项目目录，客户端启动时需要读取 `dist/cli.js`。

<details>
<summary><b>Codex CLI</b></summary>

在仓库根目录用 PowerShell、Bash 或 Zsh 运行以下命令。

```sh
codex mcp add haiwell -- node "$PWD/dist/cli.js"
```

</details>

<details>
<summary><b>Claude Code</b></summary>

在仓库根目录用 PowerShell、Bash 或 Zsh 运行以下命令。

```sh
claude mcp add --transport stdio haiwell -- node "$PWD/dist/cli.js"
```

</details>

<details>
<summary><b>VS Code</b></summary>

在 VS Code 中打开本仓库，将以下配置添加到 `.vscode/mcp.json`。如果需要在其他工作区使用，请将路径改为 `dist/cli.js` 的绝对路径。

```json
{
  "servers": {
    "haiwell": {
      "type": "stdio",
      "command": "node",
      "args": ["${workspaceFolder}/dist/cli.js"]
    }
  }
}
```

</details>

<details>
<summary><b>Claude Desktop、Cursor 及其他支持 mcpServers 的客户端</b></summary>

将以下配置合并到 `claude_desktop_config.json` 或 `.cursor/mcp.json`。请将示例路径换成本机的绝对路径，Windows 下也可以使用正斜杠。

```json
{
  "mcpServers": {
    "haiwell": {
      "command": "node",
      "args": ["C:/projects/haiwell-cloud-scada-develop-mcp/dist/cli.js"]
    }
  }
}
```

也可以运行 `npm run build:mcpb`，用支持桌面扩展的客户端打开 `dist/haiwell-cloud-scada-mcp.mcpb`。

</details>

重启或重新加载客户端后，应能看到 `haiwell_discover`、`haiwell_call` 和 `haiwell_execute`。通过这三个入口，AI 助手可以调用 [15 个领域的 76 个工具](./docs/TOOLS.md)。

**试试这条提示词**

> 使用海为 MCP 检查内置示例工程 `prj_chiller_plant_01` 中 `scr_chiller_overview` 画面的布局。列出控件重叠、未绑定变量和最小间距。仅做离线检查，不要修改工程。

示例结果应为 **0 处重叠、0 个无法解析的变量，最小间距 14 像素**。

## 还可以让它做什么？

- **检查变量表**。“检查这份点表中是否存在 32 位寄存器地址重叠，或向只读输入写入的配置。”
- **设计操作画面**。“用三工位模板展示上料、压装和检测，生成预览并标出显示不全的文字。”
- **准备测试**。“离线仿真冷水机组的控制逻辑，列出需要在试验台上验证的报警和联锁。”

可查看[工具指南](./docs/TOOLS.md)中的调用示例、工具分组和本机 HTTP 配置，也可以让 AI 助手读取[海为技能说明](./skills/haiwell-scada/SKILL.md)。

## 连接设备之前

> [!WARNING]
> **在隔离网络中，请通过防火墙阻止设备访问互联网。** 据[用户反馈](https://github.com/seanjethro/Haiwell-Cloud-SCADA-MCP/issues/1)，即使工程设为 `CloudSwitch: false`，海为云组态 3.50.1.19 的 Windows 运行程序（`Scada.CloudRuntime`）仍尝试对外连接并上传工程缩略图。MCP 服务器的 PLC 白名单无法限制这一独立进程。[调试前请检查网络隔离措施](https://github.com/seanjethro/Haiwell-Cloud-SCADA-MCP/blob/main/skills/haiwell-scada/references/live-commissioning-and-safety.md#runtime-network-isolation)。

示例工程在内存中运行。服务器还包含 `LIVE_HARDWARE` 类工具，可操作 Windows 桌面软件或通过 Modbus TCP 访问 PLC。工具分组只影响工具列表，不能用来限制权限。请逐项审查工具调用，备份 `.hwdev` 工程，离线操作时将 `HAIWELL_LIVE_PLC_ALLOWLIST` 留空。

**离线检查无法证明设备可以安全运行或程序可以直接下载到 PLC。** 请先用工程副本检查导出结果，再在试验台上验证。[查看操作限制](./docs/TOOLS.md#operating-limits)。

## 参与项目

如果这个工具帮你完成了画面设计，欢迎点 **Star** 收藏仓库。遇到问题时，请在 [Issue](https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp/issues/new) 中附上海为软件版本、客户端名称和脱敏后的最小复现示例。

[贡献指南](./CONTRIBUTING.md) · [发布清单](./docs/PUBLISHING.md) · [MIT 许可证](./LICENSE)
