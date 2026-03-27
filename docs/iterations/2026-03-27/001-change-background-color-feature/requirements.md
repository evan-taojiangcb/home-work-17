# Requirements — Change Background Color to Green

## Summary
Change the `--background` CSS variable value from the current dark color to a green color.

## Change Size
Micro

## Impact Scope
- File: `packages/ui/src/styles/globals.css`
- Only CSS custom property `--background` value change in `:root`

## Acceptance Criteria
1. `--background` in `:root` is set to a green color
2. The green color is visually pleasant and not too bright/dark
3. Background is applied via `bg-background` utility class to the body
4. Light mode only (no dark mode change unless explicitly requested)
