import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiHandler } from './app';

const handler = createApiHandler();

export default async function vercelApiHandler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    await handler(req, res);
  } catch (err) {
    console.error('[BUDDY QUEUE Vercel Handler Error]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : 'Internal server error',
        }),
      );
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
