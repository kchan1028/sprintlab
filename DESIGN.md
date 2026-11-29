# Design system: SprintLab

Status: warm paper and cool charcoal palettes documented from `src/index.css` on 2026-11-29. Appearance still follows light, dark, and system. Product constraints live in [PRODUCT.md](PRODUCT.md).

## Overview

A task-focused browser interface with a centered application shell, project lists, native forms, sprint sections, and a five-column board. Clear labels, visible focus, and readable errors support the existing keyboard workflow. Existing screenshots are in [README.md](README.md).

## Colors

Semantic custom properties use CSS `light-dark()` with `color-scheme`. Explicit light/dark choices set the scheme; System leaves both schemes available so OS/browser changes apply automatically. Native form controls follow the same scheme.

| Role | Light | Dark |
|---|---|---|
| Canvas | `#f3efe6` | `#111318` |
| Text / surface | `#1c1915` / `#fffdf8` | `#e9edf4` / `#1e232c` |
| Muted text | `#3f3832` | `#aeb9c8` |
| Border / control border | `#ddd4c4` / `#8d8272` | `#343d4a` / `#788799` |
| Link, focus, primary surface | `#0e4f42` | `#9ee0d2` |
| Primary text | `#fffdf8` | `#111318` |
| Column surface | `#efe8db` | `#171b22` |
| Secondary control hover | `#efe8db` | `#292f3a` |
| Progress track / fill | `#efe8db` / `#0e4f42` | `#697789` / `#b1eddf` |
| Error text / surface | `#9f1d1d` / `#f8ece8` | `#ffb4a9` / `#3a221c` |
| Active / success | `#0e4f42` | `#8fddc4` |
| Completed | `#3d2a6d` | `#d4c4f5` |

State badges keep textual meaning. Destructive buttons use white on `#9f1d1d` in light and `#d23b32` in dark, so the fill stays distinct from the dark surface. Focus, selection, caret, and scrollbars use the semantic palette. This is an implementation record, not a full accessibility certification.

## Typography

`Avenir Next`, then `Segoe UI`, `ui-sans-serif`, `system-ui`, sans-serif. Base line height is 1.5. Headings use a slight negative tracking. Item metadata uses 0.875rem; card titles use 1rem; project-row titles use 1.125rem; project-page titles use 1.75rem. Forms inherit the surrounding font.

## Layout and components

The `.app` shell has an 80rem maximum width, with 2rem/1.5rem vertical/horizontal padding and 1rem phone padding. Semantic spacing tokens use quarter-rem increments. Lists use separators. Project-list, current-sprint, and board-column surfaces use 12px corners; work cards use 8px; buttons and selects use 8px corners; existing forms and confirmation panels retain 6px corners. Native fields use 4px corners and thin borders. The import file control uses that border and the same button treatment as other fields.

The active goal leads, then the board, upcoming sprints, completed-history disclosure, and quieter project management. The current sprint uses a bordered surface with its goal/actions on the left and a compact work-progress summary on the right; it stacks at phone width. Project rows keep their own completion summary inside the existing content region. Board columns change from five to two at 1200px and one at 700px. At phone widths, empty columns are omitted when work exists; populated-column jump links aid navigation. Empty boards retain the Backlog prompt. All statuses remain available through native item controls.

Buttons, selects, text inputs, and summaries have at least 44px height. Primary actions use the accent fill, secondary controls use bordered surfaces, and destructive confirmation stays explicit. Status is always visible; assignment, description, and criteria use a native details disclosure. Keyboard focus uses a 2px outline with 2px offset. Do not visually reorder DOM controls or hide the focus-return target.

`WorkProgress` uses a labelled native progress element for Done/current-membership counts. Project summaries include all work in that project; active-sprint summaries include only currently assigned work and are independent of the board filter. Text counts and a status breakdown carry meaning alongside the bar. Empty work shows text without a ratio; phone status breakdowns omit zero-count entries. These are item counts, not effort, velocity, capacity, forecasts, or historical commitment measures.

Board titles lead their cards. On a board card, the status menu keeps its full label and wraps beside Edit when the column is narrow. Type and priority share a compact top line; acceptance-criteria count remains separate and never contributes to completion. In Progress uses the existing accent, Done uses the existing success role, and every status/priority keeps its text label. Empty desktop columns use a dashed boundary. The shell uses a warm paper canvas in light mode and a cool charcoal canvas in dark mode. Dark mode uses a recessed sprint surface, raised work cards, quieter panel borders, and stronger outlines for controls. The current page keeps a subtle surface plus an accent underline.

Preserve native labelled controls, confirmation panels, save/recovery errors, and focus behavior. Read the current CSS and components before modifying them; this file is a summary of their baseline.

## Reference material

The owner imported Awesome Design references in a local ignored `design-md/` folder and confirmed code-first design. No library brand is active. References may inspire a separately authorized design change; they do not replace the incumbent system automatically.
