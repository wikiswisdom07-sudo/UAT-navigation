import type { IncomingMessage, ServerResponse } from 'http';
import { handleWalkingRouteRequest } from '../../server/walkingRouteHandler';

interface VercelReqLike extends IncomingMessage {
  body?: unknown;
  ip?: string;
}

interface VercelResLike extends ServerResponse {
  status: (code: number) => VercelResLike;
  json: (payload: unknown) => void;
}

export default async function handler(req: VercelReqLike, res: VercelResLike) {
  const forwarded = req.headers['x-forwarded-for'];
  const clientIp = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || 'vercel-client';

  let parsedBody: unknown = req.body;
  if (typeof parsedBody === 'string') {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch {
      parsedBody = null;
    }
  }

  const result = await handleWalkingRouteRequest({
    method: req.method ?? 'GET',
    body: parsedBody,
    clientIp,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
