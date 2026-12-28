import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createApp } from '../../server';
import { ArtifactStore } from './artifactStore';
import { createHaiwellMcpServer } from './createMcpServer';
import type { HaiwellProjectStore } from './projectStore';

export async function withTestHttpServer<T>(
  app: ReturnType<typeof createApp>,
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = http.createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
    server.listen(0, '127.0.0.1');
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    return await fn(baseUrl);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

export async function connectTestMcp(
  store: HaiwellProjectStore,
  profile?: 'gateway' | 'all' | 'core' | 'hmi' | 'plc' | 'iiot',
  artifactStore = new ArtifactStore(),
  clientName = 'haiwell-test-client'
) {
  const server = createHaiwellMcpServer(store, profile, artifactStore);
  const client = new Client({ name: clientName, version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return {
    client,
    server,
    artifactStore,
    async close() {
      await Promise.all([client.close(), server.close()]);
    },
  };
}

export async function withExtractedMcpbStdio<T>(
  fn: (ctx: {
    tmpDir: string;
    bundleBuf: Buffer;
    cliEntry: string;
    sendFrames: (opts: {
      requests: unknown[];
      env?: NodeJS.ProcessEnv;
      timeoutMs?: number;
      stopWhen?: (lines: string[]) => boolean;
    }) => Promise<{ stdoutLines: string[]; stderr: string }>;
  }) => Promise<T>,
  prefix = 'haiwell-mcpb-test-'
): Promise<T> {
  const bundlePath = path.join(process.cwd(), 'dist', 'haiwell-cloud-scada-mcp.mcpb');
  if (!fs.existsSync(bundlePath)) {
    execFileSync(process.execPath, [path.join(process.cwd(), 'scripts', 'buildMcpb.mjs')], {
      cwd: process.cwd(),
      stdio: 'pipe',
    });
  }
  assert.ok(fs.existsSync(bundlePath), 'Expected dist/haiwell-cloud-scada-mcp.mcpb to exist');
  const bundleBuf = fs.readFileSync(bundlePath);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    try {
      if (process.platform === 'win32') {
        // Windows ships bsdtar, which also extracts ZIP archives.
        execFileSync('tar.exe', ['-xf', bundlePath, '-C', tmpDir], { stdio: 'pipe' });
      } else {
        execFileSync('unzip', ['-q', bundlePath, '-d', tmpDir], { stdio: 'pipe' });
      }
    } catch {
      execFileSync('python3', ['-m', 'zipfile', '-e', bundlePath, tmpDir], { stdio: 'pipe' });
    }
    const cliEntry = path.join(tmpDir, 'dist', 'cli.js');
    assert.ok(fs.existsSync(cliEntry), 'Extracted .mcpb must contain dist/cli.js');
    assert.ok(!fs.existsSync(path.join(tmpDir, 'node_modules')), 'Standalone .mcpb test must have zero node_modules');

    const sendFrames = ({
      requests,
      env = {},
      timeoutMs = 10000,
      stopWhen = (lines: string[]) => lines.length >= requests.length,
    }: {
      requests: unknown[];
      env?: NodeJS.ProcessEnv;
      timeoutMs?: number;
      stopWhen?: (lines: string[]) => boolean;
    }) =>
      new Promise<{ stdoutLines: string[]; stderr: string }>((resolve, reject) => {
        const child = spawn(process.execPath, [cliEntry, '--stdio'], {
          cwd: tmpDir,
          env: { ...process.env, ...env },
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        let settled = false;
        let failure: Error | undefined;
        let buffer = '';
        let stderr = '';
        const stdoutLines: string[] = [];
        const finish = (err?: Error) => {
          if (settled) return;
          settled = true;
          failure = err;
          clearTimeout(timer);
          child.stdin.end();
          child.kill('SIGTERM');
        };
        const timer = setTimeout(
          () => finish(new Error(`Standalone .mcpb stdio timed out. stderr=${stderr}`)),
          timeoutMs
        );
        child.stdout.on('data', (chunk: Buffer) => {
          buffer += chunk.toString('utf8');
          let nl = buffer.indexOf('\n');
          while (nl !== -1) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (line) {
              stdoutLines.push(line);
              if (stopWhen(stdoutLines)) {
                finish();
                return;
              }
            }
            nl = buffer.indexOf('\n');
          }
        });
        child.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString('utf8');
        });
        child.on('error', (err) => finish(err));
        // Wait until Windows releases the child's working directory before removing it.
        child.once('close', (code) => {
          clearTimeout(timer);
          if (failure) reject(failure);
          else if (!settled) reject(new Error(`Standalone .mcpb CLI exited with ${code}: ${stderr}`));
          else resolve({ stdoutLines, stderr });
        });
        child.stdin.write(requests.map((r) => `${JSON.stringify(r)}\n`).join(''));
      });

    return await fn({ tmpDir, bundleBuf, cliEntry, sendFrames });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
