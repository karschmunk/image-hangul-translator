const DEFAULTS = { enabled: true, provider: 'mymemory', key: '', disabledSites: [], minW: 120, minH: 60 };

const Settings = {
  async get() {
    const { settings } = await browser.storage.local.get('settings');
    return { ...DEFAULTS, ...settings };
  },
  async set(patch) {
    const s = { ...(await Settings.get()), ...patch };
    await browser.storage.local.set({ settings: s });
    return s;
  }
};
