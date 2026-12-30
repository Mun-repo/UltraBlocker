// Injecté dans la page (monde MAIN) : la fonction doit rester autonome, sans référence extérieure.
export function runScriptlets(list) {
  const W = window;
  const flag = Symbol.for('ultrablocker');
  if (W[flag]) return;
  Object.defineProperty(W, flag, { value: true });

  const toRe = s => {
    if (!s || s === '*') return /^/;
    const m = s.match(/^\/(.+)\/([imsu]*)$/);
    return m ? new RegExp(m[1], m[2]) : new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  };
  const matcher = s => { const not = s?.[0] === '!'; const re = toRe(not ? s.slice(1) : s); return v => re.test(v) !== not; };
  const token = Math.random().toString(36).slice(2);
  const die = () => { throw new ReferenceError(token); };
  const noop = () => {};

  // Pose un piège sur une propriété "a.b.c", même si "a" n'existe pas encore.
  function trap(chain, handlers) {
    const step = (obj, parts) => {
      const [p, ...rest] = parts;
      const d = Object.getOwnPropertyDescriptor(obj, p);
      if (d && !d.configurable) return;
      let value = obj[p];
      if (!rest.length) return handlers(obj, p, value);
      if (value && typeof value === 'object' || typeof value === 'function') step(value, rest);
      Object.defineProperty(obj, p, { configurable: true, get: () => value, set: v => {
        value = v; if (v && (typeof v === 'object' || typeof v === 'function')) step(v, rest);
      } });
    };
    try { step(W, chain.split('.')); } catch { /* propriété protégée */ }
  }

  const CONSTANTS = { undefined: undefined, null: null, true: true, false: false, "''": '', '': '',
    noopFunc: noop, trueFunc: () => true, falseFunc: () => false, emptyObj: () => ({}), emptyArr: () => [],
    noopPromiseResolve: () => Promise.resolve(new Response()) };

  function prune(obj, paths, need) {
    if (!obj || typeof obj !== 'object') return obj;
    const walk = (o, parts, del) => {
      if (!o || typeof o !== 'object') return false;
      const [p, ...rest] = parts;
      if (p === '[-]') { // retire les éléments de liste qui contiennent le chemin
        if (!Array.isArray(o)) return false;
        let found = false;
        for (let i = o.length - 1; i >= 0; i--) if (walk(o[i], rest, false)) { found = true; if (del) o.splice(i, 1); }
        return found;
      }
      if (p === '*' || p === '[]') return Object.keys(o).map(k => walk(o[k], rest, del)).some(Boolean);
      if (!rest.length) { const has = p in o; if (has && del) delete o[p]; return has; }
      return walk(o[p], rest, del);
    };
    if (need.every(n => walk(obj, n.split('.'), false))) paths.forEach(p => walk(obj, p.split('.'), true));
    return obj;
  }
  const words = s => (s || '').split(/\s+/).filter(Boolean);
  const onDom = fn => {
    const run = () => { fn(); new MutationObserver(fn).observe(document.documentElement, { childList: true, subtree: true }); };
    document.documentElement ? run() : addEventListener('DOMContentLoaded', run);
  };
  const timer = (name, needle, delay) => {
    const m = matcher(needle), orig = W[name];
    W[name] = function (fn, ms, ...a) {
      if (m(String(fn)) && (!delay || delay === '*' || Number(delay) === ms)) fn = noop;
      return orig.call(this, fn, ms, ...a);
    };
  };
  const boost = (name, needle, delay, factor) => {
    const m = matcher(needle), orig = W[name], want = delay === '*' ? null : Number(delay || 1000);
    const k = Math.min(Math.max(Number(factor) || 0.05, 0.001), 50);
    W[name] = function (fn, ms, ...a) {
      if (m(String(fn)) && (want === null || ms === want)) ms *= k;
      return orig.call(this, fn, ms, ...a);
    };
  };
  const requestMatcher = spec => {
    const tests = words(spec).map(t => {
      const i = t.indexOf(':'), key = i > 0 && /^(url|method)$/.test(t.slice(0, i)) ? t.slice(0, i) : 'url';
      const m = matcher(key === t.slice(0, i) ? t.slice(i + 1) : t);
      return r => m(r[key]);
    });
    return r => tests.every(t => t(r));
  };

  const S = {
    'set-constant': (chain, raw) => {
      let v;
      if (raw in CONSTANTS) v = CONSTANTS[raw]; else if (/^-?\d+$/.test(raw)) v = Number(raw); else return;
      trap(chain, (o, p) => Object.defineProperty(o, p, { configurable: true, get: () => v, set: noop }));
    },
    'abort-on-property-read': chain => trap(chain, (o, p) => Object.defineProperty(o, p, { configurable: true, get: die, set: noop })),
    'abort-on-property-write': chain => trap(chain, (o, p) => Object.defineProperty(o, p, { configurable: true, set: die })),
    'abort-current-script': (chain, needle) => {
      const m = matcher(needle);
      const check = () => { const s = document.currentScript; if (s && m(s.textContent || s.src)) die(); };
      trap(chain, (o, p, value) => {
        let v = value;
        Object.defineProperty(o, p, { configurable: true, get: () => { check(); return v; }, set: x => { check(); v = x; } });
      });
    },
    'addEventListener-defuser': (type, needle) => {
      const t = matcher(type), n = matcher(needle), orig = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (ev, fn, ...a) {
        if (t(String(ev)) && n(String(fn))) return;
        return orig.call(this, ev, fn, ...a);
      };
    },
    'no-setTimeout-if': (needle, delay) => timer('setTimeout', needle, delay),
    'no-setInterval-if': (needle, delay) => timer('setInterval', needle, delay),
    'nano-setTimeout-booster': (needle, delay, k) => boost('setTimeout', needle, delay, k),
    'nano-setInterval-booster': (needle, delay, k) => boost('setInterval', needle, delay, k),
    'no-window-open-if': pattern => {
      const m = matcher(pattern), orig = W.open;
      W.open = function (url, ...a) { return m(String(url)) ? null : orig.call(this, url, ...a); };
    },
    'remove-node-text': (tag, needle) => {
      const m = matcher(needle), name = tag.toLowerCase();
      onDom(() => {
        for (const el of document.querySelectorAll(name === '#text' ? 'body' : name))
          if (el.textContent && m(el.textContent)) el.textContent = '';
      });
    },
    'replace-node-text': (tag, pattern, replacement) => {
      const re = toRe(pattern);
      onDom(() => {
        for (const el of document.querySelectorAll(tag.toLowerCase()))
          if (el.tagName !== 'SCRIPT' && re.test(el.textContent)) {
            const next = el.textContent.replace(re, replacement);
            if (next !== el.textContent) el.textContent = next;
          }
      });
    },
    'remove-attr': (attrs, selector) => onDom(() => {
      for (const a of attrs.split('|'))
        for (const el of document.querySelectorAll(selector || `[${a}]`)) el.removeAttribute(a);
    }),
    'trusted-replace-fetch-response': (pattern, replacement = '', spec) => {
      const re = toRe(pattern), m = requestMatcher(spec), orig = W.fetch;
      W.fetch = function (input, init) {
        const r = { url: String(input?.url || input), method: init?.method || input?.method || 'GET' };
        const p = orig.apply(this, arguments);
        if (!m(r)) return p;
        return p.then(res => res.clone().text().then(text => {
          const next = text.replace(re, replacement);
          if (next === text) return res;
          const out = new Response(next, { status: res.status, statusText: res.statusText, headers: res.headers });
          Object.defineProperties(out, { url: { value: res.url }, type: { value: res.type } });
          return out;
        }, () => res));
      };
    },
    'trusted-replace-xhr-response': (pattern, replacement = '', spec) => {
      const re = toRe(pattern), m = requestMatcher(spec), proto = XMLHttpRequest.prototype, open = proto.open;
      const hit = new WeakSet();
      proto.open = function (method, url) { if (m({ method, url: String(url) })) hit.add(this); return open.apply(this, arguments); };
      for (const key of ['response', 'responseText']) {
        const d = Object.getOwnPropertyDescriptor(proto, key);
        Object.defineProperty(proto, key, { configurable: true, enumerable: true, get() {
          const v = d.get.call(this);
          return hit.has(this) && this.readyState === 4 && typeof v === 'string' ? v.replace(re, replacement) : v;
        } });
      }
    },
    'remove-class': (classes, selector) => onDom(() => {
      for (const c of classes.split('|'))
        for (const el of document.querySelectorAll(selector || '.' + CSS.escape(c))) if (el.classList.contains(c)) el.classList.remove(c);
    }),
    'prevent-fetch': spec => {
      const m = requestMatcher(spec), orig = W.fetch;
      W.fetch = function (input, init) {
        const r = { url: String(input?.url || input), method: init?.method || input?.method || 'GET' };
        return m(r) ? Promise.resolve(new Response('', { status: 200 })) : orig.apply(this, arguments);
      };
    },
    'prevent-xhr': spec => {
      const m = requestMatcher(spec), proto = XMLHttpRequest.prototype, open = proto.open, send = proto.send;
      const hit = new WeakSet();
      proto.open = function (method, url) { if (m({ method, url: String(url) })) hit.add(this); return open.apply(this, arguments); };
      proto.send = function () {
        if (!hit.has(this)) return send.apply(this, arguments);
        for (const [k, v] of Object.entries({ readyState: 4, status: 200, response: '', responseText: '' }))
          Object.defineProperty(this, k, { configurable: true, value: v });
        setTimeout(() => { for (const e of ['readystatechange', 'load', 'loadend']) this.dispatchEvent(new Event(e)); }, 1);
      };
    },
    'json-prune': (paths, need) => {
      const orig = JSON.parse;
      JSON.parse = function (...a) { return prune(orig.apply(this, a), words(paths), words(need)); };
      const json = Response.prototype.json;
      Response.prototype.json = function () { return json.call(this).then(o => prune(o, words(paths), words(need))); };
    },
    'json-prune-fetch-response': (paths, need) => {
      const json = Response.prototype.json;
      Response.prototype.json = function () { return json.call(this).then(o => prune(o, words(paths), words(need))); };
    },
    'json-prune-xhr-response': (paths, need, key, spec) => {
      const m = requestMatcher(key === 'propsToMatch' ? spec : ''), proto = XMLHttpRequest.prototype, open = proto.open;
      const hit = new WeakSet();
      proto.open = function (method, url) { if (m({ method, url: String(url) })) hit.add(this); return open.apply(this, arguments); };
      for (const name of ['response', 'responseText']) {
        const d = Object.getOwnPropertyDescriptor(proto, name);
        Object.defineProperty(proto, name, { configurable: true, enumerable: true, get() {
          const v = d.get.call(this);
          if (!hit.has(this) || this.readyState !== 4 || !v) return v;
          if (typeof v === 'object') return prune(v, words(paths), words(need));
          try { return JSON.stringify(prune(JSON.parse(v), words(paths), words(need))); } catch { return v; }
        } });
      }
    },
    'set-local-storage-item': (k, v) => setItem('localStorage', k, v),
    'set-session-storage-item': (k, v) => setItem('sessionStorage', k, v),
    'set-cookie': (k, v) => {
      if (/^(true|false|yes|no|ok|on|off|accept(ed)?|reject(ed)?|allow|deny|\d{1,5})$/i.test(v))
        document.cookie = `${encodeURIComponent(k)}=${v}; path=/`;
    },
    'remove-cookie': needle => {
      const m = matcher(needle);
      const run = () => document.cookie.split(';').forEach(c => {
        const k = c.split('=')[0].trim();
        if (k && m(k)) for (const d of ['', location.hostname, '.' + location.hostname.split('.').slice(-2).join('.')])
          document.cookie = `${k}=; max-age=0; path=/${d && '; domain=' + d}`;
      });
      run(); addEventListener('beforeunload', run);
    },
    'href-sanitizer': (selector, source = 'text') => onDom(() => {
      for (const a of document.querySelectorAll(selector)) {
        let v = '';
        if (source === 'text') v = a.textContent.trim();
        else if (source[0] === '?') v = new URL(a.href, location.href).searchParams.get(source.slice(1)) || '';
        else if (source[0] === '[') v = a.getAttribute(source.slice(1, -1)) || '';
        if (/^https?:\/\/\S+$/.test(v) && a.href !== v) a.href = v;
      }
    }),
    'noeval': () => { W.eval = noop; },
    'noeval-if': needle => { const m = matcher(needle), orig = W.eval; W.eval = s => m(String(s)) ? undefined : orig(s); },
    'nowebrtc': () => { W.RTCPeerConnection = function () { return { close: noop, createDataChannel: noop, createOffer: () => Promise.resolve({}), setLocalDescription: () => Promise.resolve() }; }; }
  };
  function setItem(store, k, v) {
    const values = { undefined: 'undefined', null: 'null', true: 'true', false: 'false', emptyObj: '{}', emptyArr: '[]', "''": '', '': '' };
    try {
      if (v === '$remove$') W[store].removeItem(k);
      else if (v in values) W[store].setItem(k, values[v]);
      else if (/^(\d{1,5}|yes|no|ok|on|off|accept(ed)?|reject(ed)?|allow|deny)$/i.test(v)) W[store].setItem(k, v);
    } catch { /* stockage refusé */ }
  }
  const ALIAS = { set: 'set-constant', aopr: 'abort-on-property-read', aopw: 'abort-on-property-write',
    acs: 'abort-current-script', acis: 'abort-current-script', aeld: 'addEventListener-defuser',
    'prevent-addEventListener': 'addEventListener-defuser', nostif: 'no-setTimeout-if', 'prevent-setTimeout': 'no-setTimeout-if',
    nosiif: 'no-setInterval-if', 'prevent-setInterval': 'no-setInterval-if', 'nano-stb': 'nano-setTimeout-booster',
    'nano-sib': 'nano-setInterval-booster', nowoif: 'no-window-open-if', 'window.open-defuser': 'no-window-open-if',
    rmnt: 'remove-node-text', rpnt: 'replace-node-text', ra: 'remove-attr', rc: 'remove-class', 'trusted-rpfr': 'trusted-replace-fetch-response', 'no-fetch-if': 'prevent-fetch',
    'no-xhr-if': 'prevent-xhr', 'cookie-remover': 'remove-cookie' };

  for (const [name, ...args] of list) {
    const key = name.replace(/\.js$/, '');
    try { S[ALIAS[key] || key]?.(...args); } catch (e) { console.debug('[Ultra Blocker]', name, e); }
  }
  addEventListener('error', e => { if (String(e.message).includes(token)) e.preventDefault(); });
}
