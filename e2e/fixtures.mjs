// Shared by e2e/run.mjs and e2e/store.mjs: a local server that serves one
// fixture page per invented *.test hostname, and the Chrome flags that route
// those hostnames to it.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** Starts the server on a free port. `site('brindlecast')` is that fixture's URL. */
export async function startFixtureServer() {
  const server = createServer(async (req, res) => {
    const host = (req.headers.host ?? '').split(':')[0];
    const file = req.url === '/' || req.url?.startsWith('/?') ? `${host.split('.')[0]}.html` : req.url?.slice(1);
    try {
      if (!file || file.includes('..') || file.includes('/')) throw new Error('bad path');
      const body = await readFile(path.join(fixtures, file));
      res.writeHead(200, { 'content-type': file.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { server, port, site: (name) => `http://${name}.test:${port}/` };
}

export const CHROME_ARGS = [
  '--no-first-run',
  '--no-default-browser-check',
  '--lang=en-US',
  '--host-resolver-rules=MAP *.test 127.0.0.1',
  '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable',
];
