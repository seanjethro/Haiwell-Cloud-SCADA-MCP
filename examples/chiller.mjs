// Run with "npm run demo". This is an MCP client, using only the built-in sample project.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'chiller-demo', version: '1.0.0' });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['dist/cli.js', '--stdio', '--profile', 'gateway'],
  // Keep the demo in memory even if the checkout has a configured .env.
  env: { HAIWELL_WORKSPACE_DIR: '', HAIWELL_LIVE_PLC_ALLOWLIST: '' },
});

async function call(tool, args = {}) {
  const result = await client.callTool({
    name: 'haiwell_call',
    arguments: { tool, args: { projectId: 'prj_chiller_plant_01', ...args } },
  });
  if (result.isError || !result.structuredContent?.ok) {
    throw new Error(`${tool}: ${JSON.stringify(result.content)}`);
  }
  return result.structuredContent.data;
}

// The gateway returns receipts for large files. Retrieve and verify the original bytes.
async function readArtifact(receipt) {
  const { contents } = await client.readResource({ uri: receipt.resourceUri });
  const [part] = contents;
  const bytes = 'blob' in part ? Buffer.from(part.blob, 'base64') : Buffer.from(part.text);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), receipt.sha256);
  return bytes;
}

try {
  await client.connect(transport);
  const layout = await call('haiwell_hmi_spatial_verify', {
    screenId: 'scr_chiller_overview',
    includeSvg: true,
  });
  assert.ok(layout.valid, JSON.stringify(layout.validation));
  const svg = await readArtifact(layout.svg);
  assert.match(svg.toString(), /<svg\b/);
  console.log(`Layout OK · ${layout.widgetCount} widgets · ${layout.minPairwiseClearancePx} px minimum clearance`);

  const exported = await call('haiwell_project_export_hwexport');
  const xml = await readArtifact(exported.xml);
  assert.match(xml.toString(), /<HwExportModel\b[\s\S]+<\/HwExportModel>/);
  assert.deepEqual(exported.warnings, []);
  console.log(`XML OK · ${exported.screensExported} screen · ${exported.variablesBound} bound variables`);

  const dossier = await call('haiwell_project_export_pdf');
  const pdf = await readArtifact(dossier.artifact);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  console.log(`PDF OK · ${dossier.pageCount} pages · ${dossier.coverage.tagsDocumented} tags`);

  await mkdir('demo-output', { recursive: true });
  const dir = await mkdtemp(path.join('demo-output', 'chiller-'));
  for (const [name, bytes] of [['overview.svg', svg], ['overview.hwExport', xml], ['project.pdf', pdf]]) {
    const file = path.join(dir, name);
    await writeFile(file, bytes, { flag: 'wx' });
    console.log(pathToFileURL(file).href);
  }
} finally {
  await client.close();
}
