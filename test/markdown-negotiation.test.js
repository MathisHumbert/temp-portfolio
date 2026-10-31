import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The CloudFront Function is a plain script, not a module: load its handler.
const source = readFileSync(
  new URL('../infra/cloudfront/markdown-negotiation.js', import.meta.url),
  'utf8'
);
const handler = new Function(`${source}; return handler;`)();

const request = (uri, accept) => ({
  context: { eventType: 'viewer-request' },
  request: {
    uri,
    headers: accept === undefined ? {} : { accept: { value: accept } },
  },
});

const response = (uri, headers = {}) => ({
  context: { eventType: 'viewer-response' },
  request: { uri, headers: {} },
  response: { statusCode: 200, headers },
});

test('serves the Markdown twin of the homepage for Accept: text/markdown', () => {
  assert.equal(handler(request('/', 'text/markdown')).uri, '/index.md');
  assert.equal(handler(request('/index.html', 'text/markdown')).uri, '/index.md');
});

test('serves Markdown for trust pages with or without trailing slash', () => {
  assert.equal(handler(request('/about', 'text/markdown')).uri, '/about.md');
  assert.equal(handler(request('/about/', 'text/markdown')).uri, '/about.md');
  assert.equal(handler(request('/contact/', 'text/markdown')).uri, '/contact.md');
  assert.equal(handler(request('/privacy/index.html', 'text/markdown')).uri, '/privacy.md');
});

test('keeps HTML for browsers and default requests', () => {
  const browser = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
  assert.equal(handler(request('/', browser)).uri, '/');
  assert.equal(handler(request('/', 'text/html')).uri, '/');
  assert.equal(handler(request('/', undefined)).uri, '/');
  assert.equal(handler(request('/', '*/*')).uri, '/');
  assert.equal(handler(request('/', 'text/*')).uri, '/');
});

test('follows acceptmarkdown.com q-value vectors', () => {
  assert.equal(handler(request('/', 'text/markdown, text/html;q=0.8')).uri, '/index.md');
  assert.equal(handler(request('/', 'text/markdown;q=0, text/html')).uri, '/');
  assert.equal(handler(request('/', 'text/html;q=0.5, text/markdown;q=0.9')).uri, '/index.md');
  assert.equal(handler(request('/', 'text/markdown, text/plain;q=0.5, */*;q=0.1')).uri, '/index.md');
  assert.equal(handler(request('/', 'TEXT/MARKDOWN')).uri, '/index.md');
  // Exact type beats wildcard at equal q.
  assert.equal(handler(request('/', '*/*, text/markdown')).uri, '/index.md');
  // Equal q and specificity: first listed wins.
  assert.equal(handler(request('/', 'text/markdown, text/html')).uri, '/index.md');
  assert.equal(handler(request('/', 'text/html, text/markdown')).uri, '/');
});

test('returns 406 when neither HTML nor Markdown is acceptable', () => {
  const res = handler(request('/', 'application/pdf'));
  assert.equal(res.statusCode, 406);
  assert.equal(res.headers.vary.value, 'Accept');
  assert.match(res.body.data, /text\/markdown/);
});

test('returns a Markdown 404 for unknown pages requested as Markdown', () => {
  const res = handler(request('/__ora-404-probe-icpthggg', 'text/markdown'));
  assert.equal(res.statusCode, 404);
  assert.equal(res.headers['content-type'].value, 'text/markdown; charset=utf-8');
  assert.equal(res.headers.vary.value, 'Accept');
  assert.ok(res.body.data.length >= 20);
  assert.match(res.body.data, /https:\/\/mathishumbert\.com\/llms\.txt/);
  assert.match(res.body.data, /https:\/\/mathishumbert\.com\/sitemap\.xml/);
});

test('leaves unknown pages requested as HTML to the origin 404', () => {
  assert.equal(handler(request('/nope', 'text/html')).uri, '/nope');
});

test('never rewrites static files', () => {
  for (const uri of ['/llms.txt', '/about.md', '/assets/index.js', '/og-image.png']) {
    assert.equal(handler(request(uri, 'text/markdown')).uri, uri);
  }
});

test('labels Markdown responses and adds Vary: Accept', () => {
  const res = handler(response('/index.md', { 'content-type': { value: 'binary/octet-stream' } }));
  assert.equal(res.headers['content-type'].value, 'text/markdown; charset=utf-8');
  assert.equal(res.headers.vary.value, 'Accept');
});

test('adds Vary: Accept to HTML pages while keeping existing Vary values', () => {
  const res = handler(
    response('/', {
      'content-type': { value: 'text/html' },
      vary: { value: 'Accept-Encoding' },
    })
  );
  assert.equal(res.headers['content-type'].value, 'text/html');
  assert.equal(res.headers.vary.value, 'Accept, Accept-Encoding');
  assert.equal(handler(response('/about/', {})).headers.vary.value, 'Accept');
});

test('does not duplicate Accept in Vary or touch assets', () => {
  assert.equal(handler(response('/', { vary: { value: 'accept' } })).headers.vary.value, 'accept');
  assert.equal(handler(response('/assets/index.js', {})).headers.vary, undefined);
});
