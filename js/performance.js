/**
 * PFRE Website + Omni 360° shared front-end performance helpers.
 * - Debounces search-only input events without changing non-search form behavior.
 * - Uses native lazy loading and async decoding for off-screen images.
 */
(function (window, document) {
  'use strict';

  const replayedEvents = new WeakSet();
  const pendingSearches = new WeakMap();
  const SEARCH_DELAY_MS = 250;

  function isSearchInput(target) {
    if (!(target instanceof window.HTMLInputElement)) return false;
    if (target.disabled || target.readOnly || target.hasAttribute('data-pfre-no-debounce')) return false;

    const label = target.getAttribute('aria-label') || '';
    const placeholder = target.getAttribute('placeholder') || '';
    return target.type === 'search'
      || /search/i.test(target.id)
      || /search/i.test(label)
      || (target.dataset.pfreSearch === 'true')
      || (target.type === 'text' && /\bsearch\b/i.test(placeholder));
  }

  function initSearchDebounce() {
    document.addEventListener('input', function (event) {
      if (replayedEvents.has(event) || !isSearchInput(event.target)) return;

      // Stop the original input event before it reaches existing page listeners.
      // A single synthetic event is replayed after the user pauses typing.
      event.stopPropagation();

      const input = event.target;
      const pending = pendingSearches.get(input);
      if (pending) window.clearTimeout(pending);

      const timer = window.setTimeout(function () {
        pendingSearches.delete(input);
        const debouncedEvent = new window.Event('input', { bubbles: true });
        replayedEvents.add(debouncedEvent);
        input.dispatchEvent(debouncedEvent);
      }, SEARCH_DELAY_MS);

      pendingSearches.set(input, timer);
    }, true);
  }

  function prepareImage(image) {
    if (!(image instanceof window.HTMLImageElement)) return;
    if (!image.hasAttribute('decoding')) image.decoding = 'async';

    if (!image.hasAttribute('loading')) {
      const rect = image.getBoundingClientRect();
      const isInitiallyVisible = rect.top < window.innerHeight && rect.bottom > 0;
      const isExplicitlyEager = image.hasAttribute('data-pfre-eager')
        || image.getAttribute('fetchpriority') === 'high'
        || image.closest('.hero, .hero-section, .sb-logo, .site-logo');

      image.loading = (isInitiallyVisible || isExplicitlyEager) ? 'eager' : 'lazy';
    }
  }

  function initLazyImages() {
    document.querySelectorAll('img').forEach(prepareImage);

    // Cover images added later by page scripts, API responses or modal content.
    if ('MutationObserver' in window && document.body) {
      const observer = new MutationObserver(function (records) {
        records.forEach(function (record) {
          record.addedNodes.forEach(function (node) {
            if (!(node instanceof window.Element)) return;
            if (node.matches && node.matches('img')) prepareImage(node);
            if (node.querySelectorAll) node.querySelectorAll('img').forEach(prepareImage);
          });
        });
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  function init() {
    initSearchDebounce();
    initLazyImages();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window, document);
