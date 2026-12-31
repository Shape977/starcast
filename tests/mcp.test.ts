import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMcpServer } from '../src/mcp/server.js';

const EXPECTED_ANNOTATIONS: Record<string, Record<string, boolean>> = {
  get_profile: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  calculate_signs: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  set_profile: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  list_bloggers: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  // check_updates / fetch_horoscope write a local cache (and fetch may mark
  // items delivered), so they are not strictly read-only.
  check_updates: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  fetch_horoscope: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
};

function parseToolJson(result: unknown): any {
  const content = (result as { content: Array<{ type: string; text: string }> }).content;
  expect(content[0]?.type).toBe('text');
  return JSON.parse(content[0].text);
}

describe('MCP server', () => {
  let tmpDir: string;
  let client: Client;
  const origHome = process.env.STARCAST_HOME;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starcast-mcp-'));
    process.env.STARCAST_HOME = tmpDir;
    // No real network in tests: the source site answers 404 for everything.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not found', { status: 404 })),
    );

    const server = createMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'starcast-test', version: '0.0.0' });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterEach(async () => {
    await client.close();
    vi.unstubAllGlobals();
    if (origHome === undefined) delete process.env.STARCAST_HOME;
    else process.env.STARCAST_HOME = origHome;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('exposes all six tools with explicit annotations', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(EXPECTED_ANNOTATIONS).sort());
    for (const tool of tools) {
      expect(tool.annotations, tool.name).toMatchObject(EXPECTED_ANNOTATIONS[tool.name]);
      for (const hint of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint']) {
        expect(typeof (tool.annotations as Record<string, unknown>)[hint], `${tool.name}.${hint}`).toBe('boolean');
      }
    }
  });

  it('get_profile reports uninitialized before set_profile, then returns the saved profile', async () => {
    const before = parseToolJson(await client.callTool({ name: 'get_profile', arguments: {} }));
    expect(before).toEqual({ initialized: false });

    const saved = parseToolJson(
      await client.callTool({
        name: 'set_profile',
        arguments: { sun: '天蝎座', rising: '天蝎座', bloggers: ['alex'] },
      }),
    );
    expect(saved.initialized).toBe(true);
    expect(saved.profile.sun).toBe('天蝎座');

    const after = parseToolJson(await client.callTool({ name: 'get_profile', arguments: {} }));
    expect(after.initialized).toBe(true);
    expect(after.profile.rising).toBe('天蝎座');
  });

  it('calculate_signs derives sun and rising locally', async () => {
    const res = parseToolJson(
      await client.callTool({
        name: 'calculate_signs',
        arguments: { birth: '1995-11-05 14:30', city: '上海' },
      }),
    );
    expect(res.sun).toBe('天蝎座');
    expect(typeof res.rising).toBe('string');
  });

  it('list_bloggers lists bloggers with enabled flags', async () => {
    const res = parseToolJson(await client.callTool({ name: 'list_bloggers', arguments: {} }));
    expect(Array.isArray(res.bloggers)).toBe(true);
    expect(res.bloggers.length).toBeGreaterThan(0);
    expect(res.bloggers[0]).toHaveProperty('enabled');
  });

  it('check_updates returns a structured result without network access', async () => {
    const res = parseToolJson(
      await client.callTool({
        name: 'check_updates',
        arguments: { period: 'week', signs: ['天蝎座'], bloggers: ['alex'] },
      }),
    );
    expect(res).toBeTypeOf('object');
    expect(res).not.toHaveProperty('error');
  });

  it('fetch_horoscope returns a structured result without network access', async () => {
    const res = parseToolJson(
      await client.callTool({
        name: 'fetch_horoscope',
        arguments: { period: 'week', signs: ['天蝎座'], bloggers: ['alex'] },
      }),
    );
    expect(res).toBeTypeOf('object');
    expect(res).not.toHaveProperty('error');
  });
});
