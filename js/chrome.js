/* Chrome behavior around the approved dial: one owner for panel/legend state. */
'use strict';

// Guard: skip on watchface page (also matches production clean URL /watchface)
if (/\/watchface(\.html)?$/.test(location.pathname)) {
} else {
(() => {
  const mq = matchMedia('(max-width: 760px)');
  const tabletMq = matchMedia('(min-width: 761px) and (max-width: 1100px)');
  const layout = document.getElementById('layout');
  const switcher = document.getElementById('panel-switcher');
  const events = document.getElementById('events');
  const legend = document.getElementById('legend');
  const legendToggle = document.getElementById('legend-toggle');
  const stored = localStorage.getItem('marketClock.legendOpen.v2');
  let legendOpen = stored === null ? true : stored === 'true';

  function updateSwitcher() {
    const panel = mq.matches ? (legendOpen ? 'legend' : 'events') : null;
    switcher.querySelectorAll('button[data-panel]').forEach(button => {
      const active = button.dataset.panel === panel;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
  }

  function apply() {
    legend.classList.toggle('collapsed', !legendOpen);
    layout.classList.toggle('legend-collapsed', !legendOpen);
    legendToggle.setAttribute('aria-expanded', String(legendOpen));
    legendToggle.setAttribute('aria-controls', 'legend');
    if (mq.matches) {
      events.classList.toggle('mobile-hidden', legendOpen);
    } else {
      events.classList.remove('mobile-hidden');
    }
    updateSwitcher();
  }

  function setLegendOpen(open, persist = true) {
    legendOpen = Boolean(open);
    if (persist) localStorage.setItem('marketClock.legendOpen.v2', String(legendOpen));
    apply();
    if (mq.matches) window.scrollTo({ top: 0, behavior: 'auto' });
  }

  legendToggle.addEventListener('click', () => setLegendOpen(!legendOpen));

  // Keyboard shortcuts modal
  const shortcutsModal = document.getElementById('shortcuts-modal');
  const shortcutsClose = shortcutsModal?.querySelector('.modal-close');
  const shortcutsBackdrop = shortcutsModal?.querySelector('.modal-backdrop');
  function openShortcuts() {
    if (shortcutsModal) shortcutsModal.hidden = false;
  }
  function closeShortcuts() {
    if (shortcutsModal) shortcutsModal.hidden = true;
  }
  shortcutsClose?.addEventListener('click', closeShortcuts);
  shortcutsBackdrop?.addEventListener('click', closeShortcuts);

  addEventListener('keydown', event => {
    const target = event.target;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    if (event.key === 'h' && !event.metaKey && !event.ctrlKey && !event.altKey && !typing) {
      setLegendOpen(!legendOpen);
    }
    // '?' is Shift+/ on most keyboards
    if ((event.key === '?' || (event.key === '/' && event.shiftKey)) && !event.metaKey && !event.ctrlKey && !event.altKey && !typing) {
      event.preventDefault();
      openShortcuts();
    }
    if (event.key === 'Escape') {
      if (!shortcutsModal?.hidden) {
        closeShortcuts();
        return;
      }
      if (tabletMq.matches && legendOpen && !legend.contains(target) && target !== legendToggle) {
        setLegendOpen(false);
        legendToggle.focus();
      }
    }
  });
  document.addEventListener('click', event => {
    if (!tabletMq.matches || !legendOpen) return;
    if (legend.contains(event.target) || legendToggle.contains(event.target)) return;
    setLegendOpen(false);
  });
  switcher.addEventListener('click', event => {
    const button = event.target.closest('button[data-panel]');
    if (button && mq.matches) setLegendOpen(button.dataset.panel === 'legend');
  });
  mq.addEventListener('change', apply);
  tabletMq.addEventListener('change', apply);

  // First-visit onboarding modal
  const onboardingModal = document.getElementById('onboarding-modal');
  const onboardingGotIt = document.getElementById('onboarding-got-it');
  const onboardingTour = document.getElementById('onboarding-tour');
  const onboardingBackdrop = onboardingModal?.querySelector('.modal-backdrop');
  const hasVisited = localStorage.getItem('marketClock.visited');
  if (!hasVisited && onboardingModal) {
    onboardingModal.hidden = false;
  }
  function closeOnboarding() {
    if (onboardingModal) onboardingModal.hidden = true;
    localStorage.setItem('marketClock.visited', 'true');
  }
  onboardingGotIt?.addEventListener('click', closeOnboarding);
  onboardingTour?.addEventListener('click', () => {
    closeOnboarding();
    setLegendOpen(true);
  });
  onboardingBackdrop?.addEventListener('click', closeOnboarding);

  window.setLegendOpen = setLegendOpen;
  window.showEventsPanel = () => setLegendOpen(false, false);
  window.showWatchFacePanel = () => {
    window.location.href = 'watchface.html';
  };
  apply();
})();
}
