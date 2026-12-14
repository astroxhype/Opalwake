# ![Opalwake](./opalwake-logo.png)

Refractive controls for the web, with spring motion, WebGL 2 optics and CSS fallbacks.

**Start here:** open `dist/index.html` in the project ZIP, or `index.html` if you downloaded just the `dist` folder. The example runs offline. No framework, account, CDN or build step is required.

## Install in an existing site

Copy **opalwake.css** and **opalwake.js** from `dist/` next to your HTML (adjust the URLs if using
a static assets directory). Add the first two lines to the head, then mark up
your own controls in the body:

```html
<link rel="stylesheet" href="./opalwake.css">
<script defer src="./opalwake.js"></script>

<button type="button" data-glass><span>Save</span></button>
<button type="button" data-glass aria-label="Add"><span aria-hidden="true">+</span></button>
<section data-glass style="padding:24px; --glass-radius:28px">My panel</section>
```

Your click handlers, links and form logic stay yours. Plain text, spans and
inline SVGs move with the whole control on press, pull and release.
Use a background with detail. A white control on a white page shows little
refraction. Avoid opaque button backgrounds. Only marked elements are enhanced.

## Full refraction, touch light and joining

For the optical effect use a dedicated rectangular scene. Replace `coast.jpg`
with your image. The kit creates the WebGL canvas for you.

```html
<div data-glass-scene style="height:320px;display:flex;gap:12px;align-items:center;justify-content:center">
  <img data-glass-source src="coast.jpg" alt="">
  <button type="button" data-glass data-glass-group="a" data-glass-contrast>
    <span>Back</span>
  </button>
  <button type="button" data-glass data-glass-group="a" data-glass-contrast>
    <span>Next</span>
  </button>
</div>
```

Hold one button and drag toward the other. Use the same group for neighbors;
leave off the group to keep buttons independent. `data-glass-contrast` samples
the underlying source to adjust text color. `data-glass-blur="2"` sets blur
in CSS pixels. Use `--glass-radius` to set the corner radius. Keep room for
the glass to stretch inside the scene. Avoid opaque containers between
the canvas and controls. Keep the scene itself separate from `data-glass`.

Use a single direct child image, video (e.g. `muted playsinline autoplay loop`)
or painted canvas marked `data-glass-source`. It fills the scene with centered
cover sizing. For cross-origin media set `crossorigin="anonymous"` **before**
setting `src` and configure the host to send a suitable `Access-Control-Allow-Origin`.
Canvas inputs must be origin-clean too. Do not disable browser security.
Video updates automatically. After repainting a source canvas call
`Opalwake.renderer(scene)?.invalidateBackground()`.

## Nearby reflections

Try `dist/reflections.html`. Drag the cards or choose Play. Switch reflections
off to see the same buttons with the same black background.

```html
<div data-glass-reflections style="background:black;color:white;padding:32px">
  <div data-glass-cast style="background:#ff6835;width:180px;height:85px"></div>
  <button data-glass type="button" style="margin-top:36px"><span>Customize</span></button>
</div>
```

The shared wrapper limits which components exchange light. Add `data-glass-cast`
to each nearby solid-color element, image, video or canvas. A moving source
lights the facing rim of marked buttons, links, toolbar actions and panels,
with a softer reflection just inside. Sources can be on any side. Reflection
fades with distance, reaching zero beyond three short sides (maximum 270 CSS px).
Overlapping boxes aren't emitters for each other. No page screenshot is taken.
`data-glass-source` is reserved for refraction, never used as a color emitter.

For a CSS gradient, icon, or unsupported media source, set an explicit color,
e.g. `data-glass-cast="#b8fc25"`. Pixel sampling needs readable same-origin or
CORS-authorized media. Images use centered cover or stretched sampling. After
repainting a canvas call `canvas.dispatchEvent(new Event('glassrefresh'))`, or
add `data-glass-live` for continuous sampling. Position, opacity, background
color and video playback are tracked automatically. Prefer small groups;
the approximation uses axis-aligned boxes and doesn't model intervening
occluders. It works with CSS fallback and WebGL scenes. Switch and slider
thumbs and tab lenses use their own materials, not this rim pass.

## Nested toolbars

Open `dist/menu.html` for the working gallery. The stacked menu is separate
from the three-button expanding `toolbar`. Use sibling panels with unique
IDs. Point the main button at the first panel and each branch at its own
panel using `aria-controls`. Keep the trigger and panels inside the same
`data-glass="menu"` wrapper. Don't put `data-glass` on the inner buttons.

```html
<div data-glass="menu">
  <button type="button" aria-label="More" aria-controls="actions">•••</button>
  <div data-glass-menu id="actions" aria-label="Actions" hidden>
    <div data-glass-tools>
      <button type="button" value="copy">Copy</button>
      <button type="button" value="hide">Hide</button>
    </div>
    <hr>
    <button type="button" aria-controls="destinations">Add To</button>
  </div>
  <div data-glass-menu id="destinations" aria-label="Add To" hidden>
    <button type="button" data-glass-back>Add To</button>
    <hr>
    <button type="button" value="album">Album</button>
    <button type="button" value="new">New Album</button>
  </div>
</div>
<script>
  document.querySelector('[data-glass="menu"]').addEventListener('glasschange', e => {
    console.log(e.detail.value); // Run your action here.
  });
</script>
```

Tap to open a layer, or keep pressing and slide. Pause on a branch to
enter it, then release on an action. Tap a `data-glass-back` heading to go
up one level. Tap outside to dismiss. Keyboard: Down opens, Up/Down move,
Right enters, Left or Escape returns, Enter or Space activates.
Use short groups and leave space around the trigger: overflow-clipping
ancestors can cut off the popover. Set `--glass-menu-width` on the wrapper
to change the default 250px width. The gallery's edits are in-memory examples.

**Refractive menu:** WebGL 2 bends the labels and inline SVG icons during
the transition. The original buttons stay in the DOM for input, focus and
accessibility. The return motion brings the trigger back through a narrow
glass neck; it isn't the opening animation in reverse.

To refract artwork as well, give the image, video or canvas behind the menu
an ID, e.g. `id="art"`, and set `data-glass-menu-source="art"` on the
`data-glass="menu"` wrapper. Use same-origin or CORS-readable media,
displayed at its natural aspect ratio or stretched to fit its box.
The menu samples it on open and layout changes. Dispatch `glassrefresh`
on that source after repainting it to update an open menu. This doesn't
sample arbitrary HTML. Without WebGL 2 the menu uses CSS instead; the
edge refraction and liquid neck require WebGL. Reduced motion skips the morph.

**Smooth opening:** The morph samples a continuous curve on each browser
animation frame, including on high-refresh displays. Add `data-glass-menu-preload`
to the menu wrapper for static artwork and labels. During idle time Opalwake
can prepare the first panel and first branch before a tap (up to two
prewarmed WebGL contexts per library instance). Cached textures are reused
across opens. Dispatch `glassrefresh` on the wrapper after changing styles
or rearranging content, or on the source after repainting it. Omit preload
for video or frequently changing content. The menu demo reports animation
callback frequency and the longest callback interval, not GPU presentation
rate. Browser, display, power settings and workload determine actual speed.

## Controls

These also work outside a scene. Use accessible names, type="button" inside
forms and unique IDs. Place `data-glass` on the **wrapper** for a range, group
of tabs or toolbar; do not also mark its child controls.

```html
<button type="button" data-glass="switch" role="switch"
        aria-checked="true" aria-label="Notifications"></button>

<label for="level">Volume</label>
<div data-glass="slider" style="width:min(100%,320px)">
  <input id="level" type="range" min="0" max="100" step="1" value="45">
</div>
<div data-glass="spectrum" style="width:min(100%,320px)">
  <input aria-label="Palette position" type="range" min="0" max="100" value="40">
</div>

<nav data-glass="tabs" data-glass-minimize aria-label="Sections">
  <button type="button" data-icon="⌂" aria-current="page">Home</button>
  <button type="button" data-icon="☆">Saved</button>
  <button type="button" data-icon="○">Profile</button>
</nav>

<div data-glass="toolbar">
  <button type="button" aria-label="Previous"><span>←</span></button>
  <button type="button" aria-label="Next"><span>→</span></button>
  <button type="button"><span>Tools</span></button>
</div>

<script>
  document.addEventListener('glasschange', event => {
    const value = event.detail.value;
    switch (event.target.dataset.glass) {
      case 'switch': console.log('Notifications:', value); break;
      case 'tabs': console.log('Show section:', value); break;
      case 'toolbar': console.log('Expanded:', value); break;
    }
  });
  document.getElementById('level').addEventListener('input', event => {
    console.log('Volume:', event.target.valueAsNumber);
  });
</script>
```

- Switch: use an empty button. Read `aria-checked` or the boolean event value.
  A switch button is not a submitted checkbox. Sync form state yourself.
- Ranges: keep `max > min`. Listen to `input` for live changes or `change`
  on commit. After setting `.value` from JS, dispatch a bubbling `input`.
  Spectrum is a visual track with a numeric value, not an RGB color API.
- Tabs: use 2–6 direct buttons, short plain labels and optional single text
  symbols. Handle `glasschange` to update your page using the zero-based index.
  Selection commits on release; arrows, Home, End and Escape work too.
  `data-glass-minimize` shrinks the bar on downward window scroll. Add your
  own fixed/sticky positioning and safe-area padding for a bottom bar.
  To use the refractive WebGL lens, use **five** buttons and set
  `data-glass-backdrop="water"` to the ID of a painted canvas or decoded
  image (1179×600 reference crop, bar center at y=444). Leave horizontal room
  for the lens, e.g. `width:80%`. This separate texture, not live DOM pixels,
  supplies the lens. After repainting the texture call
  `nav.dispatchEvent(new Event('glassrefresh'))`. Without it, tabs use DOM labels and a CSS lens.
- Toolbar: two actions followed by a toggle. The toggle sets `aria-expanded`;
  tap again mid-animation to reverse. Add your own action handlers. Put it
  inside a scene for liquid bridges. `--glass-width` adjusts toolbar or switch
  width; `--glass-height` and `--glass-accent` customize CSS tabs.

## Modules, routing and cleanup

Instead of the auto script, keep the stylesheet and import **opalwake.mjs**
from a module over HTTP(S). Do not load both scripts. Serve modules with a
JavaScript MIME type. No npm package has to be installed.

```js
import { mount, destroy, renderer } from './opalwake.mjs';
const root = document.querySelector('#app');
const dispose = mount(root);
const scene = root.querySelector('[data-glass-scene]');
renderer(scene)?.syncLayout(); // after position-only layout changes
// After inserting more markup, mount(root) again. Existing bindings are skipped.
// Before removing a subtree call destroy(subtree); on unmount call dispose().
```

The classic script exposes the same API on `window.Opalwake` and calls
`mount(document)` once. In a framework, mount inside the component's layout
effect and return the disposer. Keep the bound nodes stable; destroy before
replacing their content or changing their type. `renderer(scene)` returns
the active WebGL renderer or null. Do not destroy it separately from the scene.

## Manual rendering

Use this **instead** of auto-binding the same controls. Include `opalwake.css`.

```html
<section style="position:relative;height:300px;isolation:isolate">
  <img id="photo" src="coast.jpg" alt=""
       style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2">
  <canvas id="output" aria-hidden="true"
          style="position:absolute;inset:0;width:100%;height:100%;z-index:-1"></canvas>
  <button type="button" id="play"
          style="position:absolute;top:40%;left:35%;border:0;border-radius:40px;background:none;padding:16px 30px;touch-action:none">
    <span>Play</span>
  </button>
</section>
<script type="module">
  import { OpalRenderer, bindCSSGlass } from './opalwake.mjs';
  const canvas = document.querySelector('#output');
  const button = document.querySelector('#play');
  let glass, fallback;
  function useCSS() {
    glass?.destroy();
    canvas.hidden = true;
    fallback ??= bindCSSGlass(button, {blur: 2});
  }
  try {
    glass = new OpalRenderer(canvas, {background: document.querySelector('#photo')});
    glass.onSourceError = useCSS;
    canvas.addEventListener('webglcontextlost', useCSS, {once:true});
    glass.bindElement(button, {type:'capsule', pressScale:1.12});
    const lens = glass.addShape({type:'circle', x:60, y:75, w:76, morph:true});
    lens.x = 100;
  } catch { useCSS(); }
  function dispose() {
    canvas.removeEventListener('webglcontextlost', useCSS);
    fallback?.destroy();
    if (!fallback) glass?.destroy();
  }
  // Call dispose() when removing this scene.
</script>
```

| API | Use |
| --- | --- |
| `new OpalRenderer(canvas, options)` | Required `background`; optional transparent `overlay`, `animateBackground` for drift and `pointerTarget` for dragging (defaults to canvas). |
| `addShape(options)` | Mutable shape. `roundRect`, `capsule`, `circle` or `ellipse`; center `x,y`, `w,h,radius` in canvas-relative CSS pixels. `draggable`, `morph`, `stiffness`, `damping` control motion. |
| Materials | `blur`, `thickness`, `refraction`, `dispersion`, `rim`, `regular`, `tint:[r,g,b,strength]` (0–1), `group`, `mergeRadius`, `neck`, `polished`, `energy`. |
| `bindElement(el, options)` | Auto-measured shape, with press handling unless `interactive:false`. Keep labels in the DOM. `removeShape(shape)` detaches one shape. |
| `glass.bindPress(button, shape, callback)` | Bind a manual shape to a button; optional `({x,y,down})` callback for custom labels. Or drive `setPressed(shape,true,clientX,clientY)` and `setPressed(shape,false)` yourself. |
| `invalidateBackground()`, `invalidateOverlay()` | Mark changed canvas pixels for upload. `syncLayout()` remeasures controls. Resize and scroll are automatic. |
| `enableOrientation()` | Call from a user gesture on HTTPS for optional tilt. Respect denied permissions. |
| `destroy()` | Stop rendering and release bindings, observers and renderer resources. |
| `bindCSSGlass(el, options)` | On a positioned element with a transparent background. Returns `{update, destroy}`. Options: `radius`, `blur`, `thickness`, `refraction`, `interactive`. |

Manual control bindings (do not also auto-mount these):

```js
import { bindSwitch, bindSlider, bindTabBar } from './opalwake.mjs';
// Same markup as above without data-glass. Give the range wrapper class
// glass-range. Style the empty switch with position:relative, width:62px,
// height:28px, background:none, border:0, padding:0 and touch-action:none.
const off = bindSwitch(button, {onChange: checked => console.log(checked)});
const unbind = bindSlider(input, {view:'compact'}); // or 'spectrum'
// For a custom-painted bar with five buttons, define your own draw function.
const bar = bindTabBar(nav, {paint: (geometry, index) => draw(geometry, index),
  onChange: index => console.log(index)});
// On removal:
off(); unbind(); bar.destroy();
```

For a complete styled bar use `mount` with the markup above. For custom motion
the module also exposes `toolbarPose`, `bindMinimize`, `createScrollBar`,
`scrollByPixels`, `stepBar`, `createContrast`, `createLumaSampler` and `stepContrast`.

## Limits and fallbacks

Target modern browsers with Pointer Events, ResizeObserver and current CSS.
WebGL 2 cannot capture arbitrary DOM pixels. On ordinary HTML or when a
scene cannot use WebGL, panels and buttons use backdrop blur and highlights,
with optional SVG displacement in compatible Chromium browsers. No group
fusion or automatic contrast in CSS. Without backdrop-filter only the
surface styling remains. Switches use CSS fallback, sliders Canvas 2D and
custom navigation a CSS lens. Browsers limit simultaneous WebGL contexts;
use one shared scene for up to 16 shapes, and limit standalone controls.
Extra auto-bound shapes fall back to CSS; manual `addShape` throws at the limit.

Respect reduced motion (bindings check the media query), provide visible
focus and accessible names, and check contrast on your actual backgrounds.
Check device performance and touch behavior before shipping. This kit is
not certified for iPhone Safari. The starter is original canvas art, not
video playback; no reference recordings are needed or included.


## Building from the source project

The `dist/` folder is ready to copy. For development use Node.js 22.4+ and npm:

```sh
npm ci
npm test
npm run build
npm run dev
```

Visit http://localhost:4173/ for the included example. The build turns `kit.js`
into an ES module, `auto.js` into a self-starting script and `kit.css` into the
shared stylesheet. Edit `starter.html` for the demo, then rebuild. `esbuild`
is a development dependency only. The optional `node check-kit.mjs` smoke
test uses a running Chrome debugging endpoint (`CDP_URL`) and the local
example server (`STARTER_URL`).
