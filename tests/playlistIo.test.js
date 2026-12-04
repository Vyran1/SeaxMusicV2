const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  sanitizeTrack,
  buildExportablePlaylist,
  parseImportedPlaylist
} = require('../src/renderer/js/utils/playlistIo');

describe('PlaylistIO helpers', () => {
  it('sanitizes valid tracks and rejects unsafe URLs or invalid video IDs', () => {
    assert.equal(sanitizeTrack(null), null);
    assert.equal(sanitizeTrack({ videoId: 'short' }), null);
    assert.equal(sanitizeTrack({ videoId: '../badid123' }), null);

    const clean = sanitizeTrack({
      videoId: 'dQw4w9WgXcQ',
      title: '  Midnight City  ',
      artist: 'M83',
      thumbnail: 'javascript:alert(1)',
      duration: '4:03'
    });

    assert.equal(clean.videoId, 'dQw4w9WgXcQ');
    assert.equal(clean.title, 'Midnight City');
    assert.equal(clean.artist, 'M83');
    assert.equal(clean.thumbnail, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.equal(clean.duration, '4:03');

    const httpsThumb = sanitizeTrack({
      videoId: 'abcDEF12345',
      title: 'Test',
      thumbnail: 'https://i.ytimg.com/vi/abcDEF12345/maxresdefault.jpg'
    });
    assert.equal(httpsThumb.thumbnail, 'https://i.ytimg.com/vi/abcDEF12345/maxresdefault.jpg');
  });

  it('builds exportable playlists with versioned metadata and sanitized tracks', () => {
    assert.equal(buildExportablePlaylist(null), null);

    const exported = buildExportablePlaylist({
      name: '  Synthwave Nocturno ',
      description: ' Favoritas ',
      tracks: [
        { videoId: 'dQw4w9WgXcQ', title: 'Track 1', artist: 'Artista 1' },
        { videoId: 'invalid', title: 'Bad Track' }
      ]
    });

    assert.equal(exported.format, 'seaxmusic-playlist-v1');
    assert.equal(exported.name, 'Synthwave Nocturno');
    assert.equal(exported.description, 'Favoritas');
    assert.equal(exported.tracks.length, 1);
    assert.equal(exported.tracks[0].videoId, 'dQw4w9WgXcQ');
    assert.ok(typeof exported.exportedAt === 'string' && exported.exportedAt.length > 10);
  });

  it('parses imported JSON playlists, deduplicates tracks, and rejects malformed inputs', () => {
    assert.equal(parseImportedPlaylist('{bad json').success, false);
    assert.equal(parseImportedPlaylist('[]').success, false);
    assert.equal(parseImportedPlaylist({ name: 'Vacía', tracks: [{ videoId: 'bad' }] }).success, false);

    const payload = JSON.stringify({
      name: 'Mix Importado',
      description: 'Desde respaldo',
      tracks: [
        { videoId: 'dQw4w9WgXcQ', title: 'Cancion A', artist: 'Artista A' },
        { videoId: 'dQw4w9WgXcQ', title: 'Cancion A Duplicada', artist: 'Artista A' },
        { videoId: 'invalid-id', title: 'Ignorada' },
        { videoId: '9bZkp7q19f0', title: 'Cancion B', artist: 'Artista B' }
      ]
    });

    const res = parseImportedPlaylist(payload);
    assert.equal(res.success, true);
    assert.equal(res.playlist.name, 'Mix Importado');
    assert.equal(res.playlist.description, 'Desde respaldo');
    assert.equal(res.playlist.tracks.length, 2);
    assert.deepEqual(
      res.playlist.tracks.map(t => t.videoId),
      ['dQw4w9WgXcQ', '9bZkp7q19f0']
    );
  });
});
