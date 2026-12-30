const $ = id => document.getElementById(id);
const num = n => n == null ? '–' : n.toLocaleString('fr-FR');

async function draw() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = tab?.url?.startsWith('http') ? new URL(tab.url).hostname : null;
  const { stats, error, paused = [] } = await chrome.storage.local.get(['stats', 'error', 'paused']);
  const on = !paused.includes(host);

  $('version').textContent = 'v' + chrome.runtime.getManifest().version;
  $('state').textContent = !host ? 'Inactif ici' : on ? 'Protégé' : 'En pause';
  $('host').textContent = host ? host + (on ? '' : ' (scripts YouTube/Twitch actifs)') : '';
  $('toggle').disabled = $('pick').disabled = $('unpick').disabled = !host;
  $('toggle').setAttribute('aria-checked', String(!!host && on));
  $('toggle').onclick = async () => { await chrome.runtime.sendMessage({ type: 'toggle', host }); chrome.tabs.reload(tab.id); window.close(); };

  $('domains').textContent = num(stats?.domains);
  $('rules').textContent = num(stats?.applied);
  $('scriptlets').textContent = num(stats?.scriptlets);
  $('popups').textContent = num(stats?.popups);
  $('hint').hidden = await chrome.userScripts.getScripts().then(() => true, () => false);
  $('date').textContent = error ? 'Erreur : ' + error
    : stats ? 'Listes du ' + new Date(stats.date).toLocaleString('fr-FR') : 'Téléchargement des listes…';
}

$('report').onclick = async () => {
  await navigator.clipboard.writeText(await chrome.runtime.sendMessage({ type: 'report' }));
  $('report').textContent = 'Copié';
};
$('pick').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/picker.js'] });
  window.close();
};
$('unpick').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { picked = {} } = await chrome.storage.local.get('picked');
  delete picked[new URL(tab.url).hostname];
  await chrome.storage.local.set({ picked });
  chrome.tabs.reload(tab.id); window.close();
};
$('update').onclick = async () => {
  $('update').disabled = true; $('update').textContent = 'Actualisation…';
  await chrome.runtime.sendMessage({ type: 'update' });
  $('update').disabled = false; $('update').textContent = 'Actualiser les listes';
  draw();
};
chrome.runtime.sendMessage({ type: 'register' }).catch(() => {});
draw();
