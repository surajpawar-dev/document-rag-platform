# Groundly for your browser

Select text on any web page and ask your Groundly documents about it. The answer streams into a
small window with its citations, the grounding score and the passages it came from.

It works in Chrome, Edge, Brave and other Chromium browsers from version 116. It is plain
JavaScript with no libraries and no build step.

## Set it up

1. Make a personal API key in Groundly: **Settings**, **API keys**, **New key**. Copy it; it is
   shown once.
2. Open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked** and pick this
   `groundly-extension` folder.
3. The settings page opens. Enter the address you open Groundly at (for example
   `http://localhost:3000` or `https://groundly.example.com`), paste the key and press
   **Save and connect**.
4. The settings page shows the extension's own address, `chrome-extension://<id>`. Add it to
   `CORS_ALLOWED_ORIGINS` for the auth, upload and query services and restart them, so they accept
   calls from the extension:

   ```bash
   CORS_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173,chrome-extension://<id>
   ```

   An unpacked extension keeps the same id as long as it is loaded from the same folder.

## Use it

- Select text, then press the Groundly button in the toolbar or **Alt+G**. The selection shows
  above the question box; type a question, or press **Ask** to ask what the text means against
  your documents.
- Or right-click the selection and choose **Ask Groundly about "…"**.
- With nothing selected, it asks across all your documents like the chat does.
- Press a citation number to see its passage; **Open Groundly** opens the full app.

## What it keeps

- The server address and the API key stay in the browser's own extension storage on this
  computer. The short-lived access token is kept only until the browser closes.
- It reads the page only when you open it, and only the selected text, the page title and the
  address. Nothing is sent anywhere but your Groundly server.
- **Disconnect** on the settings page forgets the key. Revoke the key in Groundly to stop it
  everywhere at once.

## Test it

```bash
cd groundly-extension
npm test        # node --test, needs Node 20 or newer
```

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | Manifest V3: the popup, the settings page, the right-click menu and Alt+G |
| `popup.html`, `popup.js` | Reads the selection, asks the question and draws the streamed answer |
| `options.html`, `options.js` | Server address and API key |
| `background.js` | The right-click menu |
| `lib/groundly.js` | Talks to the server: key exchange, the streamed answer, citations |
| `lib/render.js` | Turns the answer's Markdown into page elements without using HTML strings |
| `lib/settings.js` | Stored settings and the access token |
