# Deezer player examples

Four browser demos use the Deezer JavaScript SDK. Start with **Basic Custom Player** to see how a catalog request works. Open **Deezer Light** to explore a music library.

| Example | What to try | Where to set the public app ID |
| --- | --- | --- |
| [Basic Custom Player](basic-custom-player/index.html) | Request an album cover or search the catalog. | Replace `YOUR_APP_ID` in the page. |
| [Deezer Light](deezer-light/index.html) | Browse playlists, albums, artists and favorites after sign-in. | Set `APP_ID` in [controllers.js](deezer-light/controllers.js). |
| [Basic player](player_basic.html) | Try the album, radio and volume controls. Watch the playback events. | Change `appId` in the page. |
| [Invisible player](player_invisible.html) | Control playback with the page buttons and seek bar. | Change `appId` in the page. |

## Run a demo

The examples use static HTML, CSS and JavaScript. They need no package installation. The root has no index page.

For a **layout preview**, run this command from the repository root with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [Basic Custom Player](http://127.0.0.1:8000/basic-custom-player/) or [Deezer Light](http://127.0.0.1:8000/deezer-light/).
The pages request the SDK from Deezer. A local HTTP preview only checks that the files load.

For **live playback and sign-in**, use an HTTPS site that matches your Deezer app registration.

1. Set your own public app ID in the selected demo. Keep application secrets out of the browser.
2. Serve the repository with its directory structure intact.
3. Check that the selected page can load its adjacent `channel.html` file.
4. Open the example on the registered site. SDK availability and account access can limit playback.

## Check the catalog request

In Basic Custom Player, select **Get album cover**. A successful response displays the preview image.
Select **Search** to inspect the results in the browser console.
[tools.js](basic-custom-player/lib/tools.js) contains both requests.

**Favorite album** changes the signed-in user's library. Skip it for a read-only check.
In Deezer Light, search on a phone or desktop. Each result group loads independently.
If a request fails or takes over ten seconds, use the retry button for that group.
Select a track. Tab to **Seek**. Use the arrow keys to move 5% or press Home or End.
The slider reports elapsed time and total duration.

## Check all four demos before release

[The check](tests/check-release.cjs) runs the pages in headless Chromium with a mock SDK.
All page requests stay local. The check verifies the app IDs and adjacent channel files.
It also tests mobile playback controls, keyboard seeking, delayed callbacks, retries and deferred artwork.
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
