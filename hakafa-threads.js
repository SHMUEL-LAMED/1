// hakafa-threads.js — שבעת מעגלי החוטים שמאחורי התמונות (WebGL).
//
// כל מעגל הוא צמה של ארבעה חוטים — תכלת, ארגמן, תולעת שני ושש — על אליפסה
// מוטה, עבה ובהירה מלפנים ודקה מאחור. קישוט בלבד: בלי WebGL, במכשיר שמצייר
// בתוכנה, או כשהציור איטי, נשארות האליפסות של hakafot.css.
import { motionIsCalm, onMotionChange } from './motion.js';

const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `
precision highp float;
uniform vec2 size;      // פיקסלים של הקנבס
uniform float time;
uniform float light;    // 1 במצב בהיר
uniform vec2 center;    // מרכז המעגל, 0..1
uniform vec2 radius;    // רדיוסי האליפסה של התמונות, 0..1 מהגובה
uniform float open;     // 0..1, פתיחת המעגלים
uniform vec2 pointer;   // הסמן, במרחב האליפסה
const float TAU = 6.2831853;
vec3 strand(int i) {
  if (i == 0) return mix(vec3(.25,.70,1.), vec3(.04,.36,.70), light);
  if (i == 1) return mix(vec3(.80,.32,.78), vec3(.50,.10,.42), light);
  if (i == 2) return mix(vec3(1.,.26,.38), vec3(.82,.12,.24), light);
  return mix(vec3(.93,.90,1.), vec3(.66,.66,.80), light);
}
void main() {
  vec2 uv = gl_FragCoord.xy / size;
  vec2 q = (uv - vec2(center.x, 1. - center.y)) * vec2(size.x / size.y, 1.) / radius;
  q.y = -q.y;                       // למטה = לפני
  float r = length(q), a = atan(q.y, q.x);
  float front = .5 + .5 * sin(a);
  float px = 1. / (radius.y * size.y);
  vec3 sum = vec3(0.); float cover = 0.;
  float pull = .035 * exp(-6. * dot(q - pointer, q - pointer));
  for (int ring = 0; ring < 7; ring++) {
    float k = float(ring);
    float base = (.70 + k * .115) * mix(.15, 1., smoothstep(k * .07, .55 + k * .07, open));
    if (abs(r - base) > .09) continue;
    float dir = mod(k, 2.) < 1. ? 1. : -1.;
    float turns = 9. + k * 2.;
    float amp = .013 + .012 * sin(a * 2. + time * .25 + k) + pull;
    float glint = pow(.5 + .5 * sin(a * 1. - dir * time * (.5 + k * .06) + k * 1.7), 14.);
    for (int i = 0; i < 4; i++) {
      float phase = float(i) * TAU / 4.;
      float w = a * turns + dir * time * .55 + phase;
      float d = abs(r - base - amp * sin(w));
      float over = .55 + .45 * cos(w);          // מי מהחוטים עובר מעל
      float width = px * mix(.45, 1.15, front);
      float line = smoothstep(width * 1.8, width * .5, d);
      float halo = exp(-d / (px * 7.)) * .07;
      float s = (line * over + halo) * mix(.14, .85, front);
      sum += strand(i) * s * (1. + glint * .8);
      cover += s;
    }
  }
  // הכותרת קריאה: החוטים נעלמים במרכז.
  float quiet = smoothstep(.42, .95, length(q * vec2(1., .86)));
  vec3 color = sum / max(cover, .001);
  float alpha = clamp(cover, 0., 1.) * quiet * mix(.95, .8, light);
  gl_FragColor = vec4(min(color, 1.) * alpha, alpha);
}`;

const OPEN_SECONDS = 1.9;

function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
    return shader;
}

// ציור במעבד במקום בכרטיס המסך: failIfMajorPerformanceCaveat אינו מסנן את כל
// הדפדפנים, ושם החוטים היו מעסיקים את המעבד בלי הפסקה.
export const isSoftwareRenderer = name => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(name || ''));

function rendererName(gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
}

// מחזיר בקר עם destroy(), או null כשאין במה לצייר.
export function startThreads(canvas, { host = canvas, win = globalThis.window, scale = .8 } = {}) {
    const gl = canvas.getContext('webgl', {
        alpha: true, antialias: false, depth: false, stencil: false,
        powerPreference: 'low-power', failIfMajorPerformanceCaveat: true
    });
    if (!gl || isSoftwareRenderer(rendererName(gl))) return null;
    let program;
    try {
        program = gl.createProgram();
        gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('link');
    } catch (error) {
        console.warn('Threads shader unavailable:', error);
        return null;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(gl.getAttribLocation(program, 'p'));
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    const at = Object.fromEntries(['size', 'time', 'light', 'center', 'radius', 'open', 'pointer']
        .map(name => [name, gl.getUniformLocation(program, name)]));

    let quality = scale;
    let clock = 0;
    let last = 0;
    let frame = 0;
    let slow = 0;
    let visible = true;
    let dead = false;
    let geometry = { cx: .5, cy: .5, rx: .8, ry: .4 };
    const pointer = { x: 9, y: 9, tx: 9, ty: 9 };

    // המעגלים יושבים על אותה אליפסה של התמונות: אותם משתנים של hakafot.css.
    const resize = () => {
        const box = canvas.getBoundingClientRect();
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height || !box.width) return false;
        const ratio = Math.min(win.devicePixelRatio || 1, 2) * quality;
        canvas.width = Math.max(2, Math.round(width * ratio));
        canvas.height = Math.max(2, Math.round(height * ratio));
        gl.viewport(0, 0, canvas.width, canvas.height);
        const style = win.getComputedStyle(host);
        const read = (name, fallback) => Number.parseFloat(style.getPropertyValue(name)) || fallback;
        geometry = {
            cx: read('--ring-cx', 50) / 100,
            cy: read('--ring-cy', 50) / 100,
            rx: (read('--ring-rx', 40) / 100) * (width / height),
            ry: read('--ring-ry', 34) / 100
        };
        return true;
    };
    const draw = () => {
        gl.uniform2f(at.size, canvas.width, canvas.height);
        gl.uniform1f(at.time, clock);
        gl.uniform1f(at.light, win.document.documentElement.dataset.theme === 'light' ? 1 : 0);
        gl.uniform2f(at.center, geometry.cx, geometry.cy);
        gl.uniform2f(at.radius, geometry.rx, geometry.ry);
        gl.uniform1f(at.open, motionIsCalm(win) ? 1 : Math.min(1, clock / OPEN_SECONDS));
        gl.uniform2f(at.pointer, pointer.x, pointer.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const running = () => !dead && visible && !win.document.hidden && !motionIsCalm(win);
    const step = now => {
        frame = 0;
        if (!running()) return;
        const seconds = last ? (now - last) / 1000 : .016;
        last = now;
        clock += Math.min(.05, seconds);
        pointer.x += (pointer.tx - pointer.x) * .08;
        pointer.y += (pointer.ty - pointer.y) * .08;
        draw();
        // מכשיר שלא עומד בקצב: קודם פחות פיקסלים, ואחר כך תמונה קבועה.
        slow = seconds > .026 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 14) {
            slow = 0;
            if (quality > .5) {
                quality *= .7;
                resize();
            } else {
                clock = Math.max(clock, OPEN_SECONDS);
                draw();
                dead = true;
                return;
            }
        }
        frame = win.requestAnimationFrame(step);
    };
    const sync = () => {
        last = 0;
        if (running()) { if (!frame) frame = win.requestAnimationFrame(step); } else if (visible) draw();
    };
    const onPointer = event => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        const box = canvas.getBoundingClientRect();
        if (!box.height || event.clientY > box.bottom) return;
        pointer.tx = ((event.clientX - box.left) / box.width - geometry.cx) * (box.width / box.height) / geometry.rx;
        pointer.ty = ((event.clientY - box.top) / box.height - geometry.cy) / geometry.ry;
    };

    if (resize()) draw();
    const sizes = new win.ResizeObserver(() => { if (resize()) draw(); });
    sizes.observe(canvas);
    const seen = new win.IntersectionObserver(entries => {
        visible = entries[entries.length - 1].isIntersecting;
        sync();
    });
    seen.observe(canvas);
    const theme = new win.MutationObserver(() => { if (!running()) draw(); });
    theme.observe(win.document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    win.document.addEventListener('visibilitychange', sync);
    win.addEventListener('pointermove', onPointer, { passive: true });
    onMotionChange(sync, win);
    canvas.addEventListener('webglcontextlost', () => { dead = true; canvas.hidden = true; }, { once: true });
    canvas.dataset.ready = '';
    return {
        destroy() {
            dead = true;
            if (frame) win.cancelAnimationFrame(frame);
            sizes.disconnect();
            seen.disconnect();
            theme.disconnect();
            win.document.removeEventListener('visibilitychange', sync);
            win.removeEventListener('pointermove', onPointer);
            gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
    };
}
