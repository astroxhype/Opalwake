import { bevelSlope, clamp, roundedDistance } from './optics.js';
import { bindPress } from './press.js';

const SVG = 'http://www.w3.org/2000/svg';
let nextId = 0;

export function displacementAt(x, y, width, height, radius, thickness, ior) {
  const d = roundedDistance(x, y, width, height, radius);
  if (d > 0) return [0, 0];
  const bevel = Math.max(thickness * 0.67, 1);
  const slope = bevelSlope(-d / bevel);
  if (!slope) return [0, 0];
  const dx = roundedDistance(x + 0.25, y, width, height, radius) - roundedDistance(x - 0.25, y, width, height, radius);
  const dy = roundedDistance(x, y + 0.25, width, height, radius) - roundedDistance(x, y - 0.25, width, height, radius);
  const length = Math.hypot(dx, dy);
  if (!length) return [0, 0];
  const nz = 1 / Math.hypot(slope, 1);
  const eta = 1 / Math.max(1, ior);
  const k = eta * nz - Math.sqrt(1 - eta * eta * (1 - nz * nz));
  const displacement = k * slope * nz * thickness / Math.max(0.35, eta - k * nz);
  return [dx / length * displacement, dy / length * displacement];
}

export function bindCSSGlass(element, { radius, blur = 1.1, thickness = 22, refraction = 1.48, interactive=element.matches('button') } = {}) {
  const layer = document.createElement('span');
  layer.className = 'opalwake-css-layer';
  layer.setAttribute('aria-hidden', 'true');
  element.classList.add('opalwake-css');
  element.prepend(layer);
  const press = interactive ? bindPress(element) : null;
  const chromium = /\bChrome\//.test(navigator.userAgent) && CSS.supports('backdrop-filter', 'url("#opalwake-test")');
  const id = `opalwake-css-${++nextId}`;
  let svg, map, displacement, raster, ctx, observer;
  if (chromium) {
    svg = document.createElementNS(SVG, 'svg');
    svg.style.position = 'absolute';
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    const filter = document.createElementNS(SVG, 'filter');
    filter.id = id;
    filter.setAttribute('x', '0%');
    filter.setAttribute('y', '0%');
    filter.setAttribute('width', '100%');
    filter.setAttribute('height', '100%');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    map = document.createElementNS(SVG, 'feImage');
    map.setAttribute('preserveAspectRatio', 'none');
    map.setAttribute('result', 'map');
    displacement = document.createElementNS(SVG, 'feDisplacementMap');
    displacement.setAttribute('in', 'SourceGraphic');
    displacement.setAttribute('in2', 'map');
    displacement.setAttribute('xChannelSelector', 'R');
    displacement.setAttribute('yChannelSelector', 'G');
    filter.append(map, displacement);
    svg.append(filter);
    document.body.append(svg);
    raster = document.createElement('canvas');
    ctx = raster.getContext('2d');
  }

  function update(options = {}) {
    ({ radius = radius, blur = blur, thickness = thickness, refraction = refraction } = options);
    if (chromium) {
      const w = layer.offsetWidth, h = layer.offsetHeight;
      if (w && h) {
        const limit = Math.min(w, h) / 2;
        const cssRadius = getComputedStyle(layer).borderTopLeftRadius;
        const computed = (parseFloat(cssRadius) || 0) * (cssRadius.endsWith('%') ? limit / 50 : 1);
        const r = clamp(radius ?? computed, 0, limit);
        const scale = Math.max(1, thickness * 4);
        const dw = raster.width = Math.min(320, w);
        const dh = raster.height = Math.min(320, h);
        const pixels = ctx.createImageData(dw, dh);
        for (let y = 0; y < dh; y++) {
          for (let x = 0; x < dw; x++) {
            const [dx, dy] = displacementAt((x + 0.5) * w / dw - w / 2, (y + 0.5) * h / dh - h / 2, w, h, r, thickness, refraction);
            const i = (y * dw + x) * 4;
            pixels.data[i] = 127.5 + 255 * dx / scale;
            pixels.data[i + 1] = 127.5 + 255 * dy / scale;
            pixels.data[i + 3] = 255;
          }
        }
        ctx.putImageData(pixels, 0, 0);
        map.setAttribute('href', raster.toDataURL());
        displacement.setAttribute('scale', scale);
      }
    }
    const frost = `blur(${blur}px) saturate(1.065)`;
    layer.style.webkitBackdropFilter = frost;
    layer.style.backdropFilter = chromium ? `url("#${id}") ${frost}` : frost;
  }

  if (chromium) {
    observer = new ResizeObserver(() => update());
    observer.observe(layer);
  }
  update();
  return { update, destroy() {
    press?.destroy();
    observer?.disconnect();
    svg?.remove();
    layer.remove();
    element.classList.remove('opalwake-css');
  } };
}
