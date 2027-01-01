import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProjectExportBundle } from './projectAuditAndExport';
import { HaiwellProjectStore } from './projectStore';
import { runSimulationSteps } from './simulationEngine';
import { connectTestMcp } from './testHelpers';

async function addModbusTags(tags: { name: string; address: string; dataType: string }[]) {
  const store = new HaiwellProjectStore();
  const project = store.getProject();
  const deviceId = 'modbus_test';
  project.devices.push({ ...project.devices[0], id: deviceId, protocol: 'MODBUS_TCP', addressOffset: 'BASE_1' });
  store.saveProject(project);
  const session = await connectTestMcp(store, 'all');
  try {
    const result = await session.client.callTool({
      name: 'haiwell_tag_upsert_batch',
      arguments: { projectId: project.id, tags: tags.map(tag => ({ ...tag, deviceId })) },
    });
    assert.ok(!result.isError, JSON.stringify(result.content));
    return store.getProject();
  } finally {
    await session.close();
  }
}

test('BASE_1 upsert catches aliases in both words of a float', async () => {
  const project = await addModbusTags([
    { name: 'Flow', address: '4X1', dataType: 'FLOAT32' },
    { name: 'FirstAlias', address: '40001', dataType: 'INT16' },
    { name: 'SecondAlias', address: 'HR:1', dataType: 'INT16' },
    { name: 'Adjacent', address: '40003', dataType: 'INT16' },
  ]);
  assert.equal(project.tags.Flow.modbusOffset0Based, 0);
  assert.equal(project.tags.Flow.address, '4X1');
  assert.ok(!project.tags.FirstAlias && !project.tags.SecondAlias);
  assert.equal(project.tags.Adjacent.modbusOffset0Based, 2);
});

test('Haiwell import CSV retains bit selection for numeric Modbus addresses', async () => {
  const project = await addModbusTags([
    { name: 'ReadyBit', address: '40001.3', dataType: 'BOOL' },
    { name: 'RunBit', address: '400001.0', dataType: 'BOOL' },
  ]);
  const csv = String(buildProjectExportBundle(project).artifacts['haiwell_variables_import.csv']);
  assert.match(csv, /ReadyBit,.*?,Decimal,0\.3,/);
  assert.match(csv, /RunBit,.*?,Decimal,0\.0,/);
});

test('simulated E-stop forces numeric Modbus coils off like typed coils', async () => {
  const project = await addModbusTags([
    { name: 'FiveDigit', address: '00001', dataType: 'BOOL' },
    { name: 'SixDigit', address: '000002', dataType: 'BOOL' },
    { name: 'Typed', address: 'COIL:2', dataType: 'BOOL' },
    { name: 'Flag', address: '40001.1', dataType: 'BOOL' },
  ]);
  const { finalTags, trace } = runSimulationSteps(project, {
    injectTagValues: { EStop_OK: false, FiveDigit: true, SixDigit: true, Typed: true, Flag: true },
  });
  assert.ok(trace[0].eStopTripped);
  assert.equal(finalTags.Typed, false);
  assert.equal(finalTags.FiveDigit, false);
  assert.equal(finalTags.SixDigit, false);
  assert.equal(finalTags.Flag, true);
});

test('simulated E-stop respects symbolic device addresses and explicit interlocks', () => {
  const project = new HaiwellProjectStore().getProject();
  project.devices.push({ ...project.devices[0], id: 'mqtt', protocol: 'MQTT_CLIENT' });
  const topics = ['00001', '0X1', 'Q1', 'Y1', 'COIL:2', '0X1/status'];
  for (const [index, address] of topics.entries()) {
    const name = `Topic${index}`;
    project.tags[name] = {
      ...project.tags.Pump1_Run_Cmd, name, address, deviceId: 'mqtt',
      safetyClass: 'SIL0', requiresInterlock: false, currentValue: true,
    };
  }
  project.tags.Interlocked = {
    ...project.tags.Topic0, name: 'Interlocked', address: 'pump/run', requiresInterlock: true,
  };
  const { finalTags } = runSimulationSteps(project, { injectTagValues: { EStop_OK: false } });
  assert.equal(finalTags.Interlocked, false);
  assert.deepEqual(topics.map((_, index) => finalTags[`Topic${index}`]), topics.map(() => true));
});
