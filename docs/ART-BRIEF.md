# Art brief: what to draw

Today every picture in the game is drawn by code. This brief lists what can be replaced with
hand-drawn (or AI-generated) art, in what size and position, so it lines up with the game. All
numbers were read from the code and checked a second time against it.

**Templates.** Every item has a template in [`art/templates/`](../art/templates). Regenerate
them with `python scripts/generate-art-templates.py`.
- `<name>.png`: guides and labels on a dark or checkered background, for looking at.
- `<name>-guides.png`: the same guides on transparency. Put it on a layer above your drawing and
  hide it when you export.
- `overview.png`: all templates on one sheet.

Colours in the templates:
- **blue:** shapes and lines to follow.
- **pink:** leave empty or transparent, because the code draws there.
- **yellow:** anchor points: where the code attaches the picture.

**Delivery.**
1. Put finished files in `art/drawn/` under the names below, as `.png`, `.webp` or `.jpg`. Use
   PNG or WebP for anything transparent.
2. Run `python scripts/import-art.py`. It checks each picture's proportions, converts it into
   `public/art/` and lists it in `public/art/manifest.json`. Screen icons and the title logo
   go into the sprite sheet.
   - It checks every file before it changes anything, so a wrong file stops the import with a
     message and leaves the game as it was.
   - It handles 16-bit PNGs, colour profiles (converted to sRGB) and phone photos' rotation.
   - It warns if a picture that should be transparent has no transparency.
   - Taking a file out and running it again puts the code-drawn version back, icons included.
3. Reload the game. Every picture that's there replaces its code-drawn version; everything else
   stays code-drawn, so you can deliver one piece at a time.

**Checked:** the code-drawn art was exported onto these exact canvases and imported back. The
result matched the code-drawn game to within 0.2/255 on average, so pictures drawn on the
templates land exactly where the code draws today.

## Common rules

- **Style:** dark, gritty horror; an old, rusty submarine; muted teal-green, bronze and rust.
- **Light:** comes from the top left on everything.
- **Moving and changing things stay in code:**
  - the lamps lighting up;
  - the button cap's colour and its screen;
  - the gauge needle;
  - water drips;
  - the flood;
  - the flickering room light, the vignette and the film grain;
  - the shimmer on the sea;
  - the creatures' movement.

  Don't paint these in.
- **Brightness:**
  - **The wall:** paint it at normal brightness. The game lays a dark overlay on it, so it shows
    at about 34% brightness when the button is lit and 8% when it's dark.
  - **The porthole ring and the creatures:** they're drawn after that overlay. Paint them at
    their final, dark brightness.
- **Sizes** are given at 1× for a 1920 × 1080 screen. Draw at 2× where it says so; the game runs
  at up to twice the pixel density.
- **Layout:** the game measures everything from **r**, the porthole's outer radius:
  `r = min(width × 0.42, height × 0.36)`. On 1920 × 1080, r = 388.8 px; on 1080 × 1920, r = 453.6 px.
  The porthole is centred at (width / 2, height × 0.47).

## Priority order

| # | Item | File in `art/drawn/` | Canvas | Template |
|---:|---|---|---|---|
| 1 | Porthole ring | `porthole-ring.png` | 2048 × 2048, transparent | `porthole-ring_2048` |
| 2 | Wall, landscape | `wall-landscape.jpg` | 3840 × 2160, opaque | `wall-landscape_1920x1080` |
| 3 | Wall, portrait | `wall-portrait.jpg` | 2160 × 3840, opaque | `wall-portrait_1080x1920` |
| 4 | Spider (not used at the moment) | `spider.png` | 2000 × 1360, transparent | `spider_2000x1360` |
| 5 | Clockwork rat, walking | `rat-walk-0.png` … `rat-walk-3.png` | 1200 × 600 each, transparent | `rat-walk-frame_1200x600` |
| 6 | Clockwork rat, standing | `rat-stand.png` | 640 × 1120, transparent | `rat-stand_640x1120` |
| 6b | Clockwork rat, ending pose (optional) | `rat-ending.png` | 1000 × 820, transparent | (see section 5–6) |
| 7 | Sunrise, landscape | `sunrise-landscape.jpg` | 3840 × 2160, opaque | `sunrise-landscape_1920x1080` |
| 8 | Sunrise, portrait | `sunrise-portrait.jpg` | 2160 × 3840, opaque | `sunrise-portrait_1080x1920` |
| 9 | Valve wheel | `valve-wheel.png` | 512 × 512, transparent | `valve-wheel_512` |
| 10 | Gauge face | `gauge-face.png` | 512 × 512, transparent | `gauge-face_512` |
| 11 | Screen icons | `icon-<name>.png` | 2048 × 2048, white on transparent | `screen-icon_2048` |
| 12 | Title logo | `title-logo.png` | 2048 × 2048, white on transparent | `title-logo_2048` |
| 13 | Lamp glass (optional) | `lamps.png` | 384 × 128, transparent | `lamps_384x128` |

## 1. Porthole ring

The heavy bronze ring around the button.

- **Canvas:** 2048 × 2048, transparent. The ring's outer edge is the canvas edge, so 1 r = 1024 px.
  - The game draws it centred on the porthole, 2r wide: 777.6 px on 1920 × 1080.
- **Draw:** an opaque ring from **0.57 r (584 px from the centre)** out to **1.0 r**, with:
  - **a raised rim:** lit at the top left, shaded at the bottom right;
  - **a sunken face** around the hole;
  - **green patina**, mostly on the lower half;
  - **8 bolts** with rust bleeding from them. They sit on the 0.86 r circle (881 px), at
    22.5°, 67.5° … from the top (every 45°). Each is a hex head of about 0.038 r (39 px).
  - **24 lamp sockets:** dark recessed rings on the 0.725 r circle (742 px), 0.05 r (51 px)
    across in radius. Socket 0 is at the top; they go anticlockwise, every 15°.
- **Leave transparent:**
  - inside 0.57 r, where the game draws the dark well, the cap and its screen;
  - the glass itself in each socket (0.032 r = 33 px radius), because the game draws the lamps
    lit or unlit;
  - the drop shadow on the wall, because the game adds it underneath.
- **Tone:** dark old bronze. The current code version averages about #332919 on the face, with
  the brightest highlight around #6f6647. Not shiny gold.

## 2–3. Wall

The bulkhead behind everything: riveted steel plates, rust, damp, pipes, the floor.

- **Canvas:** one painting per screen shape.
  - Landscape: 1920 × 1080, drawn at 3840 × 2160.
  - Portrait: 1080 × 1920, drawn at 2160 × 3840.
  - **Other screen shapes** (16:10, ultrawide, tall phones): the game scales the painting to
    cover the screen and crops the overflow. For example, the top and bottom 12% on a 21:9
    screen, or the sides on 16:10. Keep important things away from the edges; on an ultrawide
    screen the top pipe may be cut off.
  - **Alignment:** when the painted wall is used, the game places the valve wheel, the gauge,
    the drips, the floor line and the walking rat in the painting's own coordinates, so they
    stay on your painted pipe and floor. Players must always be able to see them, so there are
    three exceptions on screen shapes far from the painting's:
    - on 4:3 screens and very tall phones the wheel and the gauge would be cropped, so the game
      pulls them just inside the screen edge;
    - on near-square screens that would push them under the porthole, so they go to the spots
      the code-drawn wall uses for that screen instead;
    - the walking rat never goes lower than 94% of the screen height, even if your floor is
      cropped off below that.
- **Draw:**
  - **steel plates** in staggered rows (every other row shifted by half a plate), with dark seams
    and rows of rivets along their top and left edges;
  - **rust** streaks running down from the rivets, dark damp patches, thin wet streaks;
  - **the two pipes** along the top. Their centres are at y = 0.09 h and 0.09 h + 0.175 r
    (landscape: y 97 and 166; portrait: 173 and 252);
  - **the vertical pipe on the left**, at x = max(0.35 r, 0.08 w) (landscape 154, portrait 159);
  - **the floor grating** from 0.88 h down (landscape y 950, portrait 1690).

  The template marks all of these.
- **Leave plain (pink in the template):**
  - **The porthole circle**, centre (w/2, 0.47 h), radius r. It's covered by the ring, and its
    shadow reaches about 1.28 r, so keep the area plain plate with no eye-catching detail.
  - **The valve wheel and the gauge.** They're separate pictures, placed by the code, so they
    are always on screen and always the right size:
    - wheel: landscape (154, 562), portrait (159, 1447);
    - gauge: landscape (1728, 324), portrait (899, 384).
  - **No other wheels and no water.** A puzzle asks the player to count "the red wheel's"
    spokes, so no other wheel-like shapes. Water drops and puddles are code.

## 4. Spider

Drops in on a thread in front of the button. **Not in any step at the moment** (the "wait for
half the lamps" step now has a power cut instead), so this picture can wait.

- **Canvas:** 2000 × 1360, transparent; 1 s = 800 px. The body centre at **(1000, 680)** is the
  anchor. On screen it's drawn at about 0.46× (landscape) or 0.54× (portrait).
- **Draw it seen from the front**, symmetric about x = 1000:
  - **body:** a large abdomen above (centre (1000, 424), about 512 × 576 px), the smaller head
    below (centre (1000, 696), about 320 × 272 px);
  - **8 legs** with the knees raised high, the feet reaching about ±900 px to the sides;
  - **face:** 8 glowing amber eyes, and the fangs.
- **Leave out:** the thread. The game draws it from the top of the abdomen upward.
- **Movement:** the code drops it, bounces it and sways it. A single image keeps its legs still;
  if you draw the 8 legs as separate layers (same canvas), the code can make them twitch too.
- **Brightness:** final. It isn't darkened by the room, and the code adds a coloured rim light
  from the button.

## 5–6. Clockwork rat

A brass wind-up rat: barrel body, winding key on the back, iron legs, copper ears, glowing eye,
beaded metal tail. **Always draw it facing right.** The game mirrors it where it needs to face left.

- **Walking:** 4 frames, 1200 × 600 each, transparent; 1 s = 400 px.
  - **Anchor:** (680, 460), the ground point under the middle of the body.
  - **Ground:** the line y = 460 is where the feet's centres touch.
  - **Frames:** show a walk cycle, with the legs a quarter step further in each frame.
  - **Shape:** the body barrel is about 416 × 240 px, centred at (680, 292). The head is a circle
    of about 80 px radius at (888, 260), the snout reaching x ≈ 1070. The tail trails back to
    x ≈ 60. The key's top is near y ≈ 60.
  - **Where it's seen:** walking along the floor, and running off after leaving the button.
- **Standing:** 640 × 1120, transparent.
  - **Pose:** the rat reared up on its hind legs, sniffing. The template shows the code's pose.
  - **Pivot:** the hind feet stand at (340, 620); the anchor is (460, 620).
  - **Where it's seen:** on the porthole's rim ("a rat is on the button. shoo it"), and as a dark
    silhouette on the hatch rim in the ending.
    - **On the rim** (the template's pose) it is reared up by about 51°.
    - **In the ending** it sits less upright, about 24°. The game turns the same picture back by
      27° around the hind feet and darkens it to a flat silhouette (a drawn rat's eye doesn't
      glow there).
    - **Optional:** draw a separate `rat-ending.png` in that lower pose: 1000 × 820, transparent,
      400 px = s, facing right. The anchor is (600, 480) and the hind feet stand at (480, 480).
      The game uses it in place of the turned stand picture.
- **Brightness:** final, as for the spider.

## 7–8. Sunrise

The escape ending: the view from the open hatch onto the sea at sunrise.

- **Canvas:** landscape 1920 × 1080 (draw at 3840 × 2160); portrait 1080 × 1920 (draw at 2160 × 3840).
- **Draw:**
  - **sky:** dusky blue at the top, through lavender and pink, to warm peach at the horizon;
  - **horizon:** at **0.6 h** (landscape y 648, portrait 1152);
  - **sun:** low, centred at (0.32 w, 0.54 h), radius 0.05 h;
  - **sea and clouds:** calm sea, soft clouds;
  - **foreground:** the bronze rim of the open hatch. It is an ellipse centred at
    (w/2, 1.25 h), 0.75 w × 0.45 h in radius, so its top edge is at 0.8 h.
- **The rat** sits on the rim at x = 0.66 w (marked).
- **Keep calm:** the box at the top (pink) is where "THE END", your link and the about text
  appear. No bright patches or busy detail there.
- **Code adds:** the glitter on the water and drifting clouds. If you paint clouds, the code's
  can be turned off.

## 9. Valve wheel

- **Canvas:** 512 × 512, transparent. The wheel is centred, with its rim between radius 182 and
  218 px and the hub at about 40 px.
- **Exactly 5 spokes.** A puzzle asks the player to count them.
- Red paint, worn and rusty.
- **Brightness:** final. The game draws the wheel after the room's darkness, under a small warm
  lamp of its own (like the gauge), so the spokes stay easy to count. Paint it clearly red, as
  if well lit; don't darken it to match the wall.

## 10. Gauge face

- **Canvas:** 512 × 512, transparent. The rim is a 230 px radius circle and the face 189 px,
  centred at (256, 256), the needle's pivot.
- **Scale:**
  - **ticks:** from 135° to 405°, measured clockwise from 3 o'clock; 11 ticks, the 1st, 6th and
    11th longer;
  - **red zone:** the last fifth, 0.8–1.0 of the scale (351°–405°). Two puzzles depend on it.
- **Leave out:** the needle (the code draws it, reaching 150 px from the centre).
- **Brightness:** an old, yellowed face, a little dimmer than the code version.

## 11. Screen icons

Shown on the button's small round screen, often very small: anchors and fish appear about
65–75 px wide on a 1920 × 1080 screen, the shapes about 155 px.

- **Canvas:** 2048 × 2048 each, **white on transparent**, centred, ink kept inside the circle.
  The game adds the glow and the scan lines.
- **Style:** bold, simple silhouettes. Thin lines disappear.
- **The set:** `rat` (the wind-up rat, with its key: the rat-rule screen and the "do not press"
  rat step show it large), `skull`, `cat` (kitten head), `fish`, `anchor`, `smile`, `triangle`,
  `square`, `pentagon`, `hexagon`. `spider` is optional; no step shows it yet.
- **Shapes:** the triangle, square, pentagon and hexagon must clearly have 3, 4, 5 and 6 sides.
  Players count them.

## 12. Title logo

- **Canvas:** 2048 × 2048, white on transparent.
- **Text:** "NO PRESSURE", with the line "it's just a button. what could go wrong?".
- **Keep empty:** the box at the bottom (x 704–1344, y 1680–1904). The game writes "PRESS" there
  after 4 seconds.

## 13. Lamp glass (optional)

Three 128 × 128 cells in one strip, each a round glass lamp of 62 px radius centred in its cell:
**off** (dark green glass), **on** (glowing green), **alarm** (glowing red). Without this, the
code keeps drawing the lamps.

## Already done

The kitten pop-up is your picture: `art/kitten-source.webp`, prepared by `scripts/prepare-kitten.py`.
