# Deezer player examples

[Listening Room](index.html) plays three original loops with Web Audio. Choose a loop and press **Play**.
Your browser generates the audio locally. The home page makes no requests to external services.
Turn on reduced motion to keep the record label still.
If audio does not respond within ten seconds, check the browser’s sound permissions and try **Play** again.

Four linked demos use the Deezer JavaScript SDK. Open **Basic Custom Player** to try catalog requests.
Open **Deezer Light** to explore a music library.

| Example | What to try | Where to set the public app ID |
| --- | --- | --- |
| [Basic Custom Player](basic-custom-player/index.html) | Request an album cover or search the catalog. | Replace `YOUR_APP_ID` in the page. |
| [Deezer Light](deezer-light/index.html) | Browse playlists, albums, artists and favorites after sign-in. | Set `APP_ID` in [controllers.js](deezer-light/controllers.js). |
| [Basic player](player_basic.html) | Try the album, radio and volume controls. Watch the playback events. | Change `data-app-id` in the page. |
| [Invisible player](player_invisible.html) | Control playback with the page buttons and seek bar. | Change `data-app-id` in the page. |

## Run a demo

The examples use static HTML, CSS and JavaScript. They need no package installation. Open the root page to test playback without a Deezer account.

For a **layout preview**, run this command from the repository root with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [Listening Room](http://127.0.0.1:8000/), [Basic Custom Player](http://127.0.0.1:8000/basic-custom-player/) or [Deezer Light](http://127.0.0.1:8000/deezer-light/).
Only the four SDK demos load code from Deezer. A local preview cannot verify account access.

For **live playback and sign-in**, use an HTTPS site that matches your Deezer app registration.

1. Set your own public app ID in the selected demo. Keep application secrets out of the browser.
2. Serve the repository with its directory structure intact.
3. Check that the selected page can load its adjacent `channel.html` file.
4. Open the example on the registered site. SDK availability and account access can limit playback.

## Check the catalog request

In Basic Custom Player, select **Get album cover**. A successful response displays the preview image.
Enter an artist or track. Select **Search** and choose a result to play it.
[tools.js](basic-custom-player/lib/tools.js) contains both requests.

**Review featured album** shows the title and artist. **Save album** changes the signed-in user's library.
Use **Cancel** for a read-only check. If a save times out, check your library before you retry.
In Deezer Light, search on a phone or desktop. Each result group loads independently.
If a request fails or takes over ten seconds, use the retry button for that group.
Select a track. Tab to **Seek**. Use the arrow keys to move 5% or press Home or End.
The slider reports elapsed time and total duration.

## Explain the design

**Deezer Light finds tracks and albums, but the artist request fails. Which controls still work?
Why handle errors separately for each group?**

<details>
<summary>Check your reasoning</summary>

Track buttons and album links remain available. In [showSearch](deezer-light/controllers.js), each group
runs its own `load()` function. Each needs a status message and a retry action.
A single error handler that clears the entire view would discard two useful results.

Run the [sample check](tests/check-release.cjs) below. For the search `song`, expect the track
**Song** and album **Moon** before the retry. **Retry artists** should add **Ace** to the artist results.

</details>

## Check all four demos before release

[The check](tests/check-release.cjs) runs the pages in headless Chromium with a mock SDK.
All page requests stay local. The check verifies the app IDs and adjacent channel files.
It tests local audio generation, mobile controls, keyboard seeking, delayed callbacks, retries, blocked SDK requests and deferred artwork.
Use Node.js 22 or later. Install test dependencies outside the published directory.

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" playwright@1.66.1 axe-core@4.14.1
"$deps/node_modules/.bin/playwright" install chromium
NODE_PATH="$deps/node_modules" node tests/check-release.cjs --sample
```

For release, configure all four public IDs. Replace the URL below with the registered HTTPS site URL.
Keep the trailing slash. Run these checks on the files to publish. Gitleaks must be on your path.

```sh
NODE_PATH="$deps/node_modules" node tests/check-release.cjs https://player.example.com/
gitleaks dir --redact=100 --no-banner .
```

Release mode rejects the bundled sample IDs. Check the real site URL and app IDs against your
Deezer registration separately. The mock cannot verify registration, account access or live playback.

## Credits

The [Deezer JavaScript SDK](https://developers.deezer.com/sdk/javascript) powers the examples.
Deezer Light began as a hackathon project inspired by [Bluroon](https://goo.gl/PVfSQB).
Its source files credit Vladimir Kosmala at Deezer and include an Apache license notice.

## Check first playback

Install Chromium and WebKit in the same Playwright environment as the release check.
Save a trusted reference version outside the site. Run on an idle machine.

    git show d2999136:loops.js > "$deps/reference.js"
    NODE_PATH="$deps/node_modules" node tests/check-playback.cjs "$deps/reference.js"

The test alternates 15 fresh pages per version in each engine. It measures the first click through
audio scheduling. It mutes playback in the page and compares all three mono buffers within that engine.
It fails on a sample change or a median slowdown over 20 percent.
