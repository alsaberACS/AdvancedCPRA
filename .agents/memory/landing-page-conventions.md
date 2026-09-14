---
name: Landing page conventions
description: Routing, asset pipeline and styling boundaries for the white landing page vs. the calculator page; how to screenshot animated pages reliably.
---

## Routing
- `/` = marketing landing (`client/src/pages/Landing.tsx`); `/calculator` and `/project7` = the calculator (`Project7.tsx`). Routes are `React.lazy` code-split.
- **Why:** the user asked for a separate "impressive landing page"; the calculator's own purple hero was left untouched on purpose (user wants the calculator identical to the reference repo).

## Styling boundary
- The landing uses explicit hex colors and explicit font-family classes (`font-['DM_Sans']`, `font-['IBM_Plex_Mono']`, `font-['Libre_Baskerville']`). Global shadcn tokens / `@theme` fonts in `index.css` must stay as they are.
- **Why:** a first draft changed the global tokens (teal primary, warm background, DM Sans) and that silently restyled the calculator's shadcn components. Note `@theme inline` bakes font values into utilities, so overriding `--font-mono` on a wrapper does not work.
- Page ground is pure white per the user's explicit request; small coral text/CTA uses `#c53a21` (AA contrast), `#e24c32` only for large display text.

## Photo assets
- User's DNA/molecule photos (1–12 MB originals in `attached_assets/`) are served as resized WebP from `client/public/landing/` (~70–470 KB each). Never import the originals through Vite.
- Three transparent cutouts (`*-cutout.webp`) were made with the background-removal tool from the resized JPGs; source PNGs live in `attached_assets/cutouts/`.
- White-background renders are composited with `mix-blend-multiply` + `mask-image` gradient fades; a plain multiply without a mask leaves a visible rectangle because the photo backgrounds are not pure white.

## Screenshots of animated pages
- `chromium --headless --screenshot --virtual-time-budget` is unreliable with framer-motion (random elements captured mid-fade or missing). Use a CDP script (remote-debugging-port, real `setTimeout` waits, scroll through the page to trigger `whileInView`, then `Page.captureScreenshot`) — `/repl/tools/bin/chromium` and the `ws` package are available.
- The `Screenshot` tool cannot change viewport size, so mobile checks need the CDP route (`Emulation.setDeviceMetricsOverride`).
