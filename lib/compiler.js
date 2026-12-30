// Convertit des listes au format Adblock Plus en règles Chrome (declarativeNetRequest) + CSS.
const TYPES = { script: 'script', image: 'image', stylesheet: 'stylesheet', object: 'object',
  xmlhttprequest: 'xmlhttprequest', xhr: 'xmlhttprequest', subdocument: 'sub_frame', frame: 'sub_frame',
  ping: 'ping', media: 'media', font: 'font', websocket: 'websocket', other: 'other' };
const ASCII = /^[\x21-\x7e]+$/;
const DOMAIN = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;

const ALL = ['main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'media', 'websocket', 'webtransport', 'webbundle', 'csp_report', 'other'];
const METHODS = ['connect', 'delete', 'get', 'head', 'options', 'patch', 'post', 'put', 'other'];
// Noms uBlock -> fichiers neutres de l'extension.
const REDIRECTS = { 'noop.js': 'noop.js', noopjs: 'noop.js', 'noop.txt': 'noop.txt', nooptext: 'noop.txt', 'noop.json': 'noop.json',
  'noop.html': 'noop.html', noopframe: 'noop.html', 'noop.css': 'noop.css', noopcss: 'noop.css', '1x1.gif': '1x1.gif', '1x1-transparent.gif': '1x1.gif',
  'noop-vast2.xml': 'noop-vast.xml', 'noop-vast3.xml': 'noop-vast.xml', 'noop-vast4.xml': 'noop-vast.xml', 'noopvast-2.0': 'noop-vast.xml', 'noopvast-3.0': 'noop-vast.xml' };
const P = { block: 10, redirect: 11, allow: 20, important: 30, allowDoc: 40 };

// Chrome limite à 5000 les règles "non sûres" (redirect, modifyHeaders) et à 1000 les regex.
export function compile(text, maxRules = 29000, maxUnsafe = 4900, maxRegex = 950) {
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
  const docs = new Set(), all = new Set(), unsafe = [];
  let skipped = 0, regex = 0;
  // $badfilter annule une règle identique : on les relève d'abord.
  const bad$ = new Set();
  const lines = text.split('\n');
  for (const l of lines) if (l.includes('badfilter')) bad$.add(l.trim().replace(/,badfilter|badfilter,|\$badfilter/, ''));

  for (let line of lines) {
    line = line.trim();
    if (bad$.has(line) || line.includes('badfilter')) continue;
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
        // Les scripts "trusted-" réécrivent des réponses : acceptés seulement pour YouTube.
        else if (call[0]?.startsWith('trusted-') && !inc.every(d => /(^|\.)(youtube|youtube-nocookie|youtubekids)\.com$/.test(d))) skipped++;
        else if (inc.length && call.length) { add(scriptlets, inc, call); add(noScriptlet, exc, JSON.stringify(call)); }
        else skipped++;
        continue;
      }
      if (sel.startsWith('^') || /[{}]|:(-abp-|matches-media|matches-prop|matches-attr|xpath|contains|min-text|watch-attr|others)/.test(sel)) { skipped++; continue; }
      if (except) { add(unhide, inc.length ? inc : ['*'], sel); continue; }
      if (/:(has-text|upward|remove|style|matches-css|matches-path)\(/.test(sel)) {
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
    if (!isAllow && opts.includes('popup')) {
      const m = line.match(/^\|\|([a-z0-9.-]+)\^?$/);
      if (m && DOMAIN.test(m[1])) popups.add(m[1]); else skipped++;
      continue;
    }
    const isRegex = line.length > 2 && line[0] === '/' && line.endsWith('/');
    const c = {}, types = [], notTypes = [];
    let bad = false, important$ = false, doc = false, allTypes = false, redirect = null, csp = null, param = null;
    for (const o of opts) {
      const neg = o[0] === '~', eq = o.indexOf('='), name = o.slice(neg ? 1 : 0, eq < 0 ? undefined : eq), val = eq < 0 ? '' : o.slice(eq + 1);
      if (TYPES[name]) (neg ? notTypes : types).push(TYPES[name]);
      else if (name === 'third-party' || name === '3p') c.domainType = neg ? 'firstParty' : 'thirdParty';
      else if (name === 'first-party' || name === '1p') c.domainType = neg ? 'thirdParty' : 'firstParty';
      else if ((name === 'domain' || name === 'from' || name === 'to') && val) {
        let ds = val.split('|');
        // Les formes "exemple.*" sont impossibles pour Chrome : on garde les domaines exacts.
        const exact = ds.filter(d => DOMAIN.test(d.replace(/^~/, '')));
        if (!exact.some(d => d[0] !== '~') && ds.some(d => d[0] !== '~')) { bad = true; break; }
        const inc = exact.filter(d => d[0] !== '~'), exc = exact.filter(d => d[0] === '~').map(d => d.slice(1));
        const [ik, ek] = name === 'to' ? ['requestDomains', 'excludedRequestDomains'] : ['initiatorDomains', 'excludedInitiatorDomains'];
        if (inc.length) c[ik] = inc;
        if (exc.length) c[ek] = [...(c[ek] || []), ...exc];
      }
      else if (name === 'denyallow' && val.split('|').every(d => DOMAIN.test(d))) c.excludedRequestDomains = [...(c.excludedRequestDomains || []), ...val.split('|')];
      else if (name === 'method') {
        const ms = val.split('|'), inc = ms.filter(m => METHODS.includes(m)), exc = ms.filter(m => m[0] === '~').map(m => m.slice(1)).filter(m => METHODS.includes(m));
        if (inc.length) c.requestMethods = inc; else if (exc.length) c.excludedRequestMethods = exc; else { bad = true; break; }
      }
      else if (name === 'important') important$ = true;
      else if (name === 'match-case') c.isUrlFilterCaseSensitive = true;
      else if (name === 'document' || name === 'doc') doc = true;
      else if (name === 'all') allTypes = true;
      else if (name === 'redirect' && !isAllow && REDIRECTS[val.split(':')[0]]) redirect = REDIRECTS[val.split(':')[0]];
      else if (name === 'empty' && !isAllow) redirect = 'noop.txt';
      else if (name === 'mp4' && !isAllow) { bad = true; break; }
      else if (name === 'csp' && !isAllow && val) csp = val;
      else if (name === 'removeparam' && !isAllow && /^[a-zA-Z0-9_.\-\[\]]+$/.test(val)) param = val;
      else if (isAllow && (name === 'elemhide' || name === 'ehide')) { const m = line.match(/^\|\|([a-z0-9.-]+)/); if (m) noCosmetic.add(m[1]); bad = true; }
      else if (isAllow && (name === 'generichide' || name === 'ghide')) { const m = line.match(/^\|\|([a-z0-9.-]+)/); if (m) noGeneric.add(m[1]); bad = true; }
      else { bad = true; break; } // option non prise en charge : on ignore la règle
    }
    if (bad) { skipped++; continue; }

    const dom = line.match(/^\|\|([a-z0-9_.-]+)\^$/);
    if (dom && DOMAIN.test(dom[1]) && !isAllow && !important$ && !redirect && !csp && !param) {
      if (!opts.length) { plain.add(dom[1]); continue; }
      if (opts.length === 1) {
        if (c.domainType === 'thirdParty') { plain3p.add(dom[1]); continue; }
        if (doc) { docs.add(dom[1]); continue; }
        if (allTypes) { all.add(dom[1]); continue; }
      }
    }
    if (isRegex) {
      if (regex >= maxRegex || /\(\?[=!<]|\\\d/.test(line)) { skipped++; continue; }
      regex++; c.regexFilter = line.slice(1, -1);
    } else if (line && line !== '*') {
      if (!ASCII.test(line) || line.startsWith('||*')) { skipped++; continue; }
      c.urlFilter = line;
    } else if (!c.initiatorDomains && !c.requestDomains && !param && !csp) { skipped++; continue; }

    if (allTypes) c.resourceTypes = ALL;
    else if (doc) c.resourceTypes = [...new Set([...types, 'main_frame', ...(isAllow ? ['sub_frame'] : [])])];
    else if (types.length) c.resourceTypes = types;
    else if (notTypes.length) c.excludedResourceTypes = [...notTypes, 'main_frame'];

    if (param) {
      c.resourceTypes ||= ['main_frame', 'sub_frame', 'xmlhttprequest'];
      delete c.excludedResourceTypes;
      if (!c.urlFilter && !c.regexFilter && !c.initiatorDomains && !c.requestDomains) { params.add(param); continue; }
      unsafe.push({ priority: P.redirect, action: { type: 'redirect', redirect: { transform: { queryTransform: { removeParams: [param] } } } }, condition: c });
    } else if (csp) {
      c.resourceTypes = ['main_frame', 'sub_frame'];
      delete c.excludedResourceTypes;
      unsafe.push({ priority: P.redirect, action: { type: 'modifyHeaders', responseHeaders: [{ header: 'content-security-policy', operation: 'append', value: csp }] }, condition: c });
    } else if (redirect) {
      unsafe.push({ priority: important$ ? P.important + 1 : P.redirect, action: { type: 'redirect', redirect: { extensionPath: '/resources/' + redirect } }, condition: c });
      (important$ ? important : block).push({ priority: important$ ? P.important : P.block, action: { type: 'block' }, condition: c });
    } else if (isAllow && doc) {
      c.resourceTypes = ['main_frame', 'sub_frame'];
      delete c.excludedResourceTypes;
      allow.push({ priority: P.allowDoc, action: { type: 'allowAllRequests' }, condition: c });
    } else if (isAllow) allow.push({ priority: P.allow, action: { type: 'allow' }, condition: c });
    else (important$ ? important : block).push({ priority: important$ ? P.important : P.block, action: { type: 'block' }, condition: c });
  }

  const grouped = [];
  if (plain.size) grouped.push({ priority: P.block, action: { type: 'block' }, condition: { requestDomains: [...plain] } });
  if (plain3p.size) grouped.push({ priority: P.block, action: { type: 'block' }, condition: { requestDomains: [...plain3p], domainType: 'thirdParty' } });
  if (docs.size) grouped.push({ priority: P.block, action: { type: 'block' }, condition: { requestDomains: [...docs], resourceTypes: ['main_frame'] } });
  if (all.size) grouped.push({ priority: P.block, action: { type: 'block' }, condition: { requestDomains: [...all], resourceTypes: ALL } });
  if (params.size) unsafe.unshift({ priority: P.redirect, action: { type: 'redirect', redirect: { transform: { queryTransform: { removeParams: [...params] } } } },
    condition: { regexFilter: '^https?://[^#]*\\?', resourceTypes: ['main_frame'] } });
  // Les exceptions passent avant les blocages si la limite est atteinte.
  const safe = [...grouped, ...important, ...allow, ...block];
  const kept = unsafe.slice(0, maxUnsafe);
  const final = [...safe.slice(0, maxRules - kept.length), ...kept];
  return {
    rules: final.map((r, n) => ({ id: n + 1, ...r })),
    cosmetic: { generic: [...generic], specific, unhide, noCosmetic: [...noCosmetic], noGeneric: [...noGeneric] },
    advanced: { scriptlets, noScriptlet, procedural, popups: [...popups] },
    stats: { scriptlets: Object.values(scriptlets).reduce((n, l) => n + l.length, 0), popups: popups.size, rules: final.length, dropped: safe.length + unsafe.length - final.length, redirects: kept.filter(r => r.action.redirect?.extensionPath).length, skipped, domains: new Set([...plain, ...plain3p, ...docs, ...all]).size, hide: generic.size }
  };
}
