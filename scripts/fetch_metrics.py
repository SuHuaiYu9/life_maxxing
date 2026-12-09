#!/usr/bin/env python3
"""Pull per-tool stats from PostHog and write metrics/latest.json + metrics/report.md.

Runs daily in GitHub Actions (.github/workflows/metrics.yml). Standard library only.

Environment:
  POSTHOG_PERSONAL_API_KEY  personal API key with "Query: read" scope
  POSTHOG_PROJECT_ID        numeric project ID (PostHog > Settings > Project)
  POSTHOG_APP_HOST          https://us.posthog.com (default) or https://eu.posthog.com

Local testing without PostHog:
  python3 scripts/fetch_metrics.py --fixture tests/fixtures/metrics.json
  python3 scripts/fetch_metrics.py --dry-run      # print the queries
"""
import argparse
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "metrics")
WINDOW_DAYS = 60
TRIAL_DAYS = 14

TOOL_FILTER = "properties.tool NOT IN ('', 'home', '404') AND properties.tool IS NOT NULL"

QUERIES = {
    # One row per tool: the funnel from visit to payment intent.
    "tools": f"""
SELECT
  properties.tool AS tool,
  uniqIf(distinct_id, event = '$pageview') AS visitors,
  uniqIf(distinct_id, event = 'tool_used') AS users,
  uniqIf(distinct_id, event = '$pageview' AND toInt(properties.days_since_first) >= 1
                    AND toInt(properties.days_since_first) <= 7) AS returners_7d,
  uniqIf(distinct_id, event = 'pay_click') AS pay_clickers,
  uniqIf(distinct_id, event = 'email_submitted') AS emails,
  countIf(event = 'feedback') AS feedback_count,
  round(avgIf(toFloat(properties.engaged_seconds), event = '$pageleave'), 1) AS avg_engaged_seconds,
  minIf(timestamp, event = '$pageview' AND properties.src_medium != '') AS first_tracked_visit
FROM events
WHERE timestamp > now() - INTERVAL {WINDOW_DAYS} DAY AND {TOOL_FILTER}
GROUP BY tool
ORDER BY visitors DESC
LIMIT 200
""",
    # Which post sent people, and did they use the tool. Attribution is first touch per tool.
    "sources": f"""
SELECT
  properties.tool AS tool,
  properties.src_source AS source,
  properties.src_content AS content,
  uniqIf(distinct_id, event = '$pageview') AS visitors,
  uniqIf(distinct_id, event = 'tool_used') AS users,
  uniqIf(distinct_id, event = 'pay_click') AS pay_clickers
FROM events
WHERE timestamp > now() - INTERVAL {WINDOW_DAYS} DAY AND {TOOL_FILTER}
GROUP BY tool, source, content
ORDER BY tool, visitors DESC
LIMIT 1000
""",
    "daily": f"""
SELECT
  toDate(timestamp) AS day,
  properties.tool AS tool,
  uniq(distinct_id) AS visitors
FROM events
WHERE event = '$pageview' AND timestamp > now() - INTERVAL 30 DAY AND {TOOL_FILTER}
GROUP BY day, tool
ORDER BY day, tool
LIMIT 5000
""",
    "feedback": """
SELECT timestamp, properties.tool AS tool, properties.text AS text
FROM events
WHERE event = 'feedback' AND timestamp > now() - INTERVAL 14 DAY
ORDER BY timestamp DESC
LIMIT 200
""",
}


def run_query(host, project_id, key, name, sql):
    url = f"{host.rstrip('/')}/api/projects/{project_id}/query/"
    body = json.dumps({"query": {"kind": "HogQLQuery", "query": sql}, "name": f"toolshed-{name}"}).encode()
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            data = json.load(res)
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:500]
        raise SystemExit(f"PostHog query '{name}' failed: HTTP {e.code}: {detail}")
    return {"columns": data.get("columns") or [], "results": data.get("results") or []}


def rows(raw):
    cols = raw["columns"]
    return [dict(zip(cols, r)) for r in raw["results"]]


def pct(part, whole):
    return f"{100 * part / whole:.0f}%" if whole else "–"


def load_tools():
    path = os.path.join(ROOT, "tools.json")
    with open(path) as f:
        return {t["slug"]: t for t in json.load(f)}


def days_since(ts, now):
    if not ts:
        return None
    try:
        t = dt.datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
    except ValueError:
        return None
    if t.year < 2000:  # ClickHouse returns the epoch when no row matched
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=dt.timezone.utc)
    return (now - t).days


def render_report(data, now):
    registry = load_tools()
    tools = rows(data["tools"])
    sources = rows(data["sources"])
    feedback = rows(data["feedback"])
    by_tool = {t["tool"]: t for t in tools}

    lines = [
        "# Tool metrics",
        "",
        f"Updated {now.strftime('%Y-%m-%d %H:%M')} UTC. Last {WINDOW_DAYS} days. Unique visitors throughout.",
        "",
        "Day = days since the first visit through a tracked link (the trial clock). "
        f"Decide keep or kill at day {TRIAL_DAYS}.",
        "",
        "| Tool | Status | Day | Visitors | Used it | Came back (1–7d) | Pay clicks | Emails | Avg engaged |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    slugs = list(dict.fromkeys(list(by_tool) + [s for s, t in registry.items() if t.get("status") != "killed"]))
    for slug in slugs:
        t = by_tool.get(slug, {})
        v = int(t.get("visitors") or 0)
        u = int(t.get("users") or 0)
        r = int(t.get("returners_7d") or 0)
        pc = int(t.get("pay_clickers") or 0)
        em = int(t.get("emails") or 0)
        day = days_since(t.get("first_tracked_visit"), now)
        status = registry.get(slug, {}).get("status", "unknown")
        eng = t.get("avg_engaged_seconds")
        lines.append(
            f"| {slug} | {status} | {day if day is not None else 'not launched'} | {v} | {u} ({pct(u, v)}) | "
            f"{r} ({pct(r, v)}) | {pc} ({pct(pc, v)}) | {em} | {f'{eng:.0f}s' if isinstance(eng, (int, float)) else '–'} |"
        )

    lines += ["", "## Where visitors came from (first touch)", ""]
    if sources:
        lines += ["| Tool | Source | Post/hook | Visitors | Used it | Pay clicks |", "|---|---|---|---|---|---|"]
        for s in sources:
            v = int(s.get("visitors") or 0)
            u = int(s.get("users") or 0)
            lines.append(
                f"| {s.get('tool')} | {s.get('source') or '–'} | {s.get('content') or '–'} | {v} | {u} ({pct(u, v)}) | {int(s.get('pay_clickers') or 0)} |"
            )
    else:
        lines.append("No visits yet.")

    lines += ["", "## Feedback (last 14 days)", ""]
    if feedback:
        for f in feedback:
            text = " ".join(str(f.get("text") or "").split())[:300]
            lines.append(f"- **{f.get('tool')}** ({str(f.get('timestamp'))[:10]}): {text}")
    else:
        lines.append("None yet.")
    return "\n".join(lines) + "\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fixture", help="read query results from this JSON file instead of PostHog")
    ap.add_argument("--dry-run", action="store_true", help="print the queries and exit")
    args = ap.parse_args()

    if args.dry_run:
        for name, sql in QUERIES.items():
            print(f"-- {name}{sql}")
        return

    now = dt.datetime.now(dt.timezone.utc)
    if args.fixture:
        with open(args.fixture) as f:
            data = json.load(f)
    else:
        key = os.environ.get("POSTHOG_PERSONAL_API_KEY", "").strip()
        project = os.environ.get("POSTHOG_PROJECT_ID", "").strip()
        host = os.environ.get("POSTHOG_APP_HOST", "").strip() or "https://us.posthog.com"
        if not key or not project:
            print("PostHog secrets not set yet; skipping. See docs/setup.md.")
            return
        data = {name: run_query(host, project, key, name, sql) for name, sql in QUERIES.items()}

    os.makedirs(OUT_DIR, exist_ok=True)
    with open(os.path.join(OUT_DIR, "latest.json"), "w") as f:
        json.dump({"generated_at": now.isoformat(), **data}, f, indent=1, default=str)
        f.write("\n")
    with open(os.path.join(OUT_DIR, "report.md"), "w") as f:
        f.write(render_report(data, now))
    print("Wrote metrics/latest.json and metrics/report.md")


if __name__ == "__main__":
    sys.exit(main())
