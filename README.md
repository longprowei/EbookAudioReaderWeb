# Ink & Echo · Ebook Audio Reader

A personal React + TypeScript reader with a small ASP.NET Core API. Open the app in a modern mobile or desktop browser, import a TXT from your device, tap a paragraph, then choose **Listen from here**. The library, reading position, listening position and completed audio live in IndexedDB for this browser and origin. Three short original sample texts are included.

For the scope of v1, the reasons behind its design and the checks still pending, see [Project decisions and boundaries](DECISIONS.md).

## Run locally

Open the **EbookAudioReaderWeb** folder in VS Code, then choose **Terminal → New Terminal**. On this Mac the workspace terminal puts the project-local Node and .NET installations in `.runtime/` first on `PATH`. It starts interactive zsh without the login step that puts the older system tools first. Existing terminals keep their original environment.

From the project root, verify the tools:

```sh
node --version       # v24.22.3
npm --version        # 11.19.1 with the bundled Node distribution
dotnet --version     # 10.0.405 or a later 10.0.4xx patch
```

For an ordinary Mac terminal, run `export PATH="$PWD/.runtime/node/bin:$PWD/.runtime/dotnet:$PATH"` from the project root in each new shell. For a fresh clone, install the Node version in `.nvmrc` (with nvm, run `nvm install && nvm use`) and the SDK specified in `global.json`. The runtime binaries are excluded from Git. The frontend dependency versions are recorded in `web/package-lock.json`.

**Frontend.** In the first terminal:

```sh
cd web
npm ci        # first setup or after the lockfile changes
npm run dev
```

Open **http://127.0.0.1:5173** to import and read books. Vite forwards API calls to port 5074.

**API.** In a second new terminal, from the project root:

```sh
ASPNETCORE_ENVIRONMENT=Development dotnet run --project api --no-launch-profile --urls http://127.0.0.1:5074
```

For live narration, run `python3 scripts/set-owner.py` once from the project root and configure Google Cloud as described below.

The script prompts privately and writes the single owner's password to .NET User Secrets outside this repository. User Secrets uses a local file. Protect access to your OS account. In **Voice studio**, sign in, choose Mandarin or English, and tap **Preview voice**. Automatic language selection follows the book.

## Google Cloud setup and cost

1. Choose a Google Cloud project, enable billing, and install the Google Cloud CLI. Consumer Google subscriptions do not establish Cloud API billing. [Pricing](https://cloud.google.com/text-to-speech/pricing)
2. Authenticate locally with Application Default Credentials (ADC). Run the following with your project ID. If quota-project setup is refused, your account needs the Service Usage Consumer permission on that project. [Authentication](https://docs.cloud.google.com/text-to-speech/docs/authentication)

   ```sh
   gcloud services enable texttospeech.googleapis.com --project PROJECT_ID
   gcloud auth application-default login
   gcloud auth application-default set-quota-project PROJECT_ID
   ```

3. The API uses Google's .NET auth library, a cloud-platform OAuth bearer token and the ADC quota project to call synchronous synthesis. A server setting, `Google__QuotaProject`, can override the quota project. Keep Google credentials server-side. [Synthesis API](https://docs.cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize)

Google's catalog and terms checked December 12, 2026:

| Setting | Default |
| --- | --- |
| Mandarin | `cmn-CN-Wavenet-A` |
| US English | `en-US-Wavenet-F` |
| Audio | MP3, speaking rate 1.0 |
| Google limit | 5,000 input bytes per synchronous request. The general default is 1,000 requests/minute/project. |
| WaveNet list price | First 4 million characters per month free, then US$4 per million. Confirm the current SKU and your billing account before extended use. |

Google prices synthesis by characters, including spaces and punctuation. The request limit is measured in UTF-8 bytes. A new preview is a synthesis request. Completed cached previews and passages replay locally. [Voice catalog](https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types) · [Quotas](https://docs.cloud.google.com/text-to-speech/quotas) · [Pricing table](https://cloud.google.com/text-to-speech/pricing)

## How the milestone works

- **Import.** `web/src/lib/books.ts` decodes TXT files in the browser. It checks byte-order marks, tries strict UTF-8, then scores GB18030, Big5 and UTF-16 LE fallbacks. `bookText.ts` detects chapter headings. When legacy encodings are ambiguous, choose the encoding in the import dialog. Each chapter supplies paragraphs to the reader, so a future EPUB importer can use the same reader model.
- **Reading.** `Reader.tsx` saves a viewport paragraph independently of the listening chapter, paragraph, passage and elapsed seconds. Reading ahead leaves the player in place. **Show passage** returns to the playing page.
- **Playback.** `passages.ts` yields up to 240 Unicode characters at a time, preferring punctuation boundaries. `player.ts` looks up the passage, Google provider, exact voice and settings in IndexedDB. A miss sends only the current text and voice. When audio ends, the iterator advances. Switching passages aborts the request, invalidates previous callbacks and releases the old audio URL. If the browser blocks automatic playback, tap **Resume** once the audio is ready.
- **Offline.** The production build caches the app shell after the first successful visit. Imported books and completed audio then work offline, including after reopening. The Vite development server needs connectivity to reload. Clearing site data or browser storage eviction removes local copies. Keep the original TXT in Files.
- **Privacy and spending.** `api/Program.cs` requires a signed, HttpOnly owner cookie for every synthesis. A custom header and same-origin requests protect state-changing endpoints. Login allows 8 attempts/minute. Narration allows 20 requests/minute and 1,200 UTF-8 bytes/request. `UsageBudget.cs` atomically reserves a default 20,000 characters per UTC day before the provider call. Failed or cancelled calls retain their reservation because Google might already have received them. The ledger stores only counts. The API does not log book text or provider errors.

## Packaged app and iPhone setup

Build from the project root. Publishing puts the complete frontend and API in one directory.

```sh
(cd web && npm run build)
dotnet publish api -c Release -o .runtime/publish
```

For a private LAN test, use a certificate trusted by your iPhone that covers the Mac's LAN address. For example, with `mkcert` installed on your Mac, replace `192.168.1.20` with the Mac's actual Wi-Fi IP.

```sh
mkdir -p .runtime/tls
mkcert -install
mkcert -key-file .runtime/tls/reader-key.pem -cert-file .runtime/tls/reader.pem 192.168.1.20
export Kestrel__Certificates__Default__Path="$PWD/.runtime/tls/reader.pem"
export Kestrel__Certificates__Default__KeyPath="$PWD/.runtime/tls/reader-key.pem"
(cd .runtime/publish && ASPNETCORE_ENVIRONMENT=Development dotnet Reader.Api.dll --urls https://0.0.0.0:5075)
```

Transfer only the public `rootCA.pem` from `mkcert -CAROOT` to your phone. Install the profile and enable full trust under **Settings → General → About → Certificate Trust Settings**. Keep the CA private key on the Mac. On the same Wi-Fi, open **https://192.168.1.20:5075** in your preferred browser, such as Chrome. Use the same browser and origin to return to the same local library.

For public deployment, run a **single** API instance with HTTPS reaching Kestrel. Production rejects plaintext API requests. Inject `Reader__OwnerPassword` from the deployment secret store, attach a Google workload service account for ADC, and mount a durable directory for `Reader__UsageDirectory`. Set `Reader__DailyCharacters` for your budget. Preserve ASP.NET Data Protection keys across restarts if you want existing sessions to survive. Keep request-body capture disabled at the proxy and telemetry layers. Multiple replicas require a shared transactional budget and rate limiter.

## Verification

```sh
cd web
npm test
npm run build
npm run test:e2e
```

The browser suite uses installed Chrome, a loopback ASP.NET fixture, a short MP3 tone and a counted fake narrator. It needs the .NET 10 SDK on PATH. To run against Playwright WebKit, run `npx playwright install webkit` followed by `READER_BROWSER=webkit npm run test:e2e`. The fixture is a separate executable and cannot be selected by the production API.

### Real iPhone checklist

- [ ] Import a Chinese novel from Files. Check its beginning, traditional or simplified characters, headings, indentation and final chapter. Repeat with English.
- [ ] Sign in and preview both languages. Confirm audible cloud narration. Tap paragraph two, choose **Listen from here**, and check that paragraph three follows.
- [ ] Pause mid-passage, read into another chapter, reload, and confirm the reading page and listening timestamp restore separately.
- [ ] Jump twice while audio is loading. Confirm only the last selection speaks. Stop during playback and again during loading.
- [ ] Replay a completed passage with the same settings in airplane mode. Reopen the packaged app offline. An uncached passage should explain that it needs connectivity.
- [ ] On a real iPhone, lock the screen **before the current passage ends**. Listen across the boundary into a second, initially uncached passage. Repeat with cached passages. Record the browser name and version, iOS version, both results and what resumes on unlock. Background listening remains unverified until this passes.

EPUB import and Home Screen installation are follow-up milestones.
