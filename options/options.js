(async () => {
  const $ = id => document.getElementById(id);
  const flash = t => { $('saved').textContent = t; setTimeout(() => ($('saved').textContent = ''), 1500); };
  const s = await Settings.get();

  $('provider').value = s.provider;
  $('key').value = s.key;
  $('minW').value = s.minW;
  $('minH').value = s.minH;
  $('sites').value = s.disabledSites.join(', ');

  $('save').onclick = async () => {
    await Settings.set({
      provider: $('provider').value,
      key: $('key').value.trim(),
      minW: +$('minW').value || 120,
      minH: +$('minH').value || 60,
      disabledSites: $('sites').value.split(',').map(h => h.trim()).filter(Boolean)
    });
    flash('Saved');
  };
  $('clear').onclick = async () => {
    await browser.runtime.sendMessage({ type: 'clearCache' });
    flash('Cache cleared');
  };
})();
