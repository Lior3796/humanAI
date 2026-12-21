---
name: build-from-design
description: Build or change a HumanAI screen, page or UI component 1:1 from the design in design/. Use for any UI work - a new screen, a component, a layout fix, or "make it look like the design".
---

# Build from design

The design in `design/` is the spec. The goal is a pixel-close match, built from shared components and tokens.

## 1. Find the reference

- Read `design/DESIGN.md`.
- Pick the screen from its screen map. Read `design/screens/NN-name.html` in full, including its `<style>` block, and open `design/screenshots/NN-name.png`.
- For a single component, find every screen that uses its class (grep `design/screens/` for the class name, such as `chip-ai`) so you build all its variants at once.

## 2. Set up tokens (once per project)

If the app has no tokens yet:
- Import `design/tokens.css` in the global stylesheet.
- Map the tokens into Tailwind's theme (for Tailwind v4, an `@theme` block) so classes like `bg-signal`, `text-muted`, `border-line`, `rounded-md`, `font-display` exist. Use the token names as they are.
- Load the fonts with `next/font/google`: Frank Ruhl Libre (700, 900), Assistant (400 to 800), IBM Plex Mono (400, 500), with the Hebrew subset where offered.
- Set `<html lang="he" dir="rtl">`.

## 3. Build

- Reuse `components/ui/*` first. Build a missing shared component there once, with the variants listed in DESIGN.md's component inventory.
- Translate the reference markup into React + Tailwind. Keep the same DOM order, text, sizes and gaps. Use the exact pixel values from the reference style block, mapped to tokens.
- Use logical properties (`ms-*`, `pe-*`, `start-*`) for RTL.
- Replace hardcoded demo data with typed props or mock data in the same shape; keep the demo copy for now.
- Use Lucide icons at the sizes in the reference.

## 4. Verify

- Run the app and take a Playwright screenshot of the page at 1440x900 (1440x1010 for task detail).
- Compare it with `design/screenshots/NN-name.png`. Fix differences in layout, spacing, type and colour before you report done.
- Check: lime is only a fill, human avatars are circles and agent avatars are rounded squares, the sidebar is black, headings use Frank Ruhl Libre.

## 5. Report

Say which screen or component you built, which shared components you created or reused, and any place you left the design on purpose.
