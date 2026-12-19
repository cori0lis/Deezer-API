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

	function element(tag, className = '', text = '') {
		const node = document.createElement(tag);
		node.className = className;
		node.textContent = text;
		return node;
	}

	function message(text) {
		const loader = element('div', 'loader');
		const content = element('div', 'loader_content', text);
		loader.append(content);
		view.replaceChildren(loader);
		return content;
	}

	function api(path) {
		return new Promise((resolve, reject) => {
			DZ.api(path, result => {
				if (!result || result.error) reject(new Error('Music unavailable'));
				else resolve(result);
			});
		});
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

	function artwork(item, small = false) {
		const img = element('img', 'cover');
		img.alt = '';
		img.width = img.height = small ? 120 : 160;
		img.addEventListener('load', () => { img.style.opacity = '1'; });
		const url = imageUrl(item, !small);
		if (url) img.src = url;
		return img;
	}

	function link(kind, item) {
		const anchor = element('a', '', item?.name || item?.title);
		if (item?.id) anchor.href = '#/' + kind + '/' + encodeURIComponent(item.id);
		return anchor;
	}

	function grid(container, kind, items, small = false) {
		for (const item of items) {
			const tile = element('div', small ? 'grid_list_small' : 'inline grid_list');
			const anchor = link(kind, item);
			const title = element('div', 'grid_title', anchor.textContent);
			anchor.replaceChildren(artwork(item, small), title);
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
			artist.style.textAlign = 'right';
			artist.append(link('artist', track.artist));
		});
		return table;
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
		if (page === 'search') {
			const query = '?q=' + encodeURIComponent(value);
			const [tracks, artists, albums] = await Promise.all(
				['/search', '/search/artist', '/search/album'].map(path => api(path + query))
			);
			if (tracks.data.length) content.append(trackList(tracks.data.slice(0, 10), true, true));
			grid(content, 'artist', artists.data.slice(0, 10), true);
			grid(content, 'album', albums.data.slice(0, 10), true);
			return 'Search — ' + value;
		}

		const path = '/' + page + '/' + value;
		const item = await api(path);
		if (page === 'artist') {
			const albums = await api(path + '/albums');
			content.append(element('h3', '', item.name));
			grid(content, 'album', albums.data);
			return item.name;
		}
		const cover = element('div', 'album_cover_view');
		const image = artwork(item);
		image.removeAttribute('height');
		cover.append(image, element('h3', '', item.title));
		if (item.artist) cover.append(element('h4', '', item.artist.name));
		const list = element('div', 'album_track_list');
		list.append(trackList(item.tracks.data, false));
		content.append(cover, list);
		return item.title;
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
			tab.classList.toggle('active', tab.hash === '#/' + page || tab.hash === '#/' + page + 's');
		}
		message('Loading…');
		try {
			const value = page === 'search' ? decodeURIComponent(route[5]) : route?.[3];
			search.value = page === 'search' ? value : '';
			const content = document.createDocumentFragment();
			const title = await render(page, value, content);
			// A slower request from a previous page must never replace new results.
			if (request !== navigation) return;
			document.title = title;
			if (content.childElementCount) view.replaceChildren(content);
			else message('No results');
		} catch {
			if (request === navigation) message('Could not load music. Please try again.');
		}
	}

	function updateSearch() {
		const query = search.value.trim();
		window.location.hash = query ? '#/search/' + encodeURIComponent(query) : lastPage;
	}
	search.addEventListener('input', () => {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(updateSearch, 250);
	});
	search.addEventListener('keydown', event => {
		if (event.key === 'Enter') {
			clearTimeout(searchTimer);
			updateSearch();
		}
	});
	window.addEventListener('hashchange', navigate);

	function onLogin(response) {
		if (!response?.authResponse) {
			const connect = element('button', 'login_link', 'Connect with Deezer');
			connect.addEventListener('click', () => DZ.login(onLogin, {scope: 'basic_access'}));
			message('').append(connect);
			return;
		}
		loggedIn = true;
		byId('controls').style.opacity = '1';
		search.disabled = false;
		byId('time_current').hidden = byId('time_total').hidden = false;
		for (const button of document.querySelectorAll('#controls button')) button.disabled = false;
		navigate();
	}

	function time(seconds) {
		return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
	}

	function seek(percent) {
		if (loggedIn) DZ.player.seek(Math.max(0, Math.min(100, percent)));
	}
	slider.addEventListener('click', event => {
		const bounds = slider.getBoundingClientRect();
		if (bounds.width) seek(100 * (event.clientX - bounds.left) / bounds.width);
	});
	slider.addEventListener('keydown', event => {
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			seek(Number(slider.getAttribute('aria-valuenow')) + (event.key === 'ArrowLeft' ? -5 : 5));
		}
	});

	function setPlaying(playing) {
		byId('play').hidden = playing;
		byId('pause').hidden = !playing;
		byId('cover_link').hidden = !playing || !byId('cover_image').hasAttribute('src');
	}

	async function trackChanged({track}) {
		currentTrack = track.id;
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

	if (!window.DZ) {
		message('Deezer is unavailable.');
		return;
	}
	byId('previous').addEventListener('click', () => DZ.player.prev ? DZ.player.prev() : DZ.player.previous());
	for (const command of ['play', 'pause', 'next']) {
		byId(command).addEventListener('click', () => DZ.player[command]());
	}
	DZ.init({appId: APP_ID, channelUrl: CHANNEL_URL, player: {}});
	DZ.Event.subscribe('player_loaded', () => DZ.getLoginStatus(onLogin, {scope: 'basic_access'}));
	DZ.Event.subscribe('player_play', () => setPlaying(true));
	DZ.Event.subscribe('player_paused', () => setPlaying(false));
	DZ.Event.subscribe('current_track', trackChanged);
	DZ.Event.subscribe('player_position', ([elapsed, total]) => {
		const percent = total > 0 ? Math.min(100, 100 * elapsed / total) : 0;
		byId('time_current').textContent = time(elapsed || 0);
		byId('time_total').textContent = time(total || 0);
		byId('progress').style.width = percent + '%';
		slider.setAttribute('aria-valuenow', Math.round(percent));
	});
})();
