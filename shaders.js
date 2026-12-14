export const MAX_SHAPES = 16;

export const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export const fragmentSource = `#version 300 es
precision highp float;
out vec4 color;
uniform highp sampler2D scene, controls;
uniform bool hasControls;
uniform vec4 finishes[${MAX_SHAPES}];
uniform vec4 fusion[${MAX_SHAPES}];
uniform vec4 strains[${MAX_SHAPES}];
uniform vec4 contacts[${MAX_SHAPES}];
uniform vec4 reflections[${MAX_SHAPES}];
uniform vec2 size, pixelScale, sourceSize, drift;
uniform vec3 light;
uniform int count;
uniform vec4 rects[${MAX_SHAPES}], poses[${MAX_SHAPES}], materials[${MAX_SHAPES}], tints[${MAX_SHAPES}], bounds[${MAX_SHAPES}], touches[${MAX_SHAPES}];
uniform float lensPulls[${MAX_SHAPES}];

vec2 sceneUV(vec2 p) {
  float cover = max(size.x / sourceSize.x, size.y / sourceSize.y);
  return (p - size * 0.5) / (sourceSize * cover) * (1.0 - 2.0 * abs(drift)) + 0.5 + drift;
}

vec3 sampleScene(vec2 p, float lod) {
  return textureLod(scene, sceneUV(p), lod).rgb;
}

vec3 field(vec2 p, int i) {
  vec4 box = rects[i], pose = poses[i];
  mat2 rot = mat2(pose.x, pose.y, -pose.y, pose.x);
  vec4 strain = strains[i];
  if (strain.w > 0.0) rot = mat2(strain.x, strain.y, strain.y, strain.z) * rot;
  vec2 local = (p - box.xy) * rot;
  if (finishes[i].w < 0.0) {
    vec2 unit = local / box.zw;
    vec2 gradient = unit / box.zw;
    float len = length(gradient);
    if (len < 0.00001) return vec3(-min(box.z, box.w), 0, 0);
    float radius = length(unit);
    return vec3((radius - 1.0) * radius / len, normalize(rot * gradient));
  }
  vec2 q = abs(local) - box.zw + pose.z;
  // Ease the shoulder of a capsule into its long sides without a curvature break.
  float shoulder = min(pose.z, box.z - pose.z) * 0.86 * finishes[i].w;
  float tangent = 1.0;
  if (shoulder > 0.0 && abs(q.x) < shoulder) {
    tangent = 0.5 + 0.5 * q.x / shoulder;
    q.x = shoulder * tangent * tangent;
  }
  vec2 outside = max(q, 0.0);
  float len = length(outside);
  vec2 normal = len > 0.0001 ? outside / len :
    (q.x > q.y ? vec2(1, 0) : vec2(0, 1));
  normal.x *= tangent;
  vec2 world = rot * (normal * mix(vec2(-1), vec2(1), step(vec2(0), local)));
  if (strain.w > 0.0) world *= length(normal) / max(length(world), 0.0001);
  return vec3(len + min(max(q.x, q.y), 0.0) - pose.z, world);
}

vec2 bend(vec3 n, float ior, float thickness) {
  vec3 ray = refract(vec3(0, 0, -1), n, 1.0 / max(1.0, ior));
  return ray.xy * thickness / max(0.35, -ray.z);
}

struct Hit {
  vec3 field;
  vec4 material, tint, touch, finish, fusion;
  vec3 lens;
  float rimGain;
  vec4 reflection;
};
const vec3 luma = vec3(0.2126, 0.7152, 0.0722);

vec3 ink(vec3 under, vec2 p) {
  vec4 mark = textureLod(controls, p / size, 0.0);
  return under * (1.0 - mark.a) + mark.rgb;
}

vec2 lighting(vec2 p, vec4 box, float energy) {
  vec2 v = (p - box.xy) / box.w;
  vec2 pool = (p - box.xy) / (2.0 * box.zw) - vec2(-0.04, 0.34);
  v.x = (abs(v.x) - max(0.0, box.z / box.w - 1.0) * 1.08) * .74;
  v.y -= 1.2;
  float focus = smoothstep(1.3, 1.85, box.z / box.w);
  return vec2(exp(-dot(v,v) * 0.46),
    energy * focus * exp(-dot(pool * pool, vec2(3.1, 2.0))));
}

float occlusion(vec3 contour, vec4 finish, float pressure) {
  float d = contour.x;
  float height = finish.z;
  float regular = finish.x;
  float down = contour.z;
  float shade = max(4.0, height * mix(0.28, 0.22, regular));
  float offset = max(0.0, d - down * shade * 0.40);
  float shadow = exp(-1.55 * offset * offset / (shade * shade));
  float strength = mix(0.095, 0.11, regular) + 0.06 * pressure;
  if (finish.y > 0.0) strength = finish.y == 1.0 ? pressure * 0.13 : 0.15;
  return strength * shadow * (0.25 + 0.75 * smoothstep(-0.85, 0.95, down));
}

vec3 surface(Hit hit, vec2 p, vec3 base, float aa, float shadow, vec2 spill) {
  float d = hit.field.x;
  vec2 normal = hit.field.yz;
  vec4 opt = hit.material;
  float regular = hit.finish.x;
  float height = hit.finish.z;
  bool control = hit.finish.y > 0.0;
  bool tab = hit.finish.y == 1.0;
  float pressure = hit.touch.w;
  float gain = control ? pressure : 1.0;
  vec3 outside = base * (1.0 - shadow);
  bool polished = hit.fusion.w > 0.0;
  float energy = hit.fusion.z;
  vec2 uv = (p - hit.lens.xy) / vec2(max(hit.fusion.w, 1.0), height);
  if (polished) {
    float wide = smoothstep(2.5,3.3,hit.fusion.w/height);
    float opacity = mix(0.225, 0.136, smoothstep(0.3, 0.86, dot(base,luma)));
    outside = base * (1.0 - spill.x * opacity * (1.0+.72*wide));
    outside += 0.45 * spill.y;
    if (wide > 0.0 && pressure > 0.0) {
      vec2 pool = uv - vec2(0,.28);
      outside += .14 * wide * pressure * exp(-dot(pool*pool,vec2(14.,2.4)));
    }
    float lateral = pow(abs(normal.x), 4.0) * (1.0 - smoothstep(-0.5, 0.5, normal.x) * 0.7);
    aa += height * 0.064 * lateral * smoothstep(0.09, 0.43, energy);
  }
  if (d >= aa) return control ? ink(outside, p) : outside;

  float bevel = max(opt.w * 0.67, 1.0);
  float rim = 1.0 - clamp(-d / bevel, 0.0, 1.0);
  float rim3 = rim * rim * rim;
  float slope = rim3 * smoothstep(0.34, 0.66, rim) / pow(max(1.0 - rim3 * rim, 0.095), 0.75);
  vec3 n = normalize(vec3(normal * slope, 1));
  float texels = min(sourceSize.x / size.x, sourceSize.y / size.y);
  // Filter the compressed return image independently of the flat center.
  float lod = max(log2(1.0 + opt.x * texels), 2.2 * smoothstep(0.65, 0.99, rim));
  vec2 sampleAt = mix(p, hit.lens.xy, hit.lens.z);
  vec2 g = bend(n, opt.y, opt.w);
  vec3 glass;
  if (control) {
    // Keep the control artwork on the glass plane, not in the blurred scene.
    glass = ink(base, sampleAt + (tab ? vec2(0) : g * gain));
  } else {
    glass = sampleScene(sampleAt + g, lod);
    if (rim > 0.0 && opt.z > 0.001) {
      glass.r = sampleScene(sampleAt + bend(n, opt.y - opt.z, opt.w), lod).r;
      glass.b = sampleScene(sampleAt + bend(n, opt.y + opt.z, opt.w), lod).b;
    }
    if (regular > 0.0) {
      vec3 ambient = sampleScene(sampleAt + g, max(lod, 4.9));
      glass = mix(glass, ambient, 0.48 * regular);
      glass = mix(vec3(dot(glass, luma)), glass, 1.0 + 0.38 * regular);
      float lightMode = smoothstep(0.18, 0.56, dot(ambient, luma));
      vec3 neutral = mix(vec3(0.14), vec3(1), lightMode);
      glass = mix(glass, neutral, regular * (0.63 - 0.17 * rim3));
    }
  }
  glass = mix(glass, hit.tint.rgb, hit.tint.a * (control ? 1.0 - gain : 1.0));
  float direction = dot(normal, normalize(light.xy + vec2(0.0001)));
  float spec = pow(abs(direction), 12.0);
  float line = max(0.77, height * 0.010);
  float edge = 1.0 - smoothstep(line - aa, line + aa, -d);
  float inner = 3.35 * rim * (1.0 - rim) + 0.22 * (1.0 - rim);
  vec3 reflected = sampleScene(p + normal * height * 0.32, 5.0);
  float contrast = dot(reflected - glass, luma);
  float clarity = 1.0 - smoothstep(0.0, 1.0, opt.x * 0.5);
  float accent = 0.085 + spec * 0.72 + regular * 0.21 +
    (0.135 + 0.26 * clarity) * max(normal.y, 0.0) + 0.21 * pow(max(normal.y, 0.0), 6.0);
  if (polished) {
    float wide = smoothstep(2.5,3.3,hit.fusion.w/height);
    float bottom = pow(max(normal.y, 0.0), 4.0);
    float lightness = dot(glass, luma);
    float band = smoothstep(0.28, 1.0, rim);
    float fresnel = pow(abs(direction), 12.0);
    float haze = 0.035 + 0.34 * abs(uv.y) + 0.06 * smoothstep(0.0, 0.5, uv.y);
    glass = mix(glass, vec3(0.99, 1.0, 1.0), haze*(1.0-.46*wide));
    glass += 0.048 * smoothstep(0.48,0.84,lightness)*(1.0-wide);
    glass += (0.105 * bottom + 0.11 * fresnel) * band * band*(1.0-.55*wide);
    glass += (0.024 + 0.46 * fresnel + 0.02 * bottom) * edge;
    glass += 0.13 * (1.0 - smoothstep(0.1, 0.83, length(normal))) * pow(rim, 15.0);
    glass += energy * (0.30 + 0.29 * exp(-dot(uv * uv, vec2(5.0, 3.5))));
  } else {
    glass *= 1.0 - (0.044 - 0.032 * regular + 0.085 * float(control)) * inner * gain;
    glass += (0.03 * spec * rim + 0.009 * rim3) * gain;
    glass = mix(glass, vec3(1.0), gain * edge * hit.rimGain * clamp(accent + contrast * 0.17, 0.0, 0.94));
    glass *= 1.0 - gain * edge * clamp(-normal.y - 2.8 * spec, 0.0, 1.0) * (0.11 + 0.23 * clarity - regular * 0.09);
  }
  if (pressure > 0.002) {
    float r = length(p - hit.touch.xy) * hit.touch.z;
    float glow = exp(-r * r) * pressure;
    float broad = polished ? smoothstep(2.5,3.3,hit.fusion.w/height) : 0.;
    glow *= 1.0 - broad * .68;
    float lift = polished ? mix(0.46, 0.14, smoothstep(1.1, 2.0, hit.fusion.w / height)) : 0.0;
    glass = mix(glass, vec3(1), glow * (control ? 0.075 : 0.28 + lift));
    if (polished) glass += glow * vec3(.078,.086,.092);
    if (broad > 0.) {
      vec2 center = vec2((hit.touch.x-hit.lens.x)/hit.fusion.w*.36-.07,.24);
      vec2 offset = uv-center;
      float pool = exp(-dot(offset*offset,vec2(14.,1.85)));
      glass += broad * pressure * pool * smoothstep(.25,1.,1./(hit.touch.z*height)) * vec3(.27,.28,.30);
    }
  }
  if (hit.reflection.w > .002) {
    vec2 v = (p - hit.reflection.xy) * hit.reflection.z;
    glass = mix(glass,vec3(1),hit.reflection.w * exp(-dot(v,v)));
  }
  return mix(control ? ink(outside, p) : outside, glass, 1.0 - smoothstep(-aa, aa, d));
}

// At the midpoint a smooth union spans a gap of up to half its radius.
// Only opposing rims moving toward one another can grow a neck.
float contactRadius(vec3 a, vec3 b, vec3 fieldA, vec3 fieldB) {
  float diameter = min(a.z, b.z);
  if (diameter <= 0.0) return 0.0;
  vec2 facing = (fieldA.yz - fieldB.yz) * 0.5;
  float approach = dot(a.xy - b.xy, facing);
  float taper = smoothstep(0.36, 1.0, dot(facing, facing));
  float proximity = 1.0 - smoothstep(0.19, 0.36, (fieldA.x + fieldB.x) / diameter);
  return 0.36 * diameter * smoothstep(0.02, 0.62, approach) * taper * proximity;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x * pixelScale.x, size.y - gl_FragCoord.y * pixelScale.y);
  vec3 base = sampleScene(p, 0.0);
  float aa = max(pixelScale.x, pixelScale.y) * 0.74;
  Hit back, front;
  float backShadow = 0.0, frontShadow = 0.0;
  vec2 spill = vec2(0);
  back.field.x = front.field.x = 10000.0;
  for (int i = 0; i < count;) {
    vec4 area = bounds[i];
    int end = int(poses[i].w);
    if (any(lessThan(p, area.xy)) || any(greaterThan(p, area.zw))) {
      i = end;
      continue;
    }
    Hit h = Hit(field(p, i), materials[i], tints[i], touches[i], finishes[i], fusion[i], vec3(rects[i].xy, lensPulls[i]), contacts[i].w, reflections[i]);
    vec3 contact = contacts[i].xyz;
    // Keep each cast shadow intact beyond the narrow blend region.
    bool separateShadows = end > i+1 && contact.z > 0.0 && h.finish.y == 0.0 && h.fusion.w == 0.0;
    if (separateShadows) backShadow = max(backShadow, occlusion(h.field, h.finish, h.touch.w));
    if (fusion[i].w > 0.0) spill = max(spill, lighting(p, rects[i], fusion[i].z));
    for (++i; i < end; ++i) {
      vec3 next = field(p, i);
      if (separateShadows) backShadow = max(backShadow, occlusion(next, finishes[i], touches[i].w));
      if (fusion[i].w > 0.0) spill = max(spill, lighting(p, rects[i], fusion[i].z));
      float blend = fusion[i].x;
      // Narrow the join away from the axis so the neck stays round as
      // the two surfaces separate. Preserve the measured waist at y=neck.
      float neck = fusion[i].y;
      if (neck >= 0.0) {
        float dy = abs(p.y - 0.5 * (rects[i].y + rects[i-1].y));
        float taper = 1.85 * (1.0 - smoothstep(0.0, finishes[i].z * .4, neck));
        blend += clamp(taper * (neck - dy), -0.72 * blend, 0.25 * blend);
      }
      blend = max(blend, contactRadius(contact, contacts[i].xyz, h.field, next));
      float k = clamp(0.5 + (next.x - h.field.x) / (2.0 * blend), 0.0, 1.0);
      contact = mix(contacts[i].xyz, contact, k);
      h.field = mix(next, h.field, k);
      h.field.x -= blend * k * (1.0 - k);
      h.finish = mix(finishes[i], h.finish, k);
      h.fusion = mix(fusion[i], h.fusion, k);
      h.material = mix(materials[i], h.material, k);
      h.tint = mix(tints[i], h.tint, k);
      h.touch = mix(touches[i], h.touch, k);
      h.reflection = mix(reflections[i], h.reflection, k);
      h.rimGain = mix(contacts[i].w, h.rimGain, k);
      h.lens = mix(vec3(rects[i].xy, lensPulls[i]), h.lens, k);
    }
    if (h.finish.y > 0.0) {
      frontShadow = max(frontShadow, occlusion(h.field,h.finish,h.touch.w));
      if (h.field.x < aa || h.field.x < front.field.x) front = h;
    } else {
      if (!separateShadows) backShadow = max(backShadow, occlusion(h.field,h.finish,h.touch.w));
      if (h.field.x < aa || h.field.x < back.field.x) back = h;
    }
  }
  if (back.field.x < 10000.0) base = surface(back, p, base, aa, backShadow, spill);
  if (front.field.x < 10000.0) base = surface(front, p, base, aa, frontShadow, spill);
  else if (hasControls) base = ink(base, p);
  color = vec4(base, 1);
}`;
