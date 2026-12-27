---
name: og
description: Share-card, favicon and PWA identity guidance.
user-invocable: false
---

# Share cards, favicon, and app icons

The published host slug is the fallback title when no explicit identity is configured. The OG injector owns share metadata.

The brand pass may use the marker `/workspace/.grok/og-pending`; it becomes stale after 10 minutes.

## Brand-asset pass: never wait for it

Dispatch the brand pass as a background task when available. Never call `wait_tasks` and never call `get_task_output` for that task. Both are prohibited because consuming the task output can suppress its completion notification.

When no task tool exists, build and verify the assets directly. Self-check with `node scripts/brand-check.mjs --game`.

For atomic hand-over use the recipes in references:
- `references/custom-card.md` for `public/og.jpg`
- `references/x-banner.md` for `public/x-banner.jpg`
- `references/brand-pass.md` for the staged asset pass
- `references/favicon-and-icons.md` for favicon and install icons
- `references/og-type-contract.md` for game metadata
- `references/placeholder-card.md` for plain utility apps

Games use `x:game` in `src/lib/og/site.json`; plain utilities may use the hosted placeholder.
