# Feature overview

Summary of [PRODUCT.md](PRODUCT.md) and [roadmap.md](roadmap.md#delivery-status). The product record owns requirements; the roadmap owns priorities and status.

| Feature | What it does | Status | Requirement |
|---|---|---|---|
| Projects and work items | Manage personal projects, stories, bugs and acceptance criteria | Implemented | [Core flow 1](PRODUCT.md#core-flows-and-acceptance-criteria) |
| Board | Five statuses with labelled controls; active-sprint default and disclosed details in #49 | Implemented ([PR #50](https://github.com/kchan1028/sprintlab/pull/50)) | [Core flow 1](PRODUCT.md#core-flows-and-acceptance-criteria) |
| Progress summaries | Project completion, active-sprint Done/total, and labelled status counts using current items | Implemented in #54; review required before merge | [Capabilities](PRODUCT.md#capabilities-and-constraints) |
| Sprints | Goal, dates, planning, assignment, completion, review and retro | Implemented | [Core flows 2–3](PRODUCT.md#core-flows-and-acceptance-criteria) |
| Your data | JSON export, validated previewed replacement import, Jira CSV import (also from Projects), demo data | Implemented | [Core flow 4](PRODUCT.md#core-flows-and-acceptance-criteria) |
| Story export | Download one story or bug as a Jira-style PDF named assignee-ticket-title | Implemented; review required before merge | [Capabilities](PRODUCT.md#capabilities-and-constraints) |
| Recovery | Failed-save retry/download and corrupt-data recovery | Implemented | [Core flow 4](PRODUCT.md#core-flows-and-acceptance-criteria) |
| Optional drafter | Review suggested stories before saving | Implemented; real-key success unverified | [Core flow 5](PRODUCT.md#core-flows-and-acceptance-criteria) |
| Appearance | System, Light, and Dark with a separate remembered preference | Implemented ([PR #50](https://github.com/kchan1028/sprintlab/pull/50)) | [Appearance flow](PRODUCT.md#core-flows-and-acceptance-criteria) |

## Planned features

The focused-workspace and appearance pass is implemented through [PR #50](https://github.com/kchan1028/sprintlab/pull/50). The [focus follow-up](https://github.com/kchan1028/sprintlab/issues/51) is prepared separately and remains unpublished. No further app feature scope is approved. Verification work and unresolved decisions are in the [roadmap](roadmap.md#critical-risks-and-decision-points). Accounts, sync, and team workflows remain out of scope.
