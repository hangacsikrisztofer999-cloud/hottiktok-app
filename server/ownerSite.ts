import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

/**
 * Külön tulajdonosi weboldal: saját porton fut, a saját HTML-t szolgálja ki,
 * az API- és feltöltés-kéréseket pedig a fő HóTikTok szerverhez továbbítja.
 * Így a két oldal ugyanazt az adatbázist használja, de külön webcímen érhető el.
 */
export function startOwnerSite(options: { port: number; host: string; mainPort: number; distDir: string }): void {
  const { port, host, mainPort, distDir } = options;
  const app = express();

  app.disable('x-powered-by');

  const proxyToMain = (req: express.Request, res: express.Response) => {
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: mainPort,
        path: req.originalUrl,
        method: req.method,
        headers: { ...req.headers, host: `127.0.0.1:${mainPort}` },
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      }
    );
    upstream.on('error', () => {
      if (!res.headersSent) res.status(502).json({ error: 'A HóTikTok szerver jelenleg nem elérhető.' });
    });
    req.pipe(upstream);
  };

  // API és feltöltések: a fő szerverre
  app.use('/api', proxyToMain);
  app.use('/uploads', proxyToMain);

  // Statikus kliens (közös build)
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        if (filePath.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      },
    })
  );

  app.get('/health', (_req, res) => {
    res.json({ ok: true, role: 'owner-site' });
  });

  // Minden más útvonal a tulajdonosi felületet adja vissza
  app.get('*', (_req, res) => {
    const ownerHtml = path.join(distDir, 'owner.html');
    const fallback = path.join(distDir, 'index.html');
    if (fs.existsSync(ownerHtml)) {
      res.sendFile(ownerHtml);
      return;
    }
    if (fs.existsSync(fallback)) {
      res.sendFile(fallback);
      return;
    }
    res.status(503).send('A tulajdonosi felület buildje nem található. Futtasd: npm run build');
  });

  const ownerServer = app.listen(port, host, () => {
    console.log(`HóTikTok tulajdonosi központ fut: http://${host}:${port}`);
  });
  ownerServer.on('error', (err: any) => {
    console.error('Tulajdonosi központ hiba (nem kritikus):', err.message);
  });
}
