// Convertit des listes au format Adblock Plus en règles Chrome (declarativeNetRequest) + CSS.
const TYPES = { script: 'script', image: 'image', stylesheet: 'stylesheet', object: 'object',
  xmlhttprequest: 'xmlhttprequest', xhr: 'xmlhttprequest', subdocument: 'sub_frame', frame: 'sub_frame',
  ping: 'ping', media: 'media', font: 'font', websocket: 'websocket', other: 'other' };
const ASCII = /^[\x21-\x7e]+$/;
const DOMAIN = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;

export function compile(text, maxRules = 29000) {
  const plain = new Set(), plain3p = new Set();
  const important = [], allow = [], block = [];
  const generic = new Set(), specific = {}, unhide = {}, noCosmetic = new Set(), noGeneric = new Set();
  const stack = []; // état des blocs !#if
  const scriptlets = {}, noScriptlet = {}, procedural = {}, popups = new Set(), params = new Set();
  const ENV = ['env_chromium', 'env_mv3'];
  const test = e => e.split('||').some(o => o.split('&&').every(t => { t = t.trim(); return t[0] === '!' ? !ENV.includes(t.slice(1)) : ENV.includes(t); }));
  // Découpe les arguments d'un +js(...) : virgules, guillemets et "\," compris.
  const args = str => (str.match(/\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\,|[^,])*)\s*(,|$)/g) || [])
    .map(a => a.replace(/,\s*$/, '').trim().replace(/^(["'])(.*)\1$/, '$2').replace(/\\,/g, ','))
    .filter((a, i, all) => a !== '' || i < all.length - 1);
  let skipped = 0;

  for (let line of text.split('\n')) {
    line = line.trim();
    if (line.startsWith('!#if ')) { stack.push(test(line.slice(5))); continue; }
    if (line.startsWith('!#else')) { stack.push(!stack.pop()); continue; }
    if (line.startsWith('!#endif')) { stack.pop(); continue; }
    if (stack.includes(false) || !line || line[0] === '!' || line[0] === '[') continue;

    const cos = line.match(/^([^#]*)(#@?#)(.+)$/);
    if (cos) {
      const [, doms, sep, sel] = cos;
      const list = doms ? doms.split(',') : [];
      const inc = list.filter(d => d[0] !== '~'), exc = list.filter(d => d[0] === '~').map(d => d.slice(1));
      const except = sep === '#@#';
      const add = (map, keys, v) => { for (const d of keys) (map[d] ||= []).push(v); };
      if (sel.startsWith('+js(') && sel.endsWith(')')) {
        const call = args(sel.slice(4, -1));
        if (except) add(noScriptlet, inc.length ? inc : ['*'], JSON.stringify(call));
        else if (inc.length && call.length) { add(scriptlets, inc, call); add(noScriptlet, exc, JSON.stringify(call)); }
        else skipped++;
        continue;
      }
      if (sel.startsWith('^') || /[{}]|:(-abp-|matches-|xpath|contains|min-text|watch-attr|others)/.test(sel)) { skipped++; continue; }
      if (except) { add(unhide, inc.length ? inc : ['*'], sel); continue; }
      if (/:(has-text|upward|remove|style)\(/.test(sel)) {
        if (inc.length) add(procedural, inc, sel); else skipped++;
        continue;
      }
      if (inc.length) add(specific, inc, sel); else generic.add(sel);
      add(unhide, exc, sel);
      continue;
    }
    if (/#[?$%]#|#@[?$%]#/.test(line)) { skipped++; continue; }

    const isAllow = line.startsWith('@@');
    if (isAllow) line = line.slice(2);
    let opts = [];
    const i = line.lastIndexOf('$');
    if (i >= 0 && /^[~a-z0-9_-]+(=[^,]*)?(,[~a-z0-9_-]+(=[^,]*)?)*$/i.test(line.slice(i + 1))) {
      opts = line.slice(i + 1).split(','); line = line.slice(0, i);
    }
    if (line.length > 1 && line[0] === '/' && line.endsWith('/')) { skipped++; continue; }

    if (!isAllow && opts.includes('popup')) {
      const m = line.match(/^\|\|([a-z0-9.-]+)\^?$/);
      if (m && DOMAIN.test(m[1])) popups.add(m[1]); else skipped++;
      continue;
    }
    const rp = !isAllow && !line.replace(/^\*$/, '') && opts.length === 1 && opts[0].match(/^removeparam=([a-zA-Z0-9_.-]+)$/);
    if (rp) { params.add(rp[1]); continue; }
    const c = {}, types = [], notTypes = [];
    let bad = false, prio = 0, doc = false;
    for (const o of opts) {
      const neg = o[0] === '~', [name, val] = (neg ? o.slice(1) : o).split('=');
      if (TYPES[name]) (neg ? notTypes : types).push(TYPES[name]);
      else if (name === 'third-party' || name === '3p') c.domainType = neg ? 'firstParty' : 'thirdParty';
      else if (name === 'first-party' || name === '1p') c.domainType = neg ? 'thirdParty' : 'firstParty';
      else if ((name === 'domain' || name === 'from') && val) {
        const ds = val.split('|');
        if (ds.some(d => !DOMAIN.test(d.replace(/^~/, '')))) { bad = true; break; }
        const inc = ds.filter(d => d[0] !== '~'), exc = ds.filter(d => d[0] === '~').map(d => d.slice(1));
        if (inc.length) c.initiatorDomains = inc;
        if (exc.length) c.excludedInitiatorDomains = exc;
      }
      else if (name === 'important') prio = 2;
      else if (name === 'match-case') c.isUrlFilterCaseSensitive = true;
      else if (isAllow && (name === 'document' || name === 'doc')) doc = true;
      else if (isAllow && (name === 'elemhide' || name === 'ehide')) { const m = line.match(/^\|\|([a-z0-9.-]+)/); if (m) noCosmetic.add(m[1]); bad = true; }
      else if (isAllow && (name === 'generichide' || name === 'ghide')) { const m = line.match(/^\|\|([a-z0-9.-]+)/); if (m) noGeneric.add(m[1]); bad = true; }
      else { bad = true; break; } // option non prise en charge : on ignore la règle
    }
    if (bad) { skipped++; continue; }

    const dom = line.match(/^\|\|([a-z0-9_.-]+)\^$/);
    if (dom && DOMAIN.test(dom[1]) && !isAllow && !prio) {
      if (!opts.length) { plain.add(dom[1]); continue; }
      if (opts.length === 1 && c.domainType === 'thirdParty') { plain3p.add(dom[1]); continue; }
    }
    if (line && line !== '*') {
      if (!ASCII.test(line) || line.startsWith('||*')) { skipped++; continue; }
      c.urlFilter = line;
    } else if (!c.initiatorDomains) { skipped++; continue; }
    if (types.length) c.resourceTypes = types; else if (notTypes.length) c.excludedResourceTypes = [...notTypes, 'main_frame'];

    if (doc) {
      c.resourceTypes = ['main_frame', 'sub_frame'];
      delete c.excludedResourceTypes;
      allow.push({ priority: 4, action: { type: 'allowAllRequests' }, condition: c });
    } else if (isAllow) allow.push({ priority: 2, action: { type: 'allow' }, condition: c });
    else (prio ? important : block).push({ priority: 1 + prio, action: { type: 'block' }, condition: c });
  }

  const grouped = [];
  if (plain.size) grouped.push({ priority: 1, action: { type: 'block' }, condition: { requestDomains: [...plain] } });
  if (plain3p.size) grouped.push({ priority: 1, action: { type: 'block' }, condition: { requestDomains: [...plain3p], domainType: 'thirdParty' } });
  if (params.size) grouped.push({ priority: 1, action: { type: 'redirect', redirect: { transform: { queryTransform: { removeParams: [...params] } } } },
    condition: { regexFilter: '^https?://[^#]*\\?', resourceTypes: ['main_frame'] } });
  // Les exceptions passent avant les blocages si la limite est atteinte.
  const all = [...grouped, ...important, ...allow, ...block];
  return {
    rules: all.slice(0, maxRules).map((r, n) => ({ id: n + 1, ...r })),
    cosmetic: { generic: [...generic], specific, unhide, noCosmetic: [...noCosmetic], noGeneric: [...noGeneric] },
    advanced: { scriptlets, noScriptlet, procedural, popups: [...popups] },
    stats: { scriptlets: Object.values(scriptlets).reduce((n, l) => n + l.length, 0), popups: popups.size, rules: Math.min(all.length, maxRules), dropped: Math.max(0, all.length - maxRules), skipped, domains: plain.size + plain3p.size, hide: generic.size }
  };
}
