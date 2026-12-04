const path = require('path');
const { fileURLToPath } = require('url');

const rendererRoot = path.resolve(__dirname, '../../renderer');

function isTrustedRenderer(event) {
  try {
    const frameUrl = event?.senderFrame?.url;
    if (!frameUrl) return false;

    const url = new URL(frameUrl);
    if (url.protocol !== 'file:') return false;

    const sourcePath = path.resolve(fileURLToPath(url));
    const relativePath = path.relative(rendererRoot, sourcePath);
    return relativePath !== '' && !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
  } catch {
    return false;
  }
}

module.exports = { isTrustedRenderer };
