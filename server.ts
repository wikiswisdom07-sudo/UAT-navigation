import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleWalkingRouteRequest } from './server/walkingRouteHandler';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/routes/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      serverKeyConfigured: Boolean(process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim()),
      mode: IS_PRODUCTION ? 'production' : 'development',
    });
  });

  app.post('/api/routes/walking', async (req, res) => {
    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : typeof forwardedFor === 'string'
        ? forwardedFor.split(',')[0].trim()
        : req.ip || 'unknown';

    const result = await handleWalkingRouteRequest({
      method: req.method,
      body: req.body,
      clientIp,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).json(result.body);
  });

  app.all('/api/routes/walking', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(405).json({
      ok: false,
      code: 'method_not_allowed',
      retryable: false,
      message: 'Method not allowed. Use POST /api/routes/walking.',
    });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`UAT Navigate server listening on port ${PORT}`);
  });
}

void startServer();
