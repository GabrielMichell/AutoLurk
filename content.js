/*
 * AutoLurk - content script (Twitch/Kick).
 *
 * Só age na aba gerenciada pela extensão (confirmado via heartbeat com o
 * background). Nas outras abas da Twitch/Kick ele não clica em nada.
 * Exceções: as abas auxiliares que a própria extensão abre em segundo
 * plano com marcador na URL (importar canais seguidos e verificar
 * drops); elas se fecham sozinhas depois de reportar.
 *
 * Funções na aba de lurk:
 *  - detectar banner de raid e tela de offline no player;
 *  - manter o player tocando (play + tela de conteúdo adulto);
 *  - qualidade mínima: restaurar a preferência anterior depois que o
 *    player já pegou o 160p (ver quality.js);
 *  - mensagem automática no chat ao entrar (se ativada no painel);
 *  - resgatar o bônus de pontos do canal (se ativado no painel).
 */
(function () {
  'use strict';

  var managed = false;
  var flags = { minQuality: true, autoMessageEnabled: false, claimPoints: false, muteTab: true };
  var raidHits = 0;
  var offlineHits = 0;
  var endedSentForUrl = null;
  var tick = 0;
  var enteredAt = Date.now();
  var autoMessageAttemptedUrl = null;
  var lastPointsClaimAt = 0;
  var qualityRestoreTimer = null;

  var RAID_PATTERNS = [
    /est[áa]\s+(fazendo\s+)?(uma\s+)?raid/i,
    /\bis\s+raiding\b/i,
    /\braid\s+(para|to)\b/i,
    /invadindo\s+(o\s+canal|com\s+\d)/i,
    /participe\s+da\s+raid/i,
    /join(ing)?\s+the\s+raid/i,
    /enviando\s+(voc[êe]|voce)\s+para/i,
    /sending\s+you\s+to/i
  ];

  var OFFLINE_PATTERNS = [
    /est[áa]\s+offline/i,
    /\bis\s+offline\b/i,
    /transmiss[ãa]o\s+encerrada/i,
    /live\s+encerrada/i,
    /stream\s+(has\s+)?ended/i,
    /canal\s+est[áa]\s+offline/i
  ];

  function sendMessage(message, callback) {
    try {
      chrome.runtime.sendMessage(message, function (response) {
        if (chrome.runtime.lastError) return;
        if (callback) callback(response);
      });
    } catch (e) { /* extensão recarregada */ }
  }

  /*
   * Conta da Twitch já logada neste navegador: o cookie "login" guarda
   * só o nome de usuário (não é senha nem token). Lemos apenas ele,
   * para o painel mostrar como quem o lurk está contando.
   */
  function detectTwitchLogin() {
    if (!/(^|\.)twitch\.tv$/.test(location.hostname)) return null;
    var match = document.cookie.match(/(?:^|;\s*)login=([^;]+)/);
    if (!match) return null;
    try {
      var login = decodeURIComponent(match[1]).toLowerCase();
      return /^[a-z0-9][a-z0-9_]{1,24}$/.test(login) ? login : null;
    } catch (e) {
      return null;
    }
  }

  /* ---------- qualidade mínima ---------- */

  function qualitySessionActive() {
    try { return sessionStorage.getItem('lurk-quality-active') === '1'; }
    catch (e) { return false; }
  }

  function restoreQualityPreference() {
    try {
      var prev = sessionStorage.getItem('lurk-quality-prev');
      if (prev) localStorage.setItem('video-quality', prev);
      else localStorage.removeItem('video-quality');
    } catch (e) { /* ignora */ }
  }

  function clearQualitySession() {
    if (!qualitySessionActive()) return;
    restoreQualityPreference();
    try {
      sessionStorage.removeItem('lurk-quality-active');
      sessionStorage.removeItem('lurk-quality-prev');
    } catch (e) { /* ignora */ }
  }

  // Depois que o player já leu o 160p, devolve a preferência anterior
  // para as outras abas não herdarem a qualidade mínima.
  function scheduleQualityRestore() {
    if (!qualitySessionActive() || qualityRestoreTimer) return;
    qualityRestoreTimer = setTimeout(function () {
      qualityRestoreTimer = null;
      if (qualitySessionActive()) restoreQualityPreference();
    }, 20000);
  }

  function reapplyMinQuality() {
    if (!qualitySessionActive() || !flags.minQuality) return;
    try {
      localStorage.setItem('video-quality', JSON.stringify({ default: '160p30' }));
    } catch (e) { /* ignora */ }
    scheduleQualityRestore();
  }

  /* ---------- player ---------- */

  function playerText() {
    var selectors = [
      '[data-a-target="video-player"]',
      '.video-player__container',
      '[data-a-target="player-overlay-click-handler"]',
      '#video-player'
      // Sem fallback para <main>: título/painéis do canal podem conter
      // as palavras "raid"/"offline" e disparar troca falsa. O chat fica
      // fora do player, então ninguém escrever "raid" no chat dispara
      // troca. Se o player não for encontrado, quem decide é a
      // verificação de status + mudança de URL.
    ];
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el && el.textContent) return el.textContent.slice(0, 2000);
    }
    return '';
  }

  function matchesAny(patterns, text) {
    return patterns.some(function (p) { return p.test(text); });
  }

  function realHidden() {
    // quality.js mascara document.hidden para a Twitch carregar o
    // player em segundo plano; a visibilidade real fica guardada.
    if (typeof window.__autolurkRealHidden === 'boolean' && !document.hasFocus()) {
      return true;
    }
    return document.hidden && !document.hasFocus();
  }

  function keepPlaying() {
    // Só força o play com a aba em segundo plano. Se você trouxe a aba
    // para a frente e pausou, respeitamos sua pausa.
    if (!realHidden()) return;
    var gate = document.querySelector(
      '[data-a-target="player-overlay-mature-accept"], ' +
      'button[data-a-target="content-classification-gate-overlay-start-watching-button"]'
    );
    if (gate) gate.click();

    var video = document.querySelector('video');
    // Raid/troca de live pode desmutar o player: garante o mudo aqui
    // também (só com a aba em segundo plano; na frente, você manda).
    if (video && flags.muteTab && !video.muted) video.muted = true;
    if (video && video.paused && !video.ended) {
      var playPromise = video.play();
      if (playPromise && playPromise.catch) playPromise.catch(function () {});
      // Se o play direto for recusado, clica no botão de play do player.
      var playBtn = document.querySelector(
        '[data-a-target="player-play-pause-button"], ' +
        'button[aria-label="Play"], button[aria-label="Reproduzir"]'
      );
      if (playBtn) playBtn.click();
    }
  }

  function sendEnded(reason) {
    if (endedSentForUrl === location.href) return;
    endedSentForUrl = location.href;
    sendMessage({ type: 'stream-ended', reason: reason, url: location.href });
  }

  function checkPlayer() {
    // Mesmo antes de o heartbeat confirmar que esta é a aba de lurk,
    // se a sessão de qualidade mínima está ativa, esta aba nasceu como
    // lurk: garante o mudo já, sem esperar a confirmação.
    if (!managed) {
      if (qualitySessionActive()) keepPlaying();
      return;
    }
    keepPlaying();
    // Varredura de texto do player só a cada 10s (tick par): raid também
    // é detectada pela mudança de URL, e offline pela verificação de
    // status. Menos CPU na aba de lurk.
    if (tick % 2 !== 0) return;

    var text = playerText();
    if (!text) return;

    if (matchesAny(RAID_PATTERNS, text)) {
      raidHits += 1;
      offlineHits = 0;
      if (raidHits >= 2) sendEnded('raid');
      return;
    }
    raidHits = 0;

    if (matchesAny(OFFLINE_PATTERNS, text)) {
      offlineHits += 1;
      // 3 confirmações seguidas (15s) para não trocar por um piscar
      // de tela, anúncio ou buffering.
      if (offlineHits >= 3) sendEnded('offline');
      return;
    }
    offlineHits = 0;
  }

  /* ---------- bônus de pontos do canal ---------- */

  function findPointsClaimButton() {
    var selectors = [
      '[aria-label="Claim Bonus"]',
      '[aria-label="Resgatar bônus"]',
      '[aria-label="Resgatar Bônus"]',
      '.claimable-bonus__icon'
    ];
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el) return el.closest('button') || el;
    }
    // Fallback por rótulo acessível dentro do resumo de pontos.
    var summary = document.querySelector(
      '[data-test-selector="community-points-summary"], .community-points-summary'
    );
    if (summary) {
      var buttons = summary.querySelectorAll('button[aria-label]');
      for (var j = 0; j < buttons.length; j++) {
        if (/claim bonus|resgatar b[ôo]nus/i.test(buttons[j].getAttribute('aria-label'))) {
          return buttons[j];
        }
      }
    }
    return null;
  }

  function checkPointsBonus() {
    if (!managed || !flags.claimPoints) return;
    if (Date.now() - lastPointsClaimAt < 60000) return;
    var button = findPointsClaimButton();
    if (!button || button.disabled) return;
    // O bônus costuma ser de 50 pontos (pode variar para inscritos);
    // tenta ler o valor do botão/resumo antes de clicar.
    var label = (button.getAttribute('aria-label') || '') + ' ' +
      (button.textContent || '');
    var match = label.match(/\+?\s*(\d{2,4})\s*(pontos|points)?/i);
    var amount = match ? parseInt(match[1], 10) : 50;
    if (!(amount > 0 && amount <= 1000)) amount = 50;
    lastPointsClaimAt = Date.now();
    button.click();
    sendMessage({ type: 'points-claimed', amount: amount, url: location.href });
  }

  /* ---------- mensagem automática no chat ---------- */

  function findChatInput() {
    var selectors = [
      '[data-a-target="chat-input"] [contenteditable="true"]',
      '.chat-wysiwyg-input__editor [contenteditable="true"]',
      '.chat-wysiwyg-input__box [contenteditable="true"]',
      '[data-a-target="chat-input-textarea"]',
      'textarea[data-a-target="chat-input"]',
      '[contenteditable="true"][data-a-target*="chat" i]',
      'textarea[placeholder*="chat" i]'
    ];
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el) return el;
    }
    var wrapper = document.querySelector('[data-a-target="chat-input"]');
    if (wrapper) {
      if (wrapper.isContentEditable || 'value' in wrapper) return wrapper;
      return wrapper.querySelector('[contenteditable="true"], textarea, input');
    }
    return null;
  }

  function chatInputText(input) {
    if (!input) return '';
    var text = ('value' in input ? input.value : input.textContent) || '';
    return text.replace(/[​﻿]/g, '');
  }

  function focusChatInput(input) {
    try { input.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (type) {
      try {
        input.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
      } catch (e) {}
    });
    input.focus();
    // Coloca o cursor no editor (Slate precisa de seleção válida).
    try {
      var selection = window.getSelection();
      var range = document.createRange();
      range.selectNodeContents(input);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    } catch (e) { /* sem seleção: as estratégias abaixo ainda tentam */ }
  }

  function clearChatInput(input) {
    focusChatInput(input);
    try { document.execCommand('selectAll', false, null); } catch (e) {}
    input.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true, cancelable: true, inputType: 'deleteContentBackward'
    }));
    try { document.execCommand('delete', false, null); } catch (e) {}
  }

  // Insere tentando uma estratégia por vez, ESPERANDO o editor atualizar
  // antes de conferir. Conferir na hora era o bug do "!lurk!lurk": o
  // texto ainda não aparecia, a próxima estratégia inseria de novo.
  function tryInsertStrategies(input, text, done) {
    if ('value' in input) {
      var proto = input.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
      var setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(input, text);
      input.dispatchEvent(new InputEvent('input', {
        bubbles: true, cancelable: true, inputType: 'insertText', data: text
      }));
      return done(chatInputText(input).trim() === text);
    }

    var strategies = [
      // 1) Colar simulado: o Slate respeita o evento paste.
      function () {
        var data = new DataTransfer();
        data.setData('text/plain', text);
        input.dispatchEvent(new ClipboardEvent('paste', {
          bubbles: true, cancelable: true, clipboardData: data
        }));
      },
      // 2) beforeinput, que é como o Slate recebe digitação.
      function () {
        input.dispatchEvent(new InputEvent('beforeinput', {
          bubbles: true, cancelable: true, inputType: 'insertText', data: text
        }));
      },
      // 3) execCommand (funciona quando o documento tem foco).
      function () { document.execCommand('insertText', false, text); },
      // 4) Caractere por caractere via beforeinput.
      function () {
        text.split('').forEach(function (ch) {
          input.dispatchEvent(new InputEvent('beforeinput', {
            bubbles: true, cancelable: true, inputType: 'insertText', data: ch
          }));
        });
      }
    ];

    var index = 0;
    (function next() {
      var current = chatInputText(input).trim();
      if (current === text) return done(true);
      if (current) {
        // Algo já foi inserido (certo ou duplicado): não insere mais nada.
        // Se duplicou, limpa e recomeça uma única vez.
        if (current.indexOf(text) !== -1 && !next.cleaned) {
          next.cleaned = true;
          clearChatInput(input);
          return setTimeout(function () {
            if (chatInputText(input).trim()) return done(false);
            index = 0;
            next();
          }, 400);
        }
        return done(false);
      }
      if (index >= strategies.length) return done(false);
      try { strategies[index](); } catch (e) { /* tenta a próxima */ }
      index += 1;
      setTimeout(next, 350);
    })();
  }

  function sendChatMessage(text, done) {
    var attempts = 0;

    function attempt() {
      attempts += 1;
      var input = findChatInput();
      if (!input || input.disabled || input.readOnly) {
        return done(false, 'campo de chat não encontrado');
      }
      // Nunca apaga o que você estiver digitando.
      if (chatInputText(input).trim()) return done(false, 'você estava digitando');

      focusChatInput(input);
      tryInsertStrategies(input, text, function (inserted) {
        if (!inserted) {
          if (attempts < 2) return setTimeout(attempt, 3000);
          return done(false, 'não consegui escrever no chat');
        }
        // Última conferência antes de enviar: exatamente a mensagem, uma vez.
        if (chatInputText(findChatInput()).trim() !== text) {
          if (attempts < 2) {
            var current = findChatInput();
            if (current) clearChatInput(current);
            return setTimeout(attempt, 3000);
          }
          return done(false, 'o chat ficou com texto diferente do esperado');
        }
        setTimeout(function () {
          var sendButton = document.querySelector('[data-a-target="chat-send-button"]');
          if (sendButton && !sendButton.disabled) {
            sendButton.click();
          } else {
            ['keydown', 'keypress', 'keyup'].forEach(function (type) {
              input.dispatchEvent(new KeyboardEvent(type, {
                key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true
              }));
            });
          }
          setTimeout(function () {
            var cleared = !chatInputText(findChatInput()).trim();
            if (cleared) return done(true, '');
            if (attempts < 2) {
              var current = findChatInput();
              if (current && chatInputText(current).trim() === text) {
                clearChatInput(current);
              }
              return setTimeout(attempt, 3000);
            }
            done(false, 'o chat não aceitou o envio');
          }, 1500);
        }, 500);
      });
    }

    attempt();
  }

  function checkAutoMessage() {
    if (!managed || !flags.autoMessageEnabled) return;
    if (autoMessageAttemptedUrl === location.href) return;
    // Espera o chat carregar e a live estabilizar.
    if (Date.now() - enteredAt < 15000) return;
    var input = findChatInput();
    if (!input) return; // tenta de novo no próximo tick
    autoMessageAttemptedUrl = location.href;
    if (chatInputText(input).trim()) return; // você está digitando: não mexe

    sendMessage({ type: 'auto-message-request', url: location.href }, function (decision) {
      if (!decision || !decision.send) return;
      sendChatMessage(decision.text, function (ok, detail) {
        sendMessage({ type: 'auto-message-result', ok: !!ok, detail: detail || '' });
      });
    });
  }

  /* ---------- abas auxiliares ---------- */

  function runImportFollows() {
    var collected = new Set();
    var onlineCollected = new Set();
    var stableRounds = 0;
    var rounds = 0;
    var startedAt = Date.now();

    function addLinks(scope, selector) {
      if (!scope) return;
      scope.querySelectorAll(selector).forEach(function (a) {
        if (!a.href) return;
        collected.add(a.href);
        // A própria página já marca quem está ao vivo (selo AO VIVO,
        // contagem de espectadores): ler daqui evita consultar canal
        // por canal num serviço externo.
        var label = (a.getAttribute('aria-label') || '') + ' ' + (a.textContent || '');
        if (/ao vivo|live now|assistindo|watching|espectadores|viewers/i.test(label) ||
            a.querySelector('[data-test-selector="live-indicator"], .live-indicator')) {
          onlineCollected.add(a.href);
        }
      });
    }

    function expandFollowedList() {
      var buttons = document.querySelectorAll(
        '.side-nav-show-more-toggle__button > button, ' +
        '[data-a-target="side-nav-show-more-button"], ' +
        '[data-test-selector="side-nav-followed-channels"] button'
      );
      buttons.forEach(function (b) {
        if (/mostrar mais|show more|ver mais|view more/i.test(b.textContent || '')) {
          b.click();
        }
      });
      // Rola a barra lateral e a página para carregar o restante.
      var sideNav = document.querySelector(
        '[data-test-selector="side-nav"], #sideNav, .side-nav'
      );
      if (sideNav) sideNav.scrollTop = sideNav.scrollHeight;
      window.scrollTo(0, document.body.scrollHeight);
    }

    function collect() {
      // Fonte principal: links marcados pela própria Twitch como
      // canais seguidos na barra lateral.
      addLinks(document, 'a[data-test-selector="followed-channel"]');
      addLinks(
        document.querySelector('[data-test-selector="side-nav-followed-channels"]'),
        'a[href]'
      );
      // Depois de 20s sem achar nada na barra lateral, usa os cards da
      // página de seguidos como reserva (você confere a lista no painel
      // antes de adicionar).
      if (!collected.size && Date.now() - startedAt > 8000) {
        addLinks(document, 'main a[data-a-target="preview-card-channel-link"]');
        addLinks(document, 'main a[href^="/"]');
      }
      expandFollowedList();
    }

    var timer = setInterval(function () {
      rounds += 1;
      var before = collected.size;
      collect();
      if (collected.size === before) stableRounds += 1;
      else stableRounds = 0;

      var elapsed = Date.now() - startedAt;
      var done = (collected.size > 0 && stableRounds >= 3 && elapsed > 2500) ||
        elapsed > 25000;
      if (done) {
        clearInterval(timer);
        sendMessage({
          type: 'import-follows-result',
          hrefs: Array.from(collected).slice(0, 1000),
          onlineHrefs: Array.from(onlineCollected).slice(0, 1000)
        });
      }
    }, 600);
    collect();
  }

  function findDropClaimButtons() {
    var buttons = [];
    document.querySelectorAll('button').forEach(function (b) {
      var text = (b.textContent || '').trim();
      if (/^(claim|resgatar)$/i.test(text) && !b.disabled) buttons.push(b);
    });
    return buttons;
  }

  function runDropsCheck(autoClaim) {
    var rounds = 0;
    var timer = setInterval(function () {
      rounds += 1;
      var buttons = findDropClaimButtons();
      // Espera a página carregar (ou desiste depois de ~15s).
      if (!buttons.length && rounds < 6 && !/drops|invent/i.test(document.body.textContent || '')) {
        return;
      }
      clearInterval(timer);
      var claimable = buttons.length;
      if (!autoClaim || !claimable) {
        sendMessage({ type: 'drops-result', claimable: claimable, claimed: 0 });
        return;
      }
      var claimed = 0;
      (function clickNext(index) {
        if (index >= buttons.length) {
          setTimeout(function () {
            sendMessage({
              type: 'drops-result',
              claimable: findDropClaimButtons().length,
              claimed: claimed
            });
          }, 1000);
          return;
        }
        try {
          buttons[index].click();
          claimed += 1;
        } catch (e) { /* botão sumiu: segue */ }
        setTimeout(function () { clickNext(index + 1); }, 800);
      })(0);
    }, 2500);
  }

  /* ---------- heartbeat / ciclo ---------- */

  function playerState() {
    var video = document.querySelector('video');
    if (!video) return { exists: false };
    return {
      exists: true,
      paused: !!video.paused,
      muted: !!video.muted,
      currentTime: Math.round(video.currentTime || 0),
      readyState: video.readyState,
      width: video.videoWidth || 0
    };
  }

  function heartbeat() {
    sendMessage(
      { type: 'heartbeat', url: location.href, twitchLogin: detectTwitchLogin(), player: playerState() },
      function (response) {
        managed = !!(response && response.managed && response.enabled);
        if (response) {
          flags.minQuality = response.minQuality !== false;
          flags.autoMessageEnabled = !!response.autoMessageEnabled;
          flags.claimPoints = !!response.claimPoints;
          flags.muteTab = response.muteTab !== false;
        }
        if (!managed || !flags.minQuality) clearQualitySession();
        else scheduleQualityRestore();
        if (!managed) {
          raidHits = 0;
          offlineHits = 0;
        }
      }
    );
  }

  var hash = location.hash || '';
  if (hash.indexOf('lurk-import-follows') !== -1) {
    runImportFollows();
    return;
  }
  if (hash.indexOf('lurk-drops-') !== -1) {
    runDropsCheck(hash.indexOf('lurk-drops-claim') !== -1);
    return;
  }

  var lastUrl = location.href;
  setInterval(function () {
    tick += 1;
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      enteredAt = Date.now();
      raidHits = 0;
      offlineHits = 0;
      endedSentForUrl = null;
      reapplyMinQuality();
      heartbeat();
    }
    if (managed || qualitySessionActive()) checkPlayer();
    // Bônus aparece de tempos em tempos: conferir a cada 30s basta e
    // economiza varreduras no DOM da página da Twitch.
    if (tick % 6 === 0) checkPointsBonus();
    checkAutoMessage();   // mensagem ao entrar, se ativada
    // Aba de lurk: heartbeat a cada 15s. Outras abas da Twitch/Kick:
    // só a cada 60s, para não acordar a extensão à toa.
    if (managed ? tick % 3 === 0 : tick % 60 === 0) heartbeat();
  }, 5000);

  var login = detectTwitchLogin();
  if (login) sendMessage({ type: 'account-detected', login: login });
  scheduleQualityRestore();
  heartbeat();

  // Logo depois de abrir/trocar de live, confere o play a cada 2s
  // durante o primeiro minuto, para a live não ficar parada esperando
  // você clicar na aba. Depois volta ao ciclo normal de 5s.
  var fastRounds = 0;
  var fastTimer = setInterval(function () {
    fastRounds += 1;
    if (fastRounds > 30) { clearInterval(fastTimer); return; }
    if (managed || qualitySessionActive()) keepPlaying();
  }, 2000);
})();
