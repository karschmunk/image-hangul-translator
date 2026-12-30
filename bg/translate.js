const Translate = (() => {
  const memo = new Map();

  const providers = {
    mymemory(texts, email) {
      const line = async q => {
        const r = await fetch(`https://api.mymemory.translated.net/get?langpair=ko%7Cen&q=${encodeURIComponent(q)}${email ? '&de=' + encodeURIComponent(email) : ''}`);
        const j = r.ok && await r.json();
        if (j?.responseStatus != 200) throw Error(`MyMemory ${j?.responseStatus || r.status}: ${j?.responseDetails || ''}`);
        return j.responseData.translatedText;
      };
      return Promise.all(texts.map(async t => (await Promise.all(t.split('\n').map(line))).join('\n')));
    },
    async deepl(texts, key) {
      const host = key.endsWith(':fx') ? 'api-free.deepl.com' : 'api.deepl.com';
      const r = await fetch(`https://${host}/v2/translate`, {
        method: 'POST',
        headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: texts, source_lang: 'KO', target_lang: 'EN-US' })
      });
      if (!r.ok) throw Error(`DeepL ${r.status}`);
      return (await r.json()).translations.map(t => t.text);
    },
    async google(texts, key) {
      const r = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: texts, source: 'ko', target: 'en', format: 'text' })
      });
      if (!r.ok) throw Error(`Google ${r.status}`);
      return (await r.json()).data.translations.map(t => t.translatedText);
    }
  };

  async function blocks(list, { provider, key }) {
    for (const b of list) if (b.en) memo.set(b.ko, b.en);
    const run = providers[provider];
    if (!run || (!key && provider !== 'mymemory')) return { blocks: list };
    const todo = [...new Set(list.map(b => b.ko).filter(ko => !memo.has(ko)))];
    let error;
    if (todo.length) {
      try {
        (await run(todo, key)).forEach((en, i) => memo.set(todo[i], en));
      } catch (e) {
        error = e.message;
      }
    }
    return { blocks: list.map(b => ({ ...b, en: memo.get(b.ko) })), error };
  }

  return { blocks };
})();
