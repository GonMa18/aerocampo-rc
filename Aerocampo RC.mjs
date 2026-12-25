#!/usr/bin/env node
/**
 * Aerocampo RC — lanzador multiplataforma
 *
 * Detecta el sistema operativo, arranca el servidor de Vite y abre el juego
 * en el navegador. Funciona en Windows, macOS, Linux y otros sistemas tipo Unix.
 *
 * Uso: node "Aerocampo RC.mjs"
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const NAME = 'Aerocampo RC';
const HOST = '127.0.0.1';
const FIRST_PORT = 5173;
const LAST_PORT = 5199;
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

const BACKGROUND = process.argv.includes('--background');
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const cyan = (text) => c('96', text);
const bold = (text) => c('1', text);
const dim = (text) => c('2', text);
const red = (text) => c('91', text);

const BANNER = `
${cyan('      /\\')}
${cyan('     /  \\')}
${cyan('    /    \\')}         ${bold('AEROCAMPO RC')}
${cyan('   /  /\\  \\')}       ${dim('Simulador de vuelo RC')}
${cyan('  /  /  \\  \\')}
${cyan(' /__/____\\__\\')}
${cyan('    /  \\')}
${cyan('   /    \\')}
`;

function checkNodeVersion() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major > 20 || (major === 20 && minor >= 19)) return true;
  console.error(red(`\n${NAME} necesita Node.js 20.19 o superior (tienes ${process.versions.node}).`));
  console.error(`Descárgalo en https://nodejs.org/ y vuelve a intentarlo.`);
  return false;
}

function findFreePort(start, end) {
  const tryPort = (port) =>
    new Promise((resolve) => {
      const server = createServer();
      server.once('error', () => resolve(null));
      server.once('listening', () => server.close(() => resolve(port)));
      server.listen(port, HOST);
    });

  return (async () => {
    for (let port = start; port <= end; port += 1) {
      const free = await tryPort(port);
      if (free) return free;
    }
    return null;
  })();
}

function runNpmInstall() {
  return new Promise((resolve, reject) => {
    console.log(dim('Instalando dependencias con npm install...'));
    const isWin = process.platform === 'win32';
    const command = isWin ? process.env.ComSpec || 'cmd.exe' : 'npm';
    const args = isWin ? ['/d', '/s', '/c', 'npm install'] : ['install'];
    const child = spawn(command, args, {
      cwd: ROOT,
      stdio: BACKGROUND ? 'ignore' : 'inherit',
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`npm install terminó con código ${code}`));
    });
  });
}

function waitForServer(url, vite, timeoutMs = 60000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = async () => {
      if (vite.exitCode !== null) {
        reject(new Error(`El servidor se cerró antes de estar listo (código ${vite.exitCode}).`));
        return;
      }
      try {
        const response = await fetch(url, { method: 'GET' });
        if (response.ok || response.status < 500) {
          resolve();
          return;
        }
      } catch {
        // El servidor todavía no escucha; reintentar.
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Tiempo de espera agotado esperando al servidor.'));
        return;
      }
      setTimeout(attempt, 250);
    };
    attempt();
  });
}

function tryOpen(command, args) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    let child;
    try {
      child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
    } catch {
      finish(false);
      return;
    }
    child.once('error', () => finish(false));
    child.once('exit', (code) => finish(code === 0));
    // Algunos lanzadores (p. ej. xdg-open) pueden quedarse abiertos; no bloquear.
    setTimeout(() => {
      if (!settled) {
        child.unref();
        finish(true);
      }
    }, 2000);
  });
}

async function openBrowser(url) {
  let candidates = [];
  if (process.platform === 'win32') {
    candidates = [['cmd.exe', ['/d', '/c', 'start', '', url]]];
  } else if (process.platform === 'darwin') {
    candidates = [['open', [url]]];
  } else {
    candidates = [
      ['xdg-open', [url]],
      ['gio', ['open', url]],
      ['sensible-browser', [url]],
      ['firefox', [url]],
      ['google-chrome', [url]],
      ['chromium', [url]],
      ['chromium-browser', [url]],
    ];
  }

  for (const [command, args] of candidates) {
    console.log(dim(`Abriendo el navegador con ${command}...`));
    if (await tryOpen(command, args)) return true;
  }
  return false;
}

async function main() {
  console.log(BANNER);

  if (!checkNodeVersion()) {
    process.exitCode = 1;
    return;
  }

  const port = await findFreePort(FIRST_PORT, LAST_PORT);
  if (!port) {
    console.error(red(`No hay ningún puerto libre entre ${FIRST_PORT} y ${LAST_PORT}.`));
    process.exitCode = 1;
    return;
  }

  if (!existsSync(VITE_BIN)) {
    try {
      await runNpmInstall();
    } catch (error) {
      console.error(red(`\nNo se pudieron instalar las dependencias: ${error.message}`));
      console.error('Comprueba que Node.js y npm están instalados y vuelve a intentarlo.');
      process.exitCode = 1;
      return;
    }
    if (!existsSync(VITE_BIN)) {
      console.error(red('\nNo se encontró Vite después de npm install.'));
      process.exitCode = 1;
      return;
    }
  }

  const url = `http://${HOST}:${port}`;
  console.log(dim(`Sistema detectado: ${process.platform} ${process.arch}`));
  console.log(dim(`Iniciando servidor en ${url}...\n`));

  const vite = spawn(
    process.execPath,
    [VITE_BIN, '--host', HOST, '--port', String(port), '--strictPort'],
    { cwd: ROOT, stdio: BACKGROUND ? 'ignore' : 'inherit', windowsHide: true, env: process.env }
  );

  let stopping = false;
  const stop = (signal = 'SIGTERM') => {
    if (stopping) return;
    stopping = true;
    if (vite.exitCode === null) {
      try {
        vite.kill(signal);
      } catch {
        // Ya estaba cerrado.
      }
    }
  };

  process.on('SIGINT', () => {
    stop('SIGINT');
    setTimeout(() => process.exit(0), 300);
  });
  process.on('SIGTERM', () => {
    stop('SIGTERM');
    setTimeout(() => process.exit(0), 300);
  });
  process.on('exit', () => stop());

  vite.once('error', (error) => {
    console.error(red(`\nNo se pudo iniciar el servidor: ${error.message}`));
    process.exit(1);
  });

  vite.once('exit', (code) => {
    if (!stopping) {
      // Salida limpia: el botón SALIR del juego pidió cerrar el servidor local.
      if (code === 0) {
        process.exit(0);
        return;
      }
      console.error(red(`\nEl servidor se detuvo (código ${code ?? 0}).`));
      process.exit(code ?? 1);
    }
  });

  try {
    await waitForServer(url, vite);
  } catch (error) {
    console.error(red(`\n${error.message}`));
    stop();
    process.exit(1);
  }

  console.log(`\n${cyan(bold(`¡${NAME} listo!`))}  ${bold(url)}`);
  const noOpen = process.argv.includes('--no-open');
  const opened = noOpen ? false : await openBrowser(url);
  if (noOpen) {
    console.log(`Abre esta dirección en tu navegador: ${cyan(bold(url))}`);
  } else if (opened) {
    console.log(dim('Navegador abierto. Pulsa Ctrl+C en esta ventana para detener el juego.'));
  } else {
    console.log(`Abre esta dirección en tu navegador: ${cyan(bold(url))}`);
  }
  console.log(dim('Pulsa Ctrl+C en esta ventana para detener el juego.'));
}

main().catch((error) => {
  console.error(red(`\nError inesperado: ${error.message}`));
  process.exit(1);
});
