# ![Haiwell SCADA MCP Server](./docs/showcase/cover.svg)

<div align="center">

**Design HMI screens, check PLC tags and export Haiwell XML from your AI assistant.**

Independent Model Context Protocol server for **Haiwell Cloud SCADA Develop 3.50.x**.

[![CI](https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp/actions/workflows/ci.yml) [![Version](https://img.shields.io/badge/version-2.14.0-12645e)](./package.json) [![License](https://img.shields.io/badge/license-MIT-42556b)](./LICENSE)

[Run the demo](#run-the-demo) · [HMI gallery](#hmi-gallery) · [Connect a client](#connect-a-client) · [Tool guide](./docs/TOOLS.md) · [简体中文](./README.zh-CN.md)

</div>

## Run the demo

Explore a chiller plant with **Git, Node.js 20+ and npm**. The demo runs locally without an AI account, a Haiwell installation or a PLC.

```sh
git clone https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp.git
cd haiwell-cloud-scada-develop-mcp
npm install
npm run demo
```

`npm run demo` builds the server and runs a [small MCP client](./examples/chiller.mjs) over stdio. Open the links printed in your terminal to inspect three files in `demo-output/`.

| File | What to look for in the sample |
| --- | --- |
| [`overview.svg`](./docs/showcase/overview.svg) | Eight widgets with 14 px minimum spacing. The supply reads 7.4 °C and the return reads 12.1 °C. |
| `overview.hwExport` | Haiwell XML for one screen with six bound variables. |
| `project.pdf` | The project diagram, all eight tags, control logic, alarms and audit results. |

## HMI gallery

Select a preview to see it full size. Run `npm run showcase:generate` to [rebuild both templates](./scripts/generateShowcaseSvgs.ts) with sample data.

| Chiller plant · ISA-101 light | Assembly line · Control room dark |
| :---: | :---: |
| [![Chilled water HMI with pump speed, flow and temperatures](./docs/showcase/chiller-plant-isa101.svg)](./docs/showcase/chiller-plant-isa101.svg) | [![Infeed, servo press and vision inspection with conveyor and cycle indicators](./docs/showcase/packing-line-discrete.svg)](./docs/showcase/packing-line-discrete.svg) |

## Connect a client

After the demo, choose your client below. To build only the server, run `npm run build`. Keep the checkout in place so your client can launch `dist/cli.js`.

<details>
<summary><b>Codex CLI</b></summary>

Run from the repository root in PowerShell, Bash or Zsh.

```sh
codex mcp add haiwell -- node "$PWD/dist/cli.js"
```

</details>

<details>
<summary><b>Claude Code</b></summary>

Run from the repository root in PowerShell, Bash or Zsh.

```sh
claude mcp add --transport stdio haiwell -- node "$PWD/dist/cli.js"
```

</details>

<details>
<summary><b>VS Code</b></summary>

Open this repository as your workspace and add the server to `.vscode/mcp.json`. For a different workspace, use the absolute path to `dist/cli.js`.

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
<summary><b>Claude Desktop, Cursor and other mcpServers clients</b></summary>

Merge this entry into `claude_desktop_config.json` or `.cursor/mcp.json`. Replace the example path with your absolute path. Use forward slashes on Windows.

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

For a desktop bundle, run `npm run build:mcpb` and open `dist/haiwell-cloud-scada-mcp.mcpb` in a compatible client.

</details>

Restart or reload the client. You should see `haiwell_discover`, `haiwell_call` and `haiwell_execute`. These three gateway tools give your agent access to [76 tools across 15 domains](./docs/TOOLS.md).

**Try this prompt**

> Use Haiwell MCP to check the layout of `scr_chiller_overview` in the sample project `prj_chiller_plant_01`. Report overlapping widgets, missing tags and minimum spacing. Stay offline and leave the project unchanged.

The sample should report **0 overlaps, 0 unresolved tags and 14 px minimum spacing**.

## What can I ask it to do?

- **Review a tag map.** “Check my register list for overlapping 32-bit values and writes to read-only inputs.”
- **Build an operator screen.** “Use the three-station template for infeed, pressing and inspection. Preview it and flag clipped labels.”
- **Prepare a test.** “Simulate the chiller control logic offline and list which alarms and interlocks need a bench test.”

See the [tool guide](./docs/TOOLS.md) for examples, tool profiles and local HTTP setup, or give your agent the [Haiwell skill](./skills/haiwell-scada/SKILL.md).

## Before connecting equipment

> [!WARNING]
> **On isolated networks, block outbound internet access at the firewall.** A [user running Haiwell Cloud SCADA 3.50.1.19](https://github.com/seanjethro/Haiwell-Cloud-SCADA-MCP/issues/1) reported that the Windows runtime (`Scada.CloudRuntime`) tried to upload a project thumbnail even with `CloudSwitch: false`. The MCP server’s PLC allowlist cannot restrict that separate process. [Check isolation before commissioning](https://github.com/seanjethro/Haiwell-Cloud-SCADA-MCP/blob/main/skills/haiwell-scada/references/live-commissioning-and-safety.md#runtime-network-isolation).

The demo runs in memory. The server also includes `LIVE_HARDWARE` tools for Windows desktop automation and Modbus TCP. Profiles change the visible tool list. They do not enforce access control. Review tool calls, keep backups of `.hwdev` projects and leave `HAIWELL_LIVE_PLC_ALLOWLIST` empty for offline work.

**An offline check cannot certify a machine or a PLC download.** Review exports in a separate project and validate on a test bench before commissioning. [Read the operating limits](./docs/TOOLS.md#operating-limits).

## Contribute

If this helped you build a screen or find a tag conflict, **star the repository** so you can find it again. [Open an issue](https://github.com/seanjethro/haiwell-cloud-scada-develop-mcp/issues/new) with your Haiwell version, client and a small, anonymized example if something breaks.

[Contributing](./CONTRIBUTING.md) · [Maintainer checklist](./docs/PUBLISHING.md) · [MIT license](./LICENSE)
