import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { userIdFromApiToken } from '@/core/users';
import { getDb } from '@/db';
import { createMcpServer } from '@/mcp/server';
import { config } from '@/lib/config';
import { readCappedBody } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function rpcError(status: number, code: number, message: string): Response {
  return new Response(
    JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

async function handle(req: Request): Promise<Response> {
  const auth = req.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!match) {
    return rpcError(401, -32001, 'Missing bearer token. Send Authorization: Bearer <token>.');
  }
  const db = await getDb();
  const userId = await userIdFromApiToken(db, match[1].trim());
  if (!userId) {
    return rpcError(401, -32001, 'Invalid bearer token.');
  }

  const limited = await rateLimit(`mcp:${userId}`, 300, 60_000, { failClosed: true });
  if (!limited.allowed) {
    return rpcError(429, -32000, `Rate limit exceeded. Retry in ${limited.retryAfterSeconds}s.`);
  }

  // Cap the request body before handing it to the MCP SDK, so a missing or
  // lying Content-Length cannot bypass the limit via chunked transfer.
  let cappedBody: Uint8Array | null = null;
  try {
    cappedBody = await readCappedBody(req);
  } catch {
    return rpcError(413, -32600, 'Request body is too large.');
  }

  // Stateless Streamable HTTP: one server + transport per request, bound to
  // this user. No cross-request session state lives in memory.
  const server = createMcpServer(db, userId);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const forwardReq =
    cappedBody === null
      ? req
      : new Request(req.url, {
          method: req.method,
          headers: req.headers,
          body: cappedBody as BodyInit,
        });
  return transport.handleRequest(forwardReq);
}

export async function POST(req: Request): Promise<Response> {
  try {
    return await handle(req);
  } catch (err) {
    console.error('MCP request failed:', err);
    return rpcError(500, -32603, 'Internal MCP server error.');
  }
}

export async function GET(): Promise<Response> {
  // This server is stateless and never sends server-initiated messages, so it
  // does not offer a standalone SSE stream. The MCP spec allows clients to get
  // HTTP 405 here; they continue with POST requests only. Returning 405 also
  // stops the request from being held open until the serverless timeout.
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed. Use POST /mcp.' },
      id: null,
    }),
    {
      status: 405,
      headers: {
        'Content-Type': 'application/json',
        Allow: 'POST, DELETE, OPTIONS',
        'Access-Control-Allow-Origin': '*',
      },
    },
  );
}

export async function DELETE(req: Request): Promise<Response> {
  return handle(req);
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
      'Access-Control-Max-Age': '86400',
    },
  });
}
