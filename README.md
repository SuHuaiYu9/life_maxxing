# Toolshed

Small free web tools, each built in a night for one pain point found online, launched with short videos and forum posts, and kept or killed after 14 days of real usage data.

- How the repo works and how tools get built: [CLAUDE.md](CLAUDE.md)
- One-time setup: [docs/setup.md](docs/setup.md)
- Scheduled task prompts: [docs/schedules.md](docs/schedules.md)
- Ideas: [ideas/backlog.md](ideas/backlog.md)
- Latest numbers: [metrics/report.md](metrics/report.md) (updated daily)

## Stack

Plain HTML/CSS/JS served by a Cloudflare Worker with static assets. No build step, no dependencies. PostHog for analytics through a first-party proxy (`/ingest/e`). A GitHub Action pulls stats daily into `metrics/`.

## Quick commands

```sh
node scripts/site.mjs new <slug> --name "..." --desc "..."   # new tool from the template
python3 tests/smoke.py                                       # headless-browser checks on every page
node tests/worker.test.mjs                                   # Worker unit tests
npx wrangler dev                                             # run locally at http://localhost:8787
```
