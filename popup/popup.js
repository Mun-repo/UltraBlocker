const $ = id => document.getElementById(id);
const num = n => n == null ? '–' : n.toLocaleString('fr-FR');

async function draw() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = tab?.url?.startsWith('http') ? new URL(tab.url).hostname : null;
  const { stats, error, paused = [] } = await chrome.storage.local.get(['stats', 'error', 'paused']);
  const on = !paused.includes(host);

  $('version').textContent = 'v' + chrome.runtime.getManifest().version;
  $('state').textContent = !host ? 'Page non concernée' : on ? 'Protection active' : 'En pause';
  $('host').textContent = host ? host + (on ? '' : ' (scripts YouTube/Twitch actifs)') : '';
  $('toggle').disabled = !host;
  $('toggle').setAttribute('aria-checked', String(!!host && on));
  $('toggle').onclick = async () => { await chrome.runtime.sendMessage({ type: 'toggle', host }); chrome.tabs.reload(tab.id); window.close(); };

  $('domains').textContent = num(stats?.domains);
  $('rules').textContent = num(stats?.applied);
  $('date').textContent = error ? 'Erreur : ' + error
    : stats ? 'Listes du ' + new Date(stats.date).toLocaleString('fr-FR') : 'Téléchargement des listes…';
}

$('update').onclick = async () => {
  $('update').disabled = true; $('update').textContent = 'Mise à jour…';
  await chrome.runtime.sendMessage({ type: 'update' });
  $('update').disabled = false; $('update').textContent = 'Mettre à jour les listes';
  draw();
};
draw();
