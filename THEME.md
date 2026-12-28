# HESINATION — Y2K Chrome Motorsport

Give the title the visual weight of a polished badge on a black car. Keep the road in focus while driving. Reserve the biggest shapes, sharpest reflections and strongest color for menus and end screens.

## Visual language

- **Lettering** — Draw the HESINATION and NHẬP KHO wordmarks as custom silhouettes. Use a shallow arch, stretched strokes and tapered tips on the outer letters. Keep the inner spaces open. The circumflex and dot on Ậ must survive at the smallest display size.
- **Chrome** — Alternate near-black reflections with broad silver bands and razor-thin white highlights. Let the bands bend around the strokes. Use cool blue or violet at the edges and one or two star glints at reflection peaks.
- **Composition** — Give each screen one focal point. Frame the vehicle with the wordmark, leave breathing room around the tips and keep supporting text on a simple baseline. Avoid stacks of cards and decorative frames.
- **Utility type** — Use self-hosted Inter for controls and results. Start with uppercase 12px labels at 0.12em tracking. Use tabular figures for changing values and bold italic for prominent numbers. Keep prompts readable over headlights and bright pavement.

| Color | Value | Use |
| --- | --- | --- |
| Carbon | `#080809` | Scene dimming and deep reflections |
| Gunmetal | `#25252B` | Metal shadows |
| Silver | `#C4C7D0` | Broad reflection bands |
| Ice | `#F5F8FF` | Text and highlight peaks |
| Electric blue | `#526BFF` | Small selection ticks and edge reflections |
| Ultraviolet | `#976BFF` | Secondary reflections |

Use one accent at a time in controls. Indicate focus with a visible line or marker as well as color.

## Screen layouts

- **Main menu** — Place the HESINATION badge above the car. Keep navigation in a compact column aligned to the artwork. Leave the vehicle silhouette clear.
- **Police capture** — In `#caught`, arc NHẬP KHO across the upper third. Start at 70% of the viewport width, capped at 1280 CSS pixels and 32% of viewport height. Preserve the aspect ratio. Keep the car visible in the middle and group the score and R TO RETRY near the bottom.
- **Collision** — Give `#crash` its own CRASH title in the same material. Keep score, time, best, points per minute and restart prompt live. Dim the gameplay behind both end screens only as much as necessary.
- **Driving** — Anchor the cluster at bottom center. Limit chrome to a narrow rim or divider. Keep white fixed-width SVG speed and gear digits, outlined km/h, the shallow RPM arc in both transmissions and the Manual-only upshift tick. Preserve Glass On by default and the flat translucent cut-corner panel when Off. Keep score, section and hints plain. Hide debug information by default.
- **Settings** — Dim the scene. Use clean text, thin icons and hairline sliders with round handles. Reserve bright white for the current selection. Keep the driving cluster as the only glass panel.

Use 150ms fades for controls. A title may catch one brief glint on entry. Keep the resting frame still, respect reduced motion and never delay retry input for an effect.

## Figma to game workflow

1. **Compose over gameplay.** Place real day and night captures in 1920 × 1080 Figma frames. Lock the screenshot layer. Separate the wordmark, optional effects, live labels and scene. Check the layout at 1280 × 720 and 21:9 before polishing.
2. **Approve the silhouette.** Start with NHẬP KHO in solid black on white. Keep editable source lettering and a separate outlined copy. Inspect Ậ at game size. Adjust spacing by eye before adding bevels.
3. **Render the material.** For a sculpted finish, export closed vector paths as SVG to Blender. Extrude and bevel the curves, use a polished metal material and light it with alternating bright strips and dark gaps. Render a transparent PNG with an orthographic camera. Bring it back into Figma to check scale and contrast. A hand-painted transparent render works too.
4. **Export only reusable art.** Keep the gameplay screenshot, scores and controls out of the export. Use a transparent frame with room for spikes and glows. Export at twice the maximum display width when source resolution permits. A 1280px title needs a 2560px source for 2×. Keep the source Figma and Blender files editable.
5. **Integrate.** Use the proposed paths below. Vite serves `public/ui/` at `/ui/`. In `index.html`, preserve the status regions, accessible titles and Vietnamese language tag. Keep readable text visible until the artwork loads. Size and position art in `src/hud.css` or `src/ui/menu.css`. Keep state, scores and input in game code.
6. **Verify in motion.** Check both end states at 720p, 1080p and ultrawide. Test bright sky, dark asphalt, missing art, reduced motion and immediate retry. Look for clipped tips, dark alpha fringes, missing accents and overlapping results.

| Proposed asset | Purpose |
| --- | --- |
| `public/ui/wordmarks/nhap-kho.png` | First prototype, police capture |
| `public/ui/wordmarks/hesination.png` | Main menu badge |
| `public/ui/wordmarks/crash.png` | Collision title |
| `public/ui/fx/glint.svg` | Optional independently positioned sparkle |

A still wordmark needs one transparent image. Use a sprite sheet only for a pre-rendered sequence with changing reflections. Keep every frame the same size and record the frame count, grid and playback rate. Keep existing functional SVG parts in `public/hud/` separate from decorative artwork.
