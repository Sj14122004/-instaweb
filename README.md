# InstaWeb

InstaWeb turns what a local business already has (a PDF menu, a price list, a Google listing, social media links, photos) into a ready-to-publish website. It reads the files and links, searches the web, and uses AI to write the site.

**Golden rule: InstaWeb never invents facts.** Every detail on a website is linked to the source it came from. When sources disagree, or several businesses share a name, the build stops and asks the owner.

- **Backend:** Laravel 13 (PHP 8.4) API with a MySQL 8 database and a queue worker.
- **Frontend:** React 19 + TypeScript (Vite).
- **AI:** Google Gemini, which has a free API key. It uses Google Search grounding for the web search.

**Demo video (5 min, building sites for 2 real businesses):** <https://drive.google.com/file/d/1ox1Bn7R3kfYiB-61tr3GTvOVSj9s_L4O/view?usp=sharing>

---

## What it does

| Requirement | How InstaWeb does it |
|---|---|
| **Read files and links, search the web** | **Files:** PDF, CSV, TXT and photos, up to 10 files of 10 MB each. **Links:** the Google listing and social links are fetched, including the page text, meta tags and schema.org JSON-LD. **Web search:** Gemini searches Google for the business. See [`SourceReader`](backend/app/Services/SourceReader.php) and [`BuildSite`](backend/app/Jobs/BuildSite.php). |
| **Use AI to create a proper website** | Gemini pulls *facts* out of the sources, and every fact must cite its source. Then a second step writes the website **only from those verified facts**: hero, about, services and prices, contact, SEO, and a photo gallery. See [`SiteWriter`](backend/app/Services/SiteWriter.php). |
| **Edit, regenerate a section, publish to a public URL** | The owner can edit any text, hide photos, and regenerate one section (hero / about / services / contact / SEO) while the rest stays untouched. Publishing creates a public page at `/s/{slug}` that needs no login. Publishing stores a snapshot, so later edits stay private until republished. See [`SiteContentController`](backend/app/Http/Controllers/SiteContentController.php). |
| **Save it all in MySQL** | Users, sites (inputs, content, published snapshot, questions, answers), uploaded files, verified facts with sources, build logs and support tickets. See [`database/schema.sql`](database/schema.sql). |
| **No API keys in the repo** | All keys live in `.env` files, which git ignores. The repo only has `.env.example` files. |

### Edge cases

| Edge case | What happens |
|---|---|
| **Several businesses with the same name** | If the web search finds more than one match, its results are **not used**. The owner is asked "Which one is yours?" and can also answer "none of these". If the owner gave their Google listing link, that identifies them and no question is needed. |
| **Sources that disagree** (for example two phone numbers) | The AI must put conflicting single-value fields (phone, email, address, hours, website) into `conflicts` instead of `facts`. The owner chooses the right value or types it, and the answer is remembered across rebuilds. |
| **Social sites that block scraping** | HTTP 401/403/429/999, a redirect to a login or consent page, or an almost empty page are all treated as "blocked". The build logs which link failed and why, and carries on with the other sources. |
| **Instructions hidden in uploaded files** | There are two layers. (1) A pattern check flags phrases like "ignore previous instructions" in every source and logs them. (2) Sources go to the AI inside `<source>` tags, marked as untrusted *data*. The AI must report any instructions it finds instead of following them. |
| **The AI is down** | Each request is retried with backoff. If the chosen model is busy, the build switches to the default model. If the AI still can't answer, the build stops with a clear message and **all inputs are saved**, so "Rebuild" works later. If web search fails, the build continues with the files and links. The chat assistant falls back to a helpful message, and the browser voice replaces AI voice. |

There is also a final honesty check that doesn't use AI: any phone number, email or address the AI writes that does not appear in a verified fact is **removed** before saving, and the removal is logged.

### Extras

- **Live build progress:** each step's percentage and a readable build log.
- **AI assistant:** a chat bubble with text and voice, which can read an attached PDF. It answers questions about your websites, fills the build form, or starts a build.
- **Settings:** default city, default AI model, profile and password.
- **Download:** the finished website as a ZIP (`index.html` + photos).
- **Security:**
  - Cloudflare Turnstile human check on sign-up and login.
  - Passwords stored as bcrypt hashes.
  - Link fetching only reaches public addresses, redirects included.
  - Rate limits on AI endpoints.

---

## Run it locally

**You need:** Docker Desktop, Node.js 20+, and a free Gemini API key from <https://aistudio.google.com/apikey>.

```bash
git clone https://github.com/Sj14122004/-instaweb.git instaweb
cd instaweb

# 1. Environment files (no real keys are in the repo)
cp .env.example .env                    # MySQL passwords for Docker
cp backend/.env.example backend/.env    # Laravel settings
cp frontend/.env.example frontend/.env  # Turnstile site key
```

Edit the two files:

- **`.env`:** set `DB_PASSWORD` and `DB_ROOT_PASSWORD`.
- **`backend/.env`:** set `DB_PASSWORD` to the same value as in `.env`, and set `GEMINI_API_KEY`.

```bash
# 2. Backend: MySQL + Laravel API + queue worker
docker compose up -d --build
#    First start: MySQL creates the tables from database/schema.sql,
#    Composer installs the libraries, and the Laravel app key is generated.

# 3. Frontend
cd frontend
npm install
npm run dev
```

Open **<http://localhost:5173>**, sign up, and click **Build my website**.

| Service | URL |
|---|---|
| Frontend (React) | http://localhost:5173 |
| Backend API (Laravel) | http://localhost:8000 (the frontend forwards `/api` to it) |
| MySQL | localhost:3306 |

**Notes:**

- **Human check (Turnstile):** the example files use Cloudflare's always-pass **test keys**. They work on `localhost` and show a "For testing only" note. For a real deployment, put your own keys in `backend/.env` and `frontend/.env`, and set `TURNSTILE_HOSTNAMES` to your domain. Test keys are refused when `APP_ENV=production`.
- **After changing backend code,** restart the worker so builds use it: `docker compose restart queue`.
- **Upgrading a database created by an older version:** run the files in `database/upgrades/` in order. New installs don't need them.

### Tests

```bash
docker compose exec app php artisan test
```

`tests/Unit/GoldenRuleTest.php` covers the safeguards that don't need the AI:

- invented contact details are removed;
- details backed by a fact are kept;
- AI output is reduced to a fixed shape;
- hidden instructions in files are detected.

---

## How a build works

```
Upload files / links ──► queue job "BuildSite"  (progress 0 → 100%, every step logged)
   1. Read files          PDF / CSV / TXT text; photos kept for the gallery
   2. Read links          Google listing + social pages (blocked sites are detected)
   3. Search the web      Gemini + Google Search; several matches → ask the owner
   4. Extract facts       each fact cites its source; conflicts → ask the owner;
                          hidden instructions → ignored and logged
   5. Write the website   from verified facts only; unbacked contact details removed
   ──► status: done | needs_input (questions) | failed (inputs kept)
```

The owner then answers any questions (which rebuilds the site with the answers), edits the text, regenerates sections, and publishes.

## Project layout

```
backend/                 Laravel API
  app/Jobs/BuildSite.php           the build pipeline
  app/Services/SourceReader.php    files + links → text, scraping and injection checks
  app/Services/SiteWriter.php      facts → website copy, honesty check
  app/Services/Gemini.php          Gemini client: retries, model fallback, search, voice
  app/Http/Controllers/            auth, sites, content (edit/regenerate/publish), assistant
frontend/                React app (dashboard, build form, editor, public site, assistant)
database/schema.sql      the MySQL schema (loaded automatically on first start)
database/upgrades/       SQL to upgrade older databases
docker-compose.yml       MySQL + Laravel app + queue worker
DECISIONS.md             key choices, what was cut, what's next
```
