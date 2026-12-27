/**
 * Dual-Spec MCP Protocol Adapter (2026-07-28 Stateless + 2025-03-26 Legacy).
 *
 * Implements the core 2026-07-28 specification primitives cleanly without breaking
 * existing 2025-03-26 clients:
 * - `server/discover` stateless capability discovery with public caching metadata
 * - Per-request `_meta` negotiation (`io.modelcontextprotocol/protocolVersion`,
 *   `clientInfo`, `clientCapabilities`)
 * - `resultType` ("complete" | "inputRequired") and `_meta['io.modelcontextprotocol/serverInfo']`
 * - Multi-Round-Trip Requests (MRTR) elicitation:
 *   - Form mode (`mode: "form"`) strictly for non-sensitive industrial parameters
 *   - URL mode (`mode: "url"`) strictly for out-of-band OT human approval challenges
 * - MCP Apps extension advertisement (`io.modelcontextprotocol/ui`)
 */

import { HMI_PREVIEW_APP_URI } from './hmiPreviewApp';
import { SERVER_VERSION } from './version';
import { HAIWELL_TOOLS, type ToolProfile } from './toolRegistry';
import { asRecord, getExecutionModeCounts } from './tools/shared';

export const MCP_LATEST_VERSION = '2026-07-28' as const;
export const MCP_LEGACY_VERSION = '2025-03-26' as const;
export const MCP_SUPPORTED_VERSIONS = [MCP_LATEST_VERSION, MCP_LEGACY_VERSION] as const;

export type SupportedMcpProtocolVersion = (typeof MCP_SUPPORTED_VERSIONS)[number];

export const MCP_META_PROTOCOL_VERSION = 'io.modelcontextprotocol/protocolVersion';
export const MCP_META_CLIENT_INFO = 'io.modelcontextprotocol/clientInfo';
export const MCP_META_CLIENT_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities';
export const MCP_META_SERVER_INFO = 'io.modelcontextprotocol/serverInfo';
export const MCP_META_INPUT_RESPONSES = 'io.modelcontextprotocol/inputResponses';
export const MCP_EXT_UI = 'io.modelcontextprotocol/ui';

export const VISUAL_HMI_TOOL_NAMES = new Set<string>([
  'haiwell_hmi_screen_render_svg',
  'haiwell_hmi_template_instantiate',
  'haiwell_hmi_screen_generate',
  'haiwell_hmi_pid_compile',
  'haiwell_hmi_layout_solve',
]);

export interface ElicitationResponseEntry {
  action: 'accept' | 'decline' | 'cancel';
  content?: Record<string, unknown>;
}

export interface McpRequestContext {
  protocolVersion: SupportedMcpProtocolVersion;
  is2026: boolean;
  clientInfo?: { name?: string; version?: string };
  clientCapabilities: Record<string, unknown>;
  supportsFormElicitation: boolean;
  supportsUrlElicitation: boolean;
  supportsMcpApps: boolean;
  inputResponses: Record<string, ElicitationResponseEntry>;
}

export function resolveProtocolVersion(
  metaVersion?: unknown,
  headerVersion?: unknown
): SupportedMcpProtocolVersion {
  const candidates = [metaVersion, headerVersion]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);
  for (const candidate of candidates) {
    if (candidate === MCP_LATEST_VERSION) return MCP_LATEST_VERSION;
    if (candidate === MCP_LEGACY_VERSION) return MCP_LEGACY_VERSION;
  }
  return MCP_LEGACY_VERSION;
}

export function extractMcpRequestContext(
  rpcMessage: unknown,
  headerProtocolVersion?: string | string[]
): McpRequestContext {
  const msg = asRecord(rpcMessage);
  const params = asRecord(msg?.params);
  const meta = asRecord(params?._meta);
  const hdr = Array.isArray(headerProtocolVersion) ? headerProtocolVersion[0] : headerProtocolVersion;

  const isDiscoverMethod = msg?.method === 'server/discover';
  const metaVersion = meta?.[MCP_META_PROTOCOL_VERSION];
  const protocolVersion: SupportedMcpProtocolVersion = isDiscoverMethod
    ? MCP_LATEST_VERSION
    : resolveProtocolVersion(metaVersion, hdr);

  const clientInfoRaw = asRecord(meta?.[MCP_META_CLIENT_INFO]);
  const clientInfo = clientInfoRaw
    ? {
        name: typeof clientInfoRaw.name === 'string' ? clientInfoRaw.name : undefined,
        version: typeof clientInfoRaw.version === 'string' ? clientInfoRaw.version : undefined,
      }
    : undefined;

  const clientCapabilities = asRecord(meta?.[MCP_META_CLIENT_CAPABILITIES]) ?? {};
  const elicitationCap = asRecord(clientCapabilities.elicitation);
  let supportsFormElicitation = false;
  let supportsUrlElicitation = false;
  if (elicitationCap) {
    const keys = Object.keys(elicitationCap);
    // Per 2026-07-28 spec: empty `{}` is equivalent to `{ form: {} }`
    supportsFormElicitation = keys.length === 0 || Boolean(asRecord(elicitationCap.form) ?? elicitationCap.form === true);
    supportsUrlElicitation = Boolean(asRecord(elicitationCap.url) ?? elicitationCap.url === true);
  }

  const extensions = asRecord(clientCapabilities.extensions);
  const supportsMcpApps = Boolean(extensions && MCP_EXT_UI in extensions);

  const rawResponses =
    asRecord(params?.inputResponses) ?? asRecord(meta?.[MCP_META_INPUT_RESPONSES]) ?? {};
  const inputResponses: Record<string, ElicitationResponseEntry> = {};
  for (const [key, val] of Object.entries(rawResponses)) {
    const entry = asRecord(val);
    if (!entry) continue;
    const action = entry.action;
    if (action === 'accept' || action === 'decline' || action === 'cancel') {
      inputResponses[key] = {
        action,
        content: asRecord(entry.content),
      };
    }
  }

  return {
    protocolVersion,
    is2026: protocolVersion === MCP_LATEST_VERSION,
    clientInfo,
    clientCapabilities,
    supportsFormElicitation,
    supportsUrlElicitation,
    supportsMcpApps,
    inputResponses,
  };
}

export function buildServerInfoMeta() {
  return {
    [MCP_META_SERVER_INFO]: {
      name: 'haiwell-cloud-scada-mcp',
      version: SERVER_VERSION,
    },
  };
}

const DEFAULT_STATIC_CACHE_TTL_MS = 3_600_000;

function getDefaultCacheMetadata(
  result: Record<string, unknown>
): { ttlMs: number; cacheScope: 'public' | 'private' } | null {
  if (
    Array.isArray(result.tools) ||
    Array.isArray(result.prompts) ||
    Array.isArray(result.resourceTemplates) ||
    Array.isArray(result.supportedVersions)
  ) {
    return { ttlMs: DEFAULT_STATIC_CACHE_TTL_MS, cacheScope: 'public' };
  }
  if (Array.isArray(result.resources) || Array.isArray(result.contents)) {
    return { ttlMs: 0, cacheScope: 'private' };
  }
  return null;
}

export function buildServerDiscoverResult(profile: ToolProfile, instructions: string) {
  return {
    resultType: 'complete' as const,
    supportedVersions: [...MCP_SUPPORTED_VERSIONS],
    capabilities: {
      tools: {},
      resources: {},
      prompts: {},
      extensions: {
        [MCP_EXT_UI]: {
          mimeTypes: ['text/html;profile=mcp-app'],
        },
      },
    },
    _meta: {
      ...buildServerInfoMeta(),
      'io.haiwell/profile': profile,
      'io.haiwell/executionModes': getExecutionModeCounts(HAIWELL_TOOLS),
    },
    instructions,
    ttlMs: DEFAULT_STATIC_CACHE_TTL_MS,
    cacheScope: 'public' as const,
  };
}

export function decorate2026JsonRpcResponse<T>(
  payload: T,
  protocolVersion: SupportedMcpProtocolVersion
): T {
  if (protocolVersion !== MCP_LATEST_VERSION) return payload;
  if (Array.isArray(payload)) {
    return payload.map((item) => decorate2026JsonRpcResponse(item, protocolVersion)) as unknown as T;
  }
  const obj = asRecord(payload);
  if (!obj || !('result' in obj)) return payload;
  const result = asRecord(obj.result);
  if (!result) return payload;

  const existingMeta = asRecord(result._meta) ?? {};
  const negotiatedPatch =
    typeof result.protocolVersion === 'string'
      ? { protocolVersion: MCP_LATEST_VERSION }
      : {};
  const resolvedResultType = typeof result.resultType === 'string' ? result.resultType : 'complete';
  const cacheDefaults = resolvedResultType === 'complete' ? getDefaultCacheMetadata(result) : null;
  const cachePatch: Record<string, unknown> = {};
  if (cacheDefaults) {
    if (typeof result.ttlMs !== 'number') cachePatch.ttlMs = cacheDefaults.ttlMs;
    if (result.cacheScope !== 'public' && result.cacheScope !== 'private') {
      cachePatch.cacheScope = cacheDefaults.cacheScope;
    }
  }
  return {
    ...obj,
    result: {
      resultType: resolvedResultType,
      ...cachePatch,
      ...result,
      ...negotiatedPatch,
      _meta: {
        ...buildServerInfoMeta(),
        ...existingMeta,
      },
    },
  } as T;
}

export interface ElicitationInputRequest {
  method: 'elicitation/create';
  params:
    | {
        mode: 'form';
        message: string;
        requestedSchema: {
          type: 'object';
          properties: Record<string, Record<string, unknown>>;
          required?: string[];
        };
      }
    | {
        mode: 'url';
        message: string;
        elicitationId: string;
        url: string;
      };
}

export interface InputRequiredResult {
  resultType: 'inputRequired';
  inputRequests: Record<string, ElicitationInputRequest>;
  _meta: Record<string, unknown>;
}

export interface PreCallElicitationOutcome {
  action: 'proceed' | 'elicit' | 'cancelled';
  mergedArgs: Record<string, unknown>;
  inputRequiredResult?: InputRequiredResult;
  cancelMessage?: string;
}

function buildFormElicitation(
  key: string,
  message: string,
  properties: Record<string, Record<string, unknown>>,
  required: string[]
): InputRequiredResult {
  return {
    resultType: 'inputRequired',
    inputRequests: {
      [key]: {
        method: 'elicitation/create',
        params: {
          mode: 'form',
          message,
          requestedSchema: { type: 'object', properties, required },
        },
      },
    },
    _meta: buildServerInfoMeta(),
  };
}

function cancelledOutcome(rawArgs: Record<string, unknown>, cancelMessage: string): PreCallElicitationOutcome {
  return { action: 'cancelled', mergedArgs: rawArgs, cancelMessage };
}

/**
 * Stateless MRTR Form Elicitation for non-sensitive industrial parameters.
 * Strictly NEVER collects passwords, API keys, or approval secrets via form mode.
 */
export function evaluatePreCallElicitation(
  rpcToolName: string,
  rawArgs: Record<string, unknown>,
  ctx: McpRequestContext
): PreCallElicitationOutcome {
  if (!ctx.supportsFormElicitation) {
    return { action: 'proceed', mergedArgs: rawArgs };
  }

  // Unwrap gateway `haiwell_call` so form elicitation works identically in gateway & direct modes
  const isGatewayCall = rpcToolName === 'haiwell_call';
  const targetTool = isGatewayCall && typeof rawArgs.tool === 'string' ? rawArgs.tool : rpcToolName;
  const targetArgs: Record<string, unknown> = isGatewayCall
    ? { ...(asRecord(rawArgs.args) ?? {}) }
    : { ...rawArgs };
  const applyMerged = (updated: Record<string, unknown>): Record<string, unknown> =>
    isGatewayCall ? { ...rawArgs, args: updated } : updated;

  // 1. Live Modbus TCP probe missing target PLC IP/host or startAddress
  if (targetTool === 'haiwell_plc_live_probe') {
    const existingHost = typeof targetArgs.host === 'string' ? targetArgs.host.trim() : '';
    const hasStartAddr = typeof targetArgs.startAddress === 'number';
    if (!existingHost || !hasStartAddr) {
      const resp = ctx.inputResponses['haiwell_plc_target'];
      if (resp) {
        if (resp.action !== 'accept') {
          return cancelledOutcome(rawArgs, 'Live PLC probe cancelled by operator.');
        }
        const c = resp.content ?? {};
        const merged: Record<string, unknown> = {
          ...targetArgs,
          ...(typeof c.host === 'string' && c.host.trim() ? { host: c.host.trim() } : {}),
          ...(typeof c.port === 'number' ? { port: c.port } : {}),
          ...(typeof c.unitId === 'number' ? { unitId: c.unitId } : {}),
          ...(typeof c.functionCode === 'number' ? { functionCode: c.functionCode } : {}),
          ...(typeof c.startAddress === 'number' ? { startAddress: c.startAddress } : {}),
          ...(typeof c.quantity === 'number' ? { quantity: c.quantity } : {}),
        };
        if (typeof merged.host === 'string' && merged.host.trim() && typeof merged.startAddress === 'number') {
          return { action: 'proceed', mergedArgs: applyMerged(merged) };
        }
      }
      return {
        action: 'elicit',
        mergedArgs: rawArgs,
        inputRequiredResult: buildFormElicitation(
          'haiwell_plc_target',
          'Enter the allowlisted PLC Modbus TCP target settings to probe (read-only).',
          {
            host: {
              type: 'string',
              title: 'PLC IPv4 Address',
              description: 'Target PLC IPv4 host listed in HAIWELL_LIVE_PLC_ALLOWLIST (e.g. 192.168.1.50).',
              minLength: 7,
              maxLength: 64,
            },
            port: {
              type: 'integer',
              title: 'Modbus TCP Port',
              description: 'Standard Modbus TCP port (default 502).',
              minimum: 1,
              maximum: 65535,
              default: 502,
            },
            unitId: {
              type: 'integer',
              title: 'Station / Unit ID',
              description: 'Modbus slave/station ID (0-255).',
              minimum: 0,
              maximum: 255,
              default: 1,
            },
            functionCode: {
              type: 'integer',
              title: 'Modbus Read Function Code',
              description: 'Read-only FC: 1=Coils, 2=Discrete Inputs, 3=Holding Registers, 4=Input Registers.',
              enum: [1, 2, 3, 4],
              default: 3,
            },
            startAddress: {
              type: 'integer',
              title: 'Start Register Address (0-based)',
              description: 'Zero-based Modbus start address (0-65535).',
              minimum: 0,
              maximum: 65535,
              default: 0,
            },
            quantity: {
              type: 'integer',
              title: 'Register Count',
              description: 'Number of registers/coils to read (1-125).',
              minimum: 1,
              maximum: 125,
              default: 2,
            },
          },
          ['host', 'startAddress']
        ),
      };
    }
  }

  // 2. Project creation missing id, name, or target hardware model
  if (targetTool === 'haiwell_project_create') {
    const hasId = typeof targetArgs.id === 'string' && /^[a-z0-9_-]{3,48}$/.test(targetArgs.id.trim());
    const hasName = typeof targetArgs.name === 'string' && targetArgs.name.trim().length >= 2;
    const hasHw = typeof targetArgs.targetHardware === 'string' && targetArgs.targetHardware.trim().length > 0;
    if (!hasId || !hasName || !hasHw) {
      const resp = ctx.inputResponses['haiwell_project_setup'];
      if (resp) {
        if (resp.action !== 'accept') {
          return cancelledOutcome(rawArgs, 'Project creation cancelled by user.');
        }
        const c = resp.content ?? {};
        const resolvedName =
          typeof c.name === 'string' && c.name.trim()
            ? c.name.trim()
            : typeof targetArgs.name === 'string'
              ? targetArgs.name.trim()
              : '';
        const slugFromName = resolvedName
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 48);
        const resolvedId =
          typeof c.id === 'string' && /^[a-z0-9_-]{3,48}$/.test(c.id.trim())
            ? c.id.trim()
            : hasId
              ? String(targetArgs.id).trim()
              : slugFromName.length >= 3
                ? slugFromName
                : `prj_${slugFromName || 'scada'}`;
        const merged: Record<string, unknown> = {
          ...targetArgs,
          id: resolvedId,
          ...(resolvedName ? { name: resolvedName } : {}),
          ...(typeof c.targetHardware === 'string' ? { targetHardware: c.targetHardware } : {}),
          ...(typeof c.description === 'string' ? { description: c.description } : {}),
        };
        if (typeof merged.id === 'string' && typeof merged.name === 'string' && typeof merged.targetHardware === 'string') {
          return { action: 'proceed', mergedArgs: applyMerged(merged) };
        }
      }
      return {
        action: 'elicit',
        mergedArgs: rawArgs,
        inputRequiredResult: buildFormElicitation(
          'haiwell_project_setup',
          'Specify the new Haiwell SCADA project ID, name, and target HMI/SCADA hardware.',
          {
            id: {
              type: 'string',
              title: 'Project ID (slug)',
              description:
                'Lowercase alphanumeric, dash, or underscore (3-48 chars, e.g. chiller_line2). Optional — auto-generated from name if omitted.',
              minLength: 3,
              maxLength: 48,
            },
            name: {
              type: 'string',
              title: 'Project Name',
              description: 'Descriptive plant or machine project name (e.g. Chiller_Plant_Line2).',
              minLength: 2,
              maxLength: 120,
            },
            targetHardware: {
              type: 'string',
              title: 'Target Hardware',
              description: 'Haiwell HMI panel, CBOX, or PC SCADA target.',
              enum: [
                'CLOUD_HMI_C10',
                'CLOUD_HMI_C7',
                'CLOUD_HMI_B10',
                'CLOUD_HMI_B7',
                'CLOUD_HMI_A10_PRO',
                'CLOUD_HMI_D10_PRO',
                'CLOUD_BOX_CBOX',
                'PC_SCADA',
                'IPC_SCADA',
              ],
              default: 'CLOUD_HMI_C10',
            },
            description: {
              type: 'string',
              title: 'Engineering Notes',
              description: 'Optional process or line description.',
              maxLength: 240,
            },
          },
          ['name', 'targetHardware']
        ),
      };
    }
  }

  return { action: 'proceed', mergedArgs: rawArgs };
}

/**
 * Shared 2026-07-28 MRTR pre-call interceptor for both HTTP and stdio transports.
 * Returns an immediate JSON-RPC response when eliciting/cancelling, or updated args to dispatch.
 */
export function handle2026PreCall(
  msg: Record<string, unknown>,
  normalizedArgs: Record<string, unknown>,
  ctx: McpRequestContext
): { immediateResponse: Record<string, unknown> } | { mergedArgs: Record<string, unknown> } {
  const params = asRecord(msg.params);
  if (!ctx.is2026 || typeof params?.name !== 'string') {
    return { mergedArgs: normalizedArgs };
  }
  const elicit = evaluatePreCallElicitation(params.name, normalizedArgs, ctx);
  if (elicit.action === 'elicit' && elicit.inputRequiredResult) {
    return {
      immediateResponse: {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        result: elicit.inputRequiredResult,
      },
    };
  }
  if (elicit.action === 'cancelled') {
    return {
      immediateResponse: decorate2026JsonRpcResponse(
        {
          jsonrpc: '2.0',
          id: msg.id ?? null,
          result: {
            isError: false,
            content: [{ type: 'text', text: elicit.cancelMessage ?? 'Action cancelled.' }],
            structuredContent: { ok: false, cancelled: true, message: elicit.cancelMessage },
          },
        },
        ctx.protocolVersion
      ),
    };
  }
  return { mergedArgs: elicit.mergedArgs };
}

/**
 * Stateless MRTR URL-Mode Elicitation for sensitive out-of-band OT human approvals.
 * Complies with 2026-07-28 security rules: sensitive approval credentials NEVER travel
 * through form mode or the MCP client — operators approve out-of-band via URL.
 */
export function evaluatePostCallUrlElicitation(
  toolResult: Record<string, unknown>,
  ctx: McpRequestContext,
  baseUrl?: string
): InputRequiredResult | null {
  if (!ctx.supportsUrlElicitation) return null;
  const data = asRecord(toolResult.data);
  if (!data) return null;

  const handoff = asRecord(data.hardwareDeployHandoff);
  const challenge =
    asRecord(data.challenge) ??
    asRecord(handoff?.challenge) ??
    asRecord(data.approvalChallenge) ??
    asRecord(data.pendingApprovalChallenge);
  const challengeId =
    typeof challenge?.challengeId === 'string'
      ? challenge.challengeId
      : typeof data.challengeId === 'string'
        ? data.challengeId
        : undefined;
  const challengeStatus = typeof challenge?.status === 'string' ? challenge.status.toUpperCase() : '';
  const dataStatus = typeof data.status === 'string' ? data.status.toUpperCase() : '';
  const explicitRequired =
    data.requiresHumanApproval === true ||
    data.awaitingHumanApproval === true ||
    handoff?.requiresHumanApproval === true;
  const statusPending =
    challengeStatus === 'PENDING' ||
    dataStatus.includes('APPROVAL') ||
    dataStatus.includes('PENDING');
  // Do NOT re-trigger elicitation for already approved/consumed/rejected challenges
  const alreadyFinalized =
    challengeStatus === 'APPROVED' ||
    challengeStatus === 'CONSUMED' ||
    challengeStatus === 'REJECTED' ||
    challengeStatus === 'EXPIRED' ||
    handoff?.authorized === true;

  const requiresApproval = Boolean(challengeId) && !alreadyFinalized && (explicitRequired || statusPending);

  if (!requiresApproval || !challengeId) return null;

  const normalizedBase = (baseUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
  const approvalUrl = `${normalizedBase}/api/approvals/${encodeURIComponent(challengeId)}`;

  return {
    resultType: 'inputRequired',
    inputRequests: {
      haiwell_ot_human_approval: {
        method: 'elicitation/create',
        params: {
          mode: 'url',
          elicitationId: challengeId,
          url: approvalUrl,
          message:
            `Physical OT action requires out-of-band operator approval (challenge ${challengeId}). ` +
            'Complete approval out-of-band with your operator credentials, then retry with the issued single-use approvalToken.',
        },
      },
    },
    _meta: {
      ...buildServerInfoMeta(),
      'io.haiwell/challengeId': challengeId,
      'io.haiwell/approvalEndpoint': approvalUrl,
    },
  };
}

/**
 * Shared 2026-07-28 post-call transformer for both HTTP and stdio transports:
 * swaps pending OT approval results into URL-mode `inputRequired`, otherwise decorates result metadata.
 */
export function finalize2026Result(
  parsed: unknown,
  ctx: McpRequestContext,
  baseUrl?: string
): unknown {
  const msg = asRecord(parsed);
  const resObj = asRecord(msg?.result);
  const structured = asRecord(resObj?.structuredContent);
  if (msg && structured) {
    const urlElicit = evaluatePostCallUrlElicitation(structured, ctx, baseUrl);
    if (urlElicit) {
      return {
        jsonrpc: '2.0',
        id: msg.id ?? null,
        result: urlElicit,
      };
    }
  }
  return decorate2026JsonRpcResponse(parsed, ctx.protocolVersion);
}

export function isVisualHmiTool(toolName: string): boolean {
  return VISUAL_HMI_TOOL_NAMES.has(toolName);
}

export function resolveVisualUiMeta(
  rpcToolName: string,
  args?: Record<string, unknown>
): Record<string, unknown> | undefined {
  const effectiveTool =
    rpcToolName === 'haiwell_call' && typeof args?.tool === 'string' ? args.tool : rpcToolName;
  if (!isVisualHmiTool(effectiveTool)) return undefined;
  return {
    ui: {
      resourceUri: HMI_PREVIEW_APP_URI,
    },
  };
}
