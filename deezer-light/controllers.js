/* Vladimir Kosmala @ Deezer, Licence Apache */

var APP_ID = '118825';
var CHANNEL_URL = new URL('channel.html', window.location.href).href;

var angapp = angular.module('app', ['ngRoute']);

angapp.config(function($routeProvider, $locationProvider) {
	$locationProvider.hashPrefix('');
	$routeProvider
		.when("/playlists", {
			action: "playlists"
		})
		.when("/playlist/:id", {
			action: "playlist"
		})
		.when("/albums", {
			action: "albums"
		})
		.when("/album/:id", {
			action: "album"
		})
		.when("/artists", {
			action: "artists"
		})
		.when("/artist/:id", {
			action: "artist"
		})
		.when("/favorites", {
			action: "favorites"
		})
		.when("/search/:pattern", {
			action: "search"
		})
		.otherwise({
			redirectTo: "/playlists"
		})
	;
});

angapp.filter('humain_time', function() {
	return function(time) {
		if (time && time > 0.0) {
			var sec = parseInt(time % 60);
			return parseInt(time / 60) + ':' + (sec < 10 ? '0'+sec : sec);
		} else {
			return '0:00';
		}
	};
});

angapp.directive('onKeyupSearch', function() {
	return function(scope, elm, attrs) {
		elm.on("keyup", function(e) {
			scope.trigger_search();
			scope.$apply();
		});
	};
});

angapp.directive('img', function() {
	return function(scope, element) {
		element.on('load', function() { element.css('opacity', '1'); });
	};
});

angapp.controller("AppController", function($scope, $route, $routeParams, $location, $rootScope) {
	// Init config
	$rootScope.title = 'DZ';
	$scope.logged = false;

	$scope.view = 'loading';
	$scope.albums = [];
	$scope.artists = [];
	$scope.favorites = [];

	$scope.playing = false;
	$scope.time_current = 0.0;
	$scope.time_total = 0.0;
	$scope.current_track = null;
	$scope.playing_artist = 'Deezer';
	$scope.playing_artist_link = 'https://www.deezer.com';
	$scope.playing_title = null;
	$scope.playing_album_link = null;
	$scope.playing_cover_src = null;

	DZ.init({
		appId: APP_ID,
		channelUrl: CHANNEL_URL,
		player: {

		}
	});

	// --------------------------------------------------- Methods

	$scope.login = function() {

		DZ.login(function(response) {
			if (response.authResponse) {
				onLogin();
			}
		}, {scope: 'basic_access'});
	};

	function onLogin() {
		$scope.logged = true;
		document.getElementById('controls').style.opacity = '1';
		if ($route.current) $scope.handleRoute();
	}

	$scope.trigger_search = function(){
		var search_value = $scope.search_value;

		if (search_value) {
			$location.path("/search/"+search_value);
		} else {
			if ($scope.last_path) {
				$location.path($scope.last_path);
			} else {
				$location.path('/');
			}
		}
	};

	$scope.play_track = function(index) {
		DZ.player.playTracks($scope.tracks_ids, index);
	};

	$scope.play_track_id = function(id) {
		DZ.player.playTracks([id], 0);
	};

	$scope.play = function() {
		DZ.player.play();
	};

	$scope.pause = function() {
		DZ.player.pause();
	};

	$scope.previous = function() {
		DZ.player.previous();
	};

	$scope.next = function() {
		DZ.player.next();
	};

	// --------------------------------------------------- Angular events

	$scope.$watch('search_value', function(search_value, oldValue) {
		if (search_value !== oldValue) {
			$scope.trigger_search();
		}
	});

	$scope.$on("$routeChangeSuccess", function($currentRoute, $previousRoute) {
		if ($scope.logged && $route.current) {
			if ($route.current.action !== 'search') {
				$scope.last_path = $location.path(); // when empty search go to this
			}

			$scope.handleRoute();
		}
	});

	$scope.sliderClicked = function(e) {
		var bounds = e.currentTarget.getBoundingClientRect();
		if (bounds.width) DZ.player.seek(100 * (e.clientX - bounds.left) / bounds.width);
	};

	// --------------------------------------------------- DZ events

	DZ.Event.subscribe('player_loaded', function(){

		DZ.getLoginStatus(function(response) {
			if (response.authResponse) {
				onLogin();
			} else {
				$scope.view = 'login';
			}
			$scope.$apply();
		}, {scope: 'basic_access'});
	});

	DZ.Event.subscribe('player_play', function(e){
		$scope.playing = true;
		$scope.$apply();
	});

	DZ.Event.subscribe('player_paused', function(e){
		$scope.playing = false;
		$scope.$apply();
	});

	DZ.Event.subscribe('player_position', function(e){
		$scope.time_current = e[0];
		if (e[1]) $scope.time_total = +e[1];
		$scope.$apply();
	});

	DZ.Event.subscribe('current_track', function(e){

		$scope.playing_artist = e.track.artist.name;
		$scope.playing_artist_link = '#/artist/'+e.track.artist.id;
		$scope.playing_title = e.track.title;
		$scope.playing_album_link = '#/album/'+e.track.album.id;
		$scope.$apply();

		DZ.api('/track/' + e.track.id, function(response){
			$scope.playing_cover_src = response.album.cover;
			$scope.$apply();
		});
	});

	// --------------------------------------------------- Handle routes

	$scope.handleRoute = function() {
		var renderAction = $route.current.action;

		switch (renderAction) {
			case 'playlists':
				DZ.api('/user/me/playlists', function(response){
					$scope.playlists = response.data;
					$scope.view = renderAction;
					$rootScope.title = 'Playlists';
					$scope.$apply();

				});
				break;
			case 'playlist':
				DZ.api('/playlist/' + encodeURIComponent($routeParams.id), function(response){

					var tracks = response.tracks.data;
					var tracks_ids = [];
					for (var prop in tracks) {
						tracks_ids.push(tracks[prop].id);
					}
					$scope.tracks_ids = tracks_ids;

					$scope.playlist = response;
					$scope.view = renderAction;
					$rootScope.title = response.title;
					$scope.$apply();
				});
				break;

			case 'albums':
				DZ.api('/user/me/albums', function(response){
					$scope.albums = response.data;
					$scope.view = renderAction;
					$rootScope.title = 'Albums';
					$scope.$apply();

				});
				break;
			case 'album':
				DZ.api('/album/' + encodeURIComponent($routeParams.id), function(response){
					var tracks = response.tracks.data;
					var tracks_ids = [];
					for (var prop in tracks) {
						tracks_ids.push(tracks[prop].id);
					}
					$scope.tracks_ids = tracks_ids;
					$scope.album = response;
					$scope.view = renderAction;
					$rootScope.title = response.title;
					$scope.$apply();
				});
				break;

			case 'artists':
				DZ.api('/user/me/artists', function(response){
					$scope.artists = response.data;
					$scope.view = renderAction;
					$rootScope.title = 'Artists';
					$scope.$apply();

				});
				break;
			case 'artist':
				DZ.api('/artist/' + encodeURIComponent($routeParams.id), function(response){
					$scope.artist = response;
					$scope.view = renderAction;
					$rootScope.title = response.name;
					$scope.$apply();

					DZ.api('/artist/' + encodeURIComponent($routeParams.id) + '/albums', function(response){
						$scope.albums = response.data;
						$scope.view = renderAction;
						$scope.$apply();

					});
				});
				break;

			case 'favorites':
				DZ.api('/user/me/tracks', function(response){
					var tracks_ids = [];
					for (var i=0, track; track=response.data[i]; i++) {
						tracks_ids.push(track.id);
					}
					$scope.favorites = response.data;
					$scope.tracks_ids = tracks_ids;
					$scope.view = renderAction;
					$rootScope.title = 'Favorites';
					$scope.$apply();
				});
				break;

			case 'search':
				var search_value = $scope.search_value = $routeParams.pattern;

				DZ.api('/search?q=' + encodeURIComponent(search_value), function(response){
					$scope.search_tracks = response.data.slice(0, 10);
					$scope.view = 'search';
					$scope.$apply();
				});

				DZ.api('/search/album?q=' + encodeURIComponent(search_value), function(response){
					$scope.search_albums = response.data.slice(0, 10);
					$scope.view = 'search';
					$scope.$apply();
				});

				DZ.api('/search/artist?q=' + encodeURIComponent(search_value), function(response){
					$scope.search_artists = response.data.slice(0, 10);
					$scope.view = 'search';
					$scope.$apply();
				});

				$scope.view = 'loading';
				$rootScope.title = 'Search: ' + search_value;
				$scope.$apply();
				break;

			default:
				return;
		}

		$scope.view = 'loading';
	};
});
