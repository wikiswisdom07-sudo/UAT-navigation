import type { IncomingMessage, ServerResponse } from 'http';

interface VercelResLike extends ServerResponse {
  status: (code: number) => VercelResLike;
  json: (payload: unknown) => void;
}

export default function handler(_req: IncomingMessage, res: VercelResLike) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    serverKeyConfigured: Boolean(process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim()),
    mode: process.env.NODE_ENV ?? 'production',
  });
}
