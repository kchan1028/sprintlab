## Shipping changes

When a change is finished, use the `agent-pipeline` skill. Do not open PRs or merge by hand.
Tell it which agent you are (`claude`, `codex` or `grok`).

Settings for this repo (read by the pipeline script; delete any line to use the default):

```agent-pipeline
base: main
package_manager: npm
test_dir: e2e
max_review_loops: 3
local_tests: true
# true: PR text names roles (author, independent reviewer, test author), never AI tools
record_roles: false
# Owner decision 2026-11-29: GitHub merges once the required checks (check, e2e) pass.
auto_merge: true
wait_for_merge: false
merge_wait_hours: 72
# Scripted checks before review (verify-done run_checks.sh names): unit typecheck lint test build, or none
checks: typecheck,lint,unit
# Never auto-merged; PR gets the needs-human label
sensitive: AGENTS.md .agent-pipeline/** package.json package-lock.json .nvmrc .github/** **/.env* .dev.vars* functions/** server/** config/csp.ts public/_headers
# Changes only to these skip Playwright
docs_only: *.md docs/** **/*.md
# Hand-written pairs only: changed source glob = Playwright spec file or folder to run.
# Prefer "// @covers <glob>" in the spec; .agent-pipeline/test-map.txt is generated from those.
test_map:
```
