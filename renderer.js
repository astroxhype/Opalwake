import { clamp, glassStretch, lensThickness, pressLensPull, roundedDistance, spring } from './optics.js';
import { MAX_SHAPES, vertexSource, fragmentSource } from './shaders.js';
import { bindPress } from './press.js';
import { spreadLight } from './behaviors.js';

function compile(gl, kind, source) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const error = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(error);
  }
  return shader;
}

export function makeProgram(gl, fragment = fragmentSource) {
  const v = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const f = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  gl.attachShader(program, v);
  gl.attachShader(program, f);
  gl.linkProgram(program);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

export class OpalRenderer {
  constructor(canvas, { background, overlay = null, animateBackground = false, pointerTarget = canvas } = {}) {
    if (!background) throw new TypeError('OpalRenderer requires an image, video or canvas background.');
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false
    });
    if (!gl) throw new Error('OpalRenderer requires WebGL 2.');
    this.gl = gl;
    this.canvas = canvas;
    this.pointerTarget = pointerTarget;
    this.background = background;
    this.animateBackground = animateBackground;
    this.program = makeProgram(gl);
    this.texture = gl.createTexture();
    this.overlay = overlay;
    this.overlayTexture = gl.createTexture();
    this.overlayDirty = !!overlay;
    this.shapes = [];
    this.groups = [];
    this.listeners = new AbortController();
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.angle = -118;
    this.lightX = this.lightY = this.aimX = this.aimY = 0;
    this.tilt = false;
    this.dirty = true;
    this.contextLost = false;
    this.drag = null;
    this.clock = this.last = this.frame = 0;
    this.data = {};
    this.uniform = {};
    for (const key of ['rects', 'poses', 'materials', 'tints', 'bounds', 'touches', 'finishes', 'fusion', 'strains', 'contacts', 'reflections']) {
      this.data[key] = new Float32Array(MAX_SHAPES * 4);
      this.uniform[key] = gl.getUniformLocation(this.program, key + '[0]');
    }
    this.previous = {};
    for (const key in this.data) this.previous[key] = this.data[key].slice();
    this.lensPulls = new Float32Array(MAX_SHAPES);
    this.previousPulls = this.lensPulls.slice();
    this.uniform.lensPulls = gl.getUniformLocation(this.program, 'lensPulls[0]');
    for (const key of ['size', 'pixelScale', 'sourceSize', 'light', 'drift', 'count', 'scene', 'controls', 'hasControls']) {
      this.uniform[key] = gl.getUniformLocation(this.program, key);
    }
    gl.useProgram(this.program);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.uniform.scene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.overlayTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.uniform1i(this.uniform.controls, 1);
    gl.uniform1i(this.uniform.hasControls, !!overlay);
    gl.activeTexture(gl.TEXTURE0);
    this.resizeObserver = new ResizeObserver(() => this.syncLayout());
    this.resizeObserver.observe(canvas);
    this.listen(window, 'resize', () => this.syncLayout());
    this.listen(window, 'scroll', () => this.syncLayout(), { capture: true, passive: true });
    this.listen(window, 'pointermove', e => this.pointerMove(e), { passive: true });
    this.listen(pointerTarget, 'pointerdown', e => this.pointerDown(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.listen(pointerTarget, type, e => {
        if (this.drag?.pointer !== e.pointerId) return;
        this.setPressed(this.drag, false);
        this.drag = null;
      });
    }
    this.listen(canvas, 'webglcontextlost', () => {
      this.contextLost = true;
      this.setVisibility();
    });
    this.listen(document, 'visibilitychange', () => this.setVisibility());
    this.listen(background, 'load', () => this.invalidateBackground());
    this.tick = this.tick.bind(this);
    this.syncLayout();
    this.setVisibility();
  }

  listen(target, type, handler, options) {
    target.addEventListener(type, handler, { ...options, signal: this.listeners.signal });
  }

  addShape({ type = 'roundRect', x = 0, y = 0, w = 100, h = type === 'circle' ? w : 60,
    radius = 24, group = null, blur = 0.6, refraction = 1.48, dispersion = 0.003,
    regular = 0, rim = 1, control = null, axis = null, mergeRadius = 32, neck = -1, polished = false, energy = 0,
    thickness = null, tint = [1, 1, 1, 0], draggable = false, morph = false,
    pressScale = 1.12, pressMagnification = 1, stiffness = 360, damping = 28, deform = true } = {}) {
    if (this.shapes.length >= MAX_SHAPES) throw new RangeError(`Maximum ${MAX_SHAPES} glass shapes.`);
    const shape = { type, x, y, w, h, radius, group, blur, refraction, dispersion, thickness, mergeRadius, neck, polished, energy,
      regular, rim, control, axis, tint, draggable, morph, pressScale, pressMagnification, stiffness, damping, deform, px: x, py: y, vx: 0, vy: 0,
      pw: w, ph: h, pr: radius, vw: 0, vh: 0, vr: 0, stretch: 0, stretchV: 0,
      swell: 0, swellV: 0, pressed: false, pulse: 0, angle: 0, pointer: -1, tx: 0, ty: 0,
      glow: 0, spread: 0, enabled: true };
    this.shapes.push(shape);
    let batch = group == null ? null : this.groups.find(g => g[0].group === group);
    if (!batch) this.groups.push(batch = []);
    batch.push(shape);
    return shape;
  }

  bindElement(element, options = {}) {
    const shape = this.addShape({ ...options, draggable: false });
    shape.element = element;
    shape.autoRadius = options.radius == null && shape.type === 'roundRect';
    this.resizeObserver.observe(element);
    this.syncShape(shape);
    if (options.interactive !== false) this.bindPress(element,shape);
    return shape;
  }

  bindPress(element, shape, change) {
    shape.press?.destroy();
    shape.press = bindPress(element, {glass:this, shape, change});
  }

  removeShape(shape) {
    const index=this.shapes.indexOf(shape);
    if (index<0) return;
    shape.press?.destroy();
    if (this.drag===shape) this.drag=null;
    this.shapes.splice(index,1);
    if (shape.element && !this.shapes.some(s=>s.element===shape.element)) {
      this.resizeObserver.unobserve(shape.element);
    }
    const group=this.groups.find(g=>g.includes(shape));
    group.splice(group.indexOf(shape),1);
    if (!group.length) this.groups.splice(this.groups.indexOf(group),1);
  }

  syncShape(shape) {
    const rect = shape.press?.motion?.measure() ?? shape.element.getBoundingClientRect();
    shape.w = rect.width;
    shape.h = rect.height;
    shape.x = shape.px = rect.left - this.left + rect.width / 2;
    shape.y = shape.py = rect.top - this.top + rect.height / 2;
    if (shape.autoRadius) {
      const radius = getComputedStyle(shape.element).borderTopLeftRadius;
      shape.radius = (parseFloat(radius) || 0) * (radius.endsWith('%') ? Math.min(shape.w, shape.h) / 100 : 1);
    }
  }

  syncLayout() {
    const rect = this.canvas.getBoundingClientRect();
    this.left = rect.left;
    this.top = rect.top;
    this.width = rect.width;
    this.height = rect.height;
    for (const shape of this.shapes) if (shape.element) this.syncShape(shape);
  }

  setPressed(shape, pressed, clientX, clientY) {
    shape.pressed = pressed;
    if (pressed) {
      shape.tx = (clientX ?? shape.px + this.left) - this.left - shape.px;
      shape.ty = (clientY ?? shape.py + this.top) - this.top - shape.py;
      shape.spread = 0;
      shape.pulse = 0.085;
    }
  }

  pointerDown(e) {
    if (this.drag || e.button !== 0) return;
    const x = e.clientX - this.left;
    const y = e.clientY - this.top;
    for (let i = this.shapes.length - 1; i >= 0; i--) {
      const s = this.shapes[i];
      if (!s.draggable || !s.enabled) continue;
      const dx = x - s.px, dy = y - s.py;
      const c = Math.cos(s.angle), sin = Math.sin(s.angle);
      const stretch = glassStretch(s.stretch), swell = 1 + s.swell;
      const w = s.pw * swell * stretch, h = s.ph * swell / stretch;
      if (roundedDistance(dx * c + dy * sin, dy * c - dx * sin, w, h, this.radius(s, w, h)) > 0) continue;
      this.drag = s;
      this.offsetX = dx;
      this.offsetY = dy;
      const area = this.pointerTarget.getBoundingClientRect();
      this.dragLeft = Math.max(0, area.left - this.left);
      this.dragTop = Math.max(0, area.top - this.top);
      this.dragRight = Math.min(this.width, area.right - this.left);
      this.dragBottom = Math.min(this.height, area.bottom - this.top);
      s.pointer = e.pointerId;
      this.setPressed(s, true, e.clientX, e.clientY);
      this.pointerTarget.setPointerCapture(e.pointerId);
      break;
    }
  }

  pointerMove(e) {
    const x = e.clientX - this.left, y = e.clientY - this.top;
    if (e.pointerType === 'mouse' && this.followPointer !== false) {
      this.tilt = false;
      this.aimX = clamp(2 * x / this.width - 1, -1, 1) * 0.48;
      this.aimY = clamp(2 * y / this.height - 1, -1, 1) * 0.48;
    }
    if (this.drag?.pointer !== e.pointerId) return;
    const padX = Math.min(this.drag.w, this.dragRight - this.dragLeft) / 2;
    const padY = Math.min(this.drag.h, this.dragBottom - this.dragTop) / 2;
    this.drag.x = clamp(x - this.offsetX, this.dragLeft + padX, this.dragRight - padX);
    this.drag.y = clamp(y - this.offsetY, this.dragTop + padY, this.dragBottom - padY);
  }

  async enableOrientation() {
    if (this.orientationEnabled) return true;
    const type = window.DeviceOrientationEvent;
    if (!type || (typeof type.requestPermission === 'function' && await type.requestPermission() !== 'granted')) return false;
    this.listen(window, 'deviceorientation', e => {
      if (e.beta == null || e.gamma == null) return;
      const angle = (window.screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
      const x = clamp(e.gamma / 45, -1, 1) * 0.75;
      const y = clamp((e.beta - 30) / 45, -1, 1) * 0.75;
      this.aimX = x * Math.cos(angle) + y * Math.sin(angle);
      this.aimY = y * Math.cos(angle) - x * Math.sin(angle);
      this.tilt = true;
    });
    this.orientationEnabled = true;
    return true;
  }

  radius(s, w, h) {
    const limit = Math.min(w, h) / 2;
    return s.type === 'circle' || s.type === 'capsule' ? limit : clamp(s.pr, 0, limit);
  }

  invalidateBackground() {
    this.dirty = true;
  }

  invalidateOverlay() {
    this.overlayDirty = !!this.overlay;
  }

  uploadBackground() {
    const gl = this.gl, b = this.background;
    this.uploaded = this.overlayDirty;
    if (this.overlayDirty) {
      gl.activeTexture(gl.TEXTURE1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.overlay);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.activeTexture(gl.TEXTURE0);
      this.overlayDirty = false;
    }
    const w = b.videoWidth ?? b.naturalWidth ?? b.width;
    const h = b.videoHeight ?? b.naturalHeight ?? b.height;
    if (!w || !h || (b.readyState != null && b.readyState < 2)) return false;
    const dynamic = b.readyState != null && b.currentTime !== this.videoTime;
    if (this.dirty || dynamic) {
      if (w === this.sourceW && h === this.sourceH) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, b);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b);
        this.sourceW = w;
        this.sourceH = h;
      }
      gl.generateMipmap(gl.TEXTURE_2D);
      this.uploaded = true;
      this.dirty = false;
      this.videoTime = b.currentTime;
    }
    return true;
  }

  pack(dt, still) {
    const { rects, poses, materials, tints, bounds, touches, finishes, fusion, strains, contacts } = this.data;
    let i = 0;
    for (const group of this.groups) {
      const start = i;
      let reach = 0;
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const s of group) {
        if (!s.enabled || s.w <= 0 || s.h <= 0) continue;
        if (!s.element) {
          if (still) {
            s.px = s.x; s.py = s.y; s.vx = s.vy = 0;
          } else {
            const tracking = s.pressed && (s.draggable || s.control);
            const k = tracking ? 2400 : s.stiffness, b = tracking ? 80 : s.damping;
            spring(s, 'px', 'vx', s.x, k, b, dt);
            spring(s, 'py', 'vy', s.y, k, b, dt);
          }
        }
        if (!still && s.morph && !s.element) {
          spring(s, 'pw', 'vw', s.w, s.stiffness, s.damping, dt);
          spring(s, 'ph', 'vh', s.h, s.stiffness, s.damping, dt);
          spring(s, 'pr', 'vr', s.radius, s.stiffness, s.damping, dt);
        } else {
          s.pw = s.w; s.ph = s.h; s.pr = s.radius;
        }
        const speed = s.deform ? Math.hypot(s.vx, s.vy) : 0;
        if (speed > 8 && s.axis !== 'x') {
          let a = Math.atan2(s.vy, s.vx) - s.angle;
          a -= Math.round(a / Math.PI) * Math.PI;
          s.angle += a * (1 - Math.exp(-22 * dt));
        }
        spring(s, 'stretch', 'stretchV', still ? 0 : Math.min(s.control ? 0.16 : 0.24, speed / 3900), 360, 26, dt);
        const active = s.pressed || s.pulse > 0;
        s.pulse = Math.max(0, s.pulse - dt);
        spring(s, 'swell', 'swellV', !still && active ? s.pressScale - 1 : 0, 620, 33, dt);
        s.glow += ((active ? 1 : 0) - s.glow) * (1 - Math.exp(-(active ? 36 : 16) * dt));
        s.spread = still ? 1 : Math.min(1, s.spread + dt * 3.5);
        const c = Math.cos(s.angle), sin = Math.sin(s.angle);
        const stretch = glassStretch(s.stretch), swell = 1 + s.swell;
        const w = Math.max(1, s.pw) * swell * stretch, h = Math.max(1, s.ph) * swell / stretch;
        const j = i * 4;
        const pull = s.press?.state;
        s.press?.motion?.render(pull,still ? 0 : s.swell);
        const x = s.px + (pull?.x ?? 0), y = s.py + (pull?.y ?? 0);
        rects[j] = x; rects[j + 1] = y; rects[j + 2] = w / 2; rects[j + 3] = h / 2;
        strains[j] = pull?.d ?? 1;
        strains[j + 1] = -(pull?.b ?? 0);
        strains[j + 2] = pull?.a ?? 1;
        strains[j + 3] = pull && (pull.x || pull.y) ? 1 : 0;
        contacts[j] = pull?.pullX ?? 0;
        contacts[j + 1] = pull?.pullY ?? 0;
        contacts[j + 2] = pull ? Math.min(w,h) : 0;
        contacts[j + 3] = s.rim;
        poses[j] = c; poses[j + 1] = sin; poses[j + 2] = this.radius(s, w, h);
        materials[j] = s.blur; materials[j + 1] = s.refraction;
        materials[j + 2] = s.dispersion; materials[j + 3] = s.thickness ?? lensThickness(Math.min(w, h));
        finishes[j] = s.regular;
        finishes[j + 1] = s.control === 'selection' ? 1 : s.control === 'thumb' ? 2 : 0;
        finishes[j + 2] = Math.min(w, h);
        finishes[j + 3] = s.type === 'capsule' ? 1 : s.type === 'ellipse' ? -1 : 0;
        fusion[j] = Math.max(.001, s.mergeRadius);
        fusion[j + 1] = s.neck;
        fusion[j + 2] = s.energy;
        fusion[j + 3] = s.polished ? w : 0;
        reach = Math.max(reach, Math.min(w, h) * (s.polished ? 1.7 : .64));
        tints.set(s.tint, j);
        touches[j] = x + clamp(s.tx - (pull?.x ?? 0), -w*.48, w*.48);
        touches[j + 1] = y + clamp(s.ty - (pull?.y ?? 0), -h*.48, h*.48);
        const touch = s.previewTouch;
        if (touch) {
          touches[j]=touch.x;
          touches[j+1]=touch.y;
        }
        touches[j + 2] = 1 / (.19*Math.min(w,h) + (touch?.spread ?? s.spread)*.66*Math.max(w,h));
        touches[j + 3] = touch?.glow ?? s.glow;
        this.lensPulls[i] = pressLensPull(s.pressMagnification, s.glow);
        const rx = (Math.abs(c) * w + Math.abs(sin) * h) / 2;
        const ry = (Math.abs(sin) * w + Math.abs(c) * h) / 2;
        const ex = pull ? rx*pull.a + ry*Math.abs(pull.b) : rx;
        const ey = pull ? ry*pull.d + rx*Math.abs(pull.b) : ry;
        left = Math.min(left, x - ex); right = Math.max(right, x + ex);
        top = Math.min(top, y - ey); bottom = Math.max(bottom, y + ey);
        i++;
      }
      if (i === start) continue;
      spreadLight(this.data,start,i);
      const j = start * 4;
      const margin = Math.max(26, reach) + 8 * (i - start - 1);
      poses[j + 3] = i;
      bounds[j] = left - margin; bounds[j + 1] = top - margin;
      bounds[j + 2] = right + margin; bounds[j + 3] = bottom + margin;
    }
    return i;
  }

  setVisibility() {
    cancelAnimationFrame(this.frame);
    this.last = 0;
    if (!document.hidden && !this.contextLost) this.frame = requestAnimationFrame(this.tick);
  }

  tick(now) {
    this.frame = requestAnimationFrame(this.tick);
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.05) : 1 / 60;
    this.last = now;
    for (const shape of this.shapes) shape.press?.step(dt);
    this.beforeRender?.(now, dt);
    const { width, height, gl, canvas, uniform: u } = this;
    if (!width || !height) return;
    try {
      if (!this.uploadBackground()) return;
    } catch (error) {
      if (!this.onSourceError) throw error;
      this.onSourceError(error);
      return;
    }
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    const still = this.motion.matches;
    const count = this.pack(dt, still);
    const blend = 1 - Math.exp(-dt * (this.tilt ? 7 : 10));
    this.lightX += ((still ? 0 : this.aimX) - this.lightX) * blend;
    this.lightY += ((still ? 0 : this.aimY) - this.lightY) * blend;
    const a = this.angle * Math.PI / 180;
    const moving = this.animateBackground && !still;
    if (moving && !this.paused) this.clock += dt;
    const lightX = Math.cos(a) * 0.8 + this.lightX, lightY = Math.sin(a) * 0.8 + this.lightY;
    if (!this.uploaded && (!moving || this.paused) && this.wasMoving === moving &&
        width === this.prevWidth && height === this.prevHeight && w === this.prevW && h === this.prevH &&
        Math.abs(lightX - this.prevX) < .0001 && Math.abs(lightY - this.prevY) < .0001 &&
        count === this.prevCount && !this.shapesChanged(count)) return;
    this.prevX = lightX; this.prevY = lightY;
    this.prevWidth = width; this.prevHeight = height; this.prevW = w; this.prevH = h;
    this.wasMoving = moving; this.prevCount = count;
    for (const key in this.data) this.previous[key].set(this.data[key]);
    this.previousPulls.set(this.lensPulls);
    gl.uniform2f(u.drift, moving ? Math.sin(this.clock * 0.14) * 0.026 : 0, moving ? Math.sin(this.clock * 0.11) * 0.018 : 0);
    gl.uniform2f(u.size, width, height);
    gl.uniform2f(u.pixelScale, width / w, height / h);
    gl.uniform2f(u.sourceSize, this.sourceW, this.sourceH);
    gl.uniform3f(u.light, lightX, lightY, 0.85);
    gl.uniform1i(u.count, count);
    if (count) {
      for (const key in this.data) gl.uniform4fv(u[key], this.data[key], 0, count * 4);
      gl.uniform1fv(u.lensPulls, this.lensPulls, 0, count);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  shapesChanged(count) {
    for (const key in this.data) {
      const next = this.data[key], last = this.previous[key];
      for (let i = 0; i < count * 4; i++) if (Math.abs(next[i] - last[i]) > .0001) return true;
    }
    for (let i = 0; i < count; i++) if (Math.abs(this.lensPulls[i] - this.previousPulls[i]) > .0001) return true;
    return false;
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    for (const shape of this.shapes) shape.press?.destroy();
    this.listeners.abort();
    this.resizeObserver.disconnect();
    this.gl.deleteTexture(this.texture);
    this.gl.deleteTexture(this.overlayTexture);
    this.gl.deleteProgram(this.program);
  }
}
