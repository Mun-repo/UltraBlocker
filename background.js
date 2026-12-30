import { compile } from './lib/compiler.js';
import { LISTS } from './lib/lists.js';
import { runScriptlets } from './lib/scriptlets.js';

const ALLOW_BASE = 100000; // identifiants réservés aux sites mis en pause
let busy = null, cache = null, adv = null;

async function addRules(rules) {
  // Si Chrome refuse un lot, on le coupe en deux pour n'écarter que la règle fautive.
  if (!rules.length) return 0;
  try { await chrome.declarativeNetRequest.updateDynamicRules({ addRules: rules }); return rules.length; }
  catch (e) {
    if (rules.length === 1) return 0;
    const m = rules.length >> 1;
    return (await addRules(rules.slice(0, m))) + (await addRules(rules.slice(m)));
  }
}

async function refresh() {
  const urls = [...LISTS, chrome.runtime.getURL('lib/mes-regles.txt')];
  const texts = await Promise.all(urls.map(async url => {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' : ' + r.status);
    return r.text();
  }));
  const { rules, cosmetic, advanced, stats } = compile(texts.join('\n'));
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.filter(r => r.id < ALLOW_BASE).map(r => r.id) });
  let applied = 0;
  for (let i = 0; i < rules.length; i += 5000) applied += await addRules(rules.slice(i, i + 5000));
  cache = cosmetic; adv = advanced; popupSet = null;
  await chrome.storage.local.set({ cosmetic, advanced, stats: { ...stats, applied, date: Date.now() }, error: null });
  await register();
}

const update = () => busy ||= refresh()
  .catch(e => chrome.storage.local.set({ error: String(e) }))
  .finally(() => { busy = null; });

// Si git a récupéré une nouvelle version sur le disque, on recharge l'extension.
async function checkDisk() {
  const disk = await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json();
  if (disk.version !== chrome.runtime.getManifest().version) chrome.runtime.reload();
}

function schedule() {
  chrome.alarms.create('listes', { periodInMinutes: 720 });
  chrome.alarms.create('disque', { periodInMinutes: 5 });
}
// Compteur des requêtes bloquées sur l'icône.
function badge() {
  chrome.declarativeNetRequest.setExtensionActionOptions({ displayActionCountAsBadgeText: true });
  chrome.action.setBadgeBackgroundColor({ color: '#ffffff' });
  chrome.action.setBadgeTextColor({ color: '#000000' });
}
chrome.runtime.onInstalled.addListener(() => { badge(); schedule(); update(); });
register().catch(() => {});
chrome.runtime.onStartup.addListener(() => { badge(); schedule(); checkDisk(); update(); });
chrome.alarms.onAlarm.addListener(a => a.name === 'listes' ? update() : checkDisk());

// Domaine et parents, plus la forme "exemple.*" utilisée par les listes.
const parents = h => h.split('.').flatMap((_, i, a) => {
  const rest = a.slice(i);
  const tld = rest.length > 2 && rest.at(-2).length <= 3 ? 2 : 1;
  return rest.length > tld ? [rest.join('.'), rest.slice(0, -tld).join('.') + '.*'] : [rest.join('.')];
});
const pick = (map, hosts) => hosts.flatMap(h => map?.[h] || []);
const advanced = async () => adv ||= (await chrome.storage.local.get('advanced')).advanced;

async function isPaused(url) {
  const { paused = [] } = await chrome.storage.local.get('paused');
  return parents(new URL(url).hostname).some(h => paused.includes(h));
}

async function cssFor(host) {
  cache ||= (await chrome.storage.local.get('cosmetic')).cosmetic;
  if (!cache) return '';
  const hosts = parents(host);
  if (hosts.some(h => cache.noCosmetic.includes(h))) return '';
  const off = new Set(pick(cache.unhide, ['*', ...hosts]));
  const sels = [
    ...(hosts.some(h => cache.noGeneric.includes(h)) ? [] : cache.generic),
    ...pick(cache.specific, hosts)
  ];
  // Une règle par sélecteur : un sélecteur invalide ne casse pas les autres.
  return sels.filter(s => !off.has(s)).map(s => s + '{display:none!important}').join('\n');
}

// Avec « Autoriser les scripts utilisateur », Chrome exécute les scripts avant ceux de la page.
let registered = false;
async function register() {
  try {
    await chrome.userScripts.getScripts(); // lève une erreur si l'option est désactivée
  } catch { registered = false; return; }
  const a = await advanced();
  if (!a) return;
  const { paused = [] } = await chrome.storage.local.get('paused');
  const code = `(() => {
    const D = ${JSON.stringify({ s: a.scriptlets, n: a.noScriptlet })};
    const parents = ${parents.toString()};
    const hosts = parents(location.hostname);
    const off = new Set(['*', ...hosts].flatMap(h => Object.hasOwn(D.n, h) ? D.n[h] : []));
    if (off.has('[]')) return;
    const list = hosts.flatMap(h => Object.hasOwn(D.s, h) ? D.s[h] : []).filter(c => !off.has(JSON.stringify(c)));
    if (list.length) (${runScriptlets.toString()})(list);
  })();`;
  await chrome.userScripts.unregister();
  await chrome.userScripts.register([{ id: 'scriptlets', world: 'MAIN', runAt: 'document_start', allFrames: true,
    matches: ['http://*/*', 'https://*/*'], excludeMatches: paused.map(h => `*://*.${h}/*`), js: [{ code }] }]);
  registered = true;
}

// Repli sans cette option : injection après chargement, parfois trop tard.
chrome.webNavigation.onCommitted.addListener(async ({ tabId, frameId, url }) => {
  if (registered || !url.startsWith('http')) return;
  const a = await advanced();
  if (!a) return;
  const hosts = parents(new URL(url).hostname);
  const off = new Set(pick(a.noScriptlet, ['*', ...hosts]));
  if (off.has('[]')) return;
  const list = pick(a.scriptlets, hosts).filter(c => !off.has(JSON.stringify(c)));
  if (!list.length) return;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || await isPaused(tab.url || url)) return;
  chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, world: 'MAIN', injectImmediately: true, func: runScriptlets, args: [list] }).catch(() => {});
});

// Ferme les onglets publicitaires ouverts par une page.
chrome.webNavigation.onCreatedNavigationTarget.addListener(async ({ sourceTabId, tabId, url }) => {
  if (!url.startsWith('http')) return;
  const a = await advanced();
  const source = await chrome.tabs.get(sourceTabId).catch(() => null);
  if (!a || !source?.url?.startsWith('http') || await isPaused(source.url)) return;
  popupSet ||= new Set(a.popups);
  if (parents(new URL(url).hostname).some(h => popupSet.has(h))) chrome.tabs.remove(tabId).catch(() => {});
});
let popupSet = null;

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  let procedural = [];
  (async () => {
    if (msg.type === 'css' && sender.tab) {
      if (await isPaused(sender.tab.url || sender.url)) return;
      const host = new URL(sender.url).hostname;
      const a = await advanced();
      procedural = pick(a?.procedural, parents(host));
      const css = await cssFor(host);
      if (css) await chrome.scripting.insertCSS({ target: { tabId: sender.tab.id, frameIds: [sender.frameId] }, css, origin: 'USER' });
    } else if (msg.type === 'toggle') {
      const { paused = [] } = await chrome.storage.local.get('paused');
      const next = paused.includes(msg.host) ? paused.filter(h => h !== msg.host) : [...paused, msg.host];
      const old = await chrome.declarativeNetRequest.getDynamicRules();
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: old.filter(r => r.id >= ALLOW_BASE).map(r => r.id),
        addRules: next.map((h, i) => ({ id: ALLOW_BASE + i, priority: 100, action: { type: 'allowAllRequests' },
          condition: { requestDomains: [h], resourceTypes: ['main_frame'] } }))
      });
      await chrome.storage.local.set({ paused: next });
      await register();
    } else if (msg.type === 'update') await update();
    else if (msg.type === 'register') await register();
  })().catch(() => {}).finally(() => reply(procedural));
  return true;
});
