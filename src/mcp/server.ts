import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { TOOL_SPECS, callTool } from '@/core/tools';
import type { Db } from '@/db';
import { ToolError } from '@/lib/errors';

/**
 * Build an MCP server bound to exactly one authenticated user.
 * Tools have typed input and output schemas. Every tool error is returned as
 * a structured JSON error with isError=true so clients can handle it.
 */
export function createMcpServer(db: Db, userId: string): McpServer {
  const server = new McpServer({ name: 'twiggy-genie', version: '1.0.0' });

  for (const spec of TOOL_SPECS) {
    server.registerTool(
      spec.name,
      {
        title: spec.title,
        description: spec.description,
        inputSchema: spec.input,
        outputSchema: spec.output,
      },
      async (args: Record<string, unknown>) => {
        try {
          const result = await callTool({ db, userId }, spec.name, args);
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(result) }],
            structuredContent: result,
          };
        } catch (err) {
          const payload =
            err instanceof ToolError
              ? { error: err.toJSON() }
              : { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } };
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
            isError: true,
          };
        }
      },
    );
  }

  return server;
}
