// Exercise the actual browser bundles with intercepted HTTPS requests only.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const axe = require('axe-core');

const sample = process.argv[2] === '--sample';
const root = new URL(sample ? 'https://player.example.test/examples/' : process.argv[2]);
assert(
  root.protocol === 'https:' &&
    !root.username &&
    !root.password &&
    !root.search &&
    !root.hash &&
    root.pathname.endsWith('/'),
  'Supply the registered HTTPS site URL with a trailing slash.',
);
const sdk = 'https://cdns-files.deezer.com/js/min/dz.js';

function fakeSdk() {
  const events = {};
  const album = { id: 5, title: 'Moon', cover: 'https://covers.test/album' };
  const artist = { id: 3, name: 'Ace' };
  const track = { id: 42, title: 'Song', artist, album, duration: 120 };
  window.saves = [];
  let failArtist = true;
  let stallFavorites = true;
  window.DZ = {
    init({ appId, channelUrl, player }) {
      window.config = { appId, channelUrl };
      player?.onload?.();
    },
    Event: {
      subscribe(event, fn) {
        events[event] = fn;
        if (event === 'player_loaded') setTimeout(fn, 0);
      },
    },
    login(fn) {
      window.lateLogin = () => fn({ authResponse: true });
    },
    getLoginStatus(fn) {
      if (window.stallAccess) {
        window.lateAccess = () => fn({ authResponse: { accessToken: 'fixture' } });
        return;
      }
      fn({ authResponse: window.signedIn ? { accessToken: 'fixture' } : true });
    },
    player: {
      playAlbum(albumId, play = true) {
        window.loaded = [albumId, play];
        if (play) events.player_position([30, 120]);
      },
      setVolume(volume) {
        window.volume = volume;
      },
      playTracks(ids) {
        if (ids[0] !== track.id) throw Error('Wrong track');
        events.current_track({ track });
        events.player_position([30, 120]);
        events.player_play?.();
      },
      seek(percent) {
        window.percent = percent;
      },
    },
    api(request, done, data, complete) {
      const [route, query] = request.split('?');
      if (route === '/album/2962681') {
        return done({ ...album, id: window.mismatch ? 5 : 2962681, title: 'Featured', artist });
      }
      if (route === '/user/me/albums' && done === 'POST') {
        window.saves.push(data.album_id);
        if (window.stallSave) window.lateSave = () => complete({ error: true });
        else complete(true);
        return;
      }
      if (route === '/user/me/albums') {
        return done({
          data: Array.from({ length: 80 }, (_, id) => ({
            id: id + 1,
            title: 'Album ' + id,
            cover: 'https://covers.test/grid/' + id,
          })),
        });
      }
      if (route === '/user/me/tracks' && stallFavorites) {
        stallFavorites = false;
        window.expired = () => done({ data: [] });
        return;
      }
      if (route === '/search/artist' && failArtist) {
        failArtist = false;
        return done({ error: true });
      }
      if (route === '/search' && query === 'q=old') {
        window.delayed = () => done({ data: [{ ...track, title: 'Obsolete' }] });
        return;
      }
      if (route === '/artist/3') {
        window.sendArtist = () => done(artist);
        return;
      }
      if (route === '/artist/3/albums') {
        window.sendAlbums = () => done({ data: [album] });
        return;
      }
      if (route === '/search/artist') return done({ data: [artist] });
      if (route === '/search/album') return done({ data: [album] });
      if (route === '/user/me/playlists') return done({ data: [] });
      done({ data: [track] });
    },
  };
}

async function checkPlayer(page, covers) {
  const search = page.getByRole('searchbox');
  const seek = page.getByRole('slider');
  const track = page.getByRole('button', { name: 'Song' });
  const query = async (term) => {
    await search.fill(term);
    await search.press('Enter');
    await page.getByRole('heading', { name: 'Search — ' + term }).waitFor();
  };
  await query('song');
  await track.waitFor();
  await page.locator('.grid_list_small').getByRole('link', { name: 'Moon' }).waitFor();
  await page.getByRole('button', { name: 'Retry artists' }).click();
  await page.locator('.grid_list_small').getByRole('link', { name: 'Ace' }).waitFor();
  await track.click();
  assert.equal(await seek.getAttribute('aria-valuetext'), '0:30 of 2:00');
  const session = await page.context().newCDPSession(page);
  for (const [key, percent, elapsed] of [
    ['ArrowUp', 30, '0:36'],
    ['ArrowDown', 25, '0:30'],
    ['Home', 0, '0:00'],
    ['End', 100, '2:00'],
  ]) {
    await seek.press(key);
    assert.equal(await page.evaluate(() => window.percent), percent);
    const { nodes } = await session.send('Accessibility.getFullAXTree');
    const slider = nodes.find((node) => node.role.value === 'slider' && node.name.value === 'Seek');
    assert.equal(slider.value.value, percent);
    assert.equal(slider.description.value, elapsed + ' of 2:00');
    assert.equal(await seek.getAttribute('aria-valuetext'), elapsed + ' of 2:00');
  }
  await session.detach();
  await seek.click();
  assert(Math.abs((await page.evaluate(() => window.percent)) - 50) < 1);
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert((await seek.isVisible()) && (await search.isVisible()));
    await page.evaluate(axe.source);
    assert.deepEqual(
      await page.evaluate(async () => (await axe.run()).violations.map((v) => [v.id, v.nodes[0].target])),
      [],
    );
  }
  await query('old');
  await query('new');
  await page.evaluate(() => window.delayed());
  assert.equal(await page.locator('.link_track').textContent(), 'Song');

  await page.clock.install();
  const ime = await page.context().newCDPSession(page);
  await search.selectText();
  await ime.send('Input.imeSetComposition', { text: '音', selectionStart: 1, selectionEnd: 1 });
  await page.clock.fastForward(500);
  assert.equal(await page.textContent('h1'), 'Search — new');
  await ime.send('Input.insertText', { text: '音楽' });
  await ime.detach();
  await page.clock.fastForward(500);
  await page.getByRole('heading', { name: 'Search — 音楽' }).waitFor();

  await page.locator('.grid_list_small').getByRole('link', { name: 'Ace' }).click();
  await page.waitForFunction(() => window.sendArtist && window.sendAlbums);
  await page.evaluate(() => { window.sendAlbums(); window.sendArtist(); });
  await page.getByRole('heading', { name: 'Ace' }).waitFor();
  await page.locator('.grid_list').getByRole('link', { name: 'Moon' }).waitFor();
  await page.locator('a[href="#/favorites"]').click();
  await page.waitForFunction(() => !!window.expired);
  await page.clock.fastForward(11000);
  await page.getByRole('button', { name: 'Retry' }).click();
  await track.waitFor();
  await page.evaluate(() => window.expired());
  assert(await track.isVisible());

  await page.setViewportSize({ width: 375, height: 700 });
  await page.locator('a[href="#/albums"]').click();
  const images = page.locator('.grid_list img');
  await images.first().waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.grid_list img')[1]?.naturalWidth);
  const initial = covers.size;
  assert(initial >= 2 && initial < 80);
  for (let index = 0; index < 80; index += 8) {
    await images.nth(index).scrollIntoViewIfNeeded();
    await images.nth(index).evaluate((img) => img.decode());
  }
  await images.last().scrollIntoViewIfNeeded();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.grid_list img')].every((img) => img.naturalWidth),
  );
  assert.equal(covers.size, 80);
  console.log('Search, partial failure, retries, stale callbacks, seek, reflow and axe passed.');
  console.log('Grid covers fetched before scrolling:', initial, 'after:', covers.size);
}

async function audit(page) {
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
    await page.evaluate(axe.source);
    assert.deepEqual(
      await page.evaluate(async () => (await axe.run()).violations.map(v => [v.id, v.nodes[0].target])),
      [],
      'Accessibility check at ' + width + ' on ' + page.url(),
    );
  }
}

async function checkSynth(page) {
  await page.goto(new URL('index.html', root).href);
  assert.equal(await page.locator('.demos a').count(), 4);
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').every(
    file => new URL(file.name).origin === location.origin,
  )), true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#level').press('Home');
  assert.equal(await page.locator('#percent').textContent(), '0%');
  await page.locator('#toggle').press('Enter');
  await page.getByRole('button', { name: 'Pause' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'toggle');
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Play' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'toggle');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Pause' }).waitFor();
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  const firstLoop = await page.evaluateHandle(() => source.buffer);
  for (const value of ['1', '2', '0']) {
    await page.selectOption('#loop', value);
    assert.equal(await page.evaluate(() => source.buffer.getChannelData(0).some(sample => sample !== 0)), true);
  }
  assert(await page.evaluate(first => source.buffer === first, firstLoop));
  await firstLoop.dispose();
  await page.locator('#toggle').press('Space');
  await page.getByRole('button', { name: 'Play' }).waitFor();
  await audit(page);

  // Simulate a resume request that outlives the player's deadline.
  await page.clock.install();
  await page.evaluate(() => {
    window.stalled = context;
    window.attempts = 0;
    context.resume = () => new Promise(resolve => {
      window.attempts++;
      window.finishResume = resolve;
    });
  });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => window.attempts), 1);
  await page.clock.fastForward(11000);
  assert.match(await page.textContent('#feedback'), /try again/i);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'toggle');
  assert(await page.locator('#toggle').isEnabled());
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Pause' }).waitFor();
  await page.evaluate(() => window.finishResume());
  assert.equal(await page.evaluate(() => window.stalled.state), 'closed');
  assert.equal(await page.textContent('#feedback'), '');
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Play' }).waitFor();
  console.log('Audio timeout, keyboard retry and late completion passed.');
}

async function checkControls(page, custom) {
  await audit(page);
  if (custom) {
    assert.deepEqual(await page.evaluate(() => window.loaded), [2962681, false]);
    await page.fill('#query', 'old');
    await page.locator('#query').press('Enter');
    await page.fill('#query', '  ');
    await page.locator('#query').press('Enter');
    await page.evaluate(() => window.delayed());
    assert.match(await page.textContent('#catalog'), /Enter an artist/);
    assert.equal(await page.locator('#results button').count(), 0);
    await page.fill('#query', 'song & artist');
    await page.locator('#query').press('Enter');
    await page.locator('#results button').click();
    assert.match(await page.locator('#status').textContent(), /Song/);
    await page.locator('#cover').click();
    await page.locator('#preview').waitFor();
    await page.clock.install();
    const press = id => page.locator('#' + id).press('Enter');
    const status = () => page.textContent('#library');
    const focus = () => page.evaluate(() => document.activeElement.id);
    await press('favorite');
    assert.equal(await focus(), 'cancel');
    assert.equal(await page.textContent('#album'), 'Featured by Ace');
    await audit(page);
    await page.keyboard.press('Escape');
    assert.equal(await focus(), 'favorite');
    await press('favorite');
    await press('cancel');
    assert.equal(await focus(), 'favorite');
    assert.deepEqual(await page.evaluate(() => window.saves), []);
    await page.evaluate(() => { window.mismatch = true; });
    await press('favorite');
    assert.match(await status(), /Could not verify/);
    await page.evaluate(() => { window.mismatch = false; });
    await press('favorite');
    await press('confirm');
    assert.match(await status(), /Sign in/);
    await press('login');
    await page.clock.fastForward(10000);
    assert.equal(await focus(), 'login');
    assert.match(await status(), /timed out/);
    await page.evaluate(() => { window.stallAccess = true; });
    await press('favorite');
    await press('confirm');
    await page.clock.fastForward(10000);
    assert.match(await status(), /timed out/);
    assert.equal(await focus(), 'favorite');
    await page.evaluate(() => {
      window.stallAccess = false;
      window.signedIn = window.stallSave = true;
    });
    await press('favorite');
    await press('confirm');
    await page.keyboard.press('Enter');
    assert.equal(await status(), 'Saving…');
    await page.clock.fastForward(10000);
    assert.match(await status(), /Check your library/);
    assert.equal(await focus(), 'favorite');
    assert.deepEqual(await page.evaluate(() => window.saves), [2962681]);
    await page.evaluate(() => { window.stallSave = false; });
    await press('favorite');
    await press('confirm');
    await page.evaluate(() => { window.lateLogin(); window.lateAccess(); window.lateSave(); });
    assert.equal(await status(), 'Album saved.');
    assert.deepEqual(await page.evaluate(() => window.saves), [2962681, 2962681]);
    console.log('Album review, keyboard cancel, sign-in, access and save timeouts passed.');
  } else {
    await page.getByRole('button', { name: 'Play Discovery' }).click();
    assert.deepEqual(await page.evaluate(() => window.loaded), [302127, true]);
    await page.locator('#clear').click();
    assert.equal(await page.locator('#events').textContent(), '');
  }
  const seek = page.locator('#seek');
  assert.equal(await seek.getAttribute('aria-valuetext'), '0:30 of 2:00');
  await seek.press('End');
  assert.equal(await page.evaluate(() => window.percent), 100);
  await page.getByRole('button', { name: 'Volume 20%' }).click();
  assert.equal(await page.evaluate(() => window.volume), 20);
}

async function check() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 700 }, serviceWorkers: 'block' });
    const covers = new Set();
    const errors = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', (error) => errors.push(error.name));
    let blockSdk = false;
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.href === sdk && blockSdk) return route.abort();
      if (url.href === sdk)
        return route.fulfill({ contentType: 'text/javascript', body: '(' + fakeSdk + ')()' });
      if (url.origin === 'https://covers.test') {
        if (url.pathname.startsWith('/grid/')) covers.add(url.pathname);
        return route.fulfill({ path: path.join(__dirname, '../deezer-light/img/sprite.png') });
      }
      if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return route.abort();
      const file = path.join(__dirname, '..', url.pathname.slice(root.pathname.length));
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
      if (sample && file.endsWith('basic-custom-player/index.html')) {
        return route.fulfill({
          contentType: 'text/html',
          body: fs.readFileSync(file, 'utf8').replace('YOUR_APP_ID', '123456'),
        });
      }
      return route.fulfill({ path: file });
    });
    await checkSynth(page);
    for (const file of [
      'player_basic.html',
      'player_invisible.html',
      'basic-custom-player/index.html',
      'deezer-light/index.html',
    ]) {
      const url = new URL(file, root);
      await page.goto(url.href);
      const { appId, channelUrl } = await page.evaluate(() => window.config);
      assert(
        /^[1-9]\d*$/.test(appId) && (sample || !['8', '118825'].includes(String(appId))),
        file + ': configure your public app ID',
      );
      assert.equal(channelUrl, new URL('channel.html', url).href);
      assert(
        await page.evaluate(async (sdk) => {
          const response = await fetch(window.config.channelUrl);
          const html = new DOMParser().parseFromString(await response.text(), 'text/html');
          return response.ok && html.querySelector('script')?.src === sdk;
        }, sdk),
        file + ': check channel.html',
      );
      if (!file.includes('deezer-light')) await checkControls(page, file.includes('custom'));
      console.log(file, 'public ID and channel path OK');
    }
    await checkPlayer(page, covers);
    blockSdk = true;
    for (const file of ['player_basic.html', 'player_invisible.html', 'basic-custom-player/index.html', 'deezer-light/index.html']) {
      await page.goto(new URL(file, root).href);
      await page.getByRole('button', { name: /Retry|Reload/ }).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log('Offline synth, accessible demos and blocked SDK checks passed.');
  } finally {
    await browser.close();
  }
}
check().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
