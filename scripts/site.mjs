#!/usr/bin/env node
// Site generator. No dependencies.
//
//   node scripts/site.mjs new <slug> --name "Tip Splitter" --desc "Split a bill fairly in seconds."
//        [--short tip] [--price "$3/month"] [--feature "Save groups and send everyone their share"]
//        [--title "free bill splitter"]
//   node scripts/site.mjs status <slug> <building|live|kept|killed>
//   node scripts/site.mjs rebuild
//
// `new` creates public/<slug>/index.html, content/<slug>.md, short links, and a tools.json entry.
// `rebuild` regenerates the home page, 404 page, config.js, sitemap.xml and robots.txt from
// site.json + tools.json, and checks that every short link points at a real tool.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const p = (...parts) => join(ROOT, ...parts);

const RESERVED = new Set(['shared', 'ingest', 'index', '404', 'sitemap', 'robots', 'api', 'admin']);
const STATUSES = ['building', 'live', 'kept', 'killed'];

const readJson = (file) => JSON.parse(readFileSync(p(file), 'utf8'));
const writeJson = (file, data) => writeFileSync(p(file), JSON.stringify(data, null, 2) + '\n');

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fill(template, values) {
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (m, key) => {
    if (!(key in values)) throw new Error(`Template value missing: ${key}`);
    return values[key];
  });
}
function die(msg) {
  console.error(`error: ${msg}`);
  process.exit(1);
}
function today() {
  return new Date().toISOString().slice(0, 10);
}
function parseFlags(args) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].slice(2);
      const val = args[i + 1];
      if (val === undefined || val.startsWith('--')) die(`--${key} needs a value`);
      flags[key] = val;
      i++;
    } else rest.push(args[i]);
  }
  return { flags, rest };
}

function site() {
  const s = readJson('site.json');
  if (!s.name || !s.domain) die('site.json needs "name" and "domain"');
  return s;
}

// Six short links per tool: TikTok hooks A-C are <short>1-3, Shorts hooks A-C are <short>4-6.
function shortLinksFor(tool) {
  const rows = [];
  ['tiktok', 'youtube'].forEach((platform, pi) => {
    ['a', 'b', 'c'].forEach((hook, hi) => {
      const code = `${tool.short}${pi * 3 + hi + 1}`;
      const target = `/${tool.slug}/?utm_source=${platform}&utm_medium=video&utm_campaign=${tool.slug}&utm_content=hook-${hook}`;
      rows.push({ code, platform: platform === 'youtube' ? 'YouTube Shorts' : 'TikTok', hook: hook.toUpperCase(), target });
    });
  });
  return rows;
}

function cmdNew(args) {
  const { flags, rest } = parseFlags(args);
  const slug = rest[0];
  if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) die('slug must be lowercase words joined by hyphens, e.g. tip-splitter');
  if (RESERVED.has(slug)) die(`"${slug}" is reserved`);
  if (!flags.name || !flags.desc) die('--name and --desc are required');

  const tools = readJson('tools.json');
  if (tools.some((t) => t.slug === slug) || existsSync(p('public', slug))) die(`tool "${slug}" already exists`);

  const short = (flags.short || slug.split('-').map((w) => w[0]).join('')).toLowerCase();
  if (!/^[a-z]{2,8}$/.test(short)) die('--short must be 2-8 letters');
  const links = readJson('src/links.json');
  const tool = {
    slug,
    name: flags.name,
    description: flags.desc,
    title: flags.title || `free ${flags.name.toLowerCase()}`,
    short,
    price: flags.price || '$4/month',
    feature: flags.feature || 'Save your work and export it',
    status: 'building',
    created: today(),
  };
  const shortRows = shortLinksFor(tool);
  for (const r of shortRows) {
    if (links[r.code]) die(`short link "${r.code}" is taken; pass a different --short`);
    if (RESERVED.has(r.code) || existsSync(p('public', r.code))) die(`short link "${r.code}" clashes with a page; pass a different --short`);
  }

  const s = site();
  const url = `https://${s.domain}/${slug}/`;
  const jsonld = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: tool.name,
    url,
    description: tool.description,
    applicationCategory: 'UtilityApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }).replace(/</g, '\\u003c');

  const html = fill(readFileSync(p('templates/tool/index.html'), 'utf8'), {
    NAME: escapeHtml(tool.name),
    TITLE_SUFFIX: escapeHtml(tool.title),
    DESCRIPTION: escapeHtml(tool.description),
    SITE_NAME: escapeHtml(s.name),
    DOMAIN: escapeHtml(s.domain),
    SLUG: slug,
    PRICE: escapeHtml(tool.price),
    PRO_FEATURE: escapeHtml(tool.feature),
    JSONLD: jsonld,
  });
  mkdirSync(p('public', slug), { recursive: true });
  writeFileSync(p('public', slug, 'index.html'), html);

  const shortTable = shortRows
    .map((r) => `| ${r.platform} ${r.hook} | ${r.platform} | ${r.hook} | ${s.domain}/${r.code} |`)
    .join('\n');
  const utm = (source, medium, content) =>
    `${url}?utm_source=${source}&utm_medium=${medium}&utm_campaign=${slug}&utm_content=${content}`;
  const utmTable = [
    ['Reddit (replace SUBREDDIT)', utm('reddit', 'post', 'SUBREDDIT')],
    ['Forum (replace FORUM)', utm('forum', 'post', 'FORUM')],
    ['Anywhere else (replace PLACE)', utm('other', 'post', 'PLACE')],
  ]
    .map(([where, link]) => `| ${where} | ${link} |`)
    .join('\n');
  mkdirSync(p('content'), { recursive: true });
  writeFileSync(
    p('content', `${slug}.md`),
    fill(readFileSync(p('templates/content-kit.md'), 'utf8'), {
      NAME: tool.name,
      DOMAIN: s.domain,
      SLUG: slug,
      DATE: tool.created,
      SHORT_LINK_ROWS: shortTable,
      UTM_ROWS: utmTable,
    })
  );

  for (const r of shortRows) links[r.code] = r.target;
  writeJson('src/links.json', links);
  tools.push(tool);
  writeJson('tools.json', tools);
  rebuild();

  console.log(`Created public/${slug}/index.html and content/${slug}.md`);
  console.log(`Short links: ${shortRows.map((r) => '/' + r.code).join(' ')}`);
}

function cmdStatus(args) {
  const [slug, status] = args;
  if (!STATUSES.includes(status)) die(`status must be one of: ${STATUSES.join(', ')}`);
  const tools = readJson('tools.json');
  const tool = tools.find((t) => t.slug === slug);
  if (!tool) die(`no tool "${slug}" in tools.json`);
  tool.status = status;
  tool[`${status}_on`] = today();
  writeJson('tools.json', tools);
  rebuild();
  console.log(`${slug} is now ${status}`);
}

function rebuild() {
  const s = site();
  const tools = readJson('tools.json');
  const listed = tools.filter((t) => t.status !== 'killed');

  const list = listed.length
    ? '<ul class="tool-list">\n' +
      listed
        .map((t) => `        <li><a href="/${t.slug}/">${escapeHtml(t.name)}</a><p>${escapeHtml(t.description)}</p></li>`)
        .join('\n') +
      '\n      </ul>'
    : '<p class="empty">The first tool is on its way.</p>';

  const common = { SITE_NAME: escapeHtml(s.name), DOMAIN: escapeHtml(s.domain) };
  writeFileSync(p('public/index.html'), fill(readFileSync(p('templates/home.html'), 'utf8'), { ...common, TOOL_LIST: list }));
  writeFileSync(p('public/404.html'), fill(readFileSync(p('templates/404.html'), 'utf8'), common));

  const clientConfig = { name: s.name, domain: s.domain, posthogKey: s.posthogKey || '' };
  writeFileSync(
    p('public/shared/config.js'),
    '// Generated from site.json by scripts/site.mjs. Edit site.json, then run: node scripts/site.mjs rebuild\n' +
      `window.SITE_CONFIG = ${JSON.stringify(clientConfig, null, 2)};\n`
  );

  const urls = [`https://${s.domain}/`, ...listed.map((t) => `https://${s.domain}/${t.slug}/`)];
  writeFileSync(
    p('public/sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map((u) => `  <url><loc>${escapeHtml(u)}</loc></url>`).join('\n') +
      '\n</urlset>\n'
  );
  writeFileSync(p('public/robots.txt'), `User-agent: *\nDisallow: /ingest/\n\nSitemap: https://${s.domain}/sitemap.xml\n`);

  // Keep every tool page in step with site.json (domain in canonical/OG/JSON-LD URLs, brand name).
  for (const t of tools) {
    const file = p('public', t.slug, 'index.html');
    if (!existsSync(file)) continue;
    const before = readFileSync(file, 'utf8');
    const after = before
      .replace(new RegExp(`https://[^/"\\s]+/${t.slug}/`, 'g'), `https://${s.domain}/${t.slug}/`)
      .replace(/(<a class="brand" href="\/">)[^<]*(<\/a>)/, `$1${escapeHtml(s.name)}$2`)
      .replace(/ \| [^<|]*<\/title>/, ` | ${escapeHtml(s.name)}</title>`);
    if (after !== before) writeFileSync(file, after);
  }

  const links = readJson('src/links.json');
  for (const [code, target] of Object.entries(links)) {
    const slug = target.split('/')[1];
    if (!tools.some((t) => t.slug === slug)) console.warn(`warning: short link /${code} points at unknown tool "${slug}"`);
  }
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'new') cmdNew(args);
else if (cmd === 'status') cmdStatus(args);
else if (cmd === 'rebuild') { rebuild(); console.log('Rebuilt home, 404, config, sitemap, robots.'); }
else die('usage: node scripts/site.mjs <new|status|rebuild> ... (see the top of this file)');
