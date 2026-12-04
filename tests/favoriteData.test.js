const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeFavorite, sanitizeFavorites, MAX_FAVORITES } = require('../src/main/utils/favoriteData');

describe('favorite payload validation', () => {
  it('accepts a video id and keeps only bounded fields', () => {
    const favorite = sanitizeFavorite({
      videoId: 'abcdefghijk',
      title: 't'.repeat(600),
      thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
      password: 'discarded'
    });
    assert.equal(favorite.title.length, 512);
    assert.equal(favorite.password, undefined);
  });

  it('rejects malformed IDs and caps/deduplicates arrays', () => {
    assert.equal(sanitizeFavorite({ videoId: 'bad' }), null);
    const input = Array.from({ length: MAX_FAVORITES + 2 }, (_, index) => ({
      videoId: `id${String(index).padStart(9, '0')}`
    }));
    input.push(input[0]);
    const favorites = sanitizeFavorites(input);
    assert.equal(favorites.length, MAX_FAVORITES);
    assert.equal(new Set(favorites.map(item => item.videoId)).size, MAX_FAVORITES);
    assert.equal(sanitizeFavorites({}), null);
  });
});
