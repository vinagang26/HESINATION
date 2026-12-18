# THEME

Minimal and monochrome. Keep the road in focus.

- The driving cluster is the only boxed or bar-style UI. Anchor it at the bottom centre of the screen. Place a shallow segmented white RPM arc over the speed and a bold italic gear number in a 1px white square. Keep the arc in both transmissions. Only Manual shows an upshift tick when another gear is available.
- Score, section label, settings, crash screen and keybind hints stay plain text. No cards, panels, pills, keycaps or background fills.
- White only. Hierarchy comes from opacity: 100% active, 45% inactive, 70% on hover. No green or other accent colors
- Font: Inter, self-hosted. Labels uppercase, 11-12px, letter-spacing 0.12em. Big numbers bold italic like the current speedometer. Tabular numbers for anything that changes
- A soft text shadow is allowed for readability
- Selected options are shown by opacity alone
- Sliders: 1px white line with a small white dot
- Icons: thin white, no container
- Transitions: 150ms fades only
- Keybind hints: one or two quiet lines of text near the speedometer
- Debug info (FPS, routes, pattern, section keys) is hidden by default and never overlaps other UI
- When settings are open, dim the whole game slightly instead of drawing a panel
