import type { ServerResponse } from 'node:http';
import type { PublicQueueSnapshot } from '../types/buddyQueue';

const sseClients = new Set<ServerResponse>();
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

function ensureHeartbeat(): void {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => {
    if (sseClients.size === 0) {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      return;
    }
    for (const client of sseClients) {
      try {
        if (client.writableEnded || client.destroyed) {
          sseClients.delete(client);
          continue;
        }
        client.write(': heartbeat\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 20000);
  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }
}

export function attachRealtimeClient(
  res: ServerResponse,
  initialSnapshot: PublicQueueSnapshot,
): () => void {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  sseClients.add(res);
  ensureHeartbeat();

  try {
    res.write(`event: snapshot\ndata: ${JSON.stringify(initialSnapshot)}\n\n`);
  } catch {
    sseClients.delete(res);
  }

  return () => {
    sseClients.delete(res);
  };
}

export function broadcastSnapshotUpdate(snapshot: PublicQueueSnapshot): void {
  if (sseClients.size === 0) return;
  const payload = `event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`;
  for (const client of sseClients) {
    try {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        continue;
      }
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

export function getRealtimeClientCount(): number {
  return sseClients.size;
}
