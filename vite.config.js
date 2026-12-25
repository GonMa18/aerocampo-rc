import { defineConfig } from 'vite';
import { randomBytes, timingSafeEqual } from 'node:crypto';

const SHUTDOWN_PATH = '/__aerocampo/shutdown';

/**
 * Endpoint local para que el botón SALIR del juego apague el servidor de Vite.
 * Solo acepta POST desde el propio servidor (mismo host local) y con el token
 * aleatorio inyectado en el cliente.
 */
function shutdownPlugin(token) {
  const middleware = (req, res, next) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname !== SHUTDOWN_PATH) {
      next();
      return;
    }

    const origin = req.headers.origin;
    const localOrigin = !origin || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin);
    if (req.method !== 'POST' || !localOrigin) {
      res.statusCode = req.method !== 'POST' ? 405 : 403;
      if (req.method !== 'POST') res.setHeader('Allow', 'POST');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(req.method !== 'POST' ? 'Method Not Allowed' : 'Forbidden');
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const provided = url.searchParams.get('token') || '';
    const expected = Buffer.from(token);
    const actual = Buffer.from(provided);
    const valid = actual.length === expected.length && timingSafeEqual(actual, expected);
    if (!valid) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Forbidden');
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end('{"ok":true}');
    // Dejar que el navegador reciba la respuesta antes de apagar el proceso.
    setTimeout(() => process.exit(0), 120);
  };

  return {
    name: 'aerocampo-shutdown',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

const shutdownToken = randomBytes(24).toString('hex');
// Vite expone en el cliente las variables VITE_* del entorno como import.meta.env.
process.env.VITE_AEROCAMPO_SHUTDOWN_TOKEN = shutdownToken;

export default defineConfig({
  plugins: [shutdownPlugin(shutdownToken)],
});
