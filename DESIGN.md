---
name: OpenBanner
description: A hand-hung scoreboard for your subscriber number
colors:
  board: "#155740"
  board-deep: "#0e3d2d"
  board-seam: "#0a2e21"
  plate: "#f5f7f2"
  sheet: "#ffffff"
  ink: "#10241c"
  amber: "#e9b11c"
  amber-hi: "#f5c439"
  muted-on-board: "#c4ddcf"
  muted-on-sheet: "#4a6155"
  link-on-board: "#ffd45c"
  link-on-sheet: "#145c42"
typography:
  display:
    fontFamily: "Saira Condensed, sans-serif"
    fontSize: "clamp(3rem, 8vw, 6rem)"
    fontWeight: 800
    lineHeight: 0.98
  headline:
    fontFamily: "Saira Condensed, sans-serif"
    fontSize: "clamp(2.2rem, 4vw, 3.2rem)"
    fontWeight: 800
    lineHeight: 1.04
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  sm: "6px"
  md: "10px"
components:
  button-primary:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.amber-hi}"
  sheet:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
---

# Design System: OpenBanner

## Overview

**Creative North Star: "The hand-hung scoreboard"**

A painted green board where your number gets changed for you. White number plates hang on amber hooks; anything you read at length or fill in sits on a white lineup sheet. It should feel like a local ground, not a developer tool, a generic AI start-up or a game.

**Key Characteristics:**
- Green board as the ground, white sheets for reading and forms
- The subscriber number as physical plates
- Amber only for hooks, rails and the next action
- Flat paint with one soft shadow where something is hung or laid on the board

## Colors

- **Board** (#155740, deep #0e3d2d, seam #0a2e21): page ground, alternating bands, navigation and toolbars.
- **Plate / sheet** (#f5f7f2, #ffffff): number plates, text on the board, and reading surfaces.
- **Ink** (#10241c): text on white and on amber.
- **Amber** (#e9b11c): primary action, header rail, plate hooks, progress fill, selection.

Components use role tokens (`--bg`, `--text`, `--muted`, `--border`, `--link`, `--error`, `--success`). `:root` sets them for the board; sheet surfaces (`.step`, `.panel`, `.modal`, `.left`, `.right`, `.lineup`) redefine them.

**The Amber Rule.** Amber marks what to do next or what holds something up. It is not decoration.

## Typography

**Display:** Saira Condensed 700/800. **Body:** Figtree 400/600/700. **Code:** JetBrains Mono, only for values to copy and code. All self-hosted. The faces under `public/fonts` that appear inside banner designs are user content, not part of this system.

Tabular numerals everywhere. No letter-spaced labels or eyebrows above headings.

## Layout

Content up to 1160px with a gutter of at least 20px. Landing sections are full-width bands with 80px vertical padding (56px on phones). Breakpoints: 1100, 900 and 640px. Comparisons are tables, sequences are numbered; no rows of identical icon cards.

## Elevation & Depth

`--lift: 0 6px 16px -6px rgba(3, 20, 13, 0.55)` under sheets, panels and framed banners. Plates have their own short shadow. Nothing glows or blurs.

## Shapes

6px corners on controls, 10px on sheets and dialogs. Banners are framed with a 3 to 6px white border. A 5px amber rail closes the header and the setup scoreboard.

## Components

- **Number plates** (`components/Plates.tsx`): one plate per digit on two amber hooks; only a changed digit swings in (0.7s). Still under reduced motion. Use for real or clearly labelled example numbers and sequence numbers.
- **Buttons:** amber fill for the primary action; otherwise a 2px outline. `.lg` uses the display face.
- **Setup scoreboard:** numbered boxes across the top; current step is a white plate, finished steps are amber and struck through.
- **Desktop layout:** app pages are 1160px wide. The dashboard is a main column plus a 320px column of numbers; account settings sit side by side. Everything stacks below 900px.
- **Navigation:** one header menu on every page, studio included, in the order of use (Make a banner, Templates, Stream overlay, Auto updater, Dashboard, Settings, Help), collapsing to a Menu button below 1000px. Dashboard and Settings add a row of tabs, the current one filled white. No sidebar, and no second button style for something already in the menu. Making a banner comes before automating it.
- **Notes and toasts:** full 2px border, never a one-sided bar.

## Do's and Don'ts

### Do:
- **Do** label every example number as an example.
- **Do** put long reading and forms on a white sheet.

### Don't:
- **Don't** add gradients, glows or glass to the interface.
- **Don't** use amber as a large background.
