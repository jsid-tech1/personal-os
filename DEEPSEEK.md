# DeepSeek in Capture

One local server runs Personal OS, including **Add task → Generate AI plan**, live voice, and Capture. For a terminal-only plan, use `npm run agent -- "Your goal" --capacity=120`. See [AI planning setup](docs/AI_AND_SYNC_SETUP.md).

Use Node.js 22 or newer. For DeepSeek, set `DEEPSEEK_API_KEY` in the server environment or in `.env` (copy `.env.example` if needed). Start the app:

```powershell
npm run dev
```

The server loads `.env` automatically. Don’t paste the key into Capture or add it to browser code. `.env` is ignored by Git and not served.

Open <http://localhost:8787/> (or the printed URL if you set `PORT`) → **Capture** → **Use DeepSeek** → **Turn on DeepSeek**. Type a question, or tap the microphone to record and tap it again to send that turn. Your browser asks for mic permission. The first voice turn turns on spoken replies; **Read replies** controls them. Starting a new voice turn interrupts the reply. Text still works if the microphone or audio playback is unavailable.

- DeepSeek receives only submitted cloud messages, completed voice turns, and the context you explicitly share. When workspace sharing is on, it may receive matching titles and scheduling details, never full note bodies or the whole database. Turning sharing off starts fresh model context; it does not delete requests already sent.
- Conversation history is held in the open sheet. Personal OS does not persist audio or automatically save messages as tasks, notes, or goals. **Draft tasks or notes** creates a review; **Add selected** saves it.
- The mic is **turn-based**, not full-duplex. DeepSeek currently transcribes completed recordings; text and spoken replies stream back. On-device mode is still available without a key, and `index.html` still opens from disk.
- The server binds to loopback and is intended for your own device. **Do not publish or proxy these endpoints to the internet.** Hosting for other users needs separate authentication, per-user rate limits, and HTTPS. Firestore deployment and cross-device sync are separate.
- Browser storage is per origin. If you used a different port or opened `index.html` directly, export from that version and import at the new address to bring your own data over.

Run the mock-provider checks with `node --test tests/deepseek.test.mjs`. Those tests do not send anything to DeepSeek.
