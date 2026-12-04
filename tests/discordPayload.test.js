const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  ACTIVITY_TYPE_LISTENING,
  STATUS_DISPLAY_DETAILS,
  sanitizeDiscordText,
  sanitizeDiscordImage,
  isValidWatchUrl,
  buildDiscordButtons,
  computeDiscordTimestamps,
  buildRawRpcActivity
} = require('../src/main/utils/discordPayload');

describe('Discord Rich Presence payload helpers', () => {
  it('keeps remix/feature tags while stripping YouTube video noise and ensuring min length >= 2', () => {
    assert.equal(sanitizeDiscordText('Starboy (feat. Daft Punk) (Official Video)'), 'Starboy (feat. Daft Punk)');
    assert.equal(sanitizeDiscordText('Midnight City [Official Audio] (Remix)'), 'Midnight City (Remix)');
    assert.equal(sanitizeDiscordText('Daft Punk - Topic'), 'Daft Punk');
    assert.equal(sanitizeDiscordText('X').length, 2);
    assert.equal(sanitizeDiscordText('', 'SeaxMusic'), 'SeaxMusic');
    assert.ok(sanitizeDiscordText('A'.repeat(200)).length <= 128);
  });

  it('rejects base64 data URLs and invalid cover strings for large_image', () => {
    assert.equal(sanitizeDiscordImage('data:image/png;base64,AAAA', 'seaxmusic_logo'), 'seaxmusic_logo');
    assert.equal(sanitizeDiscordImage('./assets/img/icon.png', 'seaxmusic_logo'), 'seaxmusic_logo');
    assert.equal(sanitizeDiscordImage('http://insecure.example/img.jpg', 'seaxmusic_logo'), 'seaxmusic_logo');
    assert.equal(sanitizeDiscordImage(`https://i.ytimg.com/${'a'.repeat(260)}.jpg`, 'seaxmusic_logo'), 'seaxmusic_logo');
    assert.equal(sanitizeDiscordImage('seaxmusic_logo'), 'seaxmusic_logo');
    assert.equal(
      sanitizeDiscordImage('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'),
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
    );
  });

  it('builds contextual buttons only for valid YouTube watch URLs and respects showButtons toggle', () => {
    assert.equal(isValidWatchUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
    assert.equal(isValidWatchUrl('https://www.youtube.com'), false);

    const idleButtons = buildDiscordButtons({ videoUrl: null, showButtons: true });
    assert.equal(idleButtons.length, 1);
    assert.equal(idleButtons[0].label, 'Descargar SeaxMusic');

    const playButtons = buildDiscordButtons({
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      showButtons: true
    });
    assert.equal(playButtons.length, 2);
    assert.equal(playButtons[0].label, 'Escuchar en YouTube');

    assert.equal(
      buildDiscordButtons({ videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', showButtons: false }),
      undefined
    );
  });

  it('computes accurate timestamps on seek and resume', () => {
    const ts = computeDiscordTimestamps({ currentTime: 65, duration: 200, nowSec: 1000 });
    assert.equal(ts.startTimestamp, 935);
    assert.equal(ts.endTimestamp, 1135);

    const noDur = computeDiscordTimestamps({ currentTime: 20, duration: 0, nowSec: 1000 });
    assert.equal(noDur.startTimestamp, 980);
    assert.equal(noDur.endTimestamp, undefined);
  });

  it('builds raw SET_ACTIVITY payload preserving Listening type 2 and status_display_type', () => {
    const raw = buildRawRpcActivity({
      statusDisplayType: STATUS_DISPLAY_DETAILS,
      details: 'Midnight City',
      state: 'M83',
      largeImageKey: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      largeImageText: 'Midnight City',
      smallImageKey: 'seaxmusic_logo2',
      smallImageText: 'SeaxMusic • Reproduciendo',
      startTimestamp: 935,
      endTimestamp: 1135
    });

    assert.equal(raw.type, ACTIVITY_TYPE_LISTENING);
    assert.equal(raw.status_display_type, STATUS_DISPLAY_DETAILS);
    assert.equal(raw.details, 'Midnight City');
    assert.equal(raw.assets.large_image, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.deepEqual(raw.timestamps, { start: 935, end: 1135 });
  });
});
