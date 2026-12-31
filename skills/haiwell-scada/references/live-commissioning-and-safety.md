# Live Hardware Commissioning, `.hwdev` Sync & OT Approval Safety

Load this reference when interacting with `LIVE_HARDWARE` tools (`haiwell_plc_live_*`, `haiwell_project_import_hwdev`, `haiwell_hwdev_diff_plan`, `haiwell_desktop_*`, `haiwell_approval_gate_manage`).

## 1. Fail-Closed Network & Hardware Boundaries

- **Modbus TCP allowlist**: Live probes (`haiwell_plc_live_probe`), point-to-point loop-checks (`haiwell_plc_loop_check`), and gated writes (`haiwell_plc_live_write_gated`) fail closed unless the target IPv4/CIDR is explicitly listed in `HAIWELL_LIVE_PLC_ALLOWLIST`.
- **4-Mode 32-bit Endianness Verification**: Always verify `ABCD` / `CDAB` / `BADC` / `DCBA` register byte order with read-only `haiwell_plc_live_probe` before writing floating-point or 32-bit setpoints.

### Runtime network isolation

[Issue #1](https://github.com/seanjethro/Haiwell-Cloud-SCADA-MCP/issues/1) reports that Haiwell Cloud SCADA 3.50.1.19 on Windows attempted outbound HTTP requests with `CloudSwitch: false`. The vendor’s `Scada.CloudRuntime` runs separately from the MCP server. Its startup code attempts to send the project thumbnail and machine code to `cloud.haiwell.com` over plain HTTP.

The reporter found HTTP 200 responses in earlier logs. Those logs do not establish whether uploads succeeded with the switch off. The report covers the PC runtime only. Physical A7 HMI behavior remains unverified.

For a site that requires isolation, check the following before commissioning.

1. **Enforce isolation at the firewall.** Block outbound internet access from the SCADA PC and HMIs. [Allow only the internal hosts, ports and protocols the site requires](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-82r3.pdf#page=90). Editing `HMICloudUrl.json` or blocking a list of known vendor addresses can miss other destinations.
2. **Verify on a controlled bench.** Check firewall logs during startup and normal operation for both allowed and denied connections. Confirm required internal communications still work. Check each physical HMI separately using its own network traffic.
3. **Review past activity locally.** Search the installation’s `logs/error.*.log` files for `/api/tls/picReport`. A result with `status: 200` records an HTTP success response. Missing entries or an empty connection snapshot cannot establish isolation. Redact identifiers before sharing findings.

## 2. Out-of-Band Human Approval (MRTR URL Elicitation)

- Live PLC writes (`haiwell_plc_live_write_gated`) and target HMI hardware rollouts (`haiwell_release_package_build` with `proposeHardwareDeploy: true`) NEVER execute directly from an LLM turn.
- They emit a SHA-256 payload-bound challenge (`challengeId`). On `2026-07-28` clients supporting URL elicitation, the server returns an `inputRequired` URL prompt pointing to `/api/approvals/:challengeId`.
- Operators approve out-of-band using `HAIWELL_APPROVAL_ADMIN_TOKEN`; never request or accept secrets through form-mode elicitation.

## 3. Encrypted `.hwdev` Round-Trip & Desktop Guard

- Inspect brownfield `.hwdev` projects with `haiwell_project_import_hwdev` and preview semantic changes via `haiwell_hwdev_diff_plan` before patching.
- Keep `abortIfScadaDevelopRunning: true` (default) so headless `.hwdev` deployment refuses to corrupt a project open in `ScadaDevelop.exe`, and ensure `IsCompiled = 0` triggers a clean rebuild before `haiwell_desktop_compile_hwrun`.
- Complete `haiwell_fat_suite_run` and `haiwell_project_audit_safety` (`deploymentReady: true`) prior to release packaging.
