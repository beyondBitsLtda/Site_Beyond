/* Páginas de projeto (projetos/<projeto>/index.html): a entrada dos blocos ao rolar e a tela ampliada ao
   clicar num print. */
(function () {
  'use strict';

  var reduzido = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var temIO = 'IntersectionObserver' in window;

  // ── entrada ao rolar ──
  var revelar = Array.prototype.slice.call(document.querySelectorAll('.pj-revela'));
  if (temIO && !reduzido) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-visivel'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    revelar.forEach(function (el) { io.observe(el); });
  } else {
    revelar.forEach(function (el) { el.classList.add('is-visivel'); });
  }

  // ── a tela ampliada ──
  var zoom = document.getElementById('pjZoom');
  var prints = document.querySelectorAll('.pj-print');
  if (zoom && typeof zoom.showModal === 'function') {
    var zImg = zoom.querySelector('img');
    var zLeg = zoom.querySelector('.pj-zoom-legenda');
    Array.prototype.forEach.call(prints, function (b) {
      b.addEventListener('click', function () {
        var img = b.querySelector('img');
        zImg.src = img.currentSrc || img.src;
        zImg.alt = img.alt;
        zLeg.textContent = b.getAttribute('data-legenda') || '';
        zoom.showModal();
      });
    });
    // qualquer clique fecha (a imagem, o fundo ou o X); o Esc já fecha sozinho
    zoom.addEventListener('click', function () { zoom.close(); });
    zoom.addEventListener('close', function () { zImg.removeAttribute('src'); });
  } else {
    // navegador sem <dialog>: abre a imagem numa aba
    Array.prototype.forEach.call(prints, function (b) {
      b.addEventListener('click', function () {
        var img = b.querySelector('img');
        window.open(img.currentSrc || img.src, '_blank', 'noopener');
      });
    });
  }
})();
