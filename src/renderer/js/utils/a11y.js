// Accesibilidad por teclado: trampa de foco en modales, Escape y activación en tarjetas
(function initSeaxAccessibility() {
  const MODAL_SELECTOR = '#playlistModal, #playlistCopyModal, #accountSwitchModal, #devAccessModal, #confirmModal';
  const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(', ');
  const KEYBOARD_CARD_SELECTOR = [
    '.music-card[tabindex]',
    '.library-card[tabindex]',
    '.library-list-item[tabindex]',
    '.playlist-track-item[tabindex]',
    '.dj-playlist-card[tabindex]',
    '.global-playlist-card[tabindex]',
    '.np-queue-item[tabindex]',
    '.category-card[tabindex]',
    '.search-recent-item[tabindex]'
  ].join(', ');

  const modalStack = [];

  function isElementVisible(el) {
    return !!(el && (el.offsetParent !== null || el.getClientRects().length > 0));
  }

  function getFocusableElements(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementVisible);
  }

  function getTopActiveModal() {
    for (let i = modalStack.length - 1; i >= 0; i--) {
      if (modalStack[i].modal?.classList.contains('active')) {
        return modalStack[i].modal;
      }
    }
    return Array.from(document.querySelectorAll(MODAL_SELECTOR)).find(m => m.classList.contains('active')) || null;
  }

  function handleModalOpened(modal) {
    if (modalStack.some(entry => entry.modal === modal)) return;
    const previousFocus = document.activeElement instanceof window.HTMLElement ? document.activeElement : null;
    modalStack.push({ modal, previousFocus });

    if (modal.id === 'confirmModal') return;
    requestAnimationFrame(() => {
      if (!modal.classList.contains('active')) return;
      if (modal.contains(document.activeElement)) return;
      const preferred = modal.querySelector('[autofocus], input:not([disabled]):not([type="hidden"])');
      const focusable = preferred && isElementVisible(preferred) ? preferred : getFocusableElements(modal)[0];
      focusable?.focus?.();
    });
  }

  function handleModalClosed(modal) {
    const idx = modalStack.findIndex(entry => entry.modal === modal);
    if (idx === -1) return;
    const [removed] = modalStack.splice(idx, 1);
    const prev = removed?.previousFocus;
    if (prev && prev.isConnected && typeof prev.focus === 'function') {
      setTimeout(() => {
        if (!getTopActiveModal()) {
          prev.focus();
        }
      }, 10);
    }
  }

  function closeModalSafely(modal) {
    if (!modal || modal.id === 'confirmModal') return;
    const closeBtn = modal.querySelector('.playlist-modal-close, .switch-account-close, .playlist-btn.ghost, .switch-account-cancel');
    if (closeBtn) {
      closeBtn.click();
    } else {
      modal.classList.remove('active');
    }
  }

  function observeModals() {
    document.querySelectorAll(MODAL_SELECTOR).forEach((modal) => {
      const observer = new MutationObserver(() => {
        if (modal.classList.contains('active')) {
          handleModalOpened(modal);
        } else {
          handleModalClosed(modal);
        }
      });
      observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
    });
  }

  document.addEventListener('keydown', (e) => {
    const topModal = getTopActiveModal();
    if (topModal) {
      if (e.key === 'Tab') {
        const focusables = getFocusableElements(topModal);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !topModal.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !topModal.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
        return;
      }

      if (e.key === 'Escape' && topModal.id !== 'confirmModal') {
        e.preventDefault();
        closeModalSafely(topModal);
        return;
      }

      if (e.key === 'Enter' && topModal.id === 'devAccessModal' && document.activeElement?.id === 'devAccessCode') {
        e.preventDefault();
        document.getElementById('devAccessSubmit')?.click();
      }
      return;
    }

    const card = e.target?.closest?.(KEYBOARD_CARD_SELECTOR);
    if (!card || e.target !== card) return;

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      card.click();
    } else if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
      e.preventDefault();
      const rect = card.getBoundingClientRect();
      card.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: Math.round(rect.left + rect.width * 0.5),
        clientY: Math.round(rect.top + rect.height * 0.5)
      }));
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', observeModals);
  } else {
    observeModals();
  }
})();
