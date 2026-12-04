// Controles de la barra de título propia (estilo Windows 11 sin marco nativo)
(function () {
  const api = window.electronAPI && window.electronAPI.windowControls;
  if (!api) return;

  const maxBtn = document.getElementById('tbMaximize');

  const syncMaximizeState = async () => {
    try {
      const maximized = await api.isMaximized();
      if (maxBtn) {
        maxBtn.classList.toggle('is-maximized', !!maximized);
        maxBtn.setAttribute('aria-label', maximized ? 'Restaurar' : 'Maximizar');
        maxBtn.title = maximized ? 'Restaurar' : 'Maximizar';
      }
    } catch {}
  };

  const toggleMaximize = async () => {
    await api.toggleMaximize();
    syncMaximizeState();
  };

  document.getElementById('tbMinimize')?.addEventListener('click', () => api.minimize());
  maxBtn?.addEventListener('click', toggleMaximize);
  document.getElementById('tbClose')?.addEventListener('click', () => api.close());

  document.getElementById('titlebar')?.addEventListener('dblclick', (event) => {
    if (!event.target.closest('.titlebar-controls')) toggleMaximize();
  });

  window.addEventListener('resize', syncMaximizeState);
  syncMaximizeState();
})();
