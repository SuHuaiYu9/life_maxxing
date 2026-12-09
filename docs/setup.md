# One-time setup (about 20 minutes)

Everything here is free except the domain (about US$10 a year).

## 1. GitHub repo
1. Create an **empty private** repository (no README), e.g. `toolshed`.
2. Tell Claude the name. Claude pushes this code to it.

## 2. Domain
Pick something short you can say out loud in a video, because people will type it from the screen (e.g. `tinytools.app`). Buying it from Cloudflare Registrar is simplest: it's sold at cost and the DNS is already set up for step 3.

## 3. Cloudflare (hosting)
1. Sign up at dash.cloudflare.com (free plan).
2. **Workers & Pages → Create → Import a repository**. Connect GitHub and choose the repo.
3. Leave the build command empty. The deploy command is `npx wrangler deploy` (the default). Deploy.
4. **Settings → Domains & Routes → Add → Custom domain**: add your domain.
5. **Settings → Build**:
   - Build watch paths, include: `public/*`, `src/*`, `wrangler.jsonc` (so the daily metrics commit doesn't redeploy).
   - Keep non-production branch builds on. Each tool's pull request then gets a preview link you can open on your phone before merging.
6. Tell Claude the domain. Claude puts it in `site.json` and rebuilds.

## 4. PostHog (analytics)
1. Sign up at posthog.com, choose **US Cloud** (EU works too; tell Claude if you pick it).
2. Create a project. Copy the **Project API key** (starts with `phc_`) and send it to Claude. It's public by design; it goes in `site.json`.
3. Note the **Project ID** (Settings → Project → General).
4. Create a **personal API key**: Settings → Personal API keys → Create, scope **Query: Read** only, this project only.
5. In GitHub: repo **Settings → Secrets and variables → Actions → New repository secret**, add:
   - `POSTHOG_PERSONAL_API_KEY` = the personal key
   - `POSTHOG_PROJECT_ID` = the project ID
   Don't send the personal key in chat.
6. In GitHub **Actions → Pull metrics → Run workflow** once. It should say it wrote `metrics/report.md`.

## 5. Posting accounts
- TikTok and YouTube accounts for the tool brand (or your own, your call).
- A Reddit account. New accounts get filtered by many subreddits, so start commenting normally in the communities you'll post in now, a few weeks before you need it.

## Checks after setup
- Open `https://<domain>/` on your phone: the home page loads.
- In PostHog → Activity, a `$pageview` with `tool: home` appears within a minute.
