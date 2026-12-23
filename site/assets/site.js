// Заставка на главной: ночь или зима
(function () {
  var scenes = document.querySelectorAll('[data-scene]');
  function show(name) { scenes.forEach(function (s) { s.hidden = s.dataset.scene !== name; }); }
  if (scenes.length) {
    try { if (localStorage.getItem('scene') === 'day') show('day'); } catch (e) {}
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-set]');
      if (!b) return;
      show(b.dataset.set);
      var same = document.querySelector('[data-scene="' + b.dataset.set + '"] [data-set="' + b.dataset.set + '"]');
      if (same) same.focus({ preventScroll: true });
      try { localStorage.setItem('scene', b.dataset.set); } catch (err) {}
    });
  }
})();

// Кнопки «Скопировать»
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-copy]');
  if (!b) return;
  var t = b.parentElement.querySelector('[data-text]');
  function ok() { b.textContent = 'Скопировано'; setTimeout(function () { b.textContent = 'Скопировать'; }, 2000); }
  function pick() { var r = document.createRange(); r.selectNodeContents(t); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  if (navigator.clipboard) navigator.clipboard.writeText(t.textContent).then(ok, pick); else pick();
});

// Мобильное меню закрывается по Esc и по нажатию мимо
document.addEventListener('click', function (e) {
  document.querySelectorAll('details.mm[open]').forEach(function (m) { if (!m.contains(e.target)) m.open = false; });
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') document.querySelectorAll('details.mm[open]').forEach(function (m) { m.open = false; m.querySelector('summary').focus(); });
});

