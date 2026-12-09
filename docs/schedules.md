# Scheduled tasks

These prompts run as Claude scheduled tasks once the first tool has been launched by hand. Each run starts fresh, so every prompt stands alone. Replace `OWNER/REPO` with the real repository.

Times are Singapore time and avoid the 9am–12pm SGT window, when runs are slower.

## Idea mining: Saturday 11:40pm

> Work in the GitHub repo OWNER/REPO. Read CLAUDE.md, then follow its "Idea mining" section. Research pain points online with web search and page fetches, add 3–6 new ideas to ideas/backlog.md in the format at the top of that file, re-score existing ideas if you find new evidence, and keep the list sorted by score. Every claim needs a source link; never invent evidence. Commit to a branch named ideas/YYYY-MM-DD and open a pull request titled "Ideas: YYYY-MM-DD" summarising the top three.

## Tool build: Monday and Thursday 10:50pm

> Work in the GitHub repo OWNER/REPO. Read CLAUDE.md, then follow its "Building a tool" section for the highest-scoring idea with status: ready in ideas/backlog.md. If no idea is ready, or the top idea can't be built in one page without a backend, stop and open an issue explaining why. Run every test listed in CLAUDE.md and look at the screenshots before opening the pull request. Never merge.

## Weekly review: Sunday 7:40pm

> Work in the GitHub repo OWNER/REPO. Read CLAUDE.md, then follow its "Weekly review" section using metrics/report.md and tools.json. Write docs/reviews/YYYY-MM-DD.md with keep / retry / kill calls and their reasons, feedback themes, and the next iteration for any kept tool. Apply status changes with node scripts/site.mjs status. Open a pull request titled "Review: YYYY-MM-DD" whose description starts with a five-line summary readable on a phone.
