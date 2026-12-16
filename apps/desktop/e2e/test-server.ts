import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const TEST_PAGES: Record<string, string> = {
  '/one': `<title>Easel Test One</title><body style="background:#fde68a"><h1>One</h1>
    <a id="new" href="/two" target="_blank">open two in a new tile</a>
    <a id="same" href="/three">go to three</a></body>`,
  '/two': '<title>Easel Test Two</title><body style="background:#bfdbfe"><h1>Two</h1></body>',
  '/three': '<title>Easel Test Three</title><body style="background:#bbf7d0"><h1>Three</h1></body>',
  '/find':
    '<title>Easel Find Page</title><body><p>apple one</p><p>banana</p><p>apple two</p><p>apple three</p></body>',
  '/long': `<title>Easel Long Page</title><body style="margin:0">${Array.from(
    { length: 60 },
    (_, i) =>
      `<section style="height:120px;background:hsl(${i * 6} 70% 85%)">Section ${i}</section>`,
  ).join('')}</body>`,
  // Reports the layout width and user agent the page sees.
  '/viewport': `<title>Easel Viewport</title><meta name="viewport" content="width=device-width">
    <body><p id="out"></p><script>
      const show = () => (document.getElementById('out').textContent = innerWidth + ' ' + navigator.userAgent);
      show(); addEventListener('resize', show);
    </script></body>`,
  // Handles Escape itself, like a page closing its own dialog.
  '/dialog': `<title>Easel Dialog Page</title><body><p>dialog</p><script>
      window.__escapes = 0;
      addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { event.preventDefault(); window.__escapes += 1; }
      });
    </script></body>`,
};

/** Serves TEST_PAGES on a random local port. Returns host:port and a close function. */
export async function startTestServer(): Promise<{ origin: string; close: () => void }> {
  const server: Server = createServer((request, response) => {
    if (request.url === '/file.txt') {
      response.writeHead(200, {
        'content-type': 'text/plain',
        'content-disposition': 'attachment; filename="easel-test.txt"',
      });
      response.end('downloaded by easel');
      return;
    }
    const body = TEST_PAGES[request.url ?? ''];
    response.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(body ?? 'not found');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const origin = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { origin, close: () => server.close() };
}
