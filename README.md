# 🍘 HR HABIB WhatsApp Bot — Pairing Code Edition

This version uses **Baileys** for WhatsApp Personal Linked Device pairing-code login. The QR-based `whatsapp-web.js` and Chromium runtime have been removed. The existing command engine, active `commands/` directory, group event handler, and persistent store are retained.

## Login

1. Deploy this repository as a **Docker Web Service** on Render.
2. Add Environment Variables:
   - `ADMIN_USERNAME` = `admin`
   - `PAIR_PASSWORD` = a new private password of at least 12 characters
   - `DATA_DIR` = `/app/data`
   - `PREFIX` = `!`
3. Attach a Persistent Disk mounted at `/app/data` (recommended for session persistence).
4. Open `https://YOUR-SERVICE.onrender.com/pair` and sign in with username `admin` and the password stored in `PAIR_PASSWORD`.
5. Enter the WhatsApp phone number including country code. Press **GET 8-CHARACTER CODE**.
6. On the primary phone: WhatsApp → Linked Devices → Link a device → Link with phone number. Enter the code displayed by the page.

The `/health` endpoint is public and reports connection status and active command count. `/pair` and `/status` require Basic Authentication.

## Project structure

- `index.js` — authenticated pairing page and HTTP endpoints
- `lib/client.js` — Baileys connection, pairing-code request, session persistence and reconnect
- `lib/baileys-adapter.js` — adapts Baileys messages and group operations to the existing command engine
- `lib/engine.js` — command parsing and permissions (retained)
- `lib/store.js` — prefix and group settings (retained)
- `commands/` — existing active WhatsApp commands (retained)
- `events/group-members.js` — group welcome/leave events (retained)
- `legacy/` — archived original scripts (not activated)

## Local run

Node.js 20 or 22:

```bash
npm install
npm run check
npm test
cp .env.example .env
# Edit PAIR_PASSWORD in .env, then:
npm start
```

## Security and limitations

- Never commit `.env`, `data/`, or the WhatsApp session directory.
- Use a unique password; do not share the pairing code or login page.
- Use one running service instance for a WhatsApp session.
- This is an unofficial WhatsApp Web protocol integration. WhatsApp may change its protocol or restrict accounts; pairing and continued operation are not guaranteed.
- For supported business messaging, use Meta's official WhatsApp Business Platform, which is a different API and does not provide this personal-account pairing flow.
