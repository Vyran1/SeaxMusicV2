function shouldCheckForUpdates({ isDevMode, isPackaged }) {
  return Boolean(isPackaged && !isDevMode);
}

function shouldShowUpdateModal(isPackaged) {
  return Boolean(isPackaged);
}

module.exports = { shouldCheckForUpdates, shouldShowUpdateModal };
