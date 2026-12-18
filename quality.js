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

    // Mudo desde o primeiro instante: observa o player nascer e já
    // muta o vídeo (e zera o volume), para a live nova nunca abrir
    // com som enquanto o resto da extensão ainda está acordando.
    var muteVideo = function () {
      var videos = document.querySelectorAll('video');
      for (var i = 0; i < videos.length; i++) {
        if (!videos[i].muted) videos[i].muted = true;
        if (videos[i].volume !== 0) videos[i].volume = 0;
      }
    };
    muteVideo();
    var observer = new MutationObserver(muteVideo);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Depois de 1 minuto o content.js já assumiu o mudo no ciclo dele.
    setTimeout(function () { observer.disconnect(); }, 60000);

    if (hasMarker) {
      // Tira o marcador da barra de endereços sem recarregar a página.
      history.replaceState(null, '', location.pathname + location.search);
    }
  } catch (e) { /* sem acesso ao storage: segue sem forçar qualidade */ }
})();
