# Haiwell MCP tool guide

[Run the offline demo](../README.md#run-the-demo) · [Connect a client](../README.md#connect-a-client) · [Operating limits](#operating-limits)

## Inspect the sample project

The [example client](../examples/chiller.mjs) starts a new server process and uses the built-in project `prj_chiller_plant_01`. By default the project lives in memory. An existing installation with `HAIWELL_WORKSPACE_DIR` set may have different projects. The example clears this setting for its child process.

Start with `haiwell_discover`. These are tool arguments you can send in an MCP inspector.

```json
{
  "names": ["haiwell_hmi_spatial_verify", "haiwell_project_export_hwexport"],
  "detail": "schema"
}
```

Use `haiwell_call` to get the bounds check and SVG for the chiller overview.

```json
{
  "tool": "haiwell_hmi_spatial_verify",
  "args": {
    "projectId": "prj_chiller_plant_01",
    "screenId": "scr_chiller_overview",
    "includeSvg": true
  }
}
```

Look at `structuredContent.data.validation` for collisions, missing tags and touch target issues. The sample returns `minPairwiseClearancePx` of 14. The preview uses illustrative process values.

For large results, read the `resourceUri` in the artifact receipt through the same MCP session. For example, the XML lives at `data.xml.resourceUri` after `haiwell_project_export_hwexport`. Use `resources/read` to get the original file. The [example](../examples/chiller.mjs) checks the SHA-256 digest of each returned file before saving it. For multi-step work, use `haiwell_execute` in `pipeline` mode.

## Find a tool by task

| Task | Start with | Inspect |
| --- | --- | --- |
| Check a PLC address | `haiwell_device_validate_address` | Register type and addressing rules for the selected driver |
| Review a tag import | `haiwell_tag_upsert_batch` | Conflicting names, register spans and write access. This changes the workspace, so work on a copy. |
| Design an HMI | `haiwell_hmi_template_instantiate`, `haiwell_hmi_pid_compile` | [Eight layout templates](../src/mcp/hmiTemplates.ts), process diagrams and tag bindings |
| Review a screen | `haiwell_hmi_design_audit`, `haiwell_hmi_spatial_verify` | Text fit, contrast, overlap, spacing and unresolved tags |
| Review serial polling | `haiwell_project_audit_safety` | [RS-485 contention, timeout and screen cache checks](../src/mcp/projectAuditAndExport.ts) |
| Exercise control logic | `haiwell_iec61131_validate`, `haiwell_simulation_step`, `haiwell_fat_suite_run` | Structured Text diagnostics and simulated scan results |
| Hand off a design | `haiwell_project_export_hwexport`, `haiwell_project_export_pdf` | Haiwell XML, the variable list, screen diagrams and audit findings |

[HMI and export notes](../skills/haiwell-scada/references/hmi-isa101-and-hwexport.md) · [PLC and RS-485 notes](../skills/haiwell-scada/references/plc-addressing-and-rs485.md) · [All tool definitions](../src/mcp/tools/)

## Tool profiles and context size

The default `gateway` profile lists three tools. Use `haiwell_discover` with `{"listDomains":true}` to see all 15 domains, or try `{"domain":"hmi","detail":"summary"}`. Clients that need individual tool schemas can start `node dist/cli.js --profile all` or select `core`, `hmi`, `plc` or `iiot`.

In a local v2.14.0 run, the initial `tools/list` response was **4,419 bytes** for `gateway` and **125,557 bytes** for `all`. The [benchmark](../src/mcp/tokenOptimization.test.ts) estimates tokens at four bytes each and also compares against an older 40,732-token baseline. These figures cover the first tool list only. Later discovery, prompts, tool calls and model-specific tokenization affect total usage.

```sh
npx --no-install tsx --test src/mcp/tokenOptimization.test.ts
```

## Local HTTP

Use stdio for a single local client. For a client that requires Streamable HTTP, build the server and explicitly bind to the [loopback interface](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports#streamable-http).

```sh
node dist/cli.js --http --host 127.0.0.1 --port 3000
```

Connect to `http://127.0.0.1:3000/mcp`. The same instance serves `/api/manifest`, `/llms.txt` and `/openapi.json`. The CLI otherwise defaults to `0.0.0.0` for HTTP. Review the [environment settings](../.env.example) and [route checks](../server.ts) before use. Keep secrets out of shared configs, prompts and logs.

## Operating limits

The [registry](../src/mcp/tools/shared.ts) classifies each tool by `executionMode`. Filter discovery with, for example, `{"executionMode":"FILE_COMPILER"}`. A filter controls what you see. It cannot isolate a server from equipment or files.

| Mode | Tools | Scope |
| --- | ---: | --- |
| `OFFLINE_WORKSPACE` | 42 | Project state, tags, simulated scans and configuration. A configured workspace can persist changes to disk. |
| `FILE_COMPILER` | 23 | Import, export, diagnostics, layout checks and generated automation scripts. Review outputs before use. |
| `LIVE_HARDWARE` | 11 | Includes Modbus connections, local Windows desktop tools, `.hwdev` operations and approval requests. |

- **Local files.** Windows desktop tools can modify real `.hwdev` projects independently of the Modbus allowlist. Use a separate copy, keep an independent backup, inspect the diff and request `dryRun: true` where supported. The desktop deploy tool defaults to `dryRun: false`.
- **Live PLCs.** Leave `HAIWELL_LIVE_PLC_ALLOWLIST` unset for the demo. The [gated Modbus write](../src/mcp/tools/liveHardwareTools.ts) requires an allowed host and a single-use approval for the specific payload. An approval challenge is local to that server process. A standalone stdio process does not serve the HTTP approval endpoint.
- **Haiwell PC runtime.** On isolated networks, [verify outbound firewall rules](../skills/haiwell-scada/references/live-commissioning-and-safety.md#runtime-network-isolation) before starting `Scada.CloudRuntime`. Neither `CloudSwitch: false` nor the MCP server’s PLC allowlist guarantees isolation.
- **Access control.** Keep operator credentials separate from agent credentials. When using HTTP, configure separate `HAIWELL_MCP_AUTH_TOKEN` and `HAIWELL_APPROVAL_ADMIN_TOKEN` secrets. If the admin secret is absent, the server can fall back to the general bearer token. Do not expose the server publicly.
- **Code execution.** Only run trusted code. The [Node.js VM](https://nodejs.org/api/vm.html) used for code mode does not provide security isolation.
- **Commissioning.** Generated files, automated checks and simulated results require independent review in the target software and on a controlled bench. The offline demo never connects to a PLC or performs a controller download.
