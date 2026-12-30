import { compile } from './lib/compiler.js';
import { LISTS } from './lib/lists.js';

const ALLOW_BASE = 100000; // identifiants réservés aux sites mis en pause
let busy = null, cache = null;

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
  const { rules, cosmetic, stats } = compile(texts.join('\n'));
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.filter(r => r.id < ALLOW_BASE).map(r => r.id) });
  let applied = 0;
  for (let i = 0; i < rules.length; i += 5000) applied += await addRules(rules.slice(i, i + 5000));
  cache = cosmetic;
  await chrome.storage.local.set({ cosmetic, stats: { ...stats, applied, date: Date.now() }, error: null });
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
  chrome.action.setBadgeBackgroundColor({ color: '#6366f1' });
}
chrome.runtime.onInstalled.addListener(() => { badge(); schedule(); update(); });
chrome.runtime.onStartup.addListener(() => { badge(); schedule(); checkDisk(); update(); });
chrome.alarms.onAlarm.addListener(a => a.name === 'listes' ? update() : checkDisk());

const parents = h => h.split('.').map((_, i, a) => a.slice(i).join('.'));

async function cssFor(host) {
  cache ||= (await chrome.storage.local.get('cosmetic')).cosmetic;
  if (!cache) return '';
  const hosts = parents(host);
  if (hosts.some(h => cache.noCosmetic.includes(h))) return '';
  const off = new Set(['*', ...hosts].flatMap(h => cache.unhide[h] || []));
  const sels = [
    ...(hosts.some(h => cache.noGeneric.includes(h)) ? [] : cache.generic),
    ...hosts.flatMap(h => cache.specific[h] || [])
  ];
  // Une règle par sélecteur : un sélecteur invalide ne casse pas les autres.
  return sels.filter(s => !off.has(s)).map(s => s + '{display:none!important}').join('\n');
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    if (msg.type === 'css' && sender.tab) {
      const { paused = [] } = await chrome.storage.local.get('paused');
      const top = new URL(sender.tab.url || sender.url).hostname;
      if (parents(top).some(h => paused.includes(h))) return;
      const css = await cssFor(new URL(sender.url).hostname);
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
    } else if (msg.type === 'update') await update();
  })().catch(() => {}).finally(() => reply(true));
  return true;
});
