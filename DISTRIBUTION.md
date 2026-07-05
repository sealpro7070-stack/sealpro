# Seal — Distribution & Ops (PRIVATE — do not ship this file)

How you run the backend and hand `seal` to friends. Friends get **one file** and
a **key**; they never see anything in here.

```
   YOUR PC (private)                       FRIEND'S TERMINAL
 ┌───────────────────────────┐          ┌────────────────────────┐
 │ seal-api  (the relay)      │  HTTPS   │ seal  (client)         │
 │  • OpenAI-style /v1/…       │ ◀──────▶ │  • agent loop          │
 │  • YOUR provider key + cap  │  + key   │  • edits THEIR files   │
 │  • mints / revokes keys     │          │  • knows: a url + key  │
 └───────────────────────────┘          └────────────────────────┘
```

The client is deliberately dumb: "POST messages to a URL with a key, get tokens."
It contains **no** provider key, no relay logic, no idea what's behind the URL.

---

## A. Run the backend (your machine)

The relay serves completions from **your own provider key**, which you cap by
token/credit usage on the provider's dashboard.

1. Open **`run_backend.bat`** and set two lines:
   - `SEAL_UPSTREAM_URL` — your provider's base url (any OpenAI-compatible API):
     - OpenAI: `https://api.openai.com/v1`
     - Groq: `https://api.groq.com/openai/v1`
     - OpenRouter: `https://openrouter.ai/api/v1`
     - Together / local llama.cpp / ollama gateways all work too.
   - `SEAL_UPSTREAM_KEY` — your provider key. **Stays only on this machine.**
2. (Optional) `SEAL_UPSTREAM_MAP` — translate the model names friends send into
   your provider's model ids, e.g.
   `{"claude-sonnet-5":"gpt-4o","gpt-5-mini":"gpt-4o-mini"}`.
3. Double-click `run_backend.bat`. It starts the relay minimized, health-checks
   it, and prints the URL to hand out.
4. Stop it anytime with **`stop_backend.bat`**.

The relay logs which source it's using on startup (`serving from: provider
upstream (…)`). If you ever see `legacy source`, your `SEAL_UPSTREAM_KEY` wasn't
set — fix it so you stay on your own key.

### Making the relay reachable outside your LAN
`--host 0.0.0.0` makes it reachable on your local network. For friends elsewhere,
put a tunnel in front (either gives a public `https://` URL, no port-forwarding):

```
cloudflared tunnel --url http://127.0.0.1:8000      # Cloudflare (free)
ngrok http 8000                                     # ngrok
```

Hand friends the tunnel's `https://…` URL. Always prefer HTTPS so keys aren't
sent in cleartext.

---

## B. Mint a key per friend

```
.venv\Scripts\python.exe seal\seal.py keys create alice
```

Prints a `seal-sk-…` key **once**. Give each friend their own. Manage them:

```
seal keys list            # who has access, call counts, status
seal keys revoke <id>     # cut someone off instantly
```

Per-key rate limiting (`SEAL_RATE_PER_MIN`, default 60) stops one friend draining
your budget. Revoking a key blocks both their chats and their next login.

---

## C. Build the installer you send friends

One self-contained Windows file with the client baked in:

```
python build_installer.py --url https://your-tunnel-url
```

Produces **`dist/seal-install.bat`** (~55 KB). Re-run it whenever you change the
client (`seal/seal.py`) to refresh what ships. Send friends just that one file.

---

## D. What a friend does

1. Download **`seal-install.bat`**, run it. (Needs Python installed — it tells
   them where to get it if missing.) It unpacks the client, adds it to PATH, and
   points it at your server.
2. It ends by asking them to **sign in** — they paste the `seal-sk-…` key you
   gave them; it's validated against your server on the spot.
3. They open a new terminal and type **`seal`** in any project folder. Done.

Later:
- `seal login` — sign in with a different key
- `seal logout` — forget the key
- `/login` inside a session too

---

## E. The trust boundary (why this is safe to hand out)

| Lives only on your PC | On the friend's PC | At your provider |
|---|---|---|
| your provider key | the `seal` client | the actual model |
| `seal_server/`, `worker/` | reads THEIR files (cwd only) | sees only the request text |
| the key database | their own `seal-sk-` key | — |

- **The model can't see your backend.** It only receives each request's messages
  (system prompt + conversation + file text the client read on the friend's own
  machine). It has no filesystem or shell on your server.
- **The friend can't rebuild your service.** They hold a thin client that just
  talks to a URL. No provider key, no relay code, no model-sourcing logic ships.
- **The agent only touches the friend's own files** in the folder they ran `seal`
  in — never your machine.
- **Everything runs on your key**, so your provider cap governs total spend, and
  per-key limits + revoke keep any one friend in check.

---

## Files (and who gets them)

| Path | Role | Ship to friends? |
|---|---|---|
| `dist/seal-install.bat` | the one-file installer (client baked in) | **yes** |
| `seal/` | client source | no (it's inside the installer) |
| `seal_server/api.py` | the relay | no |
| `seal_server/upstream.py` | your-key provider path | no |
| `worker/` | internals | no |
| `run_backend.bat` / `stop_backend.bat` | your launchers | no |
| `build_installer.py` | installer builder | no |
| `DISTRIBUTION.md` | this file | no |
