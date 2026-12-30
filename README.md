# Hangul Image Subtitles (Firefox)

Finds Korean text inside images with on-device OCR (Tesseract.js, Korean LSTM model) and shows English subtitles over the image. Plain page text is ignored.

## Load it for testing
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and pick `manifest.json` in this folder.
3. Open a Korean shop page and scroll. The toolbar badge counts images in progress.

Temporary add-ons are removed when Firefox restarts. Click **Reload** on the same page after editing files.

## Translation
The OCR runs locally. Translation needs a provider (toolbar icon → Settings):
- **MyMemory** (default): free, no key. 5,000 characters a day; put your email in the key field for 50,000.
- **None**: shows the recognised Korean text. Good for judging OCR quality first.
- **DeepL API** or **Google Cloud Translation API** with your own key. Only the recognised text is sent, never the image.

Already-open tabs keep their results; reload the page after changing the provider.

## Display (Auto mode)
- Narrower than 170 px: an EN chip, click for the translation.
- Taller than the screen (shop detail pages): one bar under each text block.
- 3+ separate text blocks: numbered markers plus a list.
- Otherwise: a subtitle bar along the bottom.
Hover a bar to fade it and see the image underneath.

## Debugging
`about:debugging` → **Inspect** next to the add-on opens the background console (OCR and translation errors). Content-side errors show in the page's own console.

## Layout
- `content/content.js`: finds images (look-ahead of one screen), fetches bytes, draws overlays in a shadow root on the top layer, tied to the image with CSS anchor positioning (falls back to JS positioning if anchors drift).
- `bg/ocr.js`, `lib/ocr-core.js`: decode, scale, cut tall images into overlapping tiles, OCR, keep Hangul lines, group lines into blocks.
- `bg/translate.js`: MyMemory / DeepL / Google, memoised.
- `bg/background.js`: one-at-a-time queue, cancel on scroll-away, cache of the last 400 images.
