import { describe, expect, it } from 'vitest';
import { createMcpServer } from '../src/mcp/server.js';

describe('MCP server', () => {
  it('creates an McpServer instance without throwing', () => {
    const server = createMcpServer();
    expect(server).toBeDefined();
  });
});
