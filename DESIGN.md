# Design system: SprintLab

Status: incumbent implementation documented from `src/index.css` on 2026-11-17. The #49 refinements preserve the incumbent identity while adding an active-work hierarchy and appearance preferences. No redesign or reference brand has been selected. Product constraints live in [PRODUCT.md](PRODUCT.md).

## Overview

A task-focused browser interface with a centered application shell, project lists, native forms, sprint sections, and a five-column board. Clear labels, visible focus, and readable errors support the existing keyboard workflow. Existing screenshots are in [README.md](README.md).

## Colors

Semantic custom properties use CSS `light-dark()` with `color-scheme`. Explicit light/dark choices set the scheme; System leaves both schemes available so OS/browser changes apply automatically. Native form controls follow the same scheme.

| Role | Light | Dark |
|---|---|---|
| Canvas | `#f5f7fa` | `#0b1017` |
| Text / surface | `#1f2328` / `#ffffff` | `#e6edf3` / `#111820` |
| Muted text | `#59636e` | `#aebdcd` |
| Border / control border | `#d0d7de` / `#8c959f` | `#3b4959` / `#7a8b9f` |
| Link, focus, primary surface | `#0969da` | `#8fc5ff` |
| Primary text | `#ffffff` | `#111820` |
| Column surface | `#f6f8fa` | `#1a2430` |
| Error text / surface | `#b42330` / `#fff5f5` | `#ffaba8` / `#351b23` |
| Active / success | `#1a7f37` | `#8cdba1` |
| Completed | `#6639ba` | `#c8aeff` |

State badges keep textual meaning. Destructive buttons use white on `#b42330` in both appearances, and darken to `#8e1b26` on hover. Primary buttons darken to `#0550ae` in light and lighten to `#c5e4ff` in dark, so the label color stays put. Hover styles apply only for a fine pointer. Hover colors change immediately, and a press does not scale the button, so the label contrast and the click target stay put. Checkboxes, radios, and progress use `accent-color` in the same blue. Focus, selection, caret, and scrollbars use the semantic palette. This is an implementation record, not a full accessibility certification.

## Typography

System UI stack: `system-ui`, `-apple-system`, `Segoe UI`, `Roboto`, sans-serif. Base line height is 1.5. Item metadata uses 0.875rem; card titles use 1rem; project-row titles use 1.125rem; project-page titles use 1.75rem. Forms inherit the surrounding font.

## Layout and components

The `.app` shell has an 80rem maximum width, with 2rem/1.5rem vertical/horizontal padding and 1rem phone padding. Semantic spacing tokens use quarter-rem increments. Lists use separators. Project-list, current-sprint, and board-column surfaces use 12px corners; work cards use 8px; existing forms and confirmation panels retain 6px corners. Native fields use 4px/6px corners and thin borders. The current page in the header uses the subtle fill plus a 2px accent underline. On a board card, the status menu keeps its full label and wraps beside Edit when the column is narrow. The import file control uses the same border and button treatment as other fields.

The active goal leads, then the board, upcoming sprints, completed-history disclosure, and quieter project management. The current sprint uses a bordered surface with its goal/actions on the left and a compact work-progress summary on the right; it stacks at phone width. Project rows keep their own completion summary inside the existing content region. Board columns change from five to two at 1200px and one at 700px. At phone widths, empty columns are omitted when work exists; populated-column jump links aid navigation. Empty boards retain the Backlog prompt. All statuses remain available through native item controls.

Buttons, selects, text inputs, and summaries have at least 44px height. Primary actions use the accent fill, secondary controls use bordered surfaces, and destructive confirmation stays explicit. Status is always visible; assignment, description, and criteria use a native details disclosure. Keyboard focus uses a 2px outline with 2px offset. Do not visually reorder DOM controls or hide the focus-return target.

`WorkProgress` uses a labelled native progress element for Done/current-membership counts. Project summaries include all work in that project; active-sprint summaries include only currently assigned work and are independent of the board filter. Text counts and a status breakdown carry meaning alongside the bar. Empty work shows text without a ratio; phone status breakdowns omit zero-count entries. These are item counts, not effort, velocity, capacity, forecasts, or historical commitment measures.

Board titles lead their cards. Type and priority share a compact top line; acceptance-criteria count remains separate and never contributes to completion. In Progress uses the existing accent, Done uses the existing success role, and every status/priority keeps its text label. Empty desktop columns use a dashed boundary. The shell uses a neutral canvas and a small board mark; the system font and existing blue/neutral identity remain unchanged.

Preserve native labelled controls, confirmation panels, save/recovery errors, and focus behavior. Read the current CSS and components before modifying them; this file is a summary of their baseline.

## Reference material

The owner imported Awesome Design references in a local ignored `design-md/` folder and confirmed code-first design. No library brand is active. References may inspire a separately authorized design change; they do not replace the incumbent system automatically.
