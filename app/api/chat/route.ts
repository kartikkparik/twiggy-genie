import { NextRequest } from 'next/server';
import { z } from 'zod';
import { sessionUserId } from '@/auth/http';
import { runAgentTurn, AgentEvent } from '@/agent';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests, unauthorized } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ChatSchema = z.object({
  message: z.string().min(1).max(2000),
  conversation_id: z.string().max(100).optional().nullable(),
});

/** POST /api/chat — streams agent events (text, tool calls, cart, orders) as SSE. */
export async function POST(req: NextRequest) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();

    const limited = await rateLimit(`chat:${userId}`, 60, 60_000, { failClosed: true });
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

    const body = ChatSchema.parse(await readJson(req));
    const db = await getDb();

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const send = (event: AgentEvent | { type: 'error'; message: string }) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          } catch {
            closed = true;
          }
        };
        try {
          await runAgentTurn({
            db,
            userId,
            message: body.message,
            conversationId: body.conversation_id ?? undefined,
            onEvent: send,
          });
        } catch (err) {
          console.error('Chat agent error:', err);
          send({ type: 'error', message: 'Genie hit an error. Please try again.' });
        } finally {
          if (!closed) {
            try {
              controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            } catch {
              // ignore
            }
            try {
              controller.close();
            } catch {
              // ignore
            }
            closed = true;
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
