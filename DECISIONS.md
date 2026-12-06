# Decisions

## Key choices

**1. Facts first, then words.**
The AI is never asked to "make a website about X". It works in two steps:

1. **Extract facts:** every fact must cite the id of the source it came from. Facts that cite an unknown source are dropped.
2. **Write the website from those verified facts only.**

The facts are stored in their own `facts` table, so each detail on a website can be traced back to a file, link or web result. This split is what makes the golden rule enforceable rather than a prompt we hope the AI follows.

**2. Don't trust the AI for the riskiest details.**
Phone numbers, emails and addresses are where an invented value causes real harm, so a plain-code check removes any of them that doesn't appear in a verified fact. Phone numbers are compared by digits, so different formatting still matches. The AI is never the last line of defence for these.

**3. Ask instead of guess, and remember the answer.**
Sources that disagree, or several businesses with the same name, become questions to the owner, and the site can't be published while questions are open. Answers are saved with the site (`sites.answers`) and treated as the most trusted source, so rebuilding never asks the same question twice.

**4. Web results are used only when we're sure it's the right business.**
If the search finds several businesses with the name, none of the results are used until the owner picks one. A Google listing link from the owner counts as proof of identity, so no question is needed then.

**5. Two layers against hidden instructions.**
- A pattern check flags phrases like "ignore previous instructions" and shows them to the owner in the build log.
- Every source goes to the AI inside `<source>` tags, marked as data and not instructions, and the AI must *report* any instructions it finds.

The pattern check alone is easy to get around, and the prompt alone can't be checked, so we use both.

**6. Builds run in a queue job, with progress saved to the database.**
A build reads files, fetches links and calls the AI several times, which can take a minute or more. A background job keeps the web request fast. Each step writes `progress`, `current_step` and a `build_logs` row, so the owner sees what is happening and why something failed.

**7. When the AI is down, fail without losing work.**
- **Retries:** each request is retried with backoff.
- **Model fallback:** a busy model is replaced by the default model, and this is logged.
- **Quota used up:** the build stops right away instead of retrying for minutes.
- **Web search is a bonus source:** if it fails, the build continues with the files and links.
- **Nothing is lost:** a failed build keeps every input, so one click rebuilds it.

**8. Published site = a snapshot.**
Publishing copies the content into `published_content`. The owner can keep editing and regenerating without changing the live page until they publish again.

**9. Gemini, using only free-tier features.**
It's free, it can read PDFs and audio natively, it returns JSON, and its Google Search grounding gives us "search the web" without a separate search API key. Model choices are limited to ones that work on a free key.

**10. Laravel API + React single-page app, all in Docker.**
`docker compose up` starts MySQL, the API and the queue worker. On a fresh install the tables come from `database/schema.sql`, which is one readable file for the whole data model. The frontend runs with `npm run dev`.

**11. Security basics.**
- **Accounts:** passwords are bcrypt-hashed, sign-up and login have a Cloudflare Turnstile human check, and AI endpoints have rate limits.
- **Safe link reading:** fetching only reaches public addresses, redirects included, so a link can't make the server read its own internal network.
- **Safe content:** website content is forced into a fixed shape before it is saved or shown.

## What I cut

- **Scanned PDFs (images with no text layer):** they're skipped with a warning instead of being read with OCR.
- **Official social media APIs:** Instagram and Facebook mostly block scraping, and their APIs need app review. A blocked link is logged with a "paste the details in a file" hint.
- **Several design templates:** there is one responsive design. Time went into correctness instead.
- **Password reset and email verification:** the "Forgot password?" link is a placeholder.
- **Custom domains and hosting:** sites are published at `/s/{slug}` in this app, or can be downloaded as a ZIP.
- **Full test coverage:** unit tests cover the plain-code safeguards (honesty check, output shape, injection detection). The AI-driven build pipeline was tested by hand.

## What's next

1. **Read scanned PDFs and photos** with Gemini's vision input, so a picture of a menu becomes facts too.
2. **Tests for the build pipeline** with a fake Gemini client, covering conflicts, same-name businesses, AI-down and injection cases from start to finish.
3. **Look up businesses with the Google Places API,** to tell same-name businesses apart by place id instead of AI search results.
4. **More templates and theme colours,** picked automatically by business category.
5. **Password reset, email verification, and a per-user daily build limit** to protect the free AI quota.
6. **Production deployment:** HTTPS, real Turnstile keys, a managed MySQL database, a queue supervisor, and Laravel migrations in place of the SQL upgrade files.
