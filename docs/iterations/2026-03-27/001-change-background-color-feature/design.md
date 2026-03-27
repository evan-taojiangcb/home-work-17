# Design — Change Background Color to Green

## Summary
Modify the `--background` CSS variable in `packages/ui/src/styles/globals.css` to use a green color.

## Affected Files
- `packages/ui/src/styles/globals.css` (line 10: `--background` value in `:root`)

## Architecture Impact
**无架构变更** — 仅修改一个 CSS 变量值。

## Structure Impact
- No directory changes
- No workspace changes
- No API changes
- No data model changes

## Design Decision
Use `oklch(0.7 0.15 145)` as the green background. This is a medium-light green that:
- Is pleasant on the eyes (not neon, not olive)
- Maintains sufficient contrast with the dark foreground text
- Uses the same oklch color space as the existing design system

## Verification
- Browser: Visual inspection via Chrome DevTools MCP
- No unit tests required for pure CSS changes
