/*
 * AutoLurk - service worker.
 *
 * Regra central: manter UMA aba de lurk no favorito online de maior
 * prioridade. Quando ele fecha ou dá raid, troca para o próximo favorito
 * online (reaproveitando a mesma aba). Se ninguém estiver online, fecha
 * a aba e continua verificando até alguém abrir live.
 */
// Chromium: service worker carrega a lógica assim. Firefox: o manifest
// lista logic.js antes deste arquivo (background scripts), então aqui
// ela já existe e o importScripts nem é chamado.
if (typeof importScripts === 'function' && !self.LurkLogic) {
  importScripts('logic.js');
}

const L = self.LurkLogic;
const STORAGE_KEY = 'lurkState';
const ALARM_NAME = 'lurk-check';
const RAID_EXCLUSION_MS = 6 * 60 * 60 * 1000; // até observar offline, no máximo 6h
const OFFLINE_EXCLUSION_MS = 3 * 60 * 1000;

const DEFAULT_STATE = {
  favorites: [],
  settings: {
    enabled: false,
    checkSeconds: 60,
    muteTab: true,
    pinTab: false,
    upgradePriority: true,
    notify: true,
    showPreviews: true,
    minQuality: true,
    autoMessageEnabled: false,
    autoMessageText: '!lurk',
    claimPoints: false,
    dropsNotify: false,
    dropsAutoClaim: false,
    autoEconomy: true
  },
  runtime: {
    currentKey: null,
    currentTabId: null,
    statuses: {},
    cooldownUntil: {},
    lastCheckAt: 0,
    statusMessage: 'Parado. Adicione seus favoritos e aperte Iniciar.',
    expectedCloseTabIds: [],
    navigatingToKey: null,
    pendingRaidKey: null,
    pendingRaidAt: 0,
    lastEndedKey: null,
    lastEndedAt: 0,
    twitchAccount: null,
    autoMessage: { lastByKey: {}, lastGlobalAt: 0 },
    stats: {
      sessions: [],
      events: [],
      currentSession: null,
      pointsClaimed: {},
      pointsAmountByKey: {},
      pointsTotalAmount: 0,
      dropsClaimed: 0,
      dropsByKey: {}
    },
    importCandidates: null,
    importStatus: '',
    importTabId: null,
    drops: { lastCheckAt: 0, lastClaimable: 0, checkingTabId: null, checkStartedAt: 0 }
  }
};

let queue = Promise.resolve();
function enqueue(fn) {
  const run = () => Promise.resolve().then(fn);
  queue = queue.then(run, run);
  return queue;
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

async function getState() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const saved = data[STORAGE_KEY] || {};
  const state = clone(DEFAULT_STATE);
  if (Array.isArray(saved.favorites)) state.favorites = saved.favorites.filter((f) => f.platform === 'twitch');
  Object.assign(state.settings, saved.settings || {});
  Object.assign(state.runtime, saved.runtime || {});
  // Objetos aninhados: garante os campos novos em estados antigos.
  state.runtime.autoMessage = Object.assign(
    { lastByKey: {}, lastGlobalAt: 0 }, state.runtime.autoMessage || {});
  state.runtime.stats = Object.assign(
    { sessions: [], events: [], currentSession: null, pointsClaimed: {},
      pointsAmountByKey: {}, pointsTotalAmount: 0, dropsClaimed: 0, dropsByKey: {} },
    state.runtime.stats || {});
  // Migração: bônus antigos só tinham a contagem; estima 50 pontos cada.
  if (!state.runtime.stats.pointsTotalAmount) {
    const claimedCount = Object.values(state.runtime.stats.pointsClaimed || {})
      .reduce((sum, n) => sum + n, 0);
    state.runtime.stats.pointsTotalAmount = claimedCount * 50;
  }
  // Migração única: quem ainda tinha a mensagem padrão antiga
  // ("no lurzinho") passa para a nova padrão, "!lurk". Quem escreveu
  // uma mensagem própria não é mexido.
  if (!state.runtime.defaultMessageMigrated) {
    state.runtime.defaultMessageMigrated = true;
    if (state.settings.autoMessageText === 'no lurzinho') {
      state.settings.autoMessageText = '!lurk';
    }
  }
  state.runtime.drops = Object.assign(
    { lastCheckAt: 0, lastClaimable: 0, checkingTabId: null, checkStartedAt: 0 },
    state.runtime.drops || {});
  return state;
}

async function saveState(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
  return state;
}

function favoriteByKey(state, key) {
  return state.favorites.find((f) => L.channelKey(f) === key) || null;
}

function displayName(fav) {
  return fav ? fav.channel : '?';
}

/* URL da aba de lurk. Na Twitch, o marcador avisa o quality.js para
 * presetar 160p só nessa aba. */
function lurkUrl(state, fav) {
  const url = L.channelUrl(fav);
  return fav.platform === 'twitch' && state.settings.minQuality
    ? url + '#lurk-favoritos'
    : url;
}

function recordEvent(state, type, key, detail) {
  const stats = state.runtime.stats;
  stats.events.push({ at: Date.now(), type, key: key || null, detail: detail || '' });
  if (stats.events.length > 200) {
    stats.events = stats.events.slice(stats.events.length - 200);
  }
}

function closeCurrentSession(state, endAt) {
  const stats = state.runtime.stats;
  if (!stats.currentSession) return;
  const session = stats.currentSession;
  session.end = endAt || Date.now();
  if (session.end > session.start) stats.sessions.push(session);
  stats.currentSession = null;
  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  stats.sessions = stats.sessions.filter((s) => s.end > cutoff).slice(-1000);
}

function startSession(state, key) {
  const stats = state.runtime.stats;
  if (stats.currentSession && stats.currentSession.key === key) return;
  closeCurrentSession(state);
  stats.currentSession = { key, start: Date.now(), end: null };
}

function addFavoritesToState(state, items) {
  const existing = new Set(state.favorites.map((f) => L.channelKey(f)));
  let added = 0;
  for (const item of items || []) {
    const fav = { platform: item.platform, channel: L.cleanChannel(item.channel) };
    if (!L.isValidChannel(fav.platform, fav.channel)) continue;
    const key = L.channelKey(fav);
    if (!existing.has(key)) {
      state.favorites.push(fav);
      existing.add(key);
      added += 1;
    }
  }
  return added;
}

/*
 * Fila global para a DecAPI: ela limita rajadas e devolve erro para
 * todo mundo quando importação + avatares + verificação consultam os
 * 40 canais ao mesmo tempo (o "0 online" da primeira instalação).
 * Espaçando as consultas, ela responde todas.
 */
let decapiQueue = Promise.resolve();
let decapiLastAt = 0;
function decapiFetch(url) {
  const run = async () => {
    const wait = Math.max(0, decapiLastAt + 80 - Date.now());
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    decapiLastAt = Date.now();
    return fetchWithTimeout(url, { timeoutMs: 12000 });
  };
  const result = decapiQueue.then(run, run);
  decapiQueue = result.then(() => {}, () => {});
  return result;
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), (options && options.timeoutMs) || 10000);
  try {
    return await fetch(url, Object.assign({}, options || {}, {
      signal: controller.signal,
      cache: 'no-store'
    }));
  } finally {
    clearTimeout(timer);
  }
}

async function checkFavorite(fav) {
  const checkedAt = Date.now();
  try {
    if (fav.platform === 'kick') {
      const res = await fetchWithTimeout(
        'https://kick.com/api/v2/channels/' + encodeURIComponent(fav.channel),
        { headers: { Accept: 'application/json' } }
      );
      if (res.status === 404) {
        return { online: false, detail: 'canal não encontrado', checkedAt };
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const avatarUrl = data && data.user ? data.user.profile_pic : null;
      if (data && data.livestream) {
        const viewers = data.livestream.viewer_count;
        const thumb = data.livestream.thumbnail;
        return {
          online: true,
          detail: viewers != null ? viewers + ' assistindo' : 'online',
          checkedAt,
          avatarUrl: avatarUrl || null,
          thumbnailUrl: (thumb && (thumb.src || thumb.url)) || data.livestream.thumbnail_url ||
            (data.id ? 'https://web.kick.com/api/v1/channels/' + data.id + '/thumbnail.jpeg?height=360' : null)
        };
      }
      return { online: false, detail: 'offline', checkedAt, avatarUrl: avatarUrl || null };
    }

    // Twitch via DecAPI (API pública feita para bots/comandos de chat).
    const res = await decapiFetch(
      'https://decapi.me/twitch/uptime?channel=' + encodeURIComponent(fav.channel) +
      '&offline_msg=__OFFLINE__'
    );
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const parsed = L.parseTwitchUptime(await res.text());
    return { online: parsed.online, detail: parsed.detail, checkedAt };
  } catch (err) {
    return { online: null, detail: 'verificando de novo...', checkedAt };
  }
}

async function checkAll(favorites, batchSize, freshStatuses) {
  const statuses = {};
  batchSize = batchSize || 5;
  // Com 40+ canais, reconsultar todo mundo a cada início estoura o
  // limite do serviço: status conferido há menos de 2 minutos vale.
  const todo = favorites.filter((fav) => {
    const key = L.channelKey(fav);
    const fresh = freshStatuses && freshStatuses[key];
    if (fresh && fresh.online !== null && Date.now() - (fresh.checkedAt || 0) < 120000) {
      statuses[key] = fresh;
      return false;
    }
    return true;
  });
  for (let i = 0; i < todo.length; i += batchSize) {
    const batch = todo.slice(i, i + batchSize);
    const results = await Promise.all(batch.map(checkFavorite));
    batch.forEach((fav, idx) => { statuses[L.channelKey(fav)] = results[idx]; });
    if (i + batchSize < todo.length) {
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }
  return statuses;
}

/*
 * Verificação econômica (uso normal, sem painel pedindo tudo): consulta
 * os favoritos em ordem de prioridade, em lotes, e PARA assim que a
 * decisão está tomada. Ex.: se o favorito nº 1 está online, não gasta
 * rede/CPU consultando os outros 39. Canais em exclusão pós-raid são
 * sempre consultados para saber quando a live deles encerrou de verdade.
 * O painel continua mostrando o último status conhecido dos demais, e
 * "Verificar agora" faz a verificação completa.
 */
async function checkForDecision(state) {
  const favorites = state.favorites;
  const now = Date.now();
  const cooldown = state.runtime.cooldownUntil || {};
  const statuses = {};
  const checked = new Set();

  async function checkList(list) {
    const todo = list.filter((fav) => !checked.has(L.channelKey(fav)));
    if (!todo.length) return;
    const results = await Promise.all(todo.map(checkFavorite));
    todo.forEach((fav, idx) => {
      checked.add(L.channelKey(fav));
      statuses[L.channelKey(fav)] = results[idx];
    });
  }

  const cooldownFavs = favorites.filter((fav) => cooldown[L.channelKey(fav)] > now);
  const currentKey = state.runtime.currentKey;
  const currentFav = favorites.find((fav) => L.channelKey(fav) === currentKey);

  // Sem subir de prioridade e com lurk ativo: basta saber do canal atual.
  if (currentFav && !state.settings.upgradePriority &&
      !(cooldown[currentKey] > now)) {
    await checkList([currentFav].concat(cooldownFavs));
    const st = statuses[currentKey];
    if (st && st.online !== false) return statuses; // online ou desconhecido: fica
  }

  const batchSize = 5;
  for (let i = 0; i < favorites.length; i += batchSize) {
    const batch = favorites.slice(i, i + batchSize);
    await checkList(i === 0 ? batch.concat(cooldownFavs) : batch);
    const decided = favorites.some((fav) => {
      const key = L.channelKey(fav);
      return checked.has(key) && statuses[key] &&
        statuses[key].online === true && !(cooldown[key] > now);
    });
    if (decided) break;
  }
  return statuses;
}

const AVATAR_CACHE_MS = 7 * 24 * 60 * 60 * 1000;

/* Foto do canal sem login nem chave de API. O resultado fica em cache
 * por 7 dias para não gastar rede/CPU à toa. */
async function fetchAvatarUrl(fav) {
  try {
    if (fav.platform === 'kick') {
      const res = await fetchWithTimeout(
        'https://kick.com/api/v2/channels/' + encodeURIComponent(fav.channel),
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) return null;
      const data = await res.json();
      const url = data && data.user ? data.user.profile_pic : null;
      return url && /^https:\/\//.test(url) ? url : null;
    }
    const res = await decapiFetch(
      'https://decapi.me/twitch/avatar/' + encodeURIComponent(fav.channel)
    );
    if (!res.ok) return null;
    const url = (await res.text()).trim();
    return /^https:\/\/static-cdn\.jtvnw\.net\//.test(url) ? url : null;
  } catch (e) {
    return null;
  }
}

async function refreshAvatarsInternal(force) {
  const state = await getState();
  const now = Date.now();
  const stale = state.favorites.filter((fav) =>
    force || !fav.avatarCheckedAt || now - fav.avatarCheckedAt > AVATAR_CACHE_MS);
  if (!stale.length) return state;

  const batchSize = 5;
  for (let i = 0; i < stale.length; i += batchSize) {
    const batch = stale.slice(i, i + batchSize);
    const urls = await Promise.all(batch.map(fetchAvatarUrl));
    batch.forEach((fav, idx) => {
      if (urls[idx]) { fav.avatarUrl = urls[idx]; fav.avatarCheckedAt = now; }
    });
    if (i + batchSize < stale.length) {
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }
  await saveState(state);
  return state;
}

/*
 * Conta da Twitch já logada no navegador, detectada pelo content script
 * a partir do cookie público "login" (só o nome de usuário) numa página
 * da Twitch. Nunca lemos senha nem token de sessão, e nada sai daqui:
 * é só para mostrar no painel como quem o lurk está contando.
 */
async function recordTwitchAccountInternal(login) {
  const clean = L.cleanChannel(login);
  if (!L.isValidChannel('twitch', clean)) return getState();
  const state = await getState();
  const current = state.runtime.twitchAccount;
  if (current && current.login === clean && current.avatarUrl) {
    // Heartbeat chega a cada 15s: só grava de novo a cada 5 minutos
    // para não ficar acordando o painel à toa.
    if (Date.now() - (current.detectedAt || 0) > 5 * 60 * 1000) {
      current.detectedAt = Date.now();
      await saveState(state);
    }
    return state;
  }
  state.runtime.twitchAccount = {
    login: clean,
    avatarUrl: current && current.login === clean ? current.avatarUrl : null,
    detectedAt: Date.now()
  };
  await saveState(state);
  if (!state.runtime.twitchAccount.avatarUrl) {
    const avatarUrl = await fetchAvatarUrl({ platform: 'twitch', channel: clean });
    const fresh = await getState();
    if (fresh.runtime.twitchAccount && fresh.runtime.twitchAccount.login === clean) {
      fresh.runtime.twitchAccount.avatarUrl = avatarUrl;
      await saveState(fresh);
      return fresh;
    }
  }
  return state;
}

/* Abre (ou foca, se já estiver aberto) o painel de configuração.
 * Só acontece quando você clica no ícone da extensão. */
async function openDashboardInternal() {
  const url = chrome.runtime.getURL('options.html');
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find((tab) => tab.url === url);
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId != null) {
      try { await chrome.windows.update(existing.windowId, { focused: true }); } catch (e) {}
    }
    return existing;
  }
  return chrome.tabs.create({ url, active: true });
}

async function notify(state, title, message) {
  if (!state.settings.notify) return;
  try {
    await chrome.notifications.create('lurk-' + Date.now(), {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title,
      message
    });
  } catch (e) { /* notificação é opcional */ }
}

let lastBadge = null;
async function updateBadge(state) {
  const text = !state.settings.enabled ? ''
    : state.runtime.currentKey ? 'ON' : '...';
  const color = state.runtime.currentKey ? '#9146ff' : '#666666';
  const signature = text + '|' + color;
  if (signature === lastBadge) return;
  lastBadge = signature;
  try {
    await chrome.action.setBadgeText({ text });
    if (text) await chrome.action.setBadgeBackgroundColor({ color });
  } catch (e) { /* badge é opcional */ }
}

/*
 * Economia automática: com ninguém online, verificar só a cada 5
 * minutos (a extensão dorme mais e gasta menos PC/rede). Assim que
 * alguém entra ao vivo e o lurk começa, volta ao ritmo escolhido.
 */
function effectiveCheckSeconds(state) {
  const base = state.settings.checkSeconds || 60;
  if (state.settings.enabled && state.settings.autoEconomy !== false &&
      !state.runtime.currentKey && state.runtime.lastCheckAt > 0) {
    return Math.max(base, 300);
  }
  return base;
}

async function scheduleAlarm(state) {
  const effective = effectiveCheckSeconds(state);
  if (state.runtime.effectiveCheckSeconds !== effective) {
    state.runtime.effectiveCheckSeconds = effective;
    await saveState(state);
  }
  if (!state.settings.enabled) {
    await chrome.alarms.clear(ALARM_NAME);
    return;
  }
  const period = Math.max(0.5, state.runtime.effectiveCheckSeconds / 60);
  try {
    const existing = chrome.alarms.get
      ? await chrome.alarms.get(ALARM_NAME) : null;
    if (existing && existing.periodInMinutes === period) return;
  } catch (e) { /* recria abaixo */ }
  await chrome.alarms.clear(ALARM_NAME);
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: period });
}

/* Retorna a aba gerenciada se ela ainda existir E ainda for uma página
 * de canal da Twitch/Kick. Nunca mexe numa aba que virou outra coisa. */
async function getManagedTab(state) {
  const tabId = state.runtime.currentTabId;
  if (tabId == null) return null;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab || !tab.url) return null;
    if (tab.url === 'about:blank') return tab;
    return L.parseChannelUrl(tab.url) ? tab : null;
  } catch (e) {
    return null;
  }
}

/* Se já houver uma aba aberta no canal escolhido (ex.: você pausou e
 * retomou, ou o navegador reiniciou), adota ela em vez de abrir outra. */
async function findExistingTab(fav) {
  try {
    const base = L.channelUrl(fav);
    const tabs = await chrome.tabs.query({ url: [base, base + '/*', base + '?*'] });
    return tabs.find((tab) => {
      // Nunca adota a aba que você está vendo agora: mutar/navegar nela
      // interferiria no que você está fazendo. Nesse caso abrimos uma
      // aba de lurk separada, em segundo plano.
      if (tab.active) return false;
      const parsed = tab.url && L.parseChannelUrl(tab.url);
      return parsed && L.channelKey(parsed) === L.channelKey(fav);
    }) || null;
  } catch (e) {
    return null;
  }
}

let lastTabSettings = '';
async function applyTabSettings(state, tabId, force) {
  // Inclui o canal atual: ao trocar de live (raid/fechamento), reaplica
  // o mudo na mesma aba. Sem isso, a live nova da raid abria desmutada.
  // Com force, reaplica mesmo se a assinatura for igual: a navegação
  // para a live nova pode desfazer o mudo depois da primeira aplicação.
  const signature = tabId + '|' + (state.runtime.currentKey || '') + '|' +
    !!state.settings.muteTab + '|' + !!state.settings.pinTab;
  if (!force && signature === lastTabSettings) return;
  lastTabSettings = signature;
  try {
    await chrome.tabs.update(tabId, {
      muted: !!state.settings.muteTab,
      pinned: !!state.settings.pinTab,
      // O Chrome não pode descartar/congelar a aba de lurk em segundo
      // plano, senão a live só carrega quando você clica nela.
      autoDiscardable: false
    });
  } catch (e) { /* aba pode ter fechado no meio */ }
}

/*
 * A Twitch pausa o player em aba escondida e só carrega de verdade
 * quando a aba fica ativa uma vez. Então, ao abrir/trocar de live,
 * ativamos a aba de lurk por alguns segundos (um piscar rápido) e
 * devolvemos o foco para a aba onde você estava assim que o player
 * confirma que está tocando. Depois de iniciado, ele segue em
 * segundo plano.
 */
async function restorePreviousTab(state) {
  const pending = state.runtime.pendingRestore;
  if (!pending) return;
  state.runtime.pendingRestore = null;
  await saveState(state);
  if (pending.previousTabId == null || pending.previousTabId === pending.tabId) return;
  try {
    const prev = await chrome.tabs.get(pending.previousTabId);
    if (prev) await chrome.tabs.update(prev.id, { active: true });
  } catch (e) { /* aba anterior fechou: fica na de lurk */ }
}

const DROPS_CHECK_INTERVAL_MS = 30 * 60 * 1000;

/*
 * Drops: de tempos em tempos (30min), abre o inventário da Twitch numa
 * aba em segundo plano com marcador; o content.js conta os drops
 * resgatáveis, resgata se você ativou isso, reporta e a aba fecha.
 * Nada é trazido para a frente e nenhum token é lido: é a sua sessão
 * já logada fazendo o trabalho na página oficial.
 */
async function startDropsCheckInternal(state, force) {
  const drops = state.runtime.drops;
  if (drops.checkingTabId != null) return false;
  if (!force && Date.now() - (drops.lastCheckAt || 0) < DROPS_CHECK_INTERVAL_MS) {
    return false;
  }
  const mode = state.settings.dropsAutoClaim ? 'claim' : 'notify';
  const tab = await chrome.tabs.create({
    url: 'https://www.twitch.tv/drops/inventory#lurk-drops-' + mode,
    active: false
  });
  drops.checkingTabId = tab.id;
  drops.checkStartedAt = Date.now();
  return true;
}

async function maybeStartDropsCheck(state) {
  if (!state.settings.enabled) return;
  if (!state.settings.dropsNotify && !state.settings.dropsAutoClaim) return;
  const drops = state.runtime.drops;
  // Aba de verificação travada há mais de 2min: fecha e libera.
  if (drops.checkingTabId != null &&
      Date.now() - (drops.checkStartedAt || 0) > 2 * 60 * 1000) {
    try { await chrome.tabs.remove(drops.checkingTabId); } catch (e) {}
    drops.checkingTabId = null;
    drops.lastCheckAt = Date.now();
  }
  try {
    await startDropsCheckInternal(state, false);
  } catch (e) { /* tenta no próximo ciclo */ }
}

let embedRulesEnsured = false;
async function ensureEmbedRules() {
  if (embedRulesEnsured) return;
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [1],
      addRules: [{
        id: 1, priority: 1,
        action: { type: 'modifyHeaders', responseHeaders: [
          { header: 'x-frame-options', operation: 'remove' },
          { header: 'content-security-policy', operation: 'remove' }
        ]},
        condition: { requestDomains: ['twitch.tv'], resourceTypes: ['sub_frame'] }
      }]
    });
    embedRulesEnsured = true;
  } catch (e) { /* painel mostra aviso se não embutir */ }
}

async function evaluateInternal(reason) {
  await ensureEmbedRules();
  const state = await getState();
  const rt = state.runtime;

  if (!state.settings.enabled) {
    await updateBadge(state);
    return state;
  }
  if (!state.favorites.length) {
    state.settings.enabled = false;
    rt.statusMessage = 'Adicione pelo menos um canal favorito para iniciar.';
    await saveState(state);
    await scheduleAlarm(state);
    await updateBadge(state);
    return state;
  }

  const previousKey = rt.currentKey;
  const fullCheck = ['manual', 'start', 'favorites-changed', 'reordered',
    'backup-imported', 'settings-changed'].includes(reason);
  const statuses = fullCheck
    ? await checkAll(state.favorites, 5, rt.statuses)
    : await checkForDecision(state);
  // Painel mostra o último status conhecido de quem não precisou ser
  // consultado neste ciclo; a decisão usa só status frescos.
  const merged = {};
  for (const fav of state.favorites) {
    const key = L.channelKey(fav);
    if (statuses[key]) merged[key] = statuses[key];
    else if (rt.statuses && rt.statuses[key]) merged[key] = rt.statuses[key];
  }
  rt.statuses = merged;
  rt.lastCheckAt = Date.now();

  // Canal que foi observado offline sai da exclusão pós-raid: a próxima
  // live dele volta a valer normalmente.
  for (const key of Object.keys(rt.cooldownUntil)) {
    if (statuses[key] && statuses[key].online === false) {
      delete rt.cooldownUntil[key];
    }
  }

  const candidate = L.chooseCandidate({
    favorites: state.favorites,
    statuses,
    cooldownUntil: rt.cooldownUntil,
    currentKey: rt.currentKey,
    upgradePriority: state.settings.upgradePriority,
    now: Date.now()
  });

  let tab = await getManagedTab(state);
  if (!tab) {
    rt.currentTabId = null;
    if (candidate && candidate.key !== rt.currentKey) rt.currentKey = null;
  }

  // Não interferir: se você está assistindo à aba de lurk agora (aba
  // ativa na janela em foco) e ela continua online, a subida para um
  // favorito de maior prioridade espera você sair da aba. Se a live
  // atual fechar/raider, a troca acontece mesmo assim.
  if (candidate && tab && rt.currentKey && candidate.key !== rt.currentKey &&
      statuses[rt.currentKey] && statuses[rt.currentKey].online === true && tab.active) {
    let windowFocused = false;
    try {
      const win = await chrome.windows.get(tab.windowId);
      windowFocused = !!(win && win.focused && win.state !== 'minimized');
    } catch (e) { /* sem janela, segue a troca normal */ }
    if (windowFocused) {
      rt.statusMessage = displayName(candidate.fav) + ' abriu live, mas você está assistindo ' +
        displayName(favoriteByKey(state, rt.currentKey)) +
        ' agora. Troco quando você sair dessa aba ou a live fechar.';
      await saveState(state);
      await scheduleAlarm(state);
      await updateBadge(state);
      return state;
    }
  }

  if (candidate) {
    // Modo painel: a live roda dentro do painel, sem aba lá em cima.
    if (tab) {
      try { await chrome.tabs.remove(tab.id); } catch (e) {}
      tab = null;
    }
    rt.currentKey = candidate.key;
    rt.currentTabId = null;
    startSession(state, candidate.key);
    if (previousKey !== candidate.key) {
      recordEvent(state, previousKey ? 'switch' : 'enter', candidate.key,
        previousKey ? 'trocou de ' + previousKey : 'entrou no lurk');
    }
    // A aba do painel fica mutada para a live embutida não fazer som.
    try {
      const panelUrl = chrome.runtime.getURL('options.html');
      const allTabs = await chrome.tabs.query({});
      const panelTabs = allTabs.filter((t) => t.url && t.url.indexOf(panelUrl) === 0);
      for (const panelTab of panelTabs) {
        await chrome.tabs.update(panelTab.id, { muted: !!state.settings.muteTab });
      }
    } catch (e) { /* player interno também é mutado pelo content script */ }
    rt.statusMessage = 'No lurk: ' + displayName(candidate.fav) +
      ' (prioridade ' + (candidate.index + 1) + ' de ' + state.favorites.length +
      '), dentro do painel.';
    await maybeStartDropsCheck(state);
    await saveState(state);
    await scheduleAlarm(state);
    await updateBadge(state);
    return state;
  }

  if (candidate) {
    const url = lurkUrl(state, candidate.fav);
    const tabChannel = tab && tab.url ? L.parseChannelUrl(tab.url) : null;
    const alreadyThere = tab && tabChannel &&
      L.channelKey(tabChannel) === candidate.key && tabChannel.isRoot;

    if (!alreadyThere) {
      rt.navigatingToKey = candidate.key;
      rt.currentKey = candidate.key;
      await saveState(state); // registra antes de navegar p/ o onUpdated ignorar

      if (tab) {
        tab = await chrome.tabs.update(tab.id, { url, muted: !!state.settings.muteTab, pinned: !!state.settings.pinTab, autoDiscardable: false });
      } else {
        tab = await findExistingTab(candidate.fav);
        if (tab) {
          const existingChannel = tab.url ? L.parseChannelUrl(tab.url) : null;
          if (!existingChannel || L.channelKey(existingChannel) !== candidate.key || !existingChannel.isRoot) {
            tab = await chrome.tabs.update(tab.id, { url, muted: !!state.settings.muteTab, pinned: !!state.settings.pinTab, autoDiscardable: false });
          }
        } else {
          tab = await chrome.tabs.create({
            url,
            active: false,
            pinned: !!state.settings.pinTab
          });
        }
      }
      rt.currentTabId = tab.id;
      rt.navigatingToKey = null;
    } else {
      rt.currentKey = candidate.key;
      rt.currentTabId = tab.id;
    }

    await applyTabSettings(state, rt.currentTabId, previousKey !== candidate.key);
    startSession(state, candidate.key);
    if (previousKey !== candidate.key) {
      recordEvent(state, previousKey ? 'switch' : 'enter', candidate.key,
        previousKey ? 'trocou de ' + previousKey : 'entrou no lurk');
    }
    rt.statusMessage = candidate.unknown
      ? 'Mantendo o lurk em ' + displayName(candidate.fav) +
        ' (não consegui confirmar o status agora).'
      : 'No lurk: ' + displayName(candidate.fav) +
        ' (prioridade ' + (candidate.index + 1) + ' de ' + state.favorites.length + ').';

    if (previousKey !== candidate.key) {
      const prevFav = favoriteByKey(state, previousKey);
      await notify(
        state,
        'AutoLurk',
        prevFav
          ? displayName(prevFav) + ' saiu/raidou. Agora no lurk: ' + displayName(candidate.fav) + '.'
          : 'Agora no lurk: ' + displayName(candidate.fav) + '.'
      );
    }
  } else {
    // Ninguém online: fecha a aba de lurk e segue verificando.
    if (tab) {
      rt.expectedCloseTabIds = Array.from(new Set([...(rt.expectedCloseTabIds || []), tab.id]));
      rt.currentKey = null;
      rt.currentTabId = null;
      await saveState(state);
      try { await chrome.tabs.remove(tab.id); } catch (e) { /* já fechou */ }
    } else {
      rt.currentKey = null;
      rt.currentTabId = null;
    }
    if (previousKey || rt.stats.currentSession) {
      closeCurrentSession(state);
      recordEvent(state, 'none-online', previousKey, 'nenhum favorito online');
    }
    const unknownCount = state.favorites.filter((fav) => {
      const st = statuses[L.channelKey(fav)];
      return !st || st.online === null;
    }).length;
    if (unknownCount > 0) {
      rt.statusMessage = 'Não consegui confirmar quem está online agora ' +
        '(a consulta falhou para ' + unknownCount + ' canal(is)). ' +
        'Tentando de novo em 30 segundos...';
      await saveState(state);
      try {
        await chrome.alarms.clear(ALARM_NAME);
        await chrome.alarms.create(ALARM_NAME, { delayInMinutes: 0.5 });
      } catch (e) { /* próximo ciclo normal tenta de novo */ }
      await updateBadge(state);
      return state;
    }
    const waitSeconds = effectiveCheckSeconds(state);
    rt.statusMessage = 'Nenhum favorito online agora. ' +
      (waitSeconds >= 300 && state.settings.checkSeconds < 300
        ? 'Economia automática ligada: verifico a cada 5 minutos '
        : 'Verifico de novo a cada ' + waitSeconds + 's ') +
      'e abro o primeiro que entrar ao vivo.';
    if (previousKey) {
      await notify(state, 'AutoLurk',
        'Nenhum favorito online. Continuo verificando e abro o próximo que entrar ao vivo.');
    }
  }

  await maybeStartDropsCheck(state);
  await saveState(state);
  await scheduleAlarm(state);
  await updateBadge(state);
  return state;
}

async function stopInternal(message) {
  const state = await getState();
  const tab = await getManagedTab(state);
  closeCurrentSession(state);
  recordEvent(state, 'pause', state.runtime.currentKey, message || 'pausado');
  state.settings.enabled = false;
  state.runtime.currentKey = null;
  state.runtime.currentTabId = null;
  state.runtime.pendingRaidKey = null;
  state.runtime.statusMessage = message || 'Pausado. A aba ficou aberta para você.';
  await saveState(state);
  await scheduleAlarm(state);
  await updateBadge(state);
  if (tab) {
    // Devolve a aba ao usuário: desmuta e desafixa.
    try { await chrome.tabs.update(tab.id, { muted: false, pinned: false }); } catch (e) {}
  }
  return state;
}

async function handleStreamEnded(senderTabId, reason) {
  const state = await getState();
  const rt = state.runtime;
  if (!state.settings.enabled) return state;
  if (senderTabId == null || senderTabId !== rt.currentTabId || !rt.currentKey) return state;

  const endedKey = rt.currentKey;
  const now = Date.now();
  if (rt.lastEndedKey === endedKey && now - rt.lastEndedAt < 60000) return state;
  rt.lastEndedKey = endedKey;
  rt.lastEndedAt = now;

  if (reason === 'raid') {
    rt.pendingRaidKey = endedKey;
    rt.pendingRaidAt = now;
    rt.cooldownUntil[endedKey] = now + RAID_EXCLUSION_MS;
  } else {
    rt.cooldownUntil[endedKey] = now + OFFLINE_EXCLUSION_MS;
  }
  recordEvent(state, reason === 'raid' ? 'raid' : 'offline', endedKey,
    reason === 'raid' ? 'deu raid' : 'live fechou');
  rt.currentKey = null; // mantém currentTabId: a mesma aba vai p/ o próximo
  rt.statusMessage = reason === 'raid'
    ? 'Raid detectada. Procurando o próximo favorito online...'
    : 'A live fechou. Procurando o próximo favorito online...';
  await saveState(state);
  return evaluateInternal(reason);
}

async function handleTabUrlChanged(tabId, url) {
  const state = await getState();
  const rt = state.runtime;
  if (!state.settings.enabled || tabId !== rt.currentTabId) return state;

  const parsed = L.parseChannelUrl(url);
  const newKey = parsed ? L.channelKey(parsed) : null;

  if (newKey && (newKey === rt.currentKey || newKey === rt.navigatingToKey)) {
    return state; // navegação nossa, ou continua no mesmo canal
  }

  // A aba saiu do canal do lurk.
  const previousKey = rt.currentKey;
  const previousFav = favoriteByKey(state, previousKey);
  const isRaidRedirect = /[?&](referrer|ref)=raid\b/i.test(url) ||
    (rt.pendingRaidKey === previousKey && Date.now() - rt.pendingRaidAt < 120000);

  if (!parsed) {
    // Foi para uma página que não é canal (directory, login, outro site):
    // trata como você assumindo a aba.
    return stopInternal('Você navegou na aba de lurk, então pausei para não brigar com você. Aperte Iniciar quando quiser retomar.');
  }

  if (isRaidRedirect) {
    rt.cooldownUntil[previousKey] = Date.now() + RAID_EXCLUSION_MS;
    rt.pendingRaidKey = null;
    rt.currentKey = null;
    rt.statusMessage = 'Raid detectada. Procurando o próximo favorito online...';
    await saveState(state);
    return evaluateInternal('raid-redirect');
  }

  // Sem sinal de raid: se o canal anterior já está offline, foi o fim da
  // live/redirecionamento. Se ele continua online, foi navegação manual.
  if (previousFav) {
    const status = await checkFavorite(previousFav);
    if (status.online === true) {
      return stopInternal('Você trocou de canal na aba de lurk, então pausei para não brigar com você. Aperte Iniciar quando quiser retomar.');
    }
    rt.cooldownUntil[previousKey] = Date.now() + RAID_EXCLUSION_MS;
  }
  rt.currentKey = null;
  await saveState(state);
  return evaluateInternal('channel-changed');
}

chrome.runtime.onInstalled.addListener((details) => {
  enqueue(async () => {
    const state = await getState();
    // IDs de aba não sobrevivem a reinício do navegador: não confiar.
    state.runtime.currentTabId = null;
    state.runtime.navigatingToKey = null;
    // Atualização da extensão libera a mensagem automática para testar
    // de novo, sem esperar o cooldown da tentativa anterior.
    state.runtime.autoMessage = { lastByKey: {}, lastGlobalAt: 0 };
    await saveState(state);
    if (details && (details.reason === 'install' || details.reason === 'update')) {
      await openDashboardInternal();
    }
    if (state.settings.enabled) return evaluateInternal('installed');
    return state;
  });
});

chrome.action.onClicked.addListener(() => {
  enqueue(() => openDashboardInternal());
});

chrome.runtime.onStartup.addListener(() => {
  enqueue(async () => {
    const state = await getState();
    state.runtime.currentTabId = null;
    state.runtime.navigatingToKey = null;
    state.runtime.importTabId = null;
    state.runtime.drops.checkingTabId = null;
    await saveState(state);
    if (state.settings.enabled) return evaluateInternal('startup');
    return state;
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) enqueue(() => evaluateInternal('alarm'));
});

chrome.tabs.onRemoved.addListener((tabId) => {
  enqueue(async () => {
    const state = await getState();
    const rt = state.runtime;
    const expected = rt.expectedCloseTabIds || [];
    if (expected.includes(tabId)) {
      rt.expectedCloseTabIds = expected.filter((id) => id !== tabId);
      await saveState(state);
      return state;
    }
    if (tabId === rt.importTabId) {
      rt.importTabId = null;
      if (!rt.importCandidates) rt.importStatus = 'Importação cancelada.';
      await saveState(state);
      return state;
    }
    if (tabId === rt.drops.checkingTabId) {
      rt.drops.checkingTabId = null;
      await saveState(state);
      return state;
    }
    if (state.settings.enabled && tabId === rt.currentTabId) {
      // Você fechou a aba de lurk na mão: pausa em vez de reabrir.
      closeCurrentSession(state);
      recordEvent(state, 'pause', rt.currentKey, 'aba de lurk fechada manualmente');
      state.settings.enabled = false;
      rt.currentKey = null;
      rt.currentTabId = null;
      rt.statusMessage = 'Você fechou a aba de lurk, então pausei. Aperte Iniciar quando quiser retomar.';
      await saveState(state);
      await scheduleAlarm(state);
      await updateBadge(state);
    }
    return state;
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    enqueue(() => handleTabUrlChanged(tabId, changeInfo.url));
  }
  // Rede de segurança do mudo: se a aba de lurk (em segundo plano)
  // ficar audível ou terminar de carregar a live nova, muta de novo.
  // Aba ativa não é tocada: se você trouxe pra frente e desmutou, manda você.
  if (changeInfo.audible === true) {
    enqueue(async () => {
      const state = await getState();
      if (!state.settings.enabled || !state.settings.muteTab) return state;
      if (tabId !== state.runtime.currentTabId) return state;
      if (tab && tab.active) return state;
      await applyTabSettings(state, tabId, true);
      return state;
    });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const senderTabId = sender && sender.tab ? sender.tab.id : null;

  const work = enqueue(async () => {
    const type = message && message.type;

    switch (type) {
      case 'get-state':
        return getState();

      case 'start': {
        const state = await getState();
        if (!state.favorites.length) {
          state.runtime.statusMessage = 'Adicione pelo menos um canal favorito para iniciar.';
          await saveState(state);
          return state;
        }
        state.settings.enabled = true;
        state.runtime.statusMessage = 'Procurando o favorito online de maior prioridade...';
        await saveState(state);
        return evaluateInternal('start');
      }

      case 'stop':
        return stopInternal();

      case 'evaluate-now': {
        const state = await getState();
        if (!state.settings.enabled) {
          // Só atualiza os status online/offline da lista, sem abrir aba.
          state.runtime.statuses = await checkAll(state.favorites);
          state.runtime.lastCheckAt = Date.now();
          await saveState(state);
          return state;
        }
        return evaluateInternal('manual');
      }

      case 'add-favorites': {
        const state = await getState();
        addFavoritesToState(state, message.items || []);
        // Verificação rápida só dos canais colocados agora pelo link.
        const added = (message.items || []).filter((item) =>
          state.favorites.some((f) => L.channelKey(f) === L.channelKey(item)));
        if (added.length && added.length <= 10) {
          const statuses = await checkAll(added, 5);
          Object.assign(state.runtime.statuses, statuses);
          state.runtime.lastCheckAt = Date.now();
        }
        await saveState(state);
        // Fotos em segundo plano: o painel atualiza sozinho quando chegarem.
        enqueue(() => refreshAvatarsInternal(false));
        if (state.settings.enabled) return evaluateInternal('favorites-changed');
        // Adicionar é instantâneo: status confere depois, em segundo
        // plano, sem travar o painel (importação manual por link).
        setTimeout(() => {
          checkAll(state.favorites, 5, state.runtime.statuses)
            .then((statuses) => enqueue(async () => {
              const fresh = await getState();
              fresh.runtime.statuses = Object.assign({}, fresh.runtime.statuses, statuses);
              fresh.runtime.lastCheckAt = Date.now();
              await saveState(fresh);
              return fresh;
            })).catch(() => {});
        }, 100);
        return state;
      }

      case 'remove-favorite': {
        const state = await getState();
        state.favorites = state.favorites.filter((f) => L.channelKey(f) !== message.key);
        delete state.runtime.statuses[message.key];
        delete state.runtime.cooldownUntil[message.key];
        await saveState(state);
        if (state.settings.enabled) return evaluateInternal('favorites-changed');
        return state;
      }

      case 'move-favorite': {
        const state = await getState();
        const idx = state.favorites.findIndex((f) => L.channelKey(f) === message.key);
        const target = idx + (message.direction < 0 ? -1 : 1);
        if (idx >= 0 && target >= 0 && target < state.favorites.length) {
          const [item] = state.favorites.splice(idx, 1);
          state.favorites.splice(target, 0, item);
        }
        await saveState(state);
        if (state.settings.enabled) return evaluateInternal('reordered');
        return state;
      }

      case 'reorder-favorites': {
        const state = await getState();
        const byKey = new Map(state.favorites.map((f) => [L.channelKey(f), f]));
        const ordered = [];
        for (const key of message.keys || []) {
          if (byKey.has(key)) {
            ordered.push(byKey.get(key));
            byKey.delete(key);
          }
        }
        for (const fav of byKey.values()) ordered.push(fav);
        state.favorites = ordered;
        await saveState(state);
        if (state.settings.enabled) return evaluateInternal('reordered');
        return state;
      }

      case 'refresh-avatars':
        return refreshAvatarsInternal(!!message.force);

      case 'account-detected':
        return recordTwitchAccountInternal(message.login);

      case 'update-settings': {
        const state = await getState();
        const incoming = message.settings || {};
        if ([30, 60, 120, 180, 300].includes(incoming.checkSeconds)) {
          state.settings.checkSeconds = incoming.checkSeconds;
        }
        for (const key of ['muteTab', 'pinTab', 'upgradePriority', 'notify', 'showPreviews',
          'minQuality', 'autoMessageEnabled', 'claimPoints', 'dropsNotify', 'dropsAutoClaim',
           'autoEconomy']) {
          if (typeof incoming[key] === 'boolean') state.settings[key] = incoming[key];
        }
        if (typeof incoming.autoMessageText === 'string') {
          state.settings.autoMessageText = incoming.autoMessageText.slice(0, 500);
        }
        // Ligar a mensagem ou mudar o texto libera o cooldown, para a
        // próxima entrada já mandar a mensagem nova.
        if (incoming.autoMessageEnabled === true ||
            typeof incoming.autoMessageText === 'string') {
          state.runtime.autoMessage = { lastByKey: {}, lastGlobalAt: 0 };
        }
        await saveState(state);
        await scheduleAlarm(state);
        const tab = await getManagedTab(state);
        if (tab) await applyTabSettings(state, tab.id);
        if (state.settings.enabled && incoming.upgradePriority === true) {
          return evaluateInternal('settings-changed');
        }
        return state;
      }

      case 'open-channel': {
        const state = await getState();
        const fav = favoriteByKey(state, message.key);
        if (fav) await chrome.tabs.create({ url: L.channelUrl(fav), active: true });
        return state;
      }

      case 'check-update': {
        try {
          // Sem API do GitHub (ela tem limite e devolve erro): segue o
          // redirecionamento da página da última release e lê a versão.
          const res = await fetchWithTimeout(
            'https://github.com/GabrielMichell/AutoLurk/releases/latest');
          const match = /\/releases\/tag\/v?([0-9.]+)/.exec(res.url || '');
          if (!match) return { update: null };
          const latest = match[1];
          const current = chrome.runtime.getManifest().version;
          const a = latest.split('.').map(Number);
          const b = current.split('.').map(Number);
          let newer = false;
          for (let i = 0; i < Math.max(a.length, b.length); i++) {
            if ((a[i] || 0) > (b[i] || 0)) { newer = true; break; }
            if ((a[i] || 0) < (b[i] || 0)) break;
          }
          let notes = '';
          if (newer) {
            try {
              const cr = await fetchWithTimeout(
                'https://raw.githubusercontent.com/GabrielMichell/AutoLurk/main/CHANGELOG.md');
              const text = await cr.text();
              const sec = new RegExp('## v' + latest.replace(/\./g, '\\.') +
                '[^\\n]*\\n([\\s\\S]*?)(?=\\n## |$)').exec(text);
              if (sec) notes = sec[1].trim().slice(0, 600);
            } catch (e) { /* sem notas */ }
          }
          return { update: newer
            ? { version: latest, url: res.url, notes } : null };
        } catch (e) { return { update: null }; }
      }

      case 'heartbeat': {
        if (message.twitchLogin) {
          await recordTwitchAccountInternal(message.twitchLogin);
        }
        const state = await getState();
        const managed = senderTabId != null && senderTabId === state.runtime.currentTabId;
        const panelPlayer = message.player && message.url &&
          state.runtime.currentKey &&
          L.parseChannelUrl(message.url) &&
          L.channelKey(L.parseChannelUrl(message.url)) === state.runtime.currentKey;
        if ((managed || panelPlayer) && message.player) {
          const prev = state.runtime.playerStatus || {};
          const advancing = message.player.exists && !message.player.paused &&
            typeof prev.currentTime === 'number' &&
            message.player.currentTime > prev.currentTime;
          const nextStatus = Object.assign({}, message.player, {
            advancing: advancing || (prev.advancing && message.player.exists && !message.player.paused &&
              Date.now() - (prev.at || 0) < 30000),
            at: Date.now()
          });
          state.runtime.playerStatus = nextStatus;
          // Só grava quando o estado muda (ou a cada minuto): gravar a
          // cada sinal redesenhava o painel e pesava na extensão.
          const changed = prev.exists !== nextStatus.exists ||
            prev.paused !== nextStatus.paused ||
            prev.advancing !== nextStatus.advancing ||
            Date.now() - (prev.at || 0) > 60000;
          if (changed) await saveState(state);
          if (nextStatus.exists && !nextStatus.paused && state.runtime.pendingRestore) {
            await restorePreviousTab(state);
          }
        }
        if (state.runtime.pendingRestore &&
            Date.now() - (state.runtime.pendingRestore.at || 0) > 8000) {
          await restorePreviousTab(state);
        }
        const due = state.settings.enabled &&
          Date.now() - state.runtime.lastCheckAt >= effectiveCheckSeconds(state) * 1000 - 2000;
        const flags = (s) => ({
          managed: managed || !!panelPlayer,
          enabled: s.settings.enabled,
          currentKey: s.runtime.currentKey,
          minQuality: s.settings.minQuality,
          autoMessageEnabled: s.settings.autoMessageEnabled,
          claimPoints: s.settings.claimPoints,
          muteTab: s.settings.muteTab
        });
        if (due) {
          const next = await evaluateInternal('heartbeat');
          return flags(next);
        }
        return flags(state);
      }

      case 'auto-message-request': {
        const state = await getState();
        const panelMsg = message.url && state.runtime.currentKey &&
          L.parseChannelUrl(message.url) &&
          L.channelKey(L.parseChannelUrl(message.url)) === state.runtime.currentKey;
        if (!state.settings.enabled ||
            (senderTabId !== state.runtime.currentTabId && !panelMsg) ||
            !state.runtime.currentKey) {
          return { send: false, reason: 'not-managed' };
        }
        const decision = L.shouldSendAutoMessage({
          enabled: state.settings.autoMessageEnabled,
          text: state.settings.autoMessageText,
          key: state.runtime.currentKey,
          lastByKey: state.runtime.autoMessage.lastByKey,
          lastGlobalAt: state.runtime.autoMessage.lastGlobalAt,
          now: Date.now()
        });
        if (decision.send) {
          // Registra a tentativa já: se o chat estiver restrito e falhar,
          // não fica tentando de novo e de novo.
          state.runtime.autoMessage.lastByKey[state.runtime.currentKey] = Date.now();
          state.runtime.autoMessage.lastGlobalAt = Date.now();
          await saveState(state);
        }
        return decision;
      }

      case 'auto-message-result': {
        const state = await getState();
        recordEvent(state, message.ok ? 'auto-message' : 'auto-message-failed',
          state.runtime.currentKey,
          message.ok ? 'mensagem enviada no chat'
            : ('não consegui enviar no chat' + (message.detail ? ': ' + message.detail : '')));
        await saveState(state);
        return state;
      }

      case 'points-claimed': {
        const state = await getState();
        const key = state.runtime.currentKey;
        const panelPoints = message.url && key && L.parseChannelUrl(message.url) &&
          L.channelKey(L.parseChannelUrl(message.url)) === key;
        if (key && (senderTabId === state.runtime.currentTabId || panelPoints)) {
          const stats = state.runtime.stats;
          const amount = Math.min(1000, Math.max(0, parseInt(message.amount, 10) || 50));
          stats.pointsClaimed[key] = (stats.pointsClaimed[key] || 0) + 1;
          stats.pointsAmountByKey[key] = (stats.pointsAmountByKey[key] || 0) + amount;
          stats.pointsTotalAmount = (stats.pointsTotalAmount || 0) + amount;
          await saveState(state);
        }
        return state;
      }

      case 'import-follows-start': {
        const state = await getState();
        if (state.runtime.importTabId != null &&
            Date.now() - (state.runtime.importStartedAt || 0) < 60000) return state;
        state.runtime.importStartedAt = Date.now();
        state.runtime.importCandidates = null;
        state.runtime.importStatus = 'Abrindo sua lista de canais seguidos em segundo plano...';
        const tab = await chrome.tabs.create({
          url: 'https://www.twitch.tv/directory/following/channels#lurk-import-follows',
          active: false
        });
        state.runtime.importTabId = tab.id;
        await saveState(state);
        return state;
      }

      case 'import-follows-result': {
        const state = await getState();
        const ownLogin = state.runtime.twitchAccount && state.runtime.twitchAccount.login;
        const channels = L.extractFollowedChannels(message.hrefs || [], ownLogin);
        // Mostra a lista na hora, sem travar o painel esperando a
        // conferência de quem está online (que roda em segundo plano).
        const onlineChannels = new Set(
          L.extractFollowedChannels(message.onlineHrefs || [], ownLogin));
        const pageKnowsOnline = onlineChannels.size > 0;
        state.runtime.importCandidates = channels.map((channel) => ({
          channel,
          online: pageKnowsOnline ? onlineChannels.has(channel) : null
        }));
        state.runtime.importStatus = !channels.length
          ? 'Não encontrei canais seguidos. Confira se você está logado na Twitch neste navegador.'
          : pageKnowsOnline
            ? 'Encontrei ' + channels.length + ' canais seguidos, ' + onlineChannels.size +
              ' online agora. Mostrando só os online — escolha quais entram nos favoritos.'
            : 'Encontrei ' + channels.length + ' canais seguidos. Conferindo quem está online...';
        const tabId = state.runtime.importTabId;
        state.runtime.importTabId = null;
        await saveState(state);
        if (tabId != null) {
          try { await chrome.tabs.remove(tabId); } catch (e) {}
        }
        if (channels.length && !pageKnowsOnline) {
          // Importação progressiva: confere em lotes e publica os
          // online assim que aparecem; os offline vão entrando na
          // lista aos poucos, sem travar nem estourar o limite.
          setTimeout(async () => {
            const known = {};
            for (let i = 0; i < channels.length; i += 5) {
              const batch = channels.slice(i, i + 5);
              const statuses = await checkAll(
                batch.map((channel) => ({ platform: 'twitch', channel })), 5);
              batch.forEach((channel) => {
                const st = statuses['twitch:' + channel];
                known[channel] = st ? st.online : null;
              });
              const done = Math.min(i + 5, channels.length);
              await enqueue(async () => {
                const fresh = await getState();
                if (!fresh.runtime.importCandidates) return fresh;
                const candidates = channels.map((channel) => ({
                  channel,
                  online: channel in known ? known[channel] : null
                }));
                const onlineCount = candidates.filter((c) => c.online === true).length;
                fresh.runtime.importCandidates = candidates;
                fresh.runtime.importStatus = done < channels.length
                  ? 'Conferindo seus canais seguidos: ' + done + ' de ' + channels.length +
                    ' (' + onlineCount + ' online até agora). Os online já aparecem abaixo.'
                  : onlineCount > 0
                    ? 'Encontrei ' + channels.length + ' canais seguidos, ' + onlineCount +
                      ' online agora. Mostrando só os online — escolha quais entram nos favoritos.'
                    : 'Encontrei ' + channels.length +
                      ' canais seguidos, nenhum online agora. Mostrando só 10 — escolha quais entram nos favoritos.';
                await saveState(fresh);
                return fresh;
              });
            }
          }, 100);
        }
        return state;
      }

      case 'import-follows-add': {
        const state = await getState();
        const items = (message.channels || []).map((channel) => ({ platform: 'twitch', channel }));
        const known = {};
        (state.runtime.importCandidates || []).forEach((c) => {
          known['twitch:' + c.channel] = c.online;
        });
        const added = addFavoritesToState(state, items);
        items.forEach((item) => {
          const key = L.channelKey(item);
          if (known[key] !== undefined && known[key] !== null) {
            state.runtime.statuses[key] = {
              online: known[key],
              detail: known[key] ? 'online' : 'offline',
              checkedAt: Date.now()
            };
          }
        });
        state.runtime.importCandidates = null;
        state.runtime.importStatus = added
          ? added + ' canal(is) adicionado(s) aos favoritos.'
          : 'Nenhum canal novo adicionado (já estavam na lista).';
        await saveState(state);
        enqueue(() => refreshAvatarsInternal(false));
        if (state.settings.enabled) return evaluateInternal('favorites-changed');
        state.runtime.statuses = await checkAll(state.favorites);
        state.runtime.lastCheckAt = Date.now();
        await saveState(state);
        return state;
      }

      case 'import-follows-cancel': {
        const state = await getState();
        state.runtime.importCandidates = null;
        state.runtime.importStatus = '';
        await saveState(state);
        return state;
      }

      case 'export-backup': {
        const state = await getState();
        return {
          backup: {
            app: 'autolurk',
            version: 1,
            exportedAt: new Date().toISOString(),
            favorites: state.favorites.map((f) => ({ platform: f.platform, channel: f.channel })),
            settings: Object.assign({}, state.settings, { enabled: undefined })
          }
        };
      }

      case 'import-backup': {
        const state = await getState();
        const valid = L.validateBackup(message.backup);
        if (!valid) return { error: 'Arquivo de backup inválido.' };
        state.favorites = valid.favorites;
        Object.assign(state.settings, valid.settings);
        state.runtime.statuses = {};
        await saveState(state);
        enqueue(() => refreshAvatarsInternal(false));
        if (state.settings.enabled) return evaluateInternal('backup-imported');
        state.runtime.statuses = await checkAll(state.favorites);
        state.runtime.lastCheckAt = Date.now();
        await saveState(state);
        return state;
      }

      case 'drops-check-now': {
        const state = await getState();
        const started = await startDropsCheckInternal(state, true);
        if (!started) {
          state.runtime.statusMessage = 'Já estou verificando seus drops em segundo plano...';
        }
        await saveState(state);
        return state;
      }

      case 'drops-result': {
        const state = await getState();
        const drops = state.runtime.drops;
        const claimable = Math.max(0, parseInt(message.claimable, 10) || 0);
        const claimed = Math.max(0, parseInt(message.claimed, 10) || 0);
        drops.lastCheckAt = Date.now();
        drops.lastClaimable = claimable;
        const tabId = drops.checkingTabId;
        drops.checkingTabId = null;
        if (claimed > 0) {
          state.runtime.stats.dropsClaimed += claimed;
          // Atribui ao canal que estava em lurk (estatística por canal).
          const sessionKey = state.runtime.stats.currentSession &&
            state.runtime.stats.currentSession.key;
          if (sessionKey) {
            const byKey = state.runtime.stats.dropsByKey || {};
            byKey[sessionKey] = (byKey[sessionKey] || 0) + claimed;
            state.runtime.stats.dropsByKey = byKey;
          }
          recordEvent(state, 'drops-claimed', sessionKey || null,
            claimed + ' drop(s) resgatado(s)');
          await notify(state, 'AutoLurk',
            claimed + ' drop(s) resgatado(s) automaticamente.');
        } else if (claimable > 0 && state.settings.dropsNotify) {
          recordEvent(state, 'drops-ready', null, claimable + ' drop(s) pronto(s) para resgatar');
          await notify(state, 'AutoLurk',
            'Você tem ' + claimable + ' drop(s) pronto(s) para resgatar no inventário da Twitch.');
        }
        await saveState(state);
        if (tabId != null) {
          try { await chrome.tabs.remove(tabId); } catch (e) {}
        }
        return state;
      }

      case 'stream-ended':
        return handleStreamEnded(senderTabId, message.reason === 'raid' ? 'raid' : 'offline');

      default:
        return getState();
    }
  });

  work.then(sendResponse).catch((err) => {
    sendResponse({ error: String(err && err.message ? err.message : err) });
  });
  return true; // resposta assíncrona
});
