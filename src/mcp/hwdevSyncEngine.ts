/**
 * Bidirectional .hwdev Project Sync, Semantic Pre-Deploy Diff Engine,
 * and Versioned Release/Rollback Bundle Packager.
 *
 * - Converts a schema-introspected HwdevInspectSnapshot (produced by Haiwell 3.50.x
 *   32-bit .NET headless reader or provided offline) into a first-class HaiwellProject.
 * - Computes deterministic semantic diffs (devices, variables, screens, tasks, events,
 *   alarms) with risk classification before touching disk.
 * - Builds versioned release + rollback packages with SHA-256 artifact manifests.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { slugifyId } from './tools/shared';
import type {
  AlarmDefinition,
  DeviceConfig,
  EventTriggerRule,
  FatSuiteResult,
  HaiwellProject,
  HaiwellScript,
  HmiScreen,
  HwdevInspectSnapshot,
  HwdevSemanticDiffResult,
  ReleaseBundleManifest,
  SemanticDiffItem,
  TagDefinition,
} from './types';

/**
 * Hydrates a HaiwellProject in the MCP workspace from a decrypted HwdevInspectSnapshot.
 * Preserves existing device bindings, full tag names, screens, scripts, events, and alarms.
 */
export function buildProjectFromHwdevSnapshot(
  snapshot: HwdevInspectSnapshot,
  options?: { projectId?: string; projectName?: string }
): HaiwellProject {
  const now = new Date().toISOString();
  const baseName = options?.projectName?.trim() || snapshot.projectName || path.basename(snapshot.hwdevPath, '.hwdev') || 'Imported_Hwdev_Project';
  const projectId = options?.projectId?.trim() || `prj_${slugifyId(baseName, 'hwdev_import')}`;

  const devices: DeviceConfig[] = snapshot.devices.map((d, idx) => ({
    id: d.id || `dev_${slugifyId(d.name, `plc_${idx + 1}`)}`,
    name: d.name || `Device_${idx + 1}`,
    protocol: d.protocol ?? 'MODBUS_TCP',
    transport: d.transport ?? 'TCP',
    ...(d.transport === 'RTU'
      ? {
          serialPort: d.serialPort ?? 'COM2',
          baudRate: d.baudRate ?? 9600,
          dataBits: d.dataBits ?? 8,
          stopBits: d.stopBits ?? 1,
          parity: d.parity ?? 'NONE',
        }
      : {
          host: d.host,
          port: d.port ?? (d.transport === 'TCP' ? 502 : undefined),
        }),
    stationId: Number.isFinite(d.stationId) ? d.stationId : 1,
    pollIntervalMs: d.pollIntervalMs ?? d.normalSpeedMs ?? 300,
    timeoutMs: d.timeoutMs ?? 1500,
    retryCount: d.retryCount ?? 3,
    initErrorCount: d.initErrorCount,
    intervalOfCommMs: d.intervalOfCommMs,
    tryIntervalMs: d.tryIntervalMs,
    highSpeedMs: d.highSpeedMs,
    normalSpeedMs: d.normalSpeedMs,
    lowSpeedMs: d.lowSpeedMs,
    blockLength: d.blockLength,
    byteOrder: d.byteOrder ?? 'CDAB',
    enabled: true,
  }));

  const deviceIdByName = new Map<string, string>();
  for (const dev of devices) {
    deviceIdByName.set(dev.name.toLowerCase(), dev.id);
  }

  const tags: Record<string, TagDefinition> = {};
  for (const v of snapshot.variables) {
    const safeName = v.name.trim();
    if (!safeName || safeName.startsWith('$')) continue;
    const key = Object.prototype.hasOwnProperty.call(tags, safeName)
      ? `${slugifyId(v.deviceName || 'grp', 'v')}_${safeName}`
      : safeName;
    const devId = v.deviceName ? deviceIdByName.get(v.deviceName.toLowerCase()) : undefined;
    const defaultVal =
      v.initValue !== undefined
        ? v.initValue
        : v.dataType === 'BOOL'
          ? false
          : v.dataType === 'STRING'
            ? ''
            : 0;
    tags[key] = {
      name: key,
      scope: devId ? 'PLC' : v.scope,
      deviceId: devId,
      address: v.address || undefined,
      dataType: v.dataType,
      access: v.access,
      description: v.description || (v.fullName && v.fullName !== key ? `Imported from ${v.fullName}` : undefined),
      safetyClass: 'SIL0',
      requiresInterlock: false,
      alwaysCollect: v.alwaysCollect,
      currentValue: defaultVal,
      quality: 'GOOD',
      updatedAt: now,
    };
  }

  const resW = snapshot.projectResolution?.width ?? 1024;
  const resH = snapshot.projectResolution?.height ?? 600;

  const screens: HmiScreen[] = snapshot.windows.map((w, idx) => ({
    id: `scr_${w.windowId || idx + 1}_${slugifyId(w.name, `win_${idx + 1}`)}`,
    name: w.name || `Window_${w.windowId || idx + 1}`,
    width: w.width ?? resW,
    height: w.height ?? resH,
    layoutStandard: 'ISA_101_HIGH_PERFORMANCE',
    themeId: 'ISA_101_LIGHT',
    backgroundColor: '#F1F5F9',
    autoScaleMobile: true,
    autoScaleWeb: true,
    ...(w.alwaysCache !== undefined ? { alwaysCache: w.alwaysCache } : {}),
    widgets: [],
    pipes: [],
    createdAt: now,
  }));

  const scripts: HaiwellScript[] = snapshot.tasks.map((t, idx) => ({
    id: `scr_task_${t.id || idx + 1}`,
    name: t.name || `Task_${idx + 1}`,
    trigger: 'CYCLIC',
    intervalMs: 1000,
    code: t.script ?? '',
    referencedTags: [],
    validated: false,
    updatedAt: now,
  }));

  const eventTriggers: EventTriggerRule[] = snapshot.events.map((ev, idx) => ({
    id: `evt_${ev.id || idx + 1}`,
    name: ev.name || `Event_${idx + 1}`,
    sourceTag: ev.sourceTag || Object.keys(tags)[0] || 'Trigger_Tag',
    condition: 'RISING_EDGE',
    actionType: 'RUN_SCRIPT',
    targetId: scripts[0]?.id ?? 'default_task',
    enabled: true,
  }));

  const alarms: AlarmDefinition[] = snapshot.alarms.map((a, idx) => ({
    id: a.id || `alm_imp_${idx + 1}`,
    name: a.name || `Imported Alarm ${idx + 1}`,
    tagName: a.tagName,
    condition: a.condition,
    threshold: a.threshold,
    deadband: 0,
    delayOnMs: 0,
    delayOffMs: 0,
    priority: a.priority,
    group: 'IMPORTED',
    messageTemplate: a.message || `${a.name} triggered on {tagName}={value}`,
    channels: ['SCREEN_POPUP'],
    enabled: true,
  }));

  const startupScreen = snapshot.startupWindowId
    ? screens.find((s) => s.id.startsWith(`scr_${snapshot.startupWindowId}_`)) ?? screens[0]
    : screens[0];

  return {
    id: projectId,
    name: baseName,
    version: '1.0.0',
    revision: 1,
    targetHardware: snapshot.targetHardware ?? 'PC_SCADA',
    resolution: { width: resW, height: resH },
    defaultLanguage: 'en-US',
    cloudEnabled: true,
    networkProjectEnabled: true,
    networkProjectPort: 8888,
    startupScreenId: startupScreen?.id,
    ...(snapshot.winCache !== undefined ? { winCache: snapshot.winCache } : {}),
    hwdevFileName: path.basename(snapshot.hwdevPath) || `${projectId}.hwdev`,
    createdAt: now,
    updatedAt: now,
    devices,
    transparentTunnel: null,
    tags,
    pous: [],
    screens,
    faceplates: [],
    scripts,
    eventTriggers,
    webhooks: [],
    alarms,
    alarmHistory: [],
    mqtt: {
      mode: 'EXTERNAL_BROKER',
      brokerUri: 'mqtts://localhost:8883',
      clientId: `${projectId}_mqtt`,
      keepAliveSec: 60,
      cleanSession: true,
      tlsEnabled: true,
      sslBits: 128,
      proxyEnabled: false,
      bindings: [],
    },
    opcua: {
      role: 'SERVER',
      endpointUrl: `opc.tcp://localhost:4840/haiwell/${projectId}`,
      namespaceUri: `urn:haiwell:scada:${projectId}`,
      namespaceIndex: 2,
      securityPolicy: 'Basic256Sha256',
      securityMode: 'SignAndEncrypt',
      authMode: 'Username',
      publishingIntervalMs: 500,
      nodes: [],
    },
    recipes: [],
    trends: [],
    dataGroups: [],
    dataLinks: [],
    dataReportingServers: [],
    cloudMonitor: {
      enabled: false,
      platform: 'HAIWELL_CLOUD',
      machineCode: '',
      networkProjectPort: 8888,
      webScadaEnabled: true,
      mobileAppEnabled: true,
      remoteAlarmPushEnabled: true,
      monitoredTags: [],
    },
    schedules: [],
    reports: [],
    operationRecordPolicy: {
      enabled: true,
      recordLogins: true,
      recordVariableWrites: true,
      recordScreenChanges: true,
      recordRecipeTransfers: true,
      recordAlarmAcks: true,
      retentionDays: 180,
      maxRecords: 100000,
      storageTarget: 'LOCAL_SQLITE',
    },
    fonts: [],
    rfid: {
      enabled: false,
      transport: 'USB_HID',
      portOrHost: 'USB0',
      autoLoginEnabled: false,
      autoLogoutOnRemoveSec: 30,
      cards: [],
    },
    shapeLibrary: [],
    peripherals: [],
    cameras: [],
    audioClips: [],
    translations: {},
    security: {
      sslBits: 128,
      abKeyEnabled: true,
      requireInterlockForOutputs: true,
      auditTrailEnabled: true,
      userGroups: [],
    },
    auditLog: [
      {
        id: `aud_hwdev_${Date.now()}`,
        timestamp: now,
        actor: 'mcp-agent',
        action: 'PROJECT_IMPORTED_HWDEV',
        target: snapshot.hwdevPath,
        outcome: 'ALLOWED',
        detail: `Imported .hwdev project "${baseName}" (${devices.length} devices, ${Object.keys(tags).length} tags, ${screens.length} screens, ${scripts.length} tasks, ${alarms.length} alarms).`,
      },
    ],
  };
}

/**
 * Computes a deterministic semantic pre-deploy diff between the workspace HaiwellProject
 * and an existing .hwdev snapshot (devices, variables, screens, tasks, events, alarms).
 */
export function computeSemanticHwdevDiff(
  project: HaiwellProject,
  hwdevSnapshot: HwdevInspectSnapshot
): HwdevSemanticDiffResult {
  const items: SemanticDiffItem[] = [];

  const diffByName = <TExisting, TDesired>(
    entityType: SemanticDiffItem['entityType'],
    existingList: TExisting[],
    desiredList: TDesired[],
    getExistingName: (e: TExisting) => string,
    getDesiredName: (d: TDesired) => string,
    onAdded: (d: TDesired) => Omit<SemanticDiffItem, 'entityType' | 'change'>,
    onCompare: ((existing: TExisting, desired: TDesired) => Omit<SemanticDiffItem, 'entityType' | 'change'> | null) | null,
    onRemoved: (e: TExisting) => Omit<SemanticDiffItem, 'entityType' | 'change'>
  ) => {
    const targetMap = new Map(existingList.map((e) => [getExistingName(e).toLowerCase(), e]));
    const desiredMap = new Map(desiredList.map((d) => [getDesiredName(d).toLowerCase(), d]));
    for (const [k, d] of desiredMap) {
      const existing = targetMap.get(k);
      if (!existing) {
        items.push({ entityType, change: 'ADDED', ...onAdded(d) });
      } else if (onCompare) {
        const mod = onCompare(existing, d);
        if (mod) items.push({ entityType, change: 'MODIFIED', ...mod });
      }
    }
    for (const [k, e] of targetMap) {
      if (!desiredMap.has(k)) {
        items.push({ entityType, change: 'REMOVED', ...onRemoved(e) });
      }
    }
  };

  // 1. Devices
  diffByName(
    'device',
    hwdevSnapshot.devices,
    project.devices,
    (d) => d.name,
    (d) => d.name,
    (d) => ({
      key: d.name,
      details: `Add ${d.protocol} (${d.transport} ${d.host ?? d.serialPort ?? ''}:${d.port ?? ''}, station ${d.stationId})`,
      risk: 'MEDIUM',
    }),
    (existing, d) => {
      const diffs: string[] = [];
      if (existing.transport !== d.transport) diffs.push(`transport ${existing.transport} -> ${d.transport}`);
      if (d.transport === 'RTU') {
        if ((existing.serialPort ?? '') !== (d.serialPort ?? '')) diffs.push(`serialPort ${existing.serialPort ?? 'none'} -> ${d.serialPort ?? 'none'}`);
        if (existing.baudRate !== undefined && d.baudRate !== undefined && existing.baudRate !== d.baudRate) {
          diffs.push(`baudRate ${existing.baudRate} -> ${d.baudRate}`);
        }
      } else {
        if ((existing.host ?? '') !== (d.host ?? '')) diffs.push(`host ${existing.host ?? 'none'} -> ${d.host ?? 'none'}`);
        if ((existing.port ?? 502) !== (d.port ?? 502)) diffs.push(`port ${existing.port ?? 502} -> ${d.port ?? 502}`);
      }
      if (existing.stationId !== d.stationId) diffs.push(`stationId ${existing.stationId} -> ${d.stationId}`);
      if (existing.protocol !== d.protocol) diffs.push(`protocol ${existing.protocol} -> ${d.protocol}`);
      if (d.timeoutMs !== undefined && existing.timeoutMs !== undefined && existing.timeoutMs !== d.timeoutMs) {
        diffs.push(`timeoutMs ${existing.timeoutMs} -> ${d.timeoutMs}`);
      }
      if (d.initErrorCount !== undefined && existing.initErrorCount !== undefined && existing.initErrorCount !== d.initErrorCount) {
        diffs.push(`initErrorCount ${existing.initErrorCount} -> ${d.initErrorCount}`);
      }
      if (d.intervalOfCommMs !== undefined && existing.intervalOfCommMs !== undefined && existing.intervalOfCommMs !== d.intervalOfCommMs) {
        diffs.push(`intervalOfCommMs ${existing.intervalOfCommMs} -> ${d.intervalOfCommMs}`);
      }
      if (d.tryIntervalMs !== undefined && existing.tryIntervalMs !== undefined && existing.tryIntervalMs !== d.tryIntervalMs) {
        diffs.push(`tryIntervalMs ${existing.tryIntervalMs} -> ${d.tryIntervalMs}`);
      }
      if (d.highSpeedMs !== undefined && existing.highSpeedMs !== undefined && existing.highSpeedMs !== d.highSpeedMs) {
        diffs.push(`highSpeedMs ${existing.highSpeedMs} -> ${d.highSpeedMs}`);
      }
      return diffs.length > 0 ? { key: d.name, details: diffs.join('; '), risk: 'HIGH' } : null;
    },
    (d) => ({
      key: d.name,
      details: `Device "${d.name}" exists in .hwdev but not in workspace project`,
      risk: 'HIGH',
    })
  );

  // 2. Variables / Tags
  diffByName(
    'variable',
    hwdevSnapshot.variables.filter((v) => !v.name.startsWith('$')),
    Object.values(project.tags),
    (v) => v.name,
    (t) => t.name,
    (t) => ({
      key: t.name,
      details: `Add ${t.scope} ${t.dataType} (${t.address ?? 'internal'}, ${t.access})`,
      risk: t.safetyClass === 'SIL2' || t.safetyClass === 'SIL3' ? 'HIGH' : 'LOW',
    }),
    (existing, t) => {
      const diffs: string[] = [];
      if (existing.dataType !== t.dataType) diffs.push(`type ${existing.dataType} -> ${t.dataType}`);
      if ((existing.address ?? '').toUpperCase() !== (t.address ?? '').toUpperCase()) {
        diffs.push(`address ${existing.address ?? 'none'} -> ${t.address ?? 'none'}`);
      }
      if (existing.access !== t.access) diffs.push(`access ${existing.access} -> ${t.access}`);
      return diffs.length > 0
        ? { key: t.name, details: diffs.join('; '), risk: t.scope === 'PLC' ? 'HIGH' : 'MEDIUM' }
        : null;
    },
    (v) => ({
      key: v.fullName || v.name,
      details: `Variable "${v.fullName || v.name}" exists in .hwdev but not in workspace`,
      risk: v.scope === 'PLC' ? 'HIGH' : 'MEDIUM',
    })
  );

  // 3. Screens / Windows
  diffByName(
    'screen',
    hwdevSnapshot.windows,
    project.screens,
    (w) => w.name,
    (s) => s.name,
    (s) => ({
      key: s.name,
      details: `Add screen ${s.width}x${s.height} (${s.widgets.length} widgets)`,
      risk: 'LOW',
    }),
    (existing, s) =>
      s.widgets.length > 0 && existing.widgetCount !== undefined && existing.widgetCount !== s.widgets.length
        ? { key: s.name, details: `Widget count ${existing.widgetCount} -> ${s.widgets.length}`, risk: 'LOW' }
        : null,
    (w) => ({
      key: w.name,
      details: `Window #${w.windowId} ("${w.name}") exists in .hwdev but not in workspace`,
      risk: w.windowId === 1 ? 'HIGH' : 'MEDIUM',
    })
  );

  // 4. Tasks / Scripts
  diffByName(
    'task',
    hwdevSnapshot.tasks,
    project.scripts,
    (t) => t.name,
    (s) => s.name,
    (s) => ({
      key: s.name,
      details: `Add ${s.trigger} script task (${s.code.length} chars)`,
      risk: 'MEDIUM',
    }),
    (existing, s) =>
      (existing.script ?? '').trim() !== (s.code ?? '').trim()
        ? {
            key: s.name,
            details: `Script body changed (${(existing.script ?? '').length} -> ${(s.code ?? '').length} chars)`,
            risk: 'MEDIUM',
          }
        : null,
    (t) => ({
      key: t.name,
      details: `Task "${t.name}" exists in .hwdev but not in workspace`,
      risk: 'MEDIUM',
    })
  );

  // 5. Event Triggers
  diffByName(
    'event',
    hwdevSnapshot.events,
    project.eventTriggers,
    (e) => e.name,
    (e) => e.name,
    (e) => ({
      key: e.name,
      details: `Add trigger ${e.sourceTag} (${e.condition}) -> ${e.actionType}:${e.targetId}`,
      risk: 'MEDIUM',
    }),
    null,
    (e) => ({
      key: e.name,
      details: `Event "${e.name}" exists in .hwdev but not in workspace`,
      risk: 'MEDIUM',
    })
  );

  // 6. Alarms
  diffByName(
    'alarm',
    hwdevSnapshot.alarms,
    project.alarms,
    (a) => a.name,
    (a) => a.name,
    (a) => ({
      key: a.name,
      details: `Add P${a.priority} ${a.condition} alarm on ${a.tagName} @ ${a.threshold}`,
      risk: a.priority === 1 ? 'HIGH' : 'LOW',
    }),
    (existing, a) =>
      existing.threshold !== a.threshold || existing.condition !== a.condition || existing.priority !== a.priority
        ? {
            key: a.name,
            details: `Alarm spec changed (${existing.condition}@${existing.threshold} P${existing.priority} -> ${a.condition}@${a.threshold} P${a.priority})`,
            risk: 'HIGH',
          }
        : null,
    (a) => ({
      key: a.name,
      details: `Alarm "${a.name}" exists in .hwdev but not in workspace`,
      risk: a.priority === 1 ? 'HIGH' : 'MEDIUM',
    })
  );

  const byEntity: HwdevSemanticDiffResult['summary']['byEntity'] = {
    device: { added: 0, modified: 0, removed: 0 },
    variable: { added: 0, modified: 0, removed: 0 },
    screen: { added: 0, modified: 0, removed: 0 },
    task: { added: 0, modified: 0, removed: 0 },
    event: { added: 0, modified: 0, removed: 0 },
    alarm: { added: 0, modified: 0, removed: 0 },
  };
  let added = 0;
  let modified = 0;
  let removed = 0;
  let highRiskChanges = 0;

  for (const item of items) {
    if (item.change === 'ADDED') {
      added++;
      byEntity[item.entityType].added++;
    } else if (item.change === 'MODIFIED') {
      modified++;
      byEntity[item.entityType].modified++;
    } else {
      removed++;
      byEntity[item.entityType].removed++;
    }
    if (item.risk === 'HIGH') highRiskChanges++;
  }

  const recommendedActions: string[] = [];
  if (items.length === 0) {
    recommendedActions.push('Workspace and target .hwdev are semantically aligned — no deployment needed.');
  } else {
    recommendedActions.push('Create a .hwdev.bak backup snapshot before executing headless sync.');
    if (highRiskChanges > 0) {
      recommendedActions.push(
        `Review ${highRiskChanges} HIGH-risk change(s) (PLC device/address, startup screen, or P1 alarm mutations) and run haiwell_fat_suite_run before rollout.`
      );
    }
    if (byEntity.variable.modified > 0 || byEntity.device.modified > 0) {
      recommendedActions.push('Run haiwell_plc_loop_check against the bench PLC to confirm updated register offsets and byte order.');
    }
  }

  const diffSha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify({ projectId: project.id, hwdevPath: hwdevSnapshot.hwdevPath, items }))
    .digest('hex');

  return {
    projectId: project.id,
    hwdevPath: hwdevSnapshot.hwdevPath,
    hasChanges: items.length > 0,
    summary: {
      added,
      modified,
      removed,
      highRiskChanges,
      byEntity,
    },
    items,
    recommendedActions,
    diffSha256,
  };
}

/**
 * Validates that a requested output directory stays inside an allowed base root
 * (HAIWELL_WORKSPACE_DIR or process.cwd() / os.tmpdir()) using canonical path.resolve + path.sep.
 */
export function resolveContainedOutputDir(requestedDir: string, allowedBaseDir?: string): string {
  const clean = requestedDir.trim();
  if (!clean || clean.includes('\0')) {
    throw new Error('INVALID_OUTPUT_DIR: Output directory path is empty or contains null bytes.');
  }
  const baseRoot = path.resolve(
    allowedBaseDir ?? process.env.HAIWELL_WORKSPACE_DIR ?? process.cwd()
  );
  const resolved = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(baseRoot, clean);
  if (resolved !== baseRoot && !resolved.startsWith(baseRoot + path.sep)) {
    throw new Error(
      `OUTPUT_DIR_OUTSIDE_WORKSPACE: Resolved path "${resolved}" escapes allowed root "${baseRoot}".`
    );
  }
  return resolved;
}

/**
 * Assembles a versioned release + rollback bundle with deterministic SHA-256 manifest.
 */
export function buildVersionedReleasePackage(params: {
  project: HaiwellProject;
  hwExportXml: string;
  hwExportFileName: string;
  safetyAudit: { deploymentReady: boolean; [key: string]: unknown };
  fatResult?: FatSuiteResult;
  diffResult?: HwdevSemanticDiffResult;
  outputDir?: string;
  allowedBaseDir?: string;
  writeToDisk?: boolean;
}): { manifest: ReleaseBundleManifest; contentSha256: string; writtenDir?: string; files: Record<string, string> } {
  const createdAt = new Date().toISOString();
  const safeId = slugifyId(params.project.id, 'project');
  const projectSnapshotJson = JSON.stringify(params.project, null, 2);
  const contentSha256 = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        projectId: params.project.id,
        projectRevision: params.project.revision,
        hwExportFileName: params.hwExportFileName,
        hwExportSha256: crypto.createHash('sha256').update(params.hwExportXml, 'utf8').digest('hex'),
        projectSnapshotSha256: crypto.createHash('sha256').update(projectSnapshotJson, 'utf8').digest('hex'),
        safetyAuditReady: Boolean(params.safetyAudit.deploymentReady),
        fatCertificateSha256: params.fatResult?.certificateSha256 ?? null,
        diffSha256: params.diffResult?.diffSha256 ?? null,
      })
    )
    .digest('hex');
  const releaseId = `rel_${safeId}_r${params.project.revision}_${contentSha256.slice(0, 12)}`;

  const rollbackScript = [
    `# Automated Rollback Script for Release ${releaseId}`,
    `$ErrorActionPreference = 'Stop'`,
    `param(`,
    `  [Parameter(Mandatory=$true)][string]$HwdevPath`,
    `)`,
    `$backupPath = "$HwdevPath.bak"`,
    `if (-not (Test-Path $backupPath)) {`,
    `  throw "Backup snapshot not found at $backupPath"`,
    `}`,
    `Copy-Item -Path $backupPath -Destination $HwdevPath -Force`,
    `Write-Output "Restored $HwdevPath from $backupPath (release ${releaseId} rolled back)."`,
  ].join('\n');

  const files: Record<string, string> = {
    [params.hwExportFileName]: params.hwExportXml,
    'project_snapshot.json': projectSnapshotJson,
    'safety_audit.json': JSON.stringify(params.safetyAudit, null, 2),
    'rollback_hwdev.ps1': rollbackScript,
  };

  if (params.fatResult) {
    files['fat_commissioning_report.md'] = params.fatResult.markdownReport;
    files['fat_commissioning_report.json'] = JSON.stringify(params.fatResult, null, 2);
  }
  if (params.diffResult) {
    files['hwdev_semantic_diff.json'] = JSON.stringify(params.diffResult, null, 2);
  }

  const roleFor = (fileName: string): ReleaseBundleManifest['artifacts'][number]['role'] => {
    if (fileName.endsWith('.hwExport')) return 'HWEXPORT_XML';
    if (fileName.startsWith('fat_')) return 'FAT_REPORT';
    if (fileName.includes('diff')) return 'SEMANTIC_DIFF';
    if (fileName.includes('safety_audit')) return 'SAFETY_AUDIT';
    if (fileName.endsWith('.ps1')) return 'ROLLBACK_SCRIPT';
    return 'PROJECT_JSON';
  };

  const artifacts: ReleaseBundleManifest['artifacts'] = Object.entries(files).map(([rel, content]) => ({
    relativePath: rel,
    sha256: crypto.createHash('sha256').update(content, 'utf8').digest('hex'),
    bytes: Buffer.byteLength(content, 'utf8'),
    role: roleFor(rel),
  }));

  const bundleSha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify(artifacts))
    .digest('hex');

  const manifest: ReleaseBundleManifest = {
    releaseId,
    projectId: params.project.id,
    projectName: params.project.name,
    projectVersion: params.project.version,
    projectRevision: params.project.revision,
    targetHardware: params.project.targetHardware,
    createdAt,
    artifacts,
    bundleSha256,
    safetyAuditReady: Boolean(params.safetyAudit.deploymentReady),
    fatPassed: params.fatResult ? params.fatResult.overallPassed : null,
    rollbackInstructions: [
      `1. Verify bundle SHA-256: ${bundleSha256}`,
      `2. Prior to applying ${params.hwExportFileName}, confirm <project>.hwdev.bak exists.`,
      `3. To roll back on Windows: powershell -File rollback_hwdev.ps1 -HwdevPath "<path-to-project.hwdev>"`,
      `4. Re-compile .hwrun from restored .hwdev before pushing to target HMI (${params.project.targetDownloadIp ?? 'target IP'}).`,
    ],
  };

  files['release_manifest.json'] = JSON.stringify(manifest, null, 2);

  let writtenDir: string | undefined;
  if (params.writeToDisk && params.outputDir) {
    const safeBase = resolveContainedOutputDir(params.outputDir, params.allowedBaseDir);
    const releaseDir = path.resolve(safeBase, releaseId);
    if (!releaseDir.startsWith(safeBase + path.sep)) {
      throw new Error('INVALID_RELEASE_DIR: Release directory escaped output root.');
    }
    fs.mkdirSync(releaseDir, { recursive: true });
    for (const [rel, content] of Object.entries(files)) {
      const targetPath = path.resolve(releaseDir, path.basename(rel));
      if (!targetPath.startsWith(releaseDir + path.sep)) {
        throw new Error(`INVALID_ARTIFACT_NAME: Artifact "${rel}" escaped release dir.`);
      }
      fs.writeFileSync(targetPath, content, 'utf8');
    }
    writtenDir = releaseDir;
  }

  return { manifest, contentSha256, writtenDir, files };
}
