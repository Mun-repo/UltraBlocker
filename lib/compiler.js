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
  const stack = []; // blocs !#if : ignorés par prudence
  let skipped = 0;

  for (let line of text.split('\n')) {
    line = line.trim();
    if (line.startsWith('!#if')) { stack.push(1); continue; }
    if (line.startsWith('!#endif')) { stack.pop(); continue; }
    if (stack.length || !line || line[0] === '!' || line[0] === '[') continue;

    const cos = line.match(/^([^#]*)(#@?#)(.+)$/);
    if (cos) {
      const [, doms, sep, sel] = cos;
      if (sel.startsWith('+js(') || sel.startsWith('^') || /[{}]|:(-abp-|has-text|matches-|xpath|upward|remove|style|contains|min-text|watch-attr|others)/.test(sel)) { skipped++; continue; }
      const list = doms ? doms.split(',') : [];
      if (list.some(d => d.includes('*'))) { skipped++; continue; }
      const inc = list.filter(d => d[0] !== '~'), exc = list.filter(d => d[0] === '~').map(d => d.slice(1));
      if (sep === '#@#') { for (const d of inc.length ? inc : ['*']) (unhide[d] ||= []).push(sel); continue; }
      if (inc.length) for (const d of inc) (specific[d] ||= []).push(sel); else generic.add(sel);
      for (const d of exc) (unhide[d] ||= []).push(sel);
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
  // Les exceptions passent avant les blocages si la limite est atteinte.
  const all = [...grouped, ...important, ...allow, ...block];
  return {
    rules: all.slice(0, maxRules).map((r, n) => ({ id: n + 1, ...r })),
    cosmetic: { generic: [...generic], specific, unhide, noCosmetic: [...noCosmetic], noGeneric: [...noGeneric] },
    stats: { rules: Math.min(all.length, maxRules), dropped: Math.max(0, all.length - maxRules), skipped, domains: plain.size + plain3p.size, hide: generic.size }
  };
}
