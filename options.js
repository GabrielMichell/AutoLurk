(function () {
  'use strict';
  var L = window.LurkLogic;

  var els = {
    toggle: document.getElementById('toggle-btn'),
    check: document.getElementById('check-btn'),
    openCurrent: document.getElementById('open-current-btn'),
    dot: document.getElementById('status-dot'),
    status: document.getElementById('status-message'),
    statFavorites: document.getElementById('stat-favorites'),
    statOnline: document.getElementById('stat-online'),
    statNext: document.getElementById('stat-next-check'),
    statPlayer: document.getElementById('stat-player'),
    livePanel: document.getElementById('live-panel'),
    updateBanner: document.getElementById('update-banner'),
    updateText: document.getElementById('update-text'),
    updateLink: document.getElementById('update-link'),
    liveFrameWrap: document.getElementById('live-frame-wrap'),
    onlineSummary: document.getElementById('online-summary'),
    offlineSummary: document.getElementById('offline-summary'),
    grid: document.getElementById('favorites-grid'),
    favoritesToggleAll: document.getElementById('favorites-toggle-all'),
    empty: document.getElementById('empty-state'),
    addForm: document.getElementById('add-form'),
    channel: document.getElementById('channel-input'),
    addError: document.getElementById('add-error'),
    bulkInput: document.getElementById('bulk-input'),
    bulkBtn: document.getElementById('bulk-btn'),
    platformTwitch: document.getElementById('platform-twitch'),
    platformKick: document.getElementById('platform-kick'),
    accountAvatar: document.getElementById('account-avatar'),
    accountName: document.getElementById('account-name'),
    accountDetail: document.getElementById('account-detail'),
    accountHelp: document.getElementById('account-help'),
    openTwitch: document.getElementById('open-twitch-btn'),
    upgrade: document.getElementById('opt-upgrade'),
    mute: document.getElementById('opt-mute'),
    pin: document.getElementById('opt-pin'),
    notify: document.getElementById('opt-notify'),
    previews: document.getElementById('opt-previews'),
    minQuality: document.getElementById('opt-min-quality'),
    autoMessage: document.getElementById('opt-auto-message'),
    autoMessageText: document.getElementById('opt-auto-message-text'),
    claimPoints: document.getElementById('opt-claim-points'),
    dropsNotify: document.getElementById('opt-drops-notify'),
    dropsAutoClaim: document.getElementById('opt-drops-auto-claim'),
    autoEconomy: document.getElementById('opt-auto-economy'),
    interval: document.getElementById('opt-interval'),
    importFollowsBtn: document.getElementById('import-follows-btn'),
    exportBackupBtn: document.getElementById('export-backup-btn'),
    importBackupBtn: document.getElementById('import-backup-btn'),
    importBackupFile: document.getElementById('import-backup-file'),
    dropsCheckBtn: document.getElementById('drops-check-btn'),
    importStatus: document.getElementById('import-status'),
    importCandidates: document.getElementById('import-candidates'),
    importList: document.getElementById('import-list'),
    importSelectAll: document.getElementById('import-select-all'),
    importSelectNone: document.getElementById('import-select-none'),
    importAddBtn: document.getElementById('import-add-btn'),
    importCancelBtn: document.getElementById('import-cancel-btn'),
    importToggleAll: document.getElementById('import-toggle-all'),
    statsSummary: document.getElementById('stats-summary'),
    statsList: document.getElementById('stats-list'),
    historyList: document.getElementById('history-list'),
    lastCheck: document.getElementById('last-check')
  };

  var platform = 'twitch';
  var filterPlatforms = { twitch: true };
  var currentState = null;
  var pendingState = null;
  var dragKey = null;

  function send(message) {
    return chrome.runtime.sendMessage(message).then(function (state) {
      if (state && !state.error && state.favorites) render(state);
      return state;
    }).catch(function () { return null; });
  }

  function avatarUrlFor(fav, state) {
    var st = state.runtime.statuses[L.channelKey(fav)];
    return fav.avatarUrl || (st && st.avatarUrl) || null;
  }

  function thumbnailUrlFor(fav, state) {
    if (!state.settings.showPreviews) return null;
    var st = state.runtime.statuses[L.channelKey(fav)];
    if (!st || st.online !== true) return null;
    // Prévia pública da Twitch, atualizada no máximo 1x por minuto e
    // só com este painel visível (ver render()).
    var minute = Math.floor((state.runtime.lastCheckAt || Date.now()) / 60000);
    return 'https://static-cdn.jtvnw.net/previews-ttv/live_user_' +
      encodeURIComponent(fav.channel) + '-440x248.jpg?t=' + minute;
  }

  function makeAvatar(fav, state, className) {
    var url = avatarUrlFor(fav, state);
    if (url) {
      var img = document.createElement('img');
      img.className = className;
      img.src = url;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', function () {
        img.replaceWith(makeInitial(fav, className));
      });
      return img;
    }
    return makeInitial(fav, className);
  }

  function makeInitial(fav, className) {
    var span = document.createElement('span');
    span.className = className + ' fav-avatar-initial';
    span.textContent = fav.channel.charAt(0);
    return span;
  }

  function statusInfo(fav, state) {
    var st = state.runtime.statuses[L.channelKey(fav)];
    if (!st) return { kind: 'unknown', badge: '...', detail: 'Ainda não verificado' };
    if (st.online === true) {
      return {
        kind: 'online',
        badge: 'Ao vivo',
        detail: st.detail && st.detail !== 'online' ? st.detail : 'Transmitindo agora'
      };
    }
    if (st.online === false) {
      return {
        kind: 'offline',
        badge: 'Offline',
        detail: st.detail === 'canal não encontrado'
          ? 'Canal não encontrado — confira o nome'
          : 'Offline no momento'
      };
    }
    return { kind: 'unknown', badge: 'Verificando', detail: st.detail || 'Status desconhecido' };
  }

  function renderAccount(state) {
    if (!els.accountName) return;
    var account = state.runtime.twitchAccount;
    if (account && account.login) {
      els.accountName.textContent = '@' + account.login;
      els.accountDetail.textContent = 'Twitch logada neste navegador';
      els.accountHelp.hidden = true;
      if (account.avatarUrl) {
        var img = document.createElement('img');
        img.className = 'account-avatar';
        img.id = 'account-avatar';
        img.src = account.avatarUrl;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        els.accountAvatar.replaceWith(img);
        els.accountAvatar = img;
      } else {
        els.accountAvatar.textContent = account.login.charAt(0).toUpperCase();
      }
    } else {
      els.accountName.textContent = 'Twitch não detectada';
      els.accountDetail.textContent = 'sem pedir login ou senha';
      els.accountHelp.hidden = false;
    }
  }

  function renderCard(fav, index, state) {
    var key = L.channelKey(fav);
    var info = statusInfo(fav, state);
    var isCurrent = state.settings.enabled && state.runtime.currentKey === key;
    var cooldownUntil = state.runtime.cooldownUntil[key] || 0;
    var inCooldown = cooldownUntil > Date.now() && info.kind === 'online';

    var card = document.createElement('article');
    card.className = 'fav-card' + (isCurrent ? ' is-current' : '') +
      (info.kind === 'offline' ? ' is-offline' : '');
    card.dataset.key = key;
    card.draggable = true;
    card.title = 'Arraste para mudar a prioridade';

    var thumb = document.createElement('div');
    thumb.className = 'thumb';
    var thumbUrl = thumbnailUrlFor(fav, state);
    if (thumbUrl) {
      var thumbImg = document.createElement('img');
      thumbImg.className = 'thumb-img';
      thumbImg.src = thumbUrl;
      thumbImg.alt = '';
      thumbImg.loading = 'lazy';
      thumbImg.decoding = 'async';
      thumbImg.referrerPolicy = 'no-referrer';
      thumbImg.addEventListener('error', function () { thumbImg.remove(); });
      thumb.appendChild(thumbImg);
    } else {
      var fallback = document.createElement('div');
      fallback.className = 'thumb-fallback';
      var url = avatarUrlFor(fav, state);
      if (url) {
        var big = document.createElement('img');
        big.src = url;
        big.alt = '';
        big.loading = 'lazy';
        big.decoding = 'async';
        big.referrerPolicy = 'no-referrer';
        big.addEventListener('error', function () {
          var initial = document.createElement('span');
          initial.className = 'initial';
          initial.textContent = fav.channel.charAt(0);
          big.replaceWith(initial);
        });
        fallback.appendChild(big);
      } else {
        var initial = document.createElement('span');
        initial.className = 'initial';
        initial.textContent = fav.channel.charAt(0);
        fallback.appendChild(initial);
      }
      thumb.appendChild(fallback);
    }

    var priority = document.createElement('span');
    priority.className = 'priority-badge';
    priority.textContent = '#' + (index + 1);
    thumb.appendChild(priority);

    var live = document.createElement('span');
    live.className = 'live-badge' + (info.kind === 'online' ? ' online' : info.kind === 'unknown' ? ' unknown' : '');
    live.textContent = info.badge;
    thumb.appendChild(live);

    if (isCurrent) {
      var current = document.createElement('span');
      current.className = 'current-badge';
      current.textContent = 'No lurk agora';
      thumb.appendChild(current);
    }
    card.appendChild(thumb);

    var body = document.createElement('div');
    body.className = 'fav-body';

    var titleRow = document.createElement('div');
    titleRow.className = 'fav-title-row';
    titleRow.appendChild(makeAvatar(fav, state, 'fav-avatar'));

    var name = document.createElement('div');
    name.className = 'fav-name';
    var strong = document.createElement('strong');
    strong.textContent = fav.channel;
    strong.title = 'Abrir canal';
    strong.addEventListener('click', function () {
      send({ type: 'open-channel', key: key });
    });
    var small = document.createElement('small');
    small.textContent = 'Prioridade ' + (index + 1);
    name.appendChild(strong);
    name.appendChild(small);
    titleRow.appendChild(name);

    var badge = document.createElement('span');
    badge.className = 'platform-badge' + (fav.platform === 'kick' ? ' kick' : '');
    badge.innerHTML = (fav.platform === 'kick'
      ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="#53fc18"><path d="M3 2h6v6h3V5h3V2h6v6h-3v3h-3v3h3v3h3v6h-6v-3h-3v-3H9v6H3V2z"/></svg> KICK'
      : '<svg width="12" height="12" viewBox="0 0 24 24" fill="#fff"><path d="M4.3 2 2 6.4v15.1h5.7V24h3.1l2.4-2.5h3.9L22 16.7V2H4.3zm15.4 13.5-2.8 2.9h-5.5l-2.3 2.4v-2.4H4.5V4.3h15.2v11.2zM16.7 7.7v5.4h-2.2V7.7h2.2zm-5.8 0v5.4H8.7V7.7h2.2z"/></svg> TWITCH');
    titleRow.appendChild(badge);
    body.appendChild(titleRow);

    var detail = document.createElement('p');
    detail.className = 'fav-detail';
    if (info.kind === 'online') {
      var dot = document.createElement('span');
      dot.className = 'dot-live';
      dot.textContent = '● ';
      detail.appendChild(dot);
    }
    detail.appendChild(document.createTextNode(info.detail));
    body.appendChild(detail);

    if (inCooldown) {
      var note = document.createElement('p');
      note.className = 'fav-note';
      note.textContent = 'Deu raid ou fechou há pouco: fora da fila até a live encerrar de verdade.';
      body.appendChild(note);
    }

    var actions = document.createElement('div');
    actions.className = 'fav-actions';
    var dragHint = document.createElement('span');
    dragHint.className = 'drag-hint';
    dragHint.textContent = '⠿ Arraste para ordenar';
    dragHint.title = 'É só mover o card na ordem que você quer: o primeiro da lista é o favorito principal.';
    actions.appendChild(dragHint);
    var spacer = document.createElement('span');
    spacer.className = 'spacer';
    actions.appendChild(spacer);
    var open = document.createElement('button');
    open.type = 'button';
    open.className = 'icon-btn';
    open.textContent = '📺 Abrir';
    open.addEventListener('click', function () {
      send({ type: 'open-channel', key: key });
    });
    actions.appendChild(open);
    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn danger';
    remove.textContent = '🗑️ Remover';
    remove.addEventListener('click', function () {
      send({ type: 'remove-favorite', key: key });
    });
    actions.appendChild(remove);
    body.appendChild(actions);

    card.appendChild(body);

    card.addEventListener('dragstart', function (event) {
      dragKey = key;
      card.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
      try { event.dataTransfer.setData('text/plain', key); } catch (e) {}
    });
    card.addEventListener('dragend', function () {
      dragKey = null;
      card.classList.remove('dragging');
      document.querySelectorAll('.drag-over').forEach(function (el) {
        el.classList.remove('drag-over');
      });
    });
    card.addEventListener('dragover', function (event) {
      if (!dragKey || dragKey === key) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      card.classList.add('drag-over');
    });
    card.addEventListener('dragleave', function () {
      card.classList.remove('drag-over');
    });
    card.addEventListener('drop', function (event) {
      event.preventDefault();
      card.classList.remove('drag-over');
      if (!dragKey || dragKey === key || !currentState) return;
      var keys = currentState.favorites.map(function (f) { return L.channelKey(f); });
      var from = keys.indexOf(dragKey);
      var to = keys.indexOf(key);
      if (from < 0 || to < 0) return;
      keys.splice(from, 1);
      keys.splice(to, 0, dragKey);
      dragKey = null;
      send({ type: 'reorder-favorites', keys: keys });
    });

    return card;
  }

  function updateCountdown() {
    if (!currentState || document.hidden) return;
    var state = currentState;
    if (!state.settings.enabled) {
      els.statNext.textContent = 'verificação pausada';
      return;
    }
    var nextAt = (state.runtime.lastCheckAt || 0) +
      (state.runtime.effectiveCheckSeconds || state.settings.checkSeconds) * 1000;
    var seconds = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000));
    var text = seconds > 0
      ? 'próxima verificação em ' + seconds + 's'
      : 'verificando...';
    if (els.statNext.textContent !== text) els.statNext.textContent = text;
  }

  var lastImportSignature = '';
  var lastStatsSignature = '';
  var lastGridSignature = '';
  var favoritesShowAll = false;
  var importShowAll = false;

  function renderImport(state) {
    if (!els.importStatus || !els.importCandidates) return;
    els.importStatus.textContent = state.runtime.importStatus || '';
    var raw = state.runtime.importCandidates;
    if (!raw || !raw.length) {
      els.importCandidates.hidden = true;
      els.importList.innerHTML = '';
      lastImportSignature = '';
      importShowAll = false;
      return;
    }
    // Candidatos novos vêm com status online; antigos eram só o nome.
    var candidates = raw.map(function (item) {
      return typeof item === 'string'
        ? { channel: item, online: null }
        : item;
    });
    var online = candidates.filter(function (c) { return c.online === true; });
    var checking = candidates.some(function (c) { return c.online === null; });
    // Enquanto confere quem está online, não mostra lista pela metade
    // (ela mudava e resetava as marcações). Depois: só os online, ou
    // só 10 se ninguém estiver online.
    var visible = checking && !importShowAll && !online.length
      ? []
      : checking && !importShowAll
        ? online
        : importShowAll
        ? candidates
        : (online.length ? online : candidates.slice(0, 10));

    var existing = new Set(state.favorites.map(function (f) { return L.channelKey(f); }));
    var signature = visible.map(function (c) {
      return c.channel + ':' + c.online;
    }).join(',') + '|' + importShowAll + '|' +
      state.favorites.map(function (f) { return L.channelKey(f); }).join(',');
    els.importCandidates.hidden = false;
    els.importToggleAll.hidden = visible.length >= candidates.length && !importShowAll;
    els.importToggleAll.textContent = importShowAll
      ? '🔴 Mostrar só os online'
      : '👀 Mostrar todos (' + candidates.length + ')';
    if (signature === lastImportSignature) return; // não reseta suas marcações
    var isNewList = lastImportSignature === '';
    lastImportSignature = signature;
    var previouslyChecked = {};
    els.importList.querySelectorAll('input[type="checkbox"]').forEach(function (box) {
      previouslyChecked[box.value] = box.checked;
    });
    els.importList.innerHTML = '';
    if (!visible.length) {
      var waiting = document.createElement('p');
      waiting.textContent = '⏳ Conferindo quem está online...';
      els.importList.appendChild(waiting);
    }
    visible.forEach(function (candidate) {
      var channel = candidate.channel;
      var already = existing.has('twitch:' + channel);
      var label = document.createElement('label');
      label.className = 'import-item' + (already ? ' is-existing' : '');
      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = channel;
      checkbox.checked = channel in previouslyChecked ? previouslyChecked[channel] : !already;
      checkbox.disabled = already;
      var name = document.createElement('span');
      name.textContent = channel +
        (candidate.online === true ? ' · ao vivo' : '') +
        (already ? ' (já é favorito)' : '');
      label.appendChild(checkbox);
      label.appendChild(name);
      els.importList.appendChild(label);
    });
    if (isNewList) {
      els.importCandidates.scrollIntoView({ block: 'center' });
    }
  }

  var EVENT_LABELS = {
    'enter': 'Entrou no lurk',
    'switch': 'Trocou de canal',
    'raid': 'Deu raid',
    'offline': 'Live fechou',
    'none-online': 'Ninguém online',
    'pause': 'Lurk pausado',
    'auto-message': 'Mensagem automática enviada',
    'auto-message-failed': 'Mensagem automática não enviada',
    'drops-ready': 'Drop pronto para resgatar',
    'drops-claimed': 'Drops resgatados'
  };

  function renderStats(state) {
    var stats = state.runtime.stats || {};
    var rows = L.aggregateStats(stats.sessions || [], stats.currentSession, Date.now());
    var bonusCount = Object.values(stats.pointsClaimed || {})
      .reduce(function (sum, n) { return sum + n; }, 0);
    var pointsTotal = stats.pointsTotalAmount || bonusCount * 50;
    var todayMs = rows.reduce(function (sum, r) { return sum + r.todayMs; }, 0);
    var totalMs = rows.reduce(function (sum, r) { return sum + r.totalMs; }, 0);

    els.statsSummary.innerHTML = '';
    [
      ['⏱️ Total de horas assistidas', L.formatDuration(totalMs)],
      ['📅 Horas de hoje', L.formatDuration(todayMs)],
      ['🎁 Total de drops resgatados', String(stats.dropsClaimed || 0)],
      ['💰 Total de pontos resgatados',
        pointsTotal.toLocaleString('pt-BR') +
        (bonusCount ? ' (' + bonusCount + (bonusCount === 1 ? ' bônus' : ' bônus') + ')' : '')]
    ].forEach(function (pair) {
      var box = document.createElement('div');
      box.className = 'stat-box';
      var value = document.createElement('strong');
      value.textContent = pair[1];
      var label = document.createElement('small');
      label.textContent = pair[0];
      box.appendChild(value);
      box.appendChild(label);
      els.statsSummary.appendChild(box);
    });

    // Estatísticas separadas por canal: cada canal com seu próprio bloco.
    els.statsList.innerHTML = '';
    var byKey = {};
    rows.forEach(function (row) { byKey[row.key] = row; });
    Object.keys(stats.pointsClaimed || {}).forEach(function (key) {
      if (!byKey[key]) byKey[key] = { key: key, todayMs: 0, weekMs: 0, totalMs: 0 };
    });
    Object.keys(stats.dropsByKey || {}).forEach(function (key) {
      if (!byKey[key]) byKey[key] = { key: key, todayMs: 0, weekMs: 0, totalMs: 0 };
    });
    var channelRows = Object.values(byKey)
      .sort(function (a, b) { return b.totalMs - a.totalMs; });

    if (!channelRows.length) {
      var empty = document.createElement('p');
      empty.className = 'hint';
      empty.textContent = 'Ainda sem tempo de lurk registrado. Inicie o lurk e volte aqui depois.';
      els.statsList.appendChild(empty);
    } else {
      var heading = document.createElement('h3');
      heading.className = 'stats-by-channel-title';
      heading.textContent = '📺 Por canal';
      els.statsList.appendChild(heading);

      var favByKey = {};
      state.favorites.forEach(function (fav) { favByKey[L.channelKey(fav)] = fav; });
      var max = channelRows[0].totalMs || 1;

      channelRows.forEach(function (row) {
        var parts = row.key.split(':');
        var platform = parts[0];
        var channel = parts.slice(1).join(':');
        var fav = favByKey[row.key];
        var bonus = (stats.pointsClaimed || {})[row.key] || 0;
        var points = (stats.pointsAmountByKey || {})[row.key] || bonus * 50;
        var drops = (stats.dropsByKey || {})[row.key] || 0;
        var isCurrent = state.runtime.currentKey === row.key &&
          state.settings.enabled;

        var card = document.createElement('div');
        card.className = 'channel-stats';

        var head = document.createElement('div');
        head.className = 'channel-stats-head';
        if (fav && fav.avatarUrl) {
          var img = document.createElement('img');
          img.className = 'channel-stats-avatar';
          img.src = fav.avatarUrl;
          img.alt = '';
          img.loading = 'lazy';
          img.decoding = 'async';
          head.appendChild(img);
        } else {
          var initial = document.createElement('span');
          initial.className = 'channel-stats-avatar channel-stats-initial';
          initial.textContent = channel.slice(0, 1).toUpperCase();
          head.appendChild(initial);
        }
        var title = document.createElement('strong');
        title.textContent = channel;
        head.appendChild(title);
        var badge = document.createElement('span');
        badge.className = 'platform-badge' + (platform === 'kick' ? ' kick' : '');
        badge.textContent = platform;
        head.appendChild(badge);
        if (isCurrent) {
          var live = document.createElement('span');
          live.className = 'pill pill-live';
          live.textContent = '🔴 no lurk agora';
          head.appendChild(live);
        }
        card.appendChild(head);

        var bar = document.createElement('span');
        bar.className = 'stats-bar';
        var fill = document.createElement('span');
        fill.style.width = Math.max(2, Math.round(row.totalMs / max * 100)) + '%';
        bar.appendChild(fill);
        card.appendChild(bar);

        var grid = document.createElement('div');
        grid.className = 'channel-stats-grid';
        [
          ['⏱️ Total assistido', L.formatDuration(row.totalMs)],
          ['📅 Hoje', L.formatDuration(row.todayMs)],
          ['🗓️ Últimos 7 dias', L.formatDuration(row.weekMs)],
          ['💰 Pontos resgatados',
            points.toLocaleString('pt-BR') +
            (bonus ? ' (' + bonus + (bonus === 1 ? ' bônus' : ' bônus') + ')' : '')],
          ['🎁 Drops resgatados', String(drops)]
        ].forEach(function (pair) {
          var box = document.createElement('div');
          box.className = 'stat-box stat-box-small';
          var value = document.createElement('strong');
          value.textContent = pair[1];
          var label = document.createElement('small');
          label.textContent = pair[0];
          box.appendChild(value);
          box.appendChild(label);
          grid.appendChild(box);
        });
        card.appendChild(grid);
        els.statsList.appendChild(card);
      });

      var attributedDrops = Object.values(stats.dropsByKey || {})
        .reduce(function (sum, n) { return sum + n; }, 0);
      var unattributed = (stats.dropsClaimed || 0) - attributedDrops;
      if (unattributed > 0) {
        var note = document.createElement('p');
        note.className = 'hint';
        note.textContent = unattributed + ' drop(s) resgatado(s) antes desta ' +
          'separação por canal ficam só no total geral acima. Os próximos ' +
          'entram no canal que estiver em lurk.';
        els.statsList.appendChild(note);
      }
    }

    els.historyList.innerHTML = '';
    var events = (stats.events || []).slice(-15).reverse();
    if (!events.length) {
      var li = document.createElement('li');
      li.textContent = 'Nenhum evento ainda.';
      els.historyList.appendChild(li);
    }
    events.forEach(function (event) {
      var item = document.createElement('li');
      var when = new Date(event.at).toLocaleString('pt-BR', {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
      });
      var channel = event.key ? ' — ' + event.key.split(':').slice(1).join(':') : '';
      item.textContent = when + ' · ' + (EVENT_LABELS[event.type] || event.type) + channel +
        (event.detail ? ' (' + event.detail + ')' : '');
      els.historyList.appendChild(item);
    });
  }

  function render(state) {
    currentState = state;
    // Painel escondido não renderiza nem carrega prévias: economia de PC.
    if (document.hidden) {
      pendingState = state;
      return;
    }
    pendingState = null;

    var enabled = state.settings.enabled;
    var onlineCount = state.favorites.filter(function (fav) {
      var st = state.runtime.statuses[L.channelKey(fav)];
      return st && st.online === true;
    }).length;

    els.dot.className = 'status-dot ' +
      (!enabled ? 'dot-off' : state.runtime.currentKey ? 'dot-on' : 'dot-waiting');
    els.status.textContent = state.runtime.statusMessage || '';
    els.toggle.textContent = enabled ? '⏹️ Parar lurk' : '▶️ Iniciar lurk';
    els.toggle.classList.toggle('btn-stop', enabled);
    els.toggle.classList.toggle('btn-start', !enabled);
    els.statFavorites.textContent = state.favorites.length +
      (state.favorites.length === 1 ? ' favorito' : ' favoritos');
    els.statOnline.textContent = onlineCount + ' online agora';
    var ps = state.runtime.playerStatus;
    if (!enabled || !state.runtime.currentKey) {
      els.statPlayer.textContent = 'player: —';
    } else if (!ps || Date.now() - (ps.at || 0) > 45000) {
      els.statPlayer.textContent = '📺 player: sem sinal ainda';
    } else if (!ps.exists) {
      els.statPlayer.textContent = '📺 player: carregando...';
    } else if (ps.paused) {
      els.statPlayer.textContent = '⏸️ player pausado';
    } else if (ps.advancing) {
      els.statPlayer.textContent = '▶️ player tocando' + (ps.muted ? ' (mutado)' : ' (com som!)') +
        (ps.width ? ' · ' + ps.width + 'px' : '');
    } else {
      els.statPlayer.textContent = '▶️ player aberto, conferindo...';
    }
    els.onlineSummary.textContent = onlineCount > 0
      ? onlineCount + ' ao vivo'
      : 'ninguém ao vivo';
    els.onlineSummary.className = 'pill' + (onlineCount > 0 ? ' pill-live' : ' pill-muted');
    if (els.offlineSummary) els.offlineSummary.textContent =
      Math.max(0, state.favorites.length - onlineCount) + ' offline';
    els.openCurrent.hidden = !(enabled && state.runtime.currentKey);
    // Live dentro do painel: página real da Twitch embutida, mutada.
    var liveKey = enabled ? state.runtime.currentKey : null;
    var livePlatform = liveKey ? liveKey.split(':')[0] : null;
    var liveChannel = liveKey ? liveKey.slice(livePlatform.length + 1) : null;
    els.livePanel.hidden = !liveChannel;
    if (liveChannel && els.liveFrameWrap.dataset.channel !== liveChannel) {
      els.liveFrameWrap.dataset.channel = liveChannel;
      els.liveFrameWrap.innerHTML = '<iframe title="Live no lurk (mutada)" ' +
        'src="' + (livePlatform === 'kick'
          ? 'https://kick.com/' + encodeURIComponent(liveChannel)
          : 'https://www.twitch.tv/' + encodeURIComponent(liveChannel) + '#lurk-favoritos') +
        '" allow="autoplay; encrypted-media; fullscreen" ' +
        'style="width:100%;height:420px;border:0;border-radius:12px"></iframe>';
    }
    if (!liveChannel) {
      els.liveFrameWrap.dataset.channel = '';
      els.liveFrameWrap.innerHTML = '';
    }
    els.lastCheck.textContent = state.runtime.lastCheckAt
      ? 'Última verificação: ' + new Date(state.runtime.lastCheckAt).toLocaleTimeString('pt-BR') +
        ' · A aba de lurk trabalha em segundo plano e nunca é trazida para a frente.'
      : '';

    els.upgrade.checked = !!state.settings.upgradePriority;
    els.mute.checked = !!state.settings.muteTab;
    els.pin.checked = !!state.settings.pinTab;
    els.notify.checked = !!state.settings.notify;
    els.previews.checked = !!state.settings.showPreviews;
    els.minQuality.checked = state.settings.minQuality !== false;
    els.autoMessage.checked = !!state.settings.autoMessageEnabled;
    if (document.activeElement !== els.autoMessageText) {
      els.autoMessageText.value = state.settings.autoMessageText || '';
    }
    els.claimPoints.checked = !!state.settings.claimPoints;
    els.dropsNotify.checked = !!state.settings.dropsNotify;
    els.dropsAutoClaim.checked = !!state.settings.dropsAutoClaim;
    els.autoEconomy.checked = state.settings.autoEconomy !== false;
    els.interval.value = String(state.settings.checkSeconds);

    renderAccount(state);
    renderImport(state);

    // Só reconstrói estatísticas/cards quando algo relevante muda:
    // o painel aberto não fica redesenhando (nem recarregando imagens)
    // a cada verificação.
    var stats = state.runtime.stats || {};
    var statsSignature = [
      (stats.sessions || []).length,
      stats.currentSession ? stats.currentSession.key : '',
      stats.currentSession ? Math.floor(Date.now() / 60000) : 0,
      (stats.events || []).length,
      stats.events && stats.events.length ? stats.events[stats.events.length - 1].at : 0,
      stats.pointsTotalAmount || 0,
      stats.dropsClaimed || 0,
      JSON.stringify(stats.dropsByKey || {})
    ].join('|');
    if (statsSignature !== lastStatsSignature) {
      lastStatsSignature = statsSignature;
      renderStats(state);
    }

    els.empty.hidden = state.favorites.length > 0;
    var gridSignature = state.favorites.map(function (fav) {
      var key = L.channelKey(fav);
      var st = state.runtime.statuses[key] || {};
      return key + ':' + st.online + ':' + (st.detail || '') + ':' +
        (fav.avatarUrl || '') + ':' +
        (state.runtime.cooldownUntil[key] > Date.now() ? 'cd' : '');
    }).join(',') + '|' + state.runtime.currentKey + '|' +
      state.settings.showPreviews + '|' + state.settings.enabled + '|' + favoritesShowAll + '|' + filterPlatforms.twitch + '|' + Math.floor((state.runtime.lastCheckAt || 0) / 60000);
    if (gridSignature !== lastGridSignature) {
      lastGridSignature = gridSignature;
      els.grid.innerHTML = '';
      // Só os 10 primeiros favoritos aparecendo (botão mostra o resto).
      var filtered = state.favorites.filter(function (fav) {
        return filterPlatforms[fav.platform];
      });
      var visibleFavorites = favoritesShowAll ? filtered : filtered.slice(0, 10);
      visibleFavorites.forEach(function (fav) {
        els.grid.appendChild(renderCard(fav, state.favorites.indexOf(fav), state));
      });
    }
    els.favoritesToggleAll.hidden = state.favorites.length <= 10;
    els.favoritesToggleAll.textContent = favoritesShowAll
      ? '⭐ Mostrar só os 10 primeiros'
      : '👀 Mostrar todos (' + state.favorites.length + ')';

    updateCountdown();
  }


  els.toggle.addEventListener('click', function () {
    if (!currentState) return;
    els.toggle.disabled = true;
    send({ type: currentState.settings.enabled ? 'stop' : 'start' })
      .finally(function () { els.toggle.disabled = false; });
  });

  els.check.addEventListener('click', function () {
    els.check.disabled = true;
    els.check.textContent = '🔍 Verificando...';
    send({ type: 'evaluate-now' }).finally(function () {
      els.check.disabled = false;
      els.check.textContent = '🔍 Verificar agora';
    });
  });

  els.openCurrent.addEventListener('click', function () {
    if (currentState && currentState.runtime.currentKey) {
      send({ type: 'open-channel', key: currentState.runtime.currentKey });
    }
  });

  els.openTwitch.addEventListener('click', function () {
    window.open('https://www.twitch.tv', '_blank');
  });

  els.addForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var fav = L.parseFavoriteInput(els.channel.value, platform);
    if (!fav) {
      els.addError.hidden = false;
      els.addError.textContent = 'Não reconheci esse canal. Cole o link da live ou digite só o nome do canal.';
      return;
    }
    els.addError.hidden = true;
    els.channel.value = '';
    send({ type: 'add-favorites', items: [fav] }).then(function () {
      els.channel.focus();
    });
  });

  if (els.bulkBtn) els.bulkBtn.addEventListener('click', function () {
    var lines = els.bulkInput.value.split('\n')
      .map(function (s) { return s.trim(); }).filter(Boolean);
    var items = [];
    var invalid = [];
    lines.forEach(function (line) {
      var fav = L.parseFavoriteInput(line, platform);
      if (fav) items.push(fav);
      else invalid.push(line);
    });
    if (!items.length) {
      els.addError.hidden = false;
      els.addError.textContent = 'Nenhuma linha válida. Use um canal ou link por linha.';
      return;
    }
    els.addError.hidden = invalid.length === 0;
    if (invalid.length) {
      els.addError.textContent = 'Ignorei ' + invalid.length +
        ' linha(s) que não reconheci: ' + invalid.join(', ');
    }
    els.bulkInput.value = '';
    send({ type: 'add-favorites', items: items });
  });

  function bindOption(element, key) {
    element.addEventListener('change', function () {
      var settings = {};
      settings[key] = element.checked;
      send({ type: 'update-settings', settings: settings });
    });
  }
  bindOption(els.upgrade, 'upgradePriority');
  bindOption(els.mute, 'muteTab');
  bindOption(els.pin, 'pinTab');
  bindOption(els.notify, 'notify');
  bindOption(els.previews, 'showPreviews');
  bindOption(els.minQuality, 'minQuality');
  bindOption(els.autoMessage, 'autoMessageEnabled');
  bindOption(els.claimPoints, 'claimPoints');
  bindOption(els.dropsNotify, 'dropsNotify');
  bindOption(els.dropsAutoClaim, 'dropsAutoClaim');
  bindOption(els.autoEconomy, 'autoEconomy');
  els.autoMessageText.addEventListener('change', function () {
    send({
      type: 'update-settings',
      settings: { autoMessageText: els.autoMessageText.value }
    });
  });

  if (els.importFollowsBtn) els.importFollowsBtn.addEventListener('click', function () {
    els.importStatus.textContent = 'Abrindo sua lista de canais seguidos em segundo plano...';
    send({ type: 'import-follows-start' });
  });
  if (els.importSelectAll) els.importSelectAll.addEventListener('click', function () {
    els.importList.querySelectorAll('input[type="checkbox"]:not(:disabled)')
      .forEach(function (cb) { cb.checked = true; });
  });
  if (els.importSelectNone) els.importSelectNone.addEventListener('click', function () {
    els.importList.querySelectorAll('input[type="checkbox"]')
      .forEach(function (cb) { cb.checked = false; });
  });
  if (els.importAddBtn) els.importAddBtn.addEventListener('click', function () {
    var channels = Array.from(
      els.importList.querySelectorAll('input[type="checkbox"]:checked')
    ).map(function (cb) { return cb.value; });
    if (!channels.length) {
      els.importStatus.textContent = 'Selecione pelo menos um canal.';
      return;
    }
    send({ type: 'import-follows-add', channels: channels });
  });
  els.favoritesToggleAll.addEventListener('click', function () {
    favoritesShowAll = !favoritesShowAll;
    lastGridSignature = '';
    if (currentState) render(currentState);
  });
  if (els.importToggleAll) els.importToggleAll.addEventListener('click', function () {
    importShowAll = !importShowAll;
    lastImportSignature = '';
    if (currentState) renderImport(currentState);
  });
  if (els.importCancelBtn) els.importCancelBtn.addEventListener('click', function () {
    send({ type: 'import-follows-cancel' });
  });

  if (els.exportBackupBtn) els.exportBackupBtn.addEventListener('click', function () {
    chrome.runtime.sendMessage({ type: 'export-backup' }).then(function (response) {
      if (!response || !response.backup) return;
      var blob = new Blob([JSON.stringify(response.backup, null, 2)],
        { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'autolurk-backup.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      els.importStatus.textContent = 'Backup exportado com sua lista e opções.';
    }).catch(function () {});
  });
  if (els.importBackupBtn) els.importBackupBtn.addEventListener('click', function () {
    els.importBackupFile.click();
  });
  if (els.importBackupFile) els.importBackupFile.addEventListener('change', function () {
    var file = els.importBackupFile.files && els.importBackupFile.files[0];
    els.importBackupFile.value = '';
    if (!file) return;
    file.text().then(function (text) {
      var backup;
      try { backup = JSON.parse(text); } catch (e) { backup = null; }
      if (!backup || !L.validateBackup(backup)) {
        els.importStatus.textContent = 'Esse arquivo não é um backup válido do AutoLurk.';
        return;
      }
      if (!window.confirm('Importar o backup substitui sua lista de favoritos e opções atuais. Continuar?')) {
        return;
      }
      send({ type: 'import-backup', backup: backup }).then(function () {
        els.importStatus.textContent = 'Backup importado.';
      });
    }).catch(function () {
      els.importStatus.textContent = 'Não consegui ler esse arquivo.';
    });
  });

  if (els.dropsCheckBtn) els.dropsCheckBtn.addEventListener('click', function () {
    els.importStatus.textContent = 'Verificando seus drops em segundo plano...';
    send({ type: 'drops-check-now' });
  });

  els.interval.addEventListener('change', function () {
    send({
      type: 'update-settings',
      settings: { checkSeconds: parseInt(els.interval.value, 10) }
    });
  });

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === 'local' && changes.lurkState && changes.lurkState.newValue) {
      render(changes.lurkState.newValue);
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    if (pendingState) render(pendingState);
    // Voltou para o painel: se o status estiver velho, atualiza uma vez.
    if (currentState) {
      var stale = Date.now() - (currentState.runtime.lastCheckAt || 0) >
        (currentState.runtime.effectiveCheckSeconds || currentState.settings.checkSeconds) * 1000;
      if (stale && currentState.favorites.length) send({ type: 'evaluate-now' });
    }
  });

  // Contador leve: 1x por segundo, só com o painel visível, só texto.
  setInterval(updateCountdown, 1000);

  document.getElementById('author-version').textContent = 'v' + chrome.runtime.getManifest().version;
  send({ type: 'get-state' }).then(function (state) {
    if (!state || state.error) return;
    send({ type: 'refresh-avatars' });
    var stale = Date.now() - (state.runtime.lastCheckAt || 0) >
      (state.runtime.effectiveCheckSeconds || state.settings.checkSeconds) * 1000;
    if (state.favorites.length && stale) send({ type: 'evaluate-now' });
  });
// Aviso de atualização: confere o GitHub ao abrir o painel.
  send({ type: 'check-update' }).then(function (result) {
    if (result && result.update) {
      els.updateText.textContent = '🔄 Tem atualização do AutoLurk: v' +
        result.update.version + '. ' +
        (result.update.notes ? '\n\nO que mudou:\n' + result.update.notes : '') +
        '\n\nComo atualizar:\n1. Clique em Baixar atualização e baixe o arquivo do seu navegador.\n2. Descompacte e copie os arquivos de dentro da pasta.\n3. Cole na pasta da extensão, substituindo os antigos.\n4. Abra a página de extensões do navegador e clique em recarregar (setinha circular) no AutoLurk.\nSeus favoritos e opções ficam intactos.';
      els.updateLink.href = result.update.url;
      els.updateBanner.hidden = false;
    }
  });
})();

  var helpBtn = document.getElementById('help-btn');
  var helpCard = document.getElementById('help-card');
  if (helpBtn && helpCard) helpBtn.addEventListener('click', function () {
    helpCard.hidden = !helpCard.hidden;
    if (!helpCard.hidden) helpCard.scrollIntoView({ behavior: 'smooth' });
  });
