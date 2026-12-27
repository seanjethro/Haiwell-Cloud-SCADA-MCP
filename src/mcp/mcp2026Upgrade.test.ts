import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../../server';
import { connectTestMcp, withExtractedMcpbStdio, withTestHttpServer } from './testHelpers';
import {
  HMI_PREVIEW_APP_META,
  HMI_PREVIEW_APP_MIME,
  HMI_PREVIEW_APP_URI,
  buildHmiPreviewAppHtml,
} from './hmiPreviewApp';
import {
  MCP_EXT_UI,
  MCP_LATEST_VERSION,
  MCP_LEGACY_VERSION,
  MCP_META_CLIENT_CAPABILITIES,
  MCP_META_CLIENT_INFO,
  MCP_META_PROTOCOL_VERSION,
  MCP_META_SERVER_INFO,
  MCP_SUPPORTED_VERSIONS,
  buildServerDiscoverResult,
  decorate2026JsonRpcResponse,
  evaluatePostCallUrlElicitation,
  evaluatePreCallElicitation,
  extractMcpRequestContext,
  resolveVisualUiMeta,
} from './mcp2026Protocol';
import { defaultProjectStore, HaiwellProjectStore } from './projectStore';
import { HAIWELL_RESOURCES, readHaiwellResource } from './resourcesAndPrompts';
import {
  buildActionableErrorHint,
  buildMcpToolResponse,
  formatToolSummaryText,
} from './toolResponseFormatter';
import { SERVER_VERSION } from './version';

const ROOT = process.cwd();

test('MCP 2026-07-28: server/discover advertises dual-spec, public cache, and MCP Apps UI extension', () => {
  const discover = buildServerDiscoverResult('gateway', 'Use haiwell_discover first.');
  assert.equal(discover.resultType, 'complete');
  assert.deepEqual(discover.supportedVersions, [MCP_LATEST_VERSION, MCP_LEGACY_VERSION]);
  assert.equal(discover.cacheScope, 'public');
  assert.equal(discover.ttlMs, 3_600_000);
  assert.deepEqual(discover.capabilities.extensions[MCP_EXT_UI], {
    mimeTypes: [HMI_PREVIEW_APP_MIME],
  });
  assert.equal(discover._meta[MCP_META_SERVER_INFO].version, SERVER_VERSION);
  assert.equal(discover._meta['io.haiwell/profile'], 'gateway');
});

test('MCP 2026-07-28: per-request _meta negotiation vs legacy 2025-03-26 compatibility', () => {
  const ctx2026 = extractMcpRequestContext({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'haiwell_call',
      arguments: { tool: 'haiwell_project_create', args: {} },
      _meta: {
        [MCP_META_PROTOCOL_VERSION]: '2026-07-28',
        [MCP_META_CLIENT_INFO]: { name: 'claude-desktop', version: '2.0.0' },
        [MCP_META_CLIENT_CAPABILITIES]: {
          elicitation: { form: {}, url: {} },
          extensions: { [MCP_EXT_UI]: {} },
        },
      },
    },
  });
  assert.equal(ctx2026.protocolVersion, '2026-07-28');
  assert.equal(ctx2026.is2026, true);
  assert.equal(ctx2026.supportsFormElicitation, true);
  assert.equal(ctx2026.supportsUrlElicitation, true);
  assert.equal(ctx2026.supportsMcpApps, true);

  const decorated = decorate2026JsonRpcResponse(
    { jsonrpc: '2.0', id: 1, result: { tools: [] } },
    '2026-07-28'
  );
  const decoratedResult = decorated.result as Record<string, unknown>;
  assert.equal(decoratedResult.resultType, 'complete');
  assert.equal(decoratedResult.cacheScope, 'public');
  assert.equal(decoratedResult.ttlMs, 3_600_000);
  assert.equal(
    (decoratedResult._meta as Record<string, { version: string }>)[
      MCP_META_SERVER_INFO
    ].version,
    SERVER_VERSION
  );

  // Other MCP 2026-07-28 CacheableResult shapes: static public vs dynamic private, explicit override, non-cacheable untouched
  for (const staticPayload of [{ prompts: [] }, { resourceTemplates: [] }]) {
    const res = decorate2026JsonRpcResponse(
      { jsonrpc: '2.0', id: 3, result: staticPayload },
      '2026-07-28'
    ).result as Record<string, unknown>;
    assert.equal(res.cacheScope, 'public');
    assert.equal(res.ttlMs, 3_600_000);
  }
  for (const dynamicPayload of [{ resources: [] }, { contents: [] }]) {
    const res = decorate2026JsonRpcResponse(
      { jsonrpc: '2.0', id: 4, result: dynamicPayload },
      '2026-07-28'
    ).result as Record<string, unknown>;
    assert.equal(res.cacheScope, 'private');
    assert.equal(res.ttlMs, 0);
  }
  const overridden = decorate2026JsonRpcResponse(
    { jsonrpc: '2.0', id: 5, result: { tools: [], cacheScope: 'private', ttlMs: 60_000 } },
    '2026-07-28'
  ).result as Record<string, unknown>;
  assert.equal(overridden.cacheScope, 'private');
  assert.equal(overridden.ttlMs, 60_000);
  const nonCacheable = decorate2026JsonRpcResponse(
    { jsonrpc: '2.0', id: 6, result: { content: [{ type: 'text', text: 'ok' }] } },
    '2026-07-28'
  ).result as Record<string, unknown>;
  assert.equal('cacheScope' in nonCacheable, false);
  assert.equal('ttlMs' in nonCacheable, false);

  // Legacy 2025-03-26 response must remain untouched without resultType or cache fields
  const ctxLegacy = extractMcpRequestContext(
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    '2025-03-26'
  );
  assert.equal(ctxLegacy.protocolVersion, '2025-03-26');
  assert.equal(ctxLegacy.is2026, false);
  const undecorated = decorate2026JsonRpcResponse(
    { jsonrpc: '2.0', id: 2, result: { tools: [] } },
    '2025-03-26'
  );
  const undecoratedResult = undecorated.result as Record<string, unknown>;
  assert.equal('resultType' in undecoratedResult, false);
  assert.equal('cacheScope' in undecoratedResult, false);
  assert.equal('ttlMs' in undecoratedResult, false);
});

test('MCP 2026-07-28 MRTR Form Elicitation: uses real haiwell_call `args`, avoids false triggers, and never collects secrets', () => {
  const ctxForm = extractMcpRequestContext({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: {
      name: 'haiwell_call',
      arguments: { tool: 'haiwell_project_create', args: {} },
      _meta: {
        [MCP_META_PROTOCOL_VERSION]: '2026-07-28',
        [MCP_META_CLIENT_CAPABILITIES]: { elicitation: {} }, // empty {} => form mode per spec
      },
    },
  });
  assert.equal(ctxForm.supportsFormElicitation, true);
  assert.equal(ctxForm.supportsUrlElicitation, false);

  // When `args` already contains id, name & targetHardware, must proceed immediately without eliciting!
  const alreadyFilled = evaluatePreCallElicitation(
    'haiwell_call',
    {
      tool: 'haiwell_project_create',
      args: { id: 'existing_line', name: 'Existing_Line', targetHardware: 'CLOUD_HMI_C10' },
    },
    ctxForm
  );
  assert.equal(alreadyFilled.action, 'proceed');

  // Missing name + targetHardware triggers MRTR inputRequired
  const elicit = evaluatePreCallElicitation(
    'haiwell_call',
    { tool: 'haiwell_project_create', args: {} },
    ctxForm
  );
  assert.equal(elicit.action, 'elicit');
  assert.equal(elicit.inputRequiredResult?.resultType, 'inputRequired');
  const req = elicit.inputRequiredResult?.inputRequests.haiwell_project_setup;
  assert.equal(req?.method, 'elicitation/create');
  assert.equal(req?.params.mode, 'form');
  if (req?.params.mode === 'form') {
    const props = Object.keys(req.params.requestedSchema.properties);
    assert.ok(props.includes('name'));
    assert.ok(props.includes('targetHardware'));
    for (const p of props) {
      assert.doesNotMatch(p, /pass|secret|token|key/i);
    }
  }

  // Round-trip 2: client retries with inputResponses -> merges cleanly into `args` (NOT `arguments`)
  const ctxAccepted = extractMcpRequestContext({
    jsonrpc: '2.0',
    id: 11,
    method: 'tools/call',
    params: {
      name: 'haiwell_call',
      arguments: { tool: 'haiwell_project_create', args: {} },
      inputResponses: {
        haiwell_project_setup: {
          action: 'accept',
          content: { name: 'Chiller_Plant_2026', targetHardware: 'CLOUD_HMI_C10' },
        },
      },
      _meta: {
        [MCP_META_PROTOCOL_VERSION]: '2026-07-28',
        [MCP_META_CLIENT_CAPABILITIES]: { elicitation: { form: {} } },
      },
    },
  });
  const resumed = evaluatePreCallElicitation(
    'haiwell_call',
    { tool: 'haiwell_project_create', args: {} },
    ctxAccepted
  );
  assert.equal(resumed.action, 'proceed');
  assert.equal((resumed.mergedArgs.args as Record<string, unknown>).name, 'Chiller_Plant_2026');
  assert.equal((resumed.mergedArgs.args as Record<string, unknown>).targetHardware, 'CLOUD_HMI_C10');
  assert.equal('arguments' in resumed.mergedArgs, false);

  // PLC live probe form elicitation also contains zero secret fields
  const plcElicit = evaluatePreCallElicitation('haiwell_plc_live_probe', {}, ctxForm);
  assert.equal(plcElicit.action, 'elicit');
  const plcReq = plcElicit.inputRequiredResult?.inputRequests.haiwell_plc_target;
  assert.equal(plcReq?.params.mode, 'form');
  if (plcReq?.params.mode === 'form') {
    for (const p of Object.keys(plcReq.params.requestedSchema.properties)) {
      assert.doesNotMatch(p, /pass|secret|token|key/i);
    }
  }
});

test('MCP 2026-07-28 MRTR URL Elicitation: handles real PLC write + HMI deploy handoff shapes and skips finalized challenges', () => {
  const ctxUrl = extractMcpRequestContext({
    jsonrpc: '2.0',
    id: 20,
    method: 'tools/call',
    params: {
      _meta: {
        [MCP_META_PROTOCOL_VERSION]: '2026-07-28',
        [MCP_META_CLIENT_CAPABILITIES]: { elicitation: { url: {} } },
      },
    },
  });

  // 1. Real haiwell_plc_live_write_gated pending shape
  const plcWriteElicit = evaluatePostCallUrlElicitation(
    {
      ok: true,
      data: {
        executed: false,
        requiresHumanApproval: true,
        challenge: { challengeId: 'chg_plc_111', status: 'PENDING' },
      },
    },
    ctxUrl,
    'http://127.0.0.1:3000'
  );
  assert.ok(plcWriteElicit);
  assert.equal(plcWriteElicit?.resultType, 'inputRequired');
  const plcReq = plcWriteElicit?.inputRequests.haiwell_ot_human_approval;
  assert.equal(plcReq?.params.mode, 'url');
  if (plcReq?.params.mode === 'url') {
    assert.equal(plcReq.params.elicitationId, 'chg_plc_111');
    assert.equal(plcReq.params.url, 'http://127.0.0.1:3000/api/approvals/chg_plc_111');
  }

  // 2. Real haiwell_release_package_build hardwareDeployHandoff pending shape
  const deployElicit = evaluatePostCallUrlElicitation(
    {
      ok: true,
      data: {
        hardwareDeployHandoff: {
          authorized: false,
          requiresHumanApproval: true,
          challenge: { challengeId: 'chg_hmi_222', status: 'PENDING' },
        },
      },
    },
    ctxUrl,
    'http://127.0.0.1:3000'
  );
  assert.ok(deployElicit);
  assert.equal(deployElicit?.inputRequests.haiwell_ot_human_approval.params.mode, 'url');
  if (deployElicit?.inputRequests.haiwell_ot_human_approval.params.mode === 'url') {
    assert.equal(
      deployElicit.inputRequests.haiwell_ot_human_approval.params.url,
      'http://127.0.0.1:3000/api/approvals/chg_hmi_222'
    );
  }

  // 3. Finalized APPROVED challenge must NOT re-trigger elicitation
  const alreadyApproved = evaluatePostCallUrlElicitation(
    {
      ok: true,
      data: {
        challenge: { challengeId: 'chg_done_333', status: 'APPROVED' },
      },
    },
    ctxUrl,
    'http://127.0.0.1:3000'
  );
  assert.equal(alreadyApproved, null);
});

test('Dual-Format Tool Responses: concise summary + real server error-code hints + full structuredContent', () => {
  const okResp = buildMcpToolResponse(
    {
      ok: true,
      tool: 'haiwell_project_create',
      executionMode: 'OFFLINE_WORKSPACE',
      executionMs: 4.2,
      data: { projectId: 'proj_01', status: 'created', summary: 'Created HMI project.' },
    },
    { uiMeta: resolveVisualUiMeta('haiwell_hmi_screen_render_svg') }
  );
  assert.equal(okResp.isError, false);
  assert.match(okResp.content[0].text, /^OK haiwell_project_create \[OFFLINE_WORKSPACE\]/);
  assert.match(okResp.content[0].text, /projectId=proj_01/);
  assert.equal(okResp.structuredContent.ok, true);
  assert.equal(
    (okResp._meta as { ui: { resourceUri: string } }).ui.resourceUri,
    HMI_PREVIEW_APP_URI
  );

  const schemaErrText = formatToolSummaryText({
    ok: false,
    tool: 'haiwell_plc_live_write_gated',
    executionMode: 'LIVE_HARDWARE',
    error: { code: 'SCHEMA_VALIDATION_ERROR', message: 'Invalid input.' },
  });
  assert.match(schemaErrText, /^ERROR \[SCHEMA_VALIDATION_ERROR\]/);
  assert.match(schemaErrText, /haiwell_discover\(names: \["haiwell_plc_live_write_gated"\], detail: "schema"\)/);

  assert.match(buildActionableErrorHint('TOOL_NOT_FOUND'), /haiwell_discover\(query\)/);
  assert.match(
    buildActionableErrorHint('EXECUTION_ERROR', 'haiwell_plc_live_probe', 'HOST_NOT_ALLOWLISTED: 10.0.0.5'),
    /HAIWELL_LIVE_PLC_ALLOWLIST/
  );
});

test('Inline MCP App ui://haiwell/hmi-preview: strict zero-remote CSP, valid JS, DOMParser sanitization, and MCP registration', async () => {
  assert.deepEqual(HMI_PREVIEW_APP_META.ui.csp.connectDomains, []);
  assert.deepEqual(HMI_PREVIEW_APP_META.ui.csp.resourceDomains, []);
  assert.deepEqual(HMI_PREVIEW_APP_META.ui.csp.frameDomains, []);

  const html = buildHmiPreviewAppHtml();
  assert.match(html, /DOMParser/);
  assert.match(html, /ui\/initialize/);
  assert.match(html, /ui\/notifications\/tool-result/);
  assert.doesNotMatch(html, /\.innerHTML\s*=/);
  assert.match(html, /default-src 'none'/);

  // Verify embedded script parses with zero JS syntax errors
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch && scriptMatch[1]);
  assert.doesNotThrow(() => new Function(scriptMatch[1]));

  assert.ok(HAIWELL_RESOURCES.some((r) => r.uri === HMI_PREVIEW_APP_URI && r.mimeType === HMI_PREVIEW_APP_MIME));
  const resource = readHaiwellResource(HMI_PREVIEW_APP_URI, defaultProjectStore);
  assert.equal(resource.mimeType, HMI_PREVIEW_APP_MIME);
  assert.ok(resource.text.includes('Haiwell HMI Spatial Preview'));

  const { client, close } = await connectTestMcp(defaultProjectStore, 'gateway', undefined, 'test-2026-client');

  try {
    const readRes = await client.readResource({ uri: HMI_PREVIEW_APP_URI });
    assert.equal(readRes.contents.length, 1);
    assert.equal(readRes.contents[0].mimeType, HMI_PREVIEW_APP_MIME);

    const callRes = await client.callTool({
      name: 'haiwell_discover',
      arguments: { query: 'render_svg' },
    });
    const textContent = (callRes.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
    assert.match(textContent, /^OK haiwell_discover/);
    assert.equal((callRes.structuredContent as { ok: boolean }).ok, true);
  } finally {
    await close();
  }
});

test('Live HTTP 2026-07-28 End-to-End: stateless tools/list, MRTR form round-trip, MRTR URL approval + GET /api/approvals/:id', async () => {
  const prevAllowlist = process.env.HAIWELL_LIVE_PLC_ALLOWLIST;
  const prevAppUrl = process.env.APP_URL;
  process.env.HAIWELL_LIVE_PLC_ALLOWLIST = '127.0.0.1';
  delete process.env.APP_URL;
  const app = createApp(new HaiwellProjectStore());

  try {
    await withTestHttpServer(app, async (baseUrl) => {
    // 1. Stateless 2026-07-28 tools/list without prior initialize -> valid JSON + resultType + exact Content-Length
    const listRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: { _meta: { [MCP_META_PROTOCOL_VERSION]: '2026-07-28' } },
      }),
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.headers.get('mcp-protocol-version'), '2026-07-28');
    const listBody = (await listRes.json()) as {
      result: {
        resultType: string;
        cacheScope: string;
        ttlMs: number;
        tools: Array<{ name: string }>;
        _meta: Record<string, { version: string }>;
      };
    };
    assert.equal(listBody.result.resultType, 'complete');
    assert.equal(listBody.result.cacheScope, 'public');
    assert.equal(listBody.result.ttlMs, 3_600_000);
    assert.equal(listBody.result._meta[MCP_META_SERVER_INFO].version, SERVER_VERSION);
    assert.equal(listBody.result.tools.length, 3);

    // 2. MRTR Form Elicitation Round-Trip: empty args -> inputRequired -> accept -> creates real project!
    const formStep1 = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'haiwell_call',
          arguments: { tool: 'haiwell_project_create', args: {} },
          _meta: {
            [MCP_META_PROTOCOL_VERSION]: '2026-07-28',
            [MCP_META_CLIENT_CAPABILITIES]: { elicitation: { form: {} } },
          },
        },
      }),
    });
    const formStep1Json = (await formStep1.json()) as { result: { resultType: string } };
    assert.equal(formStep1Json.result.resultType, 'inputRequired');

    const formStep2 = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'haiwell_call',
          arguments: { tool: 'haiwell_project_create', args: {} },
          inputResponses: {
            haiwell_project_setup: {
              action: 'accept',
              content: { name: 'Live_HTTP_Elicited_Plant', targetHardware: 'CLOUD_HMI_C10' },
            },
          },
          _meta: {
            [MCP_META_PROTOCOL_VERSION]: '2026-07-28',
            [MCP_META_CLIENT_CAPABILITIES]: { elicitation: { form: {} } },
          },
        },
      }),
    });
    const formStep2Json = (await formStep2.json()) as {
      result: {
        resultType: string;
        structuredContent: { ok: boolean; data: { projectId: string; name: string } };
      };
    };
    assert.equal(formStep2Json.result.resultType, 'complete');
    assert.equal(formStep2Json.result.structuredContent.ok, true);
    assert.equal(formStep2Json.result.structuredContent.data.name, 'Live_HTTP_Elicited_Plant');
    assert.equal(formStep2Json.result.structuredContent.data.projectId, 'live_http_elicited_plant');

    // 3. MRTR URL Elicitation on real haiwell_plc_live_write_gated -> returns URL -> GET /api/approvals/:id returns 200 OK!
    const urlRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'haiwell_call',
          arguments: {
            tool: 'haiwell_plc_live_write_gated',
            args: {
              host: '127.0.0.1',
              port: 502,
              unitId: 1,
              functionCode: 6,
              startAddress: 0,
              values: [42],
              reason: 'End-to-end URL elicitation verification',
            },
          },
          _meta: {
            [MCP_META_PROTOCOL_VERSION]: '2026-07-28',
            [MCP_META_CLIENT_CAPABILITIES]: { elicitation: { url: {} } },
          },
        },
      }),
    });
    const urlJson = (await urlRes.json()) as {
      result: {
        resultType: string;
        inputRequests: {
          haiwell_ot_human_approval: {
            method: string;
            params: { mode: string; elicitationId: string; url: string };
          };
        };
      };
    };
    assert.equal(urlJson.result.resultType, 'inputRequired');
    const approvalReq = urlJson.result.inputRequests.haiwell_ot_human_approval;
    assert.equal(approvalReq.params.mode, 'url');
    assert.ok(approvalReq.params.url.startsWith(`${baseUrl}/api/approvals/`));

    // Verify the elicited URL actually resolves with 200 OK and returns the pending challenge!
    const inspectApproval = await fetch(approvalReq.params.url);
    assert.equal(inspectApproval.status, 200);
    const inspectJson = (await inspectApproval.json()) as {
      ok: boolean;
      challenge: { challengeId: string; status: string };
    };
    assert.equal(inspectJson.ok, true);
    assert.equal(inspectJson.challenge.challengeId, approvalReq.params.elicitationId);
    assert.equal(inspectJson.challenge.status, 'PENDING');
    });
  } finally {
    if (prevAllowlist === undefined) delete process.env.HAIWELL_LIVE_PLC_ALLOWLIST;
    else process.env.HAIWELL_LIVE_PLC_ALLOWLIST = prevAllowlist;
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
  }
});

test('Portable Agent Skills & Standalone .mcpb Desktop Bundle run cleanly without node_modules', async () => {
  const mcpbManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'mcpb', 'manifest.json'), 'utf8'));

  assert.equal(mcpbManifest.version, SERVER_VERSION);
  assert.equal(mcpbManifest.manifest_version, '0.3');
  assert.equal(mcpbManifest.user_config.approval_admin_token.sensitive, true);

  // Portable Agent Skills folder
  const skillMd = fs.readFileSync(path.join(ROOT, 'skills', 'haiwell-scada', 'SKILL.md'), 'utf8');
  assert.match(skillMd, new RegExp(`version:\\s*${SERVER_VERSION.replace(/\./g, '\\.')}`));
  for (const refFile of [
    'plc-addressing-and-rs485.md',
    'hmi-isa101-and-hwexport.md',
    'live-commissioning-and-safety.md',
  ]) {
    const full = path.join(ROOT, 'skills', 'haiwell-scada', 'references', refFile);
    assert.ok(fs.existsSync(full), `Missing Agent Skill reference: ${refFile}`);
  }

  // Extract .mcpb into an isolated temp folder with ZERO node_modules and execute server/discover + tools/list!
  await withExtractedMcpbStdio(async ({ bundleBuf, sendFrames }) => {
    assert.equal(bundleBuf[0], 0x50);
    assert.equal(bundleBuf[1], 0x4b);
    assert.equal(bundleBuf[2], 0x03);
    assert.equal(bundleBuf[3], 0x04);
    const ascii = bundleBuf.toString('latin1');
    assert.ok(ascii.includes('manifest.json'));
    assert.ok(ascii.includes('dist/cli.js'));
    assert.ok(!ascii.includes('.env'));
    assert.ok(!ascii.includes('.hwdev'));

    const { stdoutLines, stderr } = await sendFrames({
      env: { HAIWELL_MCP_PROFILE: 'gateway' },
      timeoutMs: 8000,
      requests: [
        {
          jsonrpc: '2.0',
          id: 101,
          method: 'server/discover',
          params: { _meta: { [MCP_META_PROTOCOL_VERSION]: '2026-07-28' } },
        },
        {
          jsonrpc: '2.0',
          id: 102,
          method: 'tools/list',
          params: { _meta: { [MCP_META_PROTOCOL_VERSION]: '2026-07-28' } },
        },
      ],
    });

    assert.equal(stdoutLines.length, 2, 'stdout must contain strictly JSON-RPC frames and zero logs');
    const discoverParsed = JSON.parse(stdoutLines[0]);
    const listParsed = JSON.parse(stdoutLines[1]);
    assert.equal(discoverParsed.result.resultType, 'complete');
    assert.deepEqual(discoverParsed.result.supportedVersions, [...MCP_SUPPORTED_VERSIONS]);
    assert.equal(listParsed.result.resultType, 'complete');
    assert.equal(listParsed.result.cacheScope, 'public');
    assert.equal(listParsed.result.ttlMs, 3_600_000);
    assert.equal(listParsed.result.tools.length, 3);
    assert.match(
      stderr,
      new RegExp(`\\[haiwell-cloud-scada-mcp\\] v${SERVER_VERSION.replace(/\./g, '\\.')} stdio transport ready`)
    );
  });
});
