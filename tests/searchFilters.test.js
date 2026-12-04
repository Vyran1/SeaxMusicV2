const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseDurationToSeconds,
  isMusicResult,
  filterSearchVideos
} = require('../src/renderer/js/utils/searchFilters');

describe('SearchFilters helpers', () => {
  it('parses hh:mm:ss, mm:ss, numeric seconds, and rejects invalid durations', () => {
    assert.equal(parseDurationToSeconds('3:45'), 225);
    assert.equal(parseDurationToSeconds('1:02:03'), 3723);
    assert.equal(parseDurationToSeconds('42'), 42);
    assert.equal(parseDurationToSeconds(128.9), 128);
    assert.equal(parseDurationToSeconds(''), 0);
    assert.equal(parseDurationToSeconds('abc:10'), 0);
    assert.equal(parseDurationToSeconds(null), 0);
  });

  it('filters out podcasts/reviews/long unverified talks while keeping music tracks and sets', () => {
    assert.equal(isMusicResult({ title: 'Daft Punk - Instant Crush', duration: '5:37' }), true);
    assert.equal(isMusicResult({ title: 'Entrevista completa sobre IA', duration: '12:00' }), false);
    assert.equal(isMusicResult({ title: 'Mi Podcast Episodio 40', duration: '45:00' }), false);
    assert.equal(isMusicResult({ title: 'Charla larga sin filtro', duration: '35:00', isVerified: false }), false);
    assert.equal(isMusicResult({ title: 'Boiler Room DJ Set Live', duration: '58:00', isVerified: false }), true);
    assert.equal(isMusicResult({ title: 'Concierto Completo', duration: '45:00', isVerified: true }), true);
  });

  it('applies search filter pills accurately across all/music/short/long modes', () => {
    const sample = [
      { videoId: '1', title: 'Hit Pop (Official Audio)', duration: '3:15' },
      { videoId: '2', title: 'Unboxing Micrófono Pro', duration: '8:20' },
      { videoId: '3', title: 'Electro Mix Session 2026', duration: '42:00', isVerified: true },
      { videoId: '4', title: 'Short Riff', duration: '6:00' },
      { videoId: '5', title: 'En vivo streaming sin duracion', duration: '' }
    ];

    assert.equal(filterSearchVideos(null, 'all').length, 0);
    assert.equal(filterSearchVideos(sample, 'all').length, 5);
    assert.deepEqual(
      filterSearchVideos(sample, 'music').map(v => v.videoId),
      ['1', '3', '4', '5']
    );
    assert.deepEqual(
      filterSearchVideos(sample, 'short').map(v => v.videoId),
      ['1', '4']
    );
    assert.deepEqual(
      filterSearchVideos(sample, 'long').map(v => v.videoId),
      ['2', '3']
    );
  });
});
