// Demande le masquage CSS, puis applique les règles avancées (:has-text, :upward, :remove, :style).
(async () => {
  const rules = await chrome.runtime.sendMessage({ type: 'css' }).catch(() => null);
  if (!Array.isArray(rules) || !rules.length) return;

  const parse = rule => {
    const m = rule.match(/^(.*?):(has-text|upward|remove|style|matches-css|matches-path)\((.*)\)$/);
    if (!m) return null;
    let [, base, op, arg] = m, action = 'hide', style = 'display:none!important', up = null, text = null;
    if (op === 'style' || op === 'remove') {
      action = op; if (op === 'style') style = arg;
      const inner = parse(base);
      return inner ? { ...inner, action, style } : { base, action, style, up, text };
    }
    if (op === 'upward') { const inner = parse(base); return { base: inner?.base ?? base, text: inner?.text ?? null, up: arg, action, style }; }
    const toRe = v => { const r = v.match(/^\/(.+)\/([imu]*)$/); return r ? new RegExp(r[1], r[2]) : new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); };
    if (op === 'matches-path') {
      if (!toRe(arg).test(location.pathname + location.search)) return null;
      return parse(base) || { base, action, style, up, text };
    }
    if (op === 'matches-css') {
      const i = arg.indexOf(':'), inner = parse(base);
      return { ...(inner || { base, action, style, up, text }), css: [arg.slice(0, i).trim(), toRe(arg.slice(i + 1).trim())] };
    }
    const re = arg.match(/^\/(.+)\/([imu]*)$/);
    text = re ? new RegExp(re[1], re[2]) : new RegExp(arg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return { base, text, up, action, style };
  };
  const parsed = rules.map(r => { try { return parse(r); } catch { return null; } }).filter(Boolean);

  const apply = () => {
    for (const r of parsed) {
      let found;
      try { found = document.querySelectorAll(r.base || '*'); } catch { continue; }
      for (let el of found) {
        if (r.text && !r.text.test(el.textContent)) continue;
        if (r.css && !r.css[1].test(getComputedStyle(el).getPropertyValue(r.css[0]))) continue;
        if (r.up) {
          if (/^\d+$/.test(r.up)) for (let i = 0; i < +r.up && el; i++) el = el.parentElement;
          else el = el.parentElement?.closest(r.up);
        }
        if (!el || el === document.documentElement || el === document.body && r.action !== 'style') continue;
        if (r.action === 'remove') el.remove();
        else if (!el.getAttribute('style')?.includes(r.style)) el.setAttribute('style', (el.getAttribute('style') || '') + ';' + r.style);
      }
    }
  };
  let waiting = false;
  const schedule = () => { if (!waiting) { waiting = true; setTimeout(() => { waiting = false; apply(); }, 200); } };
  const start = () => { apply(); new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true }); };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', start) : start();
})();
