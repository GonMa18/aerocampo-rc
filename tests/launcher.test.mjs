import test from 'node:test';
import assert from 'node:assert/strict';
import { getShutdownToken, requestShutdown, shutdownUrl } from '../src/launcher.js';

test('shutdownUrl codifica el token y devuelve vacío si no hay token', () => {
  assert.equal(shutdownUrl(''), '');
  assert.equal(shutdownUrl(undefined), '');
  assert.equal(shutdownUrl('abc+/='), '/__aerocampo/shutdown?token=abc%2B%2F%3D');
});

test('getShutdownToken devuelve cadena vacía fuera de Vite', () => {
  assert.equal(getShutdownToken(), '');
});

test('requestShutdown hace POST al endpoint y devuelve ok', async () => {
  let called = null;
  const result = await requestShutdown({
    token: 'secreto',
    fetchImpl: async (url, options) => {
      called = { url, options };
      return { ok: true, status: 200 };
    },
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(called.url, '/__aerocampo/shutdown?token=secreto');
  assert.equal(called.options.method, 'POST');
});

test('requestShutdown sin token no llama a fetch', async () => {
  let calls = 0;
  const result = await requestShutdown({
    token: '',
    fetchImpl: async () => { calls += 1; return { ok: true, status: 200 }; },
  });
  assert.deepEqual(result, { ok: false, reason: 'unavailable' });
  assert.equal(calls, 0);
});

test('requestShutdown informa de errores HTTP y de red', async () => {
  const httpError = await requestShutdown({
    token: 'x',
    fetchImpl: async () => ({ ok: false, status: 403 }),
  });
  assert.deepEqual(httpError, { ok: false, reason: 'http-403' });

  const networkError = await requestShutdown({
    token: 'x',
    fetchImpl: async () => { throw new Error('sin conexión'); },
  });
  assert.deepEqual(networkError, { ok: false, reason: 'network' });
});
