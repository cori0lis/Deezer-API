/* Vladimir Kosmala @ Deezer, Licence Apache */

const APP_ID = '118825';
const CHANNEL_URL = new URL('channel.html', window.location.href).href;

(() => {
	'use strict';

	const byId = id => document.getElementById(id);
	const view = byId('view');
	const search = byId('search_input');
	const slider = byId('slider');
	let loggedIn = false;
	let lastPage = '#/playlists';
	let navigation = 0;
	let searchTimer;
	let currentTrack;
	let duration = 0;
	const requestTimeout = 10000;
	let connectionTimer;
	let connectionFailed = false;

	function element(tag, className = '', text = '') {
		const node = document.createElement(tag);
		node.className = className;
		node.textContent = text;
		return node;
	}

	function message(text) {
		const loader = element('div', 'loader');
		const content = element('div', 'loader_content', text);
		content.setAttribute('role', 'status');
		loader.append(content);
		view.replaceChildren(loader);
		return content;
	}

	function api(path) {
		return new Promise((resolve, reject) => {
			// A settled promise ignores any late SDK callback.
			const timer = setTimeout(() => reject(new Error('Request timed out')), requestTimeout);
			try {
				DZ.api(path, result => {
					clearTimeout(timer);
					if (!result || result.error) reject(new Error('Music unavailable'));
					else resolve(result);
				});
			} catch (error) {
				clearTimeout(timer);
				reject(error);
			}
		});
	}

	function retryButton(label, action) {
		const button = element('button', 'retry', label);
		button.addEventListener('click', action, {once: true});
		return button;
	}

	function imageUrl(item, large = false) {
		try {
			const url = new URL(item?.cover || item?.picture);
			if (url.protocol !== 'https:' || url.username || url.password) return '';
			if (large) url.searchParams.set('size', 'big');
			return url.href;
		} catch {
			return '';
		}
	}

	function artwork(item, small = false, lazy = false) {
		const img = element('img', 'cover');
		img.alt = '';
		img.width = img.height = small ? 120 : 160;
		img.loading = lazy ? 'lazy' : 'eager';
		img.decoding = 'async';
		const url = imageUrl(item, !small);
		if (url) {
			img.addEventListener('error', () => img.removeAttribute('src'), {once: true});
			img.src = url;
		}
		return img;
	}

	function link(kind, item) {
		const anchor = element('a', '', item?.name || item?.title);
		if (item?.id) anchor.href = '#/' + kind + '/' + encodeURIComponent(item.id);
		return anchor;
	}

	function grid(container, kind, items, small = false) {
		const firstRow = Math.max(2, Math.floor(view.clientWidth / (small ? 136 : 176)));
		for (const [index, item] of items.entries()) {
			const tile = element('div', small ? 'grid_list_small' : 'inline grid_list');
			const anchor = link(kind, item);
			const title = element('div', 'grid_title', anchor.textContent);
			anchor.replaceChildren(artwork(item, small, index >= firstRow), title);
			tile.append(anchor);
			container.append(tile);
		}
	}

	function trackList(tracks, showAlbums, singleTrack = false) {
		const table = element('table', 'table_tracks');
		const ids = tracks.map(track => track.id);
		tracks.forEach((track, index) => {
			const row = table.insertRow();
			const play = element('button', 'link_track', track.title);
			play.addEventListener('click', () => {
				if (singleTrack) DZ.player.playTracks([track.id], 0);
				else DZ.player.playTracks(ids, index);
			});
			row.insertCell().append(play);
			if (showAlbums) row.insertCell().append(link('album', track.album));
			const artist = row.insertCell();
			artist.append(link('artist', track.artist));
		});
		return table;
	}

	function showSearch(value, request) {
		view.replaceChildren();
		const groups = [
			['Tracks', '/search', 'track'],
			['Artists', '/search/artist', 'artist'],
			['Albums', '/search/album', 'album'],
		];
		for (const [label, path, kind] of groups) {
			const section = element('section');
			const heading = element('h2', '', label);
			heading.tabIndex = -1;
			const status = element('p');
			status.setAttribute('role', 'status');
			const results = element('div');
			section.append(heading, status, results);
			view.append(section);

			async function load() {
				status.textContent = 'Loading ' + label.toLowerCase() + '…';
				results.replaceChildren();
				try {
					const result = await api(path + '?q=' + encodeURIComponent(value));
					if (request !== navigation) return;
					const items = result.data.slice(0, 10);
					if (kind === 'track' && items.length) results.append(trackList(items, true, true));
					else grid(results, kind, items, true);
					const noun = items.length === 1 ? kind : label.toLowerCase();
					status.textContent = items.length ? items.length + ' ' + noun + ' shown' : 'No ' + noun + ' found';
				} catch {
					if (request !== navigation) return;
					status.textContent = 'Could not load ' + label.toLowerCase() + '.';
					results.append(retryButton('Retry ' + label.toLowerCase(), () => {
						heading.focus();
						load();
					}));
				}
			}
			load();
		}
	}

	async function render(page, value, content) {
		if (['playlists', 'albums', 'artists'].includes(page)) {
			const result = await api('/user/me/' + page);
			grid(content, page.slice(0, -1), result.data);
			return page[0].toUpperCase() + page.slice(1);
		}
		if (page === 'favorites') {
			const result = await api('/user/me/tracks');
			if (result.data.length) content.append(trackList(result.data, true));
			return 'Favorites';
		}
		const path = '/' + page + '/' + value;
		if (page === 'artist') {
			const [artist, albums] = await Promise.all([api(path), api(path + '/albums')]);
			grid(content, 'album', albums.data);
			return artist.name;
		}
		const item = await api(path);
		const cover = element('div', 'album_cover_view');
		const image = artwork(item);
		cover.append(image);
		if (item.artist) cover.append(element('p', '', item.artist.name));
		const list = element('div', 'album_track_list');
		list.append(trackList(item.tracks.data, false));
		content.append(cover, list);
		return item.title;
	}

	function setTitle(title) {
		document.title = title + ' · Deezer Light';
		byId('page-title').textContent = title;
	}

	async function navigate() {
		if (!loggedIn) return;
		clearTimeout(searchTimer);
		const request = ++navigation;
		const hash = window.location.hash;
		const route = /^#\/(?:(playlists|albums|artists|favorites)|(playlist|album|artist)\/(\d+)|(search)\/(.+))$/.exec(hash);
		const page = route?.[1] || route?.[2] || route?.[4] || 'playlists';
		if (page !== 'search') lastPage = route ? hash : '#/playlists';
		for (const tab of document.querySelectorAll('#menu a')) {
			const active = tab.hash === '#/' + page || tab.hash === '#/' + page + 's';
			tab.classList.toggle('active', active);
			if (active) tab.setAttribute('aria-current', 'page');
			else tab.removeAttribute('aria-current');
		}
		message('Loading…');
		try {
			const value = page === 'search' ? decodeURIComponent(route[5]) : route?.[3];
			search.value = page === 'search' ? value : '';
			if (page === 'search') {
				setTitle('Search — ' + value);
				showSearch(value, request);
				return;
			}
			const content = document.createDocumentFragment();
			const title = await render(page, value, content);
			// A slower request from a previous page must never replace new results.
			if (request !== navigation) return;
			setTitle(title);
			if (content.childElementCount) view.replaceChildren(content);
			else message('No saved music here yet. Search for an artist, album or track.');
		} catch {
			if (request !== navigation) return;
			setTitle('Music unavailable');
			message('Could not load music. ').append(retryButton('Retry', () => {
				byId('page-title').focus();
				navigate();
			}));
		}
	}

	function updateSearch() {
		const query = search.value.trim();
		window.location.hash = query ? '#/search/' + encodeURIComponent(query) : lastPage;
	}
	function scheduleSearch(event) {
		clearTimeout(searchTimer);
		if (!event.isComposing) searchTimer = setTimeout(updateSearch, 250);
	}
	search.addEventListener('input', scheduleSearch);
	search.addEventListener('compositionend', scheduleSearch);
	search.addEventListener('keydown', event => {
		if (event.key === 'Enter' && !event.isComposing) {
			clearTimeout(searchTimer);
			updateSearch();
		}
	});
	document.querySelector('.skip').addEventListener('click', event => {
		event.preventDefault();
		byId('content').focus();
	});
	window.addEventListener('hashchange', navigate);

	function onLogin(response) {
		clearTimeout(connectionTimer);
		if (connectionFailed) return;
		if (!response?.authResponse) {
			const connect = element('button', 'login_link', 'Connect with Deezer');
			connect.addEventListener('click', () => DZ.login(onLogin, {scope: 'basic_access'}));
			message('').append(connect);
			return;
		}
		loggedIn = true;
		search.disabled = false;
		byId('time_current').hidden = byId('time_total').hidden = false;
		for (const button of document.querySelectorAll('#controls button')) button.disabled = false;
		navigate();
	}

	function time(seconds) {
		return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
	}

	function position(elapsed, total) {
		duration = Number.isFinite(total) && total > 0 ? total : 0;
		const seconds = Number.isFinite(elapsed) ? Math.min(duration, Math.max(0, elapsed)) : 0;
		const percent = duration ? 100 * seconds / duration : 0;
		byId('time_current').textContent = time(seconds);
		byId('time_total').textContent = time(duration);
		byId('progress').style.width = percent + '%';
		slider.tabIndex = duration ? 0 : -1;
		slider.setAttribute('aria-disabled', String(!duration));
		slider.setAttribute('aria-valuenow', Math.round(percent));
		// Expose the visible times to readers that announce the numeric slider value.
		if (duration) slider.setAttribute('aria-describedby', 'time_current time_separator time_total');
		else slider.removeAttribute('aria-describedby');
		slider.setAttribute('aria-valuetext', duration ? time(seconds) + ' of ' + time(duration) : 'No track loaded');
	}

	function seek(percent) {
		if (!loggedIn || !duration) return;
		const value = Math.max(0, Math.min(100, percent));
		position(duration * value / 100, duration);
		DZ.player.seek(value);
	}

	slider.addEventListener('click', event => {
		const bounds = slider.getBoundingClientRect();
		if (bounds.width) seek(100 * (event.clientX - bounds.left) / bounds.width);
	});
	slider.addEventListener('keydown', event => {
		const now = Number(slider.getAttribute('aria-valuenow'));
		const positions = {
			ArrowLeft: now - 5, ArrowDown: now - 5,
			ArrowRight: now + 5, ArrowUp: now + 5,
			Home: 0, End: 100,
		};
		if (Object.hasOwn(positions, event.key)) {
			event.preventDefault();
			seek(positions[event.key]);
		}
	});

	function setPlaying(playing) {
		const focused = document.activeElement;
		byId('play').hidden = playing;
		byId('pause').hidden = !playing;
		if (focused === byId('play') || focused === byId('pause')) {
			byId(playing ? 'pause' : 'play').focus();
		}
		byId('cover_link').hidden = !playing || !byId('cover_image').hasAttribute('src');
	}

	async function trackChanged({track}) {
		if (!track?.id || !track.artist || !track.album) return;
		currentTrack = track.id;
		position(0, track.duration);
		byId('artist_link').textContent = track.artist.name;
		byId('artist_link').href = '#/artist/' + encodeURIComponent(track.artist.id);
		byId('track_link').textContent = track.title;
		byId('track_link').href = byId('cover_link').href = '#/album/' + encodeURIComponent(track.album.id);
		byId('cover_link').hidden = true;
		byId('cover_image').removeAttribute('src');
		let cover = imageUrl(track.album);
		if (!cover) {
			try {
				const result = await api('/track/' + encodeURIComponent(track.id));
				cover = imageUrl(result.album);
			} catch {
				return;
			}
		}
		if (cover && currentTrack === track.id) {
			byId('cover_image').src = cover;
			byId('cover_link').hidden = !byId('play').hidden;
		}
	}

	function unavailable() {
		clearTimeout(connectionTimer);
		connectionFailed = true;
		message('Could not connect to Deezer. Check your network and app ID. ').append(retryButton('Reload', () => window.location.reload()));
	}
	if (!window.DZ) return unavailable();
	byId('previous').addEventListener('click', () => DZ.player.prev ? DZ.player.prev() : DZ.player.previous());
	for (const command of ['play', 'pause', 'next']) {
		byId(command).addEventListener('click', () => DZ.player[command]());
	}
	connectionTimer = setTimeout(unavailable, requestTimeout);
	try {
		DZ.init({appId: APP_ID, channelUrl: CHANNEL_URL, player: {}});
		DZ.Event.subscribe('player_loaded', () => DZ.getLoginStatus(onLogin, {scope: 'basic_access'}));
		DZ.Event.subscribe('player_play', () => setPlaying(true));
		DZ.Event.subscribe('player_paused', () => setPlaying(false));
		DZ.Event.subscribe('current_track', trackChanged);
		DZ.Event.subscribe('player_position', ([elapsed, total]) => position(elapsed, total));
	} catch {
		unavailable();
	}
})();
