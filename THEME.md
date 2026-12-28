# THEME

Minimal and monochrome. Keep the road in focus.

- Only the driving cluster may use a glass panel, SVG artwork and segmented bars. Anchor it to the bottom centre of the viewport. Use white fixed-width SVG digits for speed and gear, separated by a thin vertical line, with the outlined km/h artwork below speed. The shallow RPM arc stays visible in both transmissions. Show the upshift tick only in Manual when another gear is available. Glass defaults to On. Off uses a flat translucent black panel with the same curved top and diagonal corner cuts.
- Score, section label, settings, crash screen and keybind hints stay plain text. No cards, panels, pills, keycaps or background fills.
- Use white at 100% opacity for active elements, 45% for inactive and 70% on hover.
- The one colour exception is the traffic line on the circular bottom-left minimap planned for Milestone 02, iteration 2. Use dark, muted green for free flow, dark amber for moderate traffic and deep red for congestion. Keep the line legible against the road. Keep the player marker white and sector names in the debug guide only.
- Font: Inter, self-hosted. Labels uppercase, 11-12px, letter-spacing 0.12em. Use bold italic for large text numbers and tabular figures for changing values outside the cluster.
- A soft text shadow is allowed for readability
- Selected options are shown by opacity alone
- Sliders: 1px white line with a small white dot
- Icons: thin white, no container
- Transitions: 150ms fades only
- Keybind hints: one or two quiet lines of text near the speedometer
- Debug info (FPS, routes, pattern, section keys) is hidden by default and never overlaps other UI
- When settings are open, dim the whole game slightly instead of drawing a panel
