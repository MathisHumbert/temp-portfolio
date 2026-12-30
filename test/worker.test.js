import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../infra/cloudflare/worker.js';

const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

// Fake assets binding: echoes the requested path so rewrites are visible.
const env = {
  ASSETS: {
    fetch: async (input) => {
      const { pathname } = new URL(input.url ?? input);

      return new Response(pathname, {
        status: pathname === '/nope' ? 404 : 200,
        headers: { Vary: 'Accept-Encoding' },
      });
    },
  },
};

const get = (path, accept) =>
  worker.fetch(
    new Request(`https://mathishumbert.com${path}`, {
      headers: accept === undefined ? {} : { Accept: accept },
    }),
    env
  );

const servedPath = async (path, accept) => (await get(path, accept)).text();

test('serves the Markdown twin of every page', async () => {
  assert.equal(await servedPath('/', 'text/markdown'), '/index.md');
  assert.equal(await servedPath('/index.html', 'text/markdown'), '/index.md');
  assert.equal(await servedPath('/about', 'text/markdown'), '/about.md');
  assert.equal(await servedPath('/about/', 'text/markdown'), '/about.md');
  assert.equal(await servedPath('/contact/', 'text/markdown'), '/contact.md');
  assert.equal(await servedPath('/privacy/index.html', 'text/markdown'), '/privacy.md');
});

test('keeps HTML for browsers and default requests', async () => {
  for (const accept of [BROWSER, 'text/html', undefined, '*/*', 'text/*']) {
    assert.equal(await servedPath('/', accept), '/');
  }
});

test('follows acceptmarkdown.com q-value vectors', async () => {
  const vectors = [
    ['text/markdown, text/html;q=0.8', '/index.md'],
    ['text/markdown;q=0, text/html', '/'],
    ['text/html;q=0.5, text/markdown;q=0.9', '/index.md'],
    ['text/markdown, text/plain;q=0.5, */*;q=0.1', '/index.md'],
    ['TEXT/MARKDOWN', '/index.md'],
    ['*/*, text/markdown', '/index.md'],
    ['text/markdown, text/html', '/index.md'],
    ['text/html, text/markdown', '/'],
  ];

  for (const [accept, expected] of vectors) {
    assert.equal(await servedPath('/', accept), expected, accept);
  }
});

test('returns 406 when neither HTML nor Markdown is acceptable', async () => {
  const response = await get('/', 'application/pdf');

  assert.equal(response.status, 406);
  assert.equal(response.headers.get('Vary'), 'Accept');
  assert.match(await response.text(), /text\/markdown/);
});

test('returns a Markdown 404 for unknown pages requested as Markdown', async () => {
  const response = await get('/nope', 'text/markdown');
  const body = await response.text();

  assert.equal(response.status, 404);
  assert.equal(response.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.equal(response.headers.get('Vary'), 'Accept');
  assert.match(body, /https:\/\/mathishumbert\.com\/llms\.txt/);
  assert.match(body, /https:\/\/mathishumbert\.com\/sitemap\.xml/);
});

test('shows the homepage with a 404 status for unknown HTML pages', async () => {
  const response = await get('/nope', BROWSER);

  assert.equal(response.status, 404);
  assert.equal(await response.text(), '/');
});

test('never negotiates static files', async () => {
  for (const path of ['/llms.txt', '/about.md', '/og-image.png']) {
    assert.equal(await servedPath(path, 'text/markdown'), path);
  }
});

test('adds Vary: Accept to pages only, keeping existing values', async () => {
  assert.equal((await get('/', BROWSER)).headers.get('Vary'), 'Accept-Encoding, Accept');
  assert.equal((await get('/', 'text/markdown')).headers.get('Vary'), 'Accept-Encoding, Accept');
  assert.equal((await get('/og-image.png', BROWSER)).headers.get('Vary'), 'Accept-Encoding');
});
