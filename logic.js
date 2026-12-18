/*
 * AutoLurk - lógica pura (sem chrome.*), compartilhada entre
 * background, popup e testes.
 */
(function (root) {
  'use strict';

  var TWITCH_RESERVED = new Set([
    'directory', 'videos', 'clips', 'settings', 'subscriptions', 'inventory',
    'wallet', 'drops', 'search', 'following', 'friends', 'messages', 'prime',
    'turbo', 'login', 'signup', 'activate', 'downloads', 'jobs', 'about',
    'partner', 'press', 'legal', 'privacy', 'terms', 'safety', 'security',
    'broadcast', 'dashboard', 'moderator', 'popout', 'embed', 'event',
    'collections', 'schedule', 'team', 'teams', 'store', 'giftcard', 'bits',
    'extensions', 'mobile', 'desktop', 'twitchcon', 'p', 'u', 'l', 's'
  ]);

  var KICK_RESERVED = new Set([
    'browse', 'categories', 'category', 'following', 'settings', 'dashboard',
    'login', 'signup', 'search', 'clips', 'videos', 'vod', 'vods', 'about',
    'terms', 'privacy', 'community-guidelines', 'support', 'subscriptions',
    'wallet', 'drops', 'leaderboard', 'events', 'blog', 'careers', 'press'
  ]);

  function cleanChannel(raw) {
    return String(raw || '')
      .trim()
      .replace(/^@+/, '')
      .replace(/^#+/, '')
      .toLowerCase();
  }

  function isValidChannel(platform, channel) {
    if (!channel) return false;
    if (platform === 'kick') {
      return /^[a-z0-9][a-z0-9_-]{1,30}$/.test(channel) && !KICK_RESERVED.has(channel);
    }
    // Twitch: letras, números e underscore, 3-25 caracteres (aceitamos 2+ por segurança).
    return /^[a-z0-9][a-z0-9_]{1,24}$/.test(channel) && !TWITCH_RESERVED.has(channel);
  }

  /*
   * Aceita:
   *  - https://www.twitch.tv/canal
   *  - twitch.tv/canal
   *  - https://kick.com/canal
   *  - canal                (usa defaultPlatform)
   *  - twitch:canal / kick:canal
   * Retorna { platform, channel } ou null.
   */
  function parseFavoriteInput(input, defaultPlatform) {
    var text = String(input || '').trim();
    if (!text) return null;

    var prefix = text.match(/^(twitch|kick)\s*:\s*(.+)$/i);
    if (prefix) {
      var pChannel = cleanChannel(prefix[2].split(/[/?#\s]/)[0]);
      var pPlatform = prefix[1].toLowerCase();
      return isValidChannel(pPlatform, pChannel)
        ? { platform: pPlatform, channel: pChannel }
        : null;
    }

    var urlMatch = text.match(/(?:https?:\/\/)?(?:www\.|m\.)?(twitch\.tv|kick\.com)\/([^\/?#\s]+)/i);
    if (urlMatch) {
      var platform = urlMatch[1].toLowerCase() === 'kick.com' ? 'kick' : 'twitch';
      var channel = cleanChannel(decodeURIComponent(urlMatch[2]));
      return isValidChannel(platform, channel)
        ? { platform: platform, channel: channel }
        : null;
    }

    // Nome puro: só aceita se for um único token.
    if (/\s/.test(text)) return null;
    var fallback = defaultPlatform === 'kick' ? 'kick' : 'twitch';
    var bare = cleanChannel(text);
    return isValidChannel(fallback, bare)
      ? { platform: fallback, channel: bare }
      : null;
  }

  function channelKey(fav) {
    return fav.platform + ':' + fav.channel;
  }

  function channelUrl(fav) {
    return fav.platform === 'kick'
      ? 'https://kick.com/' + encodeURIComponent(fav.channel)
      : 'https://www.twitch.tv/' + encodeURIComponent(fav.channel);
  }

  /*
   * Extrai { platform, channel } da URL de uma aba, ou null se não for
   * a página raiz de um canal (ex.: /directory, /canal/videos retorna o
   * canal mesmo assim, com isRoot=false).
   */
  function parseChannelUrl(url) {
    try {
      var u = new URL(url);
      var host = u.hostname.replace(/^(www\.|m\.)/, '').toLowerCase();
      var platform = null;
      if (host === 'twitch.tv') platform = 'twitch';
      else if (host === 'kick.com') platform = 'kick';
      else return null;

      var parts = u.pathname.split('/').filter(Boolean);
      if (!parts.length) return null;
      var channel = cleanChannel(decodeURIComponent(parts[0]));
      if (!isValidChannel(platform, channel)) return null;
      return { platform: platform, channel: channel, isRoot: parts.length === 1 };
    } catch (e) {
      return null;
    }
  }

  /*
   * Resposta do DecAPI (https://decapi.me/twitch/uptime?channel=X&offline_msg=__OFFLINE__):
   *  - "__OFFLINE__" / "x is offline"  -> offline
   *  - "2 hours, 15 minutes" / "45 minutes" -> online
   *  - qualquer outra coisa (canal inexistente, erro) -> unknown
   */
  function parseTwitchUptime(text) {
    var t = String(text || '').trim();
    if (!t) return { online: null, detail: 'resposta vazia' };
    if (t === '__OFFLINE__' || /\bis offline\b/i.test(t)) {
      return { online: false, detail: 'offline' };
    }
    if (/\b(hour|minute|second|day)s?\b/i.test(t) && /\d/.test(t)) {
      return { online: true, detail: t };
    }
    return { online: null, detail: t.slice(0, 120) };
  }

  /*
   * Decide qual favorito deve ficar no lurk.
   *
   * favorites: [{platform, channel}] em ordem de prioridade (0 = maior).
   * statuses:  { "twitch:canal": {online: true|false|null} }
   * cooldownUntil: { "twitch:canal": timestamp } - canal que acabou de
   *   fechar/dar raid fica fora até esse horário (evita reabrir o mesmo
   *   canal enquanto a API ainda mostra ele online no countdown da raid).
   * currentKey: chave do canal atualmente aberto (ou null).
   * upgradePriority: se true, sobe para um favorito de maior prioridade
   *   quando ele abrir, mesmo com o atual ainda online.
   *
   * Retorna { index, fav, key } ou null se ninguém estiver online.
   */
  function chooseCandidate(opts) {
    var favorites = opts.favorites || [];
    var statuses = opts.statuses || {};
    var cooldownUntil = opts.cooldownUntil || {};
    var now = opts.now || Date.now();
    var currentKey = opts.currentKey || null;
    var upgradePriority = opts.upgradePriority !== false;

    var currentIndex = -1;
    for (var i = 0; i < favorites.length; i++) {
      if (channelKey(favorites[i]) === currentKey) currentIndex = i;
    }

    var currentOnline = currentIndex >= 0 &&
      statuses[currentKey] && statuses[currentKey].online === true &&
      !(cooldownUntil[currentKey] > now);

    for (var j = 0; j < favorites.length; j++) {
      var fav = favorites[j];
      var key = channelKey(fav);
      var st = statuses[key];
      if (!st || st.online !== true) continue;
      if (cooldownUntil[key] > now) continue;

      // Sem "subir de prioridade": se o atual continua online, fica nele,
      // a menos que o candidato seja ele mesmo.
      if (!upgradePriority && currentOnline && key !== currentKey) {
        return { index: currentIndex, fav: favorites[currentIndex], key: currentKey };
      }
      return { index: j, fav: fav, key: key };
    }

    // Ninguém confirmado online. Se o atual está em estado desconhecido
    // (API falhou), mantém ele em vez de fechar por erro de rede.
    if (currentIndex >= 0 && statuses[currentKey] && statuses[currentKey].online === null &&
        !(cooldownUntil[currentKey] > now)) {
      return { index: currentIndex, fav: favorites[currentIndex], key: currentKey, unknown: true };
    }
    return null;
  }

  /*
   * Mensagem automática no chat: uma vez por entrada, com cooldown por
   * canal (padrão 6h) e intervalo mínimo global entre canais (2min),
   * para trocas de prioridade não virarem spam em vários chats.
   */
  function shouldSendAutoMessage(opts) {
    if (!opts.enabled) return { send: false, reason: 'disabled' };
    var text = String(opts.text || '').trim();
    if (!text) return { send: false, reason: 'empty' };
    var now = opts.now || Date.now();
    var perChannelMs = opts.perChannelMs || 6 * 60 * 60 * 1000;
    var globalMs = opts.globalMs || 2 * 60 * 1000;
    var lastByKey = opts.lastByKey || {};
    if (lastByKey[opts.key] && now - lastByKey[opts.key] < perChannelMs) {
      return { send: false, reason: 'channel-cooldown' };
    }
    if (opts.lastGlobalAt && now - opts.lastGlobalAt < globalMs) {
      return { send: false, reason: 'global-cooldown' };
    }
    return { send: true, text: text.slice(0, 500) };
  }

  /*
   * Estatísticas: soma o tempo de lurk por canal (hoje, últimos 7 dias
   * e total) a partir das sessões fechadas + sessão atual aberta.
   */
  function aggregateStats(sessions, currentSession, now) {
    now = now || Date.now();
    var startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    var todayStart = startOfToday.getTime();
    var weekStart = now - 7 * 24 * 60 * 60 * 1000;
    var byKey = {};

    function add(key, start, end) {
      if (!key || !start || !end || end <= start) return;
      if (!byKey[key]) byKey[key] = { key: key, todayMs: 0, weekMs: 0, totalMs: 0 };
      byKey[key].totalMs += end - start;
      byKey[key].weekMs += Math.max(0, end - Math.max(start, weekStart));
      byKey[key].todayMs += Math.max(0, end - Math.max(start, todayStart));
    }

    (sessions || []).forEach(function (s) { add(s.key, s.start, s.end); });
    if (currentSession) add(currentSession.key, currentSession.start, now);

    return Object.values(byKey).sort(function (a, b) { return b.totalMs - a.totalMs; });
  }

  function formatDuration(ms) {
    var totalMinutes = Math.floor((ms || 0) / 60000);
    if (totalMinutes < 1) return 'menos de 1 min';
    if (totalMinutes < 60) return totalMinutes + ' min';
    var hours = Math.floor(totalMinutes / 60);
    var minutes = totalMinutes % 60;
    if (hours < 24) return minutes ? hours + 'h ' + minutes + 'min' : hours + 'h';
    var days = Math.floor(hours / 24);
    var restHours = hours % 24;
    return restHours ? days + 'd ' + restHours + 'h' : days + 'd';
  }

  /*
   * Valida um backup importado. Retorna { favorites, settings } já
   * limpos ou null se o arquivo não for um backup válido.
   */
  function validateBackup(data) {
    if (!data || typeof data !== 'object') return null;
    var rawFavorites = Array.isArray(data.favorites) ? data.favorites : null;
    if (!rawFavorites) return null;
    var seen = new Set();
    var favorites = [];
    rawFavorites.forEach(function (item) {
      if (!item) return;
      var platform = item.platform === 'kick' ? 'kick' : 'twitch';
      var channel = cleanChannel(item.channel);
      if (!isValidChannel(platform, channel)) return;
      var key = platform + ':' + channel;
      if (seen.has(key)) return;
      seen.add(key);
      favorites.push({ platform: platform, channel: channel });
    });

    var settings = {};
    var raw = data.settings && typeof data.settings === 'object' ? data.settings : {};
    ['upgradePriority', 'muteTab', 'pinTab', 'notify', 'showPreviews',
     'minQuality', 'autoMessageEnabled', 'claimPoints',
     'dropsNotify', 'dropsAutoClaim', 'autoEconomy'].forEach(function (key) {
      if (typeof raw[key] === 'boolean') settings[key] = raw[key];
    });
    if ([30, 60, 120, 180].includes(raw.checkSeconds)) {
      settings.checkSeconds = raw.checkSeconds;
    }
    if (typeof raw.autoMessageText === 'string') {
      settings.autoMessageText = raw.autoMessageText.slice(0, 500);
    }
    return { favorites: favorites, settings: settings };
  }

  /*
   * Extrai canais seguidos de uma lista de hrefs da Twitch (barra
   * lateral da página Following), ignorando páginas reservadas,
   * duplicados e o próprio usuário.
   */
  function extractFollowedChannels(hrefs, ownLogin) {
    var seen = new Set();
    var channels = [];
    (hrefs || []).forEach(function (href) {
      var parsed = parseChannelUrl(href);
      if (!parsed || parsed.platform !== 'twitch' || !parsed.isRoot) return;
      if (ownLogin && parsed.channel === cleanChannel(ownLogin)) return;
      if (seen.has(parsed.channel)) return;
      seen.add(parsed.channel);
      channels.push(parsed.channel);
    });
    return channels;
  }

  var api = {
    parseFavoriteInput: parseFavoriteInput,
    parseChannelUrl: parseChannelUrl,
    parseTwitchUptime: parseTwitchUptime,
    chooseCandidate: chooseCandidate,
    shouldSendAutoMessage: shouldSendAutoMessage,
    aggregateStats: aggregateStats,
    formatDuration: formatDuration,
    validateBackup: validateBackup,
    extractFollowedChannels: extractFollowedChannels,
    channelKey: channelKey,
    channelUrl: channelUrl,
    isValidChannel: isValidChannel,
    cleanChannel: cleanChannel
  };

  root.LurkLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
