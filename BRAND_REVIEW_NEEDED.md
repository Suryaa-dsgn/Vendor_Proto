# Brand review needed

**Status: the Arth Figma reference was NOT inspected.** No colour, font, logo or spacing value in this prototype was extracted from it.

Reference: https://www.figma.com/proto/n253IKrl4L5OgVbChekqO2/Arth?node-id=2818-3

## What was tried (28 Nov 2026)
- The Figma Dev Mode MCP tools in this environment returned "enable the Dev Mode MCP Server in the Figma desktop app". No screenshot, variables or inspect data were obtained.
- No exported screenshots or logo assets were provided in the handoff folder.

## What the prototype uses instead (provisional)
All tokens live in `src/design/tokens.css` and are mapped in `tailwind.config.ts`.

| Token | Value | Note |
|---|---|---|
| `--primary` | `#145C51` | **Proposed** deep teal from the handoff fallback. Replace with the verified Arth anchor. |
| `--muted-foreground` | `#5B6B7F` | Darkened from the handoff's `#64748B` so labels on `--surface` meet WCAG AA. |
| Other colours | as in `01_BRAND_AND_DESIGN_SYSTEM.md` | background, foreground, surface, border, success, warning, destructive |
| Typeface | Inter (variable, bundled via `@fontsource-variable/inter`) | Fallback per handoff; verify the official family. |
| Radius | cards 16px, buttons 12px | Within the handoff's 14 to 18px / 12 to 14px ranges. |
| Logo | Text wordmark "Arth Vendor" plus a neutral "A" monogram | **Not the corporate logo.** Used also for the PWA icons. |
| Icons | Phosphor (regular, duotone used sparingly) | Single icon family, as specified. |

## To finish brand verification
1. Open the Figma file (or export screenshots) and record: logo treatment, primary/secondary colours with exact values, typefaces and weights, corner radii, icon style, spacing rhythm.
2. Pick ONE primary colour for CTAs and selected states; keep other brand colours out of routine UI.
3. Update `src/design/tokens.css` only (components read the variables), re-check contrast (AA), and re-run `npm run screenshots`.
4. Replace `public/icons/monogram.svg` and regenerate PNGs (`node scripts/screenshots.mjs <url> --icons-only`) only with an approved logo asset.
