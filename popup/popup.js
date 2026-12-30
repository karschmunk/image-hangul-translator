(async () => {
  const $ = id => document.getElementById(id);
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const host = tab?.url?.startsWith('http') ? new URL(tab.url).hostname : '';
  const s = await Settings.get();

  $('enabled').checked = s.enabled;
  $('host').textContent = host || 'this page';
  $('site').checked = !s.disabledSites.includes(host);
  $('site').disabled = !host;

  $('enabled').onchange = e => Settings.set({ enabled: e.target.checked });
  $('site').onchange = async e => {
    const { disabledSites } = await Settings.get();
    const rest = disabledSites.filter(h => h !== host);
    Settings.set({ disabledSites: e.target.checked ? rest : [...rest, host] });
  };
  $('clear').onclick = e => { e.preventDefault(); browser.runtime.sendMessage({ type: 'clearCache' }); };
  $('opts').onclick = e => { e.preventDefault(); browser.runtime.openOptionsPage(); window.close(); };

  const refresh = async () => {
    const st = await browser.runtime.sendMessage({ type: 'status' });
    $('status').textContent = `${st.pending ? st.pending + ' image(s) in progress' : 'Idle'} · ${st.cached} cached` +
      (s.provider === 'none' ? ' · no translator set, showing Korean' : '');
    $('err').textContent = st.lastError;
  };
  refresh();
  setInterval(refresh, 1000);
})();
