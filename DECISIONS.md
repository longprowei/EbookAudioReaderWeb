# Ink & Echo — decisions and boundaries

## Reading workflow

One person opens a Chinese or English TXT or DRM-free EPUB from their device, reads silently in the browser, taps a paragraph and chooses **Listen from here**. Audio starts with that paragraph and advances in order. The reader can pause, read ahead, and restart elsewhere. Replaying a completed passage with the same voice and settings should cost nothing.

Stage 1 introduced TXT reading and narration. Stage 2 adds text-based EPUB 2 and 3 books to the same reader. Home Screen installation is a later milestone. Cloud library sync, shared accounts and whole-book audio generation are outside the current scope.

## Decisions to preserve

| Area | Decision and reason |
| --- | --- |
| Platform | Ink & Echo is a standalone, mobile-first web app for modern browsers. Chrome on iPhone is the primary use case. The client uses React, TypeScript and Vite. The server uses ASP.NET Core. |
| TXT import | Import is entirely local, from file selection through decoding, parsing and saving. Preserve chapter boundaries, indentation and opening pages when importing books. After BOM handling and strict UTF-8, score GB18030 (including GBK), Big5 and UTF-16 LE. Keep the manual encoding choice for ambiguous files. Regression fixtures live in [the web tests](web/tests/). |
| EPUB import | Use an isolated browser worker to read the archive in spine order. Resolve EPUB 3 navigation and EPUB 2 NCX targets, then extract plain paragraphs. A shared chapter model keeps reading, narration and caching consistent across formats. Store local raster covers and metadata. Ignore scripts, remote resources, publisher styling and inline media. Bound archive expansion for mobile memory. [Import limits](README.md#how-the-milestone-works) |
| Library and positions | IndexedDB holds the books, settings, reading position, listening position and completed audio for this browser origin. Reading ahead must preserve the listening chapter, paragraph, passage and elapsed seconds. A change of host, scheme or port gives the browser a different library. |
| Narration | Use Google Cloud Text-to-Speech for Mandarin and English, with a short voice preview. Send only the current passage and voice on a cache miss. Surface offline, sign-in and provider failures explicitly. Browser and operating-system voices are outside the design. |
| Playback and cost | One audio element owns playback. A jump or stop aborts the pending request and invalidates its callbacks so late audio cannot take over. Look up audio by provider, voice, synthesis settings and exact passage text before requesting synthesis. Store MP3 bytes as an ArrayBuffer for WebKit compatibility. See [the player](web/src/lib/player.ts). |
| Credentials and spending | Use Application Default Credentials on the server. Provider secrets must stay out of frontend builds, browser storage and Git. Use local User Secrets for the owner password and a deployment secret store in production. Keep credentials and book text out of logs. Production synthesis requires HTTPS, owner authentication, request throttling, a per-passage limit and a daily character budget reserved before calling Google. The budget assumes one API instance with persistent storage. See [the API](api/Program.cs) and [the budget](api/UsageBudget.cs). |
| Name and compatibility | **Ink & Echo** is the public English name. “Ink” evokes Chinese brush calligraphy and “Echo” evokes narration. Some identifiers still contain `folio`, including the IndexedDB name, cookie, request header and User Secrets ID. Preserve those contracts or provide a migration so a branding change cannot strand books, sessions, cached clients or credentials. |
| Development | Keep runtime selection project-scoped so other projects on the Mac can use older tools. [.nvmrc](.nvmrc), [global.json](global.json) and [the npm lockfile](web/package-lock.json) record the versions. The macOS VS Code workspace puts the local tools first on PATH in new terminals. Runtime binaries live in the Git-ignored `.runtime/` directory. [Run locally](README.md#run-locally) |

Google voice IDs, prices and quotas can change. The [setup guide](README.md#google-cloud-setup-and-cost) records the checked defaults and official sources. Recheck those sources when changing providers, voices or cost assumptions.

## Verification record — December 18, 2026

- **EPUB import.** The generated fixtures cover EPUB 2 and 3 navigation, chapter anchors, reading order, metadata fallbacks and unsafe or unsupported input. A WebKit and Chrome test checks that a rejected import can be retried, existing TXT positions survive, and only the chosen narration passages reach the fake provider.
- **Complete books.** Chrome and Playwright WebKit opened the Project Gutenberg EPUBs of *Alice’s Adventures in Wonderland* and *老殘遊記*. The reader found all 12 English and 20 Chinese story chapters, plus front and back matter. The Chinese edition lists only its license in the navigation document, so the reader also recognizes chapter headings embedded in paragraphs. The English EPUB 2 edition imported offline. These checks used a fake narrator. Live Google narration and physical iPhone checks remain pending.
- **Scope.** The earlier *Alice* issue below concerns the TXT edition. EPUB uses the structure supplied in the archive. [Reader checklist](README.md#real-iphone-checklist)

## Verification record — December 13, 2026

| Status | Evidence or next check |
| --- | --- |
| Tested with a fake provider | Parser and decoding fixtures passed. Desktop Chrome and Playwright WebKit at phone dimensions exercised paragraph selection, advance, independent positions, cancellation, owner access, request limits and offline replay. The fixture plays an MP3 tone and counts calls so a cached replay can be checked without spending quota. [Browser tests](web/tests/browser/reader.spec.ts) |
| Tested with complete books | Both Project Gutenberg TXT files imported, reopened and replayed cached test audio. The reader detected all 20 numbered chapters of *老殘遊記*. [Test books](test-books/) |
| Known issue | In the downloaded *Alice’s Adventures in Wonderland*, the parser indexes contents entries and misses standalone headings such as `CHAPTER I.`. Hard-wrapped lines also appear as separate selectable paragraphs. Use this edition to reproduce the issue and check the existing parser tests when fixing it. |
| Tested after the rename | A previously opened tab still showed **Folio** after the server had the new build. The offline worker now refreshes the app shell. Verify a visible rename in an existing tab as well as a fresh browser session, and check offline reopening. [Offline worker](web/offline.ts) |
| Pending live Google test | Sign in, preview both voices, then hear a selected passage advance using real Google credentials. Record the date and result separately from the fake-provider tests. |
| Pending real iPhone test | In Chrome on a physical iPhone, lock the screen before a passage ends. Check the transition into an uncached passage and repeat with a cached passage. Record the browser and iOS versions, what was audible and what happened on unlock before claiming background playback works. [iPhone checklist](README.md#real-iphone-checklist) |
