function login() {
    DZ.login(function (response) {
        if (!response.authResponse) {
            console.log('User cancelled login or did not fully authorize.');
        }
    }, { perms: 'manage_library' });
}

//SEARCH
function search(term){
    DZ.api('/search?q=' + encodeURIComponent(term), function(response){
        console.log(response.data);
    });
}

//EDITORIAL
function getEditoSelection(genreId){
    DZ.api('/editorial/' + genreId + '/selection', function(response){
        console.log(response);

        //plays the first album of the retrieved selection
        DZ.player.playAlbum(response.data[0].id);
    });
}

//ALBUMS
function getAlbumInfo(albumId){
    DZ.api('/album/' + albumId, function(response){
        console.log(response);
    });
}

function getAlbumCover(albumId) {
    DZ.api('/album/' + albumId, function (response) {
        console.log(response);
        if (!response.cover) return;
        const cover = new URL(response.cover);
        cover.searchParams.set('size', 'small');
        if (cover.protocol === 'https:') document.getElementById('preview').src = cover.href;
    });
}

function favoriteAlbum(albumId) {
    DZ.getLoginStatus(function (response) {
        if (!response.authResponse || !response.authResponse.accessToken) {
            console.log('Log in before saving an album.');
            return;
        }
        DZ.api('/user/me/albums', 'POST', {
            album_id: albumId,
            access_token: response.authResponse.accessToken
        }, function (result) {
            console.log(result && !result.error ? 'Album saved.' : 'Unable to save album.');
        });
    });
}
