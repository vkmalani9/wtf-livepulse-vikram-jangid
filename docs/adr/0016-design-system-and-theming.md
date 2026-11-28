# ADR-0016 — Design System, Brand Identity and Theming

- Status: Accepted (supersedes the accent choice in D-4)
- Requirements: UI-01…UI-08, FE-04, M-03; owner decisions D-6, D-7, D-8

## Context
The operations dashboard is a WTF Gyms product and should be recognisably on-brand. The specification asks for a dark, high-contrast, custom design with one bold accent (red, teal or orange), large numerals, a live indicator, skeletons, in-panel errors and a working layout at 1280 px. The owner additionally asked for left-hand navigation and a light/dark theme switch.

## Decision
- **Brand tokens from the source.** Colours and type were measured from wtfgyms.com computed styles. WTF Red `#D2000B` is the single accent; ink `#0A0A0A` / `#141010` anchors surfaces; gold `#DCB949` marks money; Oswald (display) and Inter (body) match the brand site. JetBrains Mono is used for timestamps.
- **Semantic token layer.** Components use only semantic tokens (surface, text, accent, status, chart). Each theme re-maps those names in `tokens.css`. Dark is the default; light is opt-in, uses soft neutral surfaces rather than pure white, and is persisted in `localStorage`. An external `theme-init.js` applies it before first paint, because the CSP forbids inline scripts.
- **Status language.** Occupancy and severity colours (green / yellow / rose-red) are distinct from brand red and are always paired with a text label or icon, so meaning never depends on colour alone.
- **Shell.** A collapsible left sidebar (brand ink in both themes) groups navigation by Operations, Insights and Controls. A sticky top bar carries the page title, location switcher, IST clock, real-time status, alerts and the theme switch.
- **Primitives.** `Card`, `KpiCard`, `AnimatedNumber` (writes to the DOM from requestAnimationFrame, so frequent updates never re-render the tree), `LiveIndicator`, `Badge`, `CapacityBar`, `Skeleton`, `PanelError`, `EmptyState`, `SegmentedControl`, `Button`, built with CSS Modules.
- **Presentational features.** Dashboard panels are driven by a view model (`features/live-dashboard/model.js`). A development-only design gallery (`/__design`) renders them with representative data for visual review. It is excluded from production builds.

## Consequences
- One file changes the brand or a theme.
- The light theme is an extension beyond the specification's dark-theme requirement. Dark remains the default and the README states this.
- Status hues never share brand red's exact colour.
