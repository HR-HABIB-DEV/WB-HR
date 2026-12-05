# HR HABIB — Render Pairing Code Setup

1. GitHub repository-এর root-এ ZIP-এর ভিতরের `WP-main` folder-এর contents রাখো।
2. Render → New → Web Service → তোমার GitHub repo → **Docker** runtime নির্বাচন করো।
3. Dockerfile path `./Dockerfile`; root directory ফাঁকা রাখো।
4. Environment Variables যোগ করো:

| Key | Value |
|---|---|
| `ADMIN_USERNAME` | `admin` |
| `PAIR_PASSWORD` | নিজের নতুন ১২+ অক্ষরের গোপন password |
| `DATA_DIR` | `/app/data` |
| `PREFIX` | `!` |

5. Persistent Disk যোগ করো, mount path `/app/data`। না হলে restart/redeploy-এ session হারাতে পারে।
6. Deploy হলে `https://YOUR-SERVICE.onrender.com/pair` খোলো।
7. Basic Auth-এ username `admin`, password `PAIR_PASSWORD` দাও।
8. Country code-সহ WhatsApp number দাও, GET 8-CHARACTER CODE চাপো।
9. Primary WhatsApp phone-এ Linked Devices → Link a device → Link with phone number নির্বাচন করে code বসাও।
10. `/health`-এ `connected: true` দেখলে bot connected।

⚠️ Baileys unofficial integration; WhatsApp account restriction বা protocol change-এর ঝুঁকি আছে। QR login আর ব্যবহার হচ্ছে না। পুরোনো QR session স্বয়ংক্রিয়ভাবে Pairing Code session-এ convert হবে না; নতুন করে pair করতে হবে।
