// Keep the authenticated pages in memory only, within the current DY session.
(() => {
  const menu = document.querySelector('.dy-manual-menu');
  if (!menu || !window.DY_TOKEN) return;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label','매뉴얼 및 주소록');
  dialog.style.cssText = 'width:100%;height:100%;max-width:none;max-height:none;padding:0;border:0;margin:0;border-radius:0';
  document.body.append(dialog);
  const frames = new Map();
  let token = window.DY_TOKEN;
  let expiryTimer;
  function reset() {
    clearTimeout(expiryTimer);
    if (dialog.open) dialog.close();
    frames.clear();
    dialog.replaceChildren();
  }
  function valid() {
    try {
      const user = JSON.parse(localStorage.getItem('dy.auth.v2'));
      return user && user.token === window.DY_TOKEN && user.exp > Date.now();
    } catch { return false; }
  }
  function prepare(view) {
    if (token !== window.DY_TOKEN) { reset(); token = window.DY_TOKEN; }
    if (!valid()) { reset(); return null; }
    const old = frames.get(view);
    if (old && Date.now() - Number(old.dataset.loadedAt) < 300000) return old;
    if (old) old.remove();
    clearTimeout(expiryTimer);
    expiryTimer = setTimeout(reset, JSON.parse(localStorage.getItem('dy.auth.v2')).exp - Date.now());
    const frame = document.createElement('iframe');
    frame.dataset.loadedAt = Date.now();
    frame.title = view === 'directory' ? '직원 주소록' : '업무 매뉴얼';
    frame.src = view === 'directory' ? 'guide.html?view=directory&v=128' : 'guide.html?v=128';
    frame.style.cssText = 'display:none;width:100%;height:100%;border:0';
    frames.set(view, frame);
    dialog.append(frame);
    return frame;
  }
  function open(view) {
    const frame = prepare(view);
    if (!frame) return false;
    menu.open = false;
    for (const item of frames.values()) item.style.display = item === frame ? 'block' : 'none';
    if (!dialog.open) dialog.showModal();
    frame.contentWindow.focus();
    return true;
  }
  menu.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (open(link.search ? 'directory' : 'manual')) event.preventDefault();
  });
  menu.addEventListener('toggle', () => {
    if (menu.open) prepare('manual');
  });
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || !dialog.open ||
        !Array.from(frames.values()).some(frame => frame.contentWindow === event.source)) return;
    if (event.data === 'dy-guide-close') dialog.close();
    if (event.data === 'dy-guide-manual') open('manual');
  });
  dialog.addEventListener('close', () => {
    menu.querySelector('summary').focus();
    const directory = frames.get('directory');
    if (directory) { directory.remove(); frames.delete('directory'); }
  });
  window.addEventListener('storage', event => { if (event.key === 'dy.auth.v2' || !event.key) reset(); });
  window.addEventListener('pagehide', reset);
  const warm = () => prepare('manual');
  if ('requestIdleCallback' in window) requestIdleCallback(warm, {timeout:1200});
  else setTimeout(warm, 300);
})();
