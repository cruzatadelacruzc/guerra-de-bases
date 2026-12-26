/*
 * R8 characterization harness: in-page half.
 *
 * Injected with `page.add_init_script` BEFORE any page script runs, so the real application
 * (main.ts -> createGameRuntime) boots on top of it. It gives the game a virtual, manually
 * stepped world and records what the game does to it. It changes NO production code.
 *
 * What it replaces (all driven by the same virtual clock, advanced only by `__r8.step`):
 *   Math.random, performance.now, Date.now, requestAnimationFrame/cancelAnimationFrame,
 *   setTimeout/clearTimeout, setInterval/clearInterval, AudioContext, navigator.vibrate.
 *
 * What it records into `__r8.events` (ordered, each [frame, virtualMs, kind, payload]):
 *   a       a call or property write on the fake Web Audio graph
 *   v       a navigator.vibrate call
 *   dom     a change of a watched element (text hash, class, style)
 *   canvas  a hash of the WebGL drawing buffer, read in the same task as the render
 *   err     an exception thrown by a frame callback or a timer
 *
 * `window.__R8_CONFIG = { seed, sampleRate }` is prepended by the runner.
 */
(() => {
  if (window.__r8) return;
  const CONFIG = Object.assign({ seed: 12345, sampleRate: 48000, keepHudText: false, debugRandom: false, debugFrames: false, debugCanvas: false, resizeObserver: 'virtual' }, window.__R8_CONFIG || {});
  const FRAME_MS = 1000 / 60;
  const PERF_BASE = 1000;
  const EPOCH = 1_700_000_000_000;

  // ---- virtual time ---------------------------------------------------------------------
  let now = 0; // virtual ms since the page armed the harness
  let frame = 0; // frames stepped so far
  let seq = 0;
  let nextId = 1;
  const timers = new Map();
  const frameCallbacks = new Map();

  performance.now = () => PERF_BASE + now;
  Date.now = () => EPOCH + now;

  // Mulberry32: tiny, fast and identical on every machine.
  let state = CONFIG.seed >>> 0;
  let randomCalls = 0;
  Math.random = () => {
    randomCalls++;
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  window.setTimeout = (callback, delay = 0, ...args) => {
    const id = nextId++;
    timers.set(id, { at: now + Math.max(0, Number(delay) || 0), seq: seq++, callback, args, interval: null });
    return id;
  };
  window.setInterval = (callback, delay = 0, ...args) => {
    const id = nextId++;
    const interval = Math.max(1, Number(delay) || 0);
    timers.set(id, { at: now + interval, seq: seq++, callback, args, interval });
    return id;
  };
  window.clearTimeout = (id) => { timers.delete(id); };
  window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (callback) => {
    const id = nextId++;
    frameCallbacks.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (id) => { frameCallbacks.delete(id); };

  // ---- recording ------------------------------------------------------------------------
  const events = [];
  const debugRows = [];
  const rec = (kind, payload) => { events.push([frame, Math.round(now * 1000) / 1000, kind, payload]); };

  const hashBytes = (bytes) => {
    let h1 = 0x811c9dc5;
    let h2 = 0x9747b28c;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ b, 0x85ebca6b) >>> 0;
      h2 = (h2 ^ (h2 >>> 13)) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  };
  const hashString = (text) => {
    const bytes = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      bytes[i * 2] = c & 255;
      bytes[i * 2 + 1] = c >> 8;
    }
    return hashBytes(bytes);
  };

  // Fake Web Audio: records every call and write, hands out nodes that accept anything.
  const ser = (value) => {
    if (value && typeof value === 'object' && value.__r8id) return value.__r8id;
    if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(6);
    if (typeof value === 'string') return JSON.stringify(value);
    if (value === null || value === undefined) return String(value);
    return typeof value;
  };
  let nodeCount = 0;
  const AUDIO_PARAMS = new Set(['frequency', 'gain', 'Q', 'detune', 'playbackRate', 'pan']);
  const makeNode = (kind) => {
    const id = `${kind}#${++nodeCount}`;
    const store = {};
    return new Proxy({}, {
      get(_, prop) {
        if (prop === '__r8id') return id;
        if (typeof prop === 'symbol' || prop === 'then') return undefined;
        if (prop in store) return store[prop];
        if (AUDIO_PARAMS.has(prop)) return (store[prop] = makeNode(`${id}.${prop}`));
        return (...args) => { rec('a', `${id}.${prop}(${args.map(ser).join(',')})`); };
      },
      set(_, prop, value) {
        store[prop] = value;
        rec('a', `${id}.${prop}=${ser(value)}`);
        return true;
      }
    });
  };
  class FakeAudioContext {
    constructor() {
      this.state = 'suspended';
      this.sampleRate = CONFIG.sampleRate;
      this.destination = makeNode('destination');
      rec('a', 'ctx.new');
      return new Proxy(this, {
        get(target, prop) {
          if (prop in target) return target[prop];
          if (prop === 'currentTime') return now / 1000;
          if (typeof prop === 'string' && prop.startsWith('create')) {
            return (...args) => {
              if (prop === 'createBuffer') {
                const [channels, length] = args;
                rec('a', `ctx.createBuffer(${ser(channels)},${ser(length)},${ser(args[2])})`);
                const channelData = new Float32Array(length);
                const buffer = makeNode('buffer');
                return new Proxy(buffer, {
                  get(inner, key) { return key === 'getChannelData' ? () => channelData : inner[key]; }
                });
              }
              rec('a', `ctx.${prop}`);
              return makeNode(prop.slice(6).toLowerCase());
            };
          }
          return undefined;
        }
      });
    }
    get currentTime() { return now / 1000; }
    resume() { this.state = 'running'; rec('a', 'ctx.resume'); return Promise.resolve(); }
    suspend() { this.state = 'suspended'; rec('a', 'ctx.suspend'); return Promise.resolve(); }
    close() { this.state = 'closed'; rec('a', 'ctx.close'); return Promise.resolve(); }
  }
  window.AudioContext = FakeAudioContext;
  window.webkitAudioContext = undefined;
  navigator.vibrate = (pattern) => { rec('v', JSON.stringify(pattern)); return true; };


  // ResizeObserver callbacks are delivered by the browser's REAL rendering step, outside the virtual
  // clock: which virtual frame they land in varies from run to run, and the HUD (ActionBar width ->
  // layout -> the "+N" overflow badge) reacts to them. In 'virtual' mode (default) they are delivered
  // at one fixed point of every virtual frame, after the frame callbacks, as a browser does.
  // 'real' keeps the genuine observer but logs every delivery ('ro' events) for diagnosis.
  const RealResizeObserver = window.ResizeObserver;
  const virtualObservers = new Set();
  const contentSize = (target) => {
    const rect = target.getBoundingClientRect();
    const style = getComputedStyle(target);
    const px = (name) => parseFloat(style[name]) || 0;
    return [
      Math.max(0, rect.width - px('paddingLeft') - px('paddingRight') - px('borderLeftWidth') - px('borderRightWidth')),
      Math.max(0, rect.height - px('paddingTop') - px('paddingBottom') - px('borderTopWidth') - px('borderBottomWidth'))
    ];
  };
  class VirtualResizeObserver {
    constructor(callback) {
      this.callback = callback;
      this.targets = new Map();
      virtualObservers.add(this);
    }
    observe(target) { if (!this.targets.has(target)) this.targets.set(target, [0, 0]); }
    unobserve(target) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); virtualObservers.delete(this); }
  }
  class LoggingResizeObserver extends RealResizeObserver {
    constructor(callback) {
      super((entries, observer) => {
        rec('ro', entries.map((e) => `${e.target.id || e.target.className}:${e.contentRect.width.toFixed(2)}x${e.contentRect.height.toFixed(2)}`).join(','));
        callback(entries, observer);
      });
    }
  }
  if (typeof RealResizeObserver === 'function') {
    window.ResizeObserver = CONFIG.resizeObserver === 'real' ? LoggingResizeObserver : VirtualResizeObserver;
  }
  const deliverResizeObservations = () => {
    for (const observer of Array.from(virtualObservers)) {
      const entries = [];
      for (const [target, last] of observer.targets) {
        const [width, height] = contentSize(target);
        if (width === last[0] && height === last[1]) continue;
        observer.targets.set(target, [width, height]);
        const contentRect = new DOMRectReadOnly(0, 0, width, height);
        entries.push({
          target,
          contentRect,
          contentBoxSize: [{ inlineSize: width, blockSize: height }],
          borderBoxSize: [{ inlineSize: target.getBoundingClientRect().width, blockSize: target.getBoundingClientRect().height }]
        });
      }
      if (entries.length === 0) continue;
      try { observer.callback(entries, observer); } catch (error) { fail('resize-observer', error); }
    }
  };

  // Elements whose changes are logged, frame by frame. Text is hashed for the big ones.
  const WATCH = [
    ['toast', '#game-toast', true],
    ['hint', '#hud-action-hint', true],
    ['nexus', '#nexus-alert-vignette', false],
    ['hud', '#game-hud', CONFIG.keepHudText],
    ['menu', '#main-menu', false],
    ['pause', '#pause-modal', false],
    ['over', '#game-over-modal', false]
  ];
  const lastSignature = new Map();
  const watchDom = () => {
    for (const [name, selector, keepText] of WATCH) {
      const el = document.querySelector(selector);
      if (!el) continue;
      const text = el.textContent || '';
      const signature = `${el.className}|${el.getAttribute('style') || ''}|${hashString(text)}`;
      if (lastSignature.get(name) === signature) continue;
      lastSignature.set(name, signature);
      rec('dom', {
        n: name,
        cls: String(el.className).replace(/\s+/g, ' ').trim(),
        style: el.getAttribute('style') || '',
        text: keepText ? text.trim() : hashString(text)
      });
    }
  };

  // Reads the WebGL drawing buffer. Only valid in the same task as the render, i.e. right after
  // the frame callbacks run inside `step`; the browser clears the buffer once it is presented.
  const canvasHash = () => {
    const canvas = document.querySelector('#canvas-container canvas');
    if (!canvas) return null;
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return null;
    const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return hashBytes(pixels);
  };

  const fail = (where, error) => {
    rec('err', `${where}: ${error && error.message ? error.message : String(error)}`);
    if (typeof reportError === 'function') reportError(error);
  };

  const runTimersUpTo = (limit) => {
    for (;;) {
      let bestId = null;
      let best = null;
      for (const [id, timer] of timers) {
        if (timer.at > limit) continue;
        if (best === null || timer.at < best.at || (timer.at === best.at && timer.seq < best.seq)) {
          bestId = id;
          best = timer;
        }
      }
      if (best === null) return;
      now = Math.max(now, best.at);
      if (best.interval !== null) { best.at += best.interval; best.seq = seq++; } else timers.delete(bestId);
      try { best.callback(...best.args); } catch (error) { fail('timer', error); }
    }
  };

  /** Advances `n` frames of 1/60 s. `canvasEvery` > 0 logs a canvas hash every that many frames. */
  const step = (n, options = {}) => {
    const canvasEvery = options.canvasEvery || 0;
    for (let i = 0; i < n; i++) {
      frame++;
      const target = frame * FRAME_MS;
      runTimersUpTo(target);
      now = target;
      const callbacks = Array.from(frameCallbacks.values());
      frameCallbacks.clear();
      for (const callback of callbacks) {
        try { callback(PERF_BASE + now); } catch (error) { fail('frame', error); }
      }
      deliverResizeObservations();
      watchDom();
      if (CONFIG.debugRandom) rec('rnd', randomCalls);
      if (CONFIG.debugFrames && window.__gameDiagnostics) {
        // Per-frame fingerprint used by frame_trace.py to decide whether an undetected mutation is a
        // blind spot of the checkpoints or has no observable effect at all. Debug only.
        const d = window.__gameDiagnostics.read();
        let fingerprint = '';
        for (const key of Object.keys(d).sort()) {
          if (/Ms$|^fps$|memory|Bytes$|^sampleCount$|PerSecond$|PerFrame$/.test(key)) continue;
          fingerprint += `${key}=${d[key]};`;
        }
        const strips = ['hud-faction-player', 'hud-faction-enemy'].map((id) => ((document.getElementById(id) || {}).textContent || '').replace(/\s+/g, ' ').trim());
        debugRows.push([frame, hashString(fingerprint), randomCalls, hashString(strips.join('|')), CONFIG.debugCanvas ? canvasHash() : null]);
      }
      if (canvasEvery > 0 && frame % canvasEvery === 0) rec('canvas', canvasHash());
    }
    if (options.canvasAtEnd) rec('canvas', canvasHash());
  };

  window.__r8 = {
    config: CONFIG,
    events,
    step,
    frame: () => frame,
    virtualMs: () => now,
    pendingTimers: () => timers.size,
    randomCalls: () => randomCalls,
    debugRows,
    hashString,
    mark: (label) => rec('mark', label)
  };
})();
