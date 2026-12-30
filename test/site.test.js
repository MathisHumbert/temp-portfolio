// Checks the built site in _site/. Run `npm run build` first (`npm test` does).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const site = (path) => new URL(`../_site/${path}`, import.meta.url);
const read = (path) => readFileSync(site(path), 'utf8');
const visibleText = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<head[\s\S]*?<\/head>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

for (const name of ['about', 'contact', 'privacy']) {
  test(`/${name}/ has at least 500 characters of content`, () => {
    const html = read(`${name}/index.html`);
    assert.ok(visibleText(html).length >= 500);
    assert.match(html, new RegExp(`<link rel="canonical" href="https://mathishumbert.com/${name}/">`));
    assert.match(html, new RegExp(`<link rel="alternate" type="text/markdown" href="/${name}.md">`));
  });

  test(`/${name}.md is published`, () => {
    assert.ok(read(`${name}.md`).length >= 500);
  });
}

test('homepage has a Markdown twin and advertises it', () => {
  assert.match(read('index.md'), /^# Mathis Humbert/);
  assert.match(read('index.html'), /<link rel="alternate" type="text\/markdown" href="\/index.md">/);
});

test('homepage Organization JSON-LD has contactPoint and address', () => {
  const html = read('index.html');
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const graph = JSON.parse(json)['@graph'];
  const org = graph.find((node) => node['@type'] === 'Organization');
  assert.equal(org.contactPoint['@type'], 'ContactPoint');
  assert.ok(org.contactPoint.email);
  assert.ok(org.contactPoint.contactType);
  assert.equal(org.address['@type'], 'PostalAddress');
  assert.equal(org.address.addressCountry, 'CA');
});

test('llms.txt follows the llms.txt format and has when-to-use guidance', () => {
  const txt = read('llms.txt');
  assert.match(txt, /^# Mathis Humbert\n\n> /);
  assert.match(txt, /\n## When to use this\n/);
  for (const page of ['index', 'about', 'contact', 'privacy']) {
    assert.ok(txt.includes(`https://mathishumbert.com/${page}.md`));
    assert.ok(existsSync(site(`${page}.md`)));
  }
});

test('sitemap lists every page', () => {
  const xml = read('sitemap.xml');
  for (const path of ['', 'about/', 'contact/', 'privacy/']) {
    assert.ok(xml.includes(`<loc>https://mathishumbert.com/${path}</loc>`));
  }
});
