// Runs before the first paint (loaded synchronously from index.html) so a dark-mode visitor never
// sees a white flash. Kept external because the Content-Security-Policy forbids inline scripts.
(function () {
  try {
    var saved = localStorage.getItem('ileri.theme');
    var dark =
      saved === 'dark' ||
      (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var locale = localStorage.getItem('ileri.locale');
    if (locale === 'tr' || locale === 'en') document.documentElement.lang = locale;
  } catch (e) {
    document.documentElement.dataset.theme = 'light';
  }
})();
