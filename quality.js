/*
 * AutoLurk - qualidade mínima (roda antes do player da Twitch).
 *
 * A aba de lurk é aberta com o marcador #lurk-favoritos na URL. Só
 * nessas abas presetamos a preferência de qualidade da Twitch para
 * 160p antes de o player ler essa preferência. A preferência anterior
 * fica guardada na sessão da aba e é restaurada logo depois pelo
 * content.js, para as lives que você assiste em outras abas não serem
 * afetadas.
 */
(function () {
  'use strict';

  var MARKER = 'lurk-favoritos';
  var SESSION_ACTIVE = 'lurk-quality-active';
  var SESSION_PREV = 'lurk-quality-prev';

  try {
    var hasMarker = location.hash.indexOf(MARKER) !== -1;
    var sessionActive = sessionStorage.getItem(SESSION_ACTIVE) === '1';
    if (!hasMarker && !sessionActive) return;

    if (sessionStorage.getItem(SESSION_PREV) === null) {
      var prev = localStorage.getItem('video-quality');
      sessionStorage.setItem(SESSION_PREV, prev === null ? '' : prev);
    }
    sessionStorage.setItem(SESSION_ACTIVE, '1');
    localStorage.setItem('video-quality', JSON.stringify({ default: '160p30' }));

    // A Twitch segura o carregamento do player em aba escondida.
    // Nesta aba (que nasceu como lurk), dizemos à página que ela está
    // visível, para a live carregar de verdade em segundo plano.
    // Guardamos a visibilidade real para o content.js respeitar sua
    // pausa quando você trouxer a aba para a frente.
    try {
      window.__autolurkRealHidden = document.hidden;
      document.addEventListener('visibilitychange', function () {
        // O evento dispara com o valor real antes da nossa máscara
        // ser consultada de novo pelo content.js via hasFocus.
        window.__autolurkRealHidden = !document.hasFocus() && document.visibilityState !== 'visible'
          ? true : window.__autolurkRealHidden;
      }, true);
      Object.defineProperty(document, 'hidden', { get: function () { return false; } });
      Object.defineProperty(document, 'visibilityState', { get: function () { return 'visible'; } });
      document.hasFocus = function () { return true; };
    } catch (e) { /* sem máscara: segue normal */ }

    // Mudo desde o primeiro instante, sem pesar na página: observa
    // só até o player nascer (com freio de 500ms entre varreduras,
    // porque a Twitch muda o DOM o tempo todo) e desliga em seguida.
    var muteVideo = function () {
      var videos = document.querySelectorAll('video');
      for (var i = 0; i < videos.length; i++) {
        if (!videos[i].muted) videos[i].muted = true;
        if (videos[i].volume !== 0) videos[i].volume = 0;
      }
      return videos.length > 0;
    };
    if (!muteVideo()) {
      var lastScan = 0;
      var observer = new MutationObserver(function () {
        var now = Date.now();
        if (now - lastScan < 500) return;
        lastScan = now;
        if (muteVideo()) observer.disconnect();
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(function () { observer.disconnect(); }, 20000);
    }

    if (hasMarker) {
      // Tira o marcador da barra de endereços sem recarregar a página.
      history.replaceState(null, '', location.pathname + location.search);
    }
  } catch (e) { /* sem acesso ao storage: segue sem forçar qualidade */ }
})();
