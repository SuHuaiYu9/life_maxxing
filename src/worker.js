// Runs only for requests that don't match a static file in ./public.
//   POST /ingest/e  -> forwards one analytics event to PostHog (first-party,
//                      so ad blockers don't hide most of the traffic)
//   /<short-code>   -> 302 to a tool page with tracking tags (src/links.json)
//   anything else   -> the 404 page
import links from './links.json' with { type: 'json' };

const MAX_EVENT_BYTES = 32 * 1024;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/ingest/e') return ingest(request, env);

    const code = url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (code && Object.prototype.hasOwnProperty.call(links, code)) {
      return Response.redirect(new URL(links[code], url.origin).toString(), 302);
    }

    return env.ASSETS.fetch(request);
  },
};

async function ingest(request, env) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const text = await request.text();
  if (text.length > MAX_EVENT_BYTES) return new Response('Event too large', { status: 413 });

  let event;
  try {
    event = JSON.parse(text);
  } catch {
    return new Response('Body is not JSON', { status: 400 });
  }
  if (!event || typeof event !== 'object' || Array.isArray(event) || !event.event || !event.api_key) {
    return new Response('Missing event or api_key', { status: 400 });
  }

  // Country from Cloudflare instead of the visitor's IP address.
  event.properties = Object.assign({}, event.properties, {
    country: (request.cf && request.cf.country) || null,
  });

  const host = env.POSTHOG_INGEST_HOST || 'us.i.posthog.com';
  if (host === 'off') return new Response(null, { status: 204 }); // preview copies: accept and drop

  try {
    const res = await fetch(`https://${host}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });
    return new Response(null, { status: res.ok ? 204 : 502 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
