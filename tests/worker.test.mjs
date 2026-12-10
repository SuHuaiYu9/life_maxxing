// Unit tests for src/worker.js. Run: node tests/worker.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/worker.js';

const links = JSON.parse(readFileSync(new URL('../src/links.json', import.meta.url), 'utf8'));

const assetsCalls = [];
const env = {
  POSTHOG_INGEST_HOST: 'us.i.posthog.com',
  ASSETS: { fetch: async (req) => { assetsCalls.push(req.url); return new Response('404 page', { status: 404 }); } },
};

let upstream = [];
globalThis.fetch = async (url, init) => {
  upstream.push({ url, body: JSON.parse(init.body) });
  return new Response('{"status":"Ok"}', { status: 200 });
};

const ev = { api_key: 'phc_test', event: '$pageview', distinct_id: 'abc', properties: { tool: 'demo' } };
const post = (body) => new Request('https://example.com/ingest/e', { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });

// 1. Valid event is forwarded to PostHog with a country property added.
let res = await worker.fetch(post(JSON.stringify(ev)), env);
assert.equal(res.status, 204);
assert.equal(upstream.length, 1);
assert.equal(upstream[0].url, 'https://us.i.posthog.com/i/v0/e/');
assert.equal(upstream[0].body.event, '$pageview');
assert.equal(upstream[0].body.properties.tool, 'demo');
assert.ok('country' in upstream[0].body.properties);

// 2. Wrong method, bad JSON, missing fields, oversized body are rejected without calling PostHog.
upstream = [];
res = await worker.fetch(new Request('https://example.com/ingest/e'), env);
assert.equal(res.status, 405);
res = await worker.fetch(post('not json'), env);
assert.equal(res.status, 400);
res = await worker.fetch(post(JSON.stringify({ event: 'x' })), env);
assert.equal(res.status, 400);
res = await worker.fetch(post(JSON.stringify([ev])), env);
assert.equal(res.status, 400);
res = await worker.fetch(post('x'.repeat(40000)), env);
assert.equal(res.status, 413);
assert.equal(upstream.length, 0);

// 3. PostHog failure becomes a 502 rather than an exception.
globalThis.fetch = async () => { throw new Error('network down'); };
res = await worker.fetch(post(JSON.stringify(ev)), env);
assert.equal(res.status, 502);

// 3b. Preview copies ("off") accept events but never forward them.
upstream = [];
globalThis.fetch = async (url, init) => { upstream.push({ url }); return new Response('ok'); };
res = await worker.fetch(post(JSON.stringify(ev)), { ...env, POSTHOG_INGEST_HOST: 'off' });
assert.equal(res.status, 204);
assert.equal(upstream.length, 0);

// 4. Short links redirect (case and trailing slash insensitive) when any exist.
const codes = Object.keys(links);
if (codes.length) {
  const code = codes[0];
  res = await worker.fetch(new Request(`https://example.com/${code.toUpperCase()}/`), env);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('Location'), new URL(links[code], 'https://example.com').toString());
}

// 5. Unknown paths fall through to the assets 404 page.
res = await worker.fetch(new Request('https://example.com/no-such-thing'), env);
assert.equal(res.status, 404);
assert.equal(assetsCalls.length, 1);

console.log(`worker tests passed (${codes.length} short links checked: ${codes.length ? 1 : 0})`);
