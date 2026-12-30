// Sélecteur d'éléments : un clic masque définitivement l'élément sur ce site.
(() => {
  if (window.__ubPicker) return;
  window.__ubPicker = true;
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:1px solid #fff;outline:1px solid #000;background:rgba(255,255,255,.18)';
  document.documentElement.append(box);

  const unique = s => { try { return document.querySelectorAll(s).length === 1; } catch { return false; } };
  const selector = el => {
    const parts = [];
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.id && !/\d{3,}/.test(el.id)) { parts.unshift('#' + CSS.escape(el.id)); break; }
      let part = el.localName + [...el.classList].filter(c => !/\d{3,}/.test(c)).slice(0, 2).map(c => '.' + CSS.escape(c)).join('');
      const twins = [...el.parentElement.children].filter(n => n.matches(part));
      if (twins.length > 1) part += `:nth-child(${[...el.parentElement.children].indexOf(el) + 1})`;
      parts.unshift(part);
      if (unique(parts.join(' > '))) break;
    }
    return parts.join(' > ');
  };
  const move = e => {
    const r = e.target.getBoundingClientRect();
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };
  const stop = () => {
    box.remove(); window.__ubPicker = false;
    removeEventListener('mousemove', move, true); removeEventListener('click', click, true); removeEventListener('keydown', key, true);
  };
  const click = async e => {
    e.preventDefault(); e.stopImmediatePropagation();
    const s = selector(e.target);
    stop();
    if (!s) return;
    e.target.style.setProperty('display', 'none', 'important');
    const { picked = {} } = await chrome.storage.local.get('picked');
    (picked[location.hostname] ||= []).push(s);
    await chrome.storage.local.set({ picked });
  };
  const key = e => { if (e.key === 'Escape') stop(); };
  addEventListener('mousemove', move, true); addEventListener('click', click, true); addEventListener('keydown', key, true);
})();
