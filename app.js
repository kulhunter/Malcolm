(() => {
  'use strict';

  const STORAGE = {
    FAVORITES: 'teve_favorites_v1',
    HIDDEN: 'teve_hidden_v1',
    VIEWS: 'teve_views_v1',
    LAST_CHANNEL: 'teve_last_channel_v1',
    MALCOLM_PROGRESS: 'malcolm_progress',
  };

  const LANG_LABELS = {
    cl: 'Chile',
    es: 'Español',
    en: 'Inglés',
    multi: 'Multi',
  };

  const ARCHIVE_COLLECTIONS = {
    movies: 'https://archive.org/advancedsearch.php?q=collection:(feature_films)%20AND%20mediatype:(movies)&fl[]=identifier,title,description,year&sort[]=downloads+desc&output=json&rows=18',
    animation: 'https://archive.org/advancedsearch.php?q=collection:(animationandcartoons)%20AND%20mediatype:(movies)&fl[]=identifier,title,description,year&sort[]=downloads+desc&output=json&rows=18',
    tv: 'https://archive.org/advancedsearch.php?q=collection:(classic_tv)%20AND%20mediatype:(movies)&fl[]=identifier,title,description,year&sort[]=downloads+desc&output=json&rows=18',
  };

  const state = {
    allChannels: [],
    filteredChannels: [],
    malcolmEpisodes: [],
    selectedSeason: 1,
    activeScreen: 'vod', // 'vod' | 'live'
    activeMode: 'live',  // 'live' | 'favorites' | 'popular'
    activeLang: 'all',
    activeCategory: 'Todas',
    searchQuery: '',
    highlightedId: null,
    tunedId: null,
    dialLimit: 200,
    osdVisible: true,
    favorites: new Set(loadJson(STORAGE.FAVORITES, [])),
    hiddenIds: new Set(loadJson(STORAGE.HIDDEN, [])),
    viewCounts: loadJson(STORAGE.VIEWS, {}),
    hls: null,
    subOffsetMs: 0,
    currentSrt: '',
    activeVodEp: null,
    currentArchiveId: null,
    hudTimer: null,
    virtualTimer: null,
    archiveLoaded: false,
  };

  const els = {
    announcer: document.getElementById('live-announcer'),

    // Home / VOD (Netflix)
    homeView: document.getElementById('home-view'),
    navTabVod: document.getElementById('nav-tab-vod'),
    navTabLive: document.getElementById('nav-tab-live'),
    navLiveCount: document.getElementById('nav-live-count'),
    btnHeroPlay: document.getElementById('btn-hero-play'),
    heroPlayLabel: document.getElementById('hero-play-label'),
    btnHeroLiveTv: document.getElementById('btn-hero-live-tv'),
    btnHeroMalcolm247: document.getElementById('btn-hero-malcolm-247'),
    btnSeeAllChannels: document.getElementById('btn-see-all-channels'),
    seasonTabs: document.getElementById('season-tabs'),
    episodeGrid: document.getElementById('episode-grid'),
    archiveMoviesRail: document.getElementById('archive-rail-movies'),
    archiveAnimRail: document.getElementById('archive-rail-animation'),
    archiveTvRail: document.getElementById('archive-rail-tv'),

    // Live TV Stage (ZappingTV)
    liveStage: document.getElementById('live-stage'),
    liveVideo: document.getElementById('live-video'),
    liveTrack: document.getElementById('live-track'),
    statusBanner: document.getElementById('stream-status-banner'),
    statusTitle: document.getElementById('stream-status-title'),
    statusDesc: document.getElementById('stream-status-desc'),
    btnRetryStream: document.getElementById('btn-retry-stream'),
    btnNextWorking: document.getElementById('btn-next-working'),

    osd: document.getElementById('zapping-osd'),
    btnOsdBackVod: document.getElementById('btn-osd-back-vod'),
    btnOsdFav: document.getElementById('btn-osd-fav'),
    btnCloseOsd: document.getElementById('btn-close-osd'),
    floatingHud: document.getElementById('floating-hud'),
    btnHudBackVod: document.getElementById('btn-hud-back-vod'),
    btnOpenGuide: document.getElementById('btn-open-guide'),
    hudChNum: document.getElementById('hud-ch-num'),
    hudChName: document.getElementById('hud-ch-name'),
    hudChProgram: document.getElementById('hud-ch-program'),
    btnHudPrev: document.getElementById('btn-hud-prev'),
    btnHudNext: document.getElementById('btn-hud-next'),
    btnHudFav: document.getElementById('btn-hud-fav'),
    btnHudMute: document.getElementById('btn-hud-mute'),
    hudMuteLabel: document.getElementById('hud-mute-label'),
    btnHudFullscreen: document.getElementById('btn-hud-fullscreen'),

    searchInput: document.getElementById('channel-search'),
    categoryPills: document.getElementById('category-pills'),
    dialListLabel: document.getElementById('dial-list-label'),
    dialCount: document.getElementById('dial-count'),
    dial: document.getElementById('channel-dial'),

    osdLiveName: document.getElementById('osd-live-channel-name'),
    osdLiveMeta: document.getElementById('osd-live-channel-meta'),
    btnOsdMute: document.getElementById('btn-osd-mute'),
    osdMuteText: document.getElementById('osd-mute-text'),

    previewPoster: document.getElementById('preview-poster'),
    previewLogo: document.getElementById('preview-logo'),
    previewNum: document.getElementById('preview-number'),
    previewCat: document.getElementById('preview-category'),
    previewLang: document.getElementById('preview-lang'),
    previewTitle: document.getElementById('preview-title'),
    previewProgram: document.getElementById('preview-program'),
    previewTimeRange: document.getElementById('preview-time-range'),
    previewNetwork: document.getElementById('preview-network'),
    previewProgressBar: document.getElementById('preview-progress-bar'),
    btnTuneSelected: document.getElementById('btn-tune-selected'),
    btnPreviewFav: document.getElementById('btn-preview-fav'),
    previewFavText: document.getElementById('preview-fav-text'),
    btnPreviewHide: document.getElementById('btn-preview-hide'),

    // VOD Player
    vodPlayerView: document.getElementById('vod-player-view'),
    btnVodClosePlayer: document.getElementById('btn-vod-close-player'),
    vodPlayerCode: document.getElementById('vod-player-code'),
    vodPlayerTitle: document.getElementById('vod-player-title'),
    vodVideo: document.getElementById('vod-video'),
    vodTrack: document.getElementById('vod-track'),
    btnVodNext: document.getElementById('btn-vod-next'),
    btnSubMinus: document.getElementById('btn-sub-minus'),
    btnSubPlus: document.getElementById('btn-sub-plus'),
    vodSyncToast: document.getElementById('vod-sync-toast'),

    // Archive Dialog
    archiveDialog: document.getElementById('archive-dialog'),
    archiveDialogTitle: document.getElementById('archive-dialog-title'),
    archiveDialogDesc: document.getElementById('archive-dialog-desc'),
    archiveDialogVideoWrap: document.getElementById('archive-dialog-video-wrap'),
    archiveDialogIframe: document.getElementById('archive-dialog-iframe'),
    btnArchivePlay: document.getElementById('btn-archive-play'),
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore
    }
  }

  function announce(msg) {
    if (els.announcer) els.announcer.textContent = msg;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function formatClock(ms) {
    return new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function getMalcolmLivePosition() {
    const eps = state.malcolmEpisodes;
    if (!eps.length) return null;

    const totalSec = eps.reduce((acc, ep) => acc + (ep.durationSec || 1320), 0);
    let cursor = Math.floor(Date.now() / 1000) % totalSec;

    for (let i = 0; i < eps.length; i++) {
      const dur = eps[i].durationSec || 1320;
      if (cursor < dur) {
        const startMs = Date.now() - cursor * 1000;
        const endMs = startMs + dur * 1000;
        return {
          episode: eps[i],
          offsetSec: cursor,
          durationSec: dur,
          progressPct: Math.round((cursor / dur) * 100),
          timeRange: `${formatClock(startMs)} - ${formatClock(endMs)}`,
        };
      }
      cursor -= dur;
    }
    return {
      episode: eps[0],
      offsetSec: 0,
      durationSec: 1320,
      progressPct: 0,
      timeRange: '24/7 EN VIVO',
    };
  }

  function getLiveBlockMeta() {
    const now = new Date();
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 3600000);
    const pct = Math.min(98, Math.max(4, Math.round((now.getMinutes() / 60) * 100)));
    return {
      timeRange: `${formatClock(start.getTime())} - ${formatClock(end.getTime())}`,
      progressPct: pct,
    };
  }

  function buildVirtualChannels() {
    if (!state.malcolmEpisodes.length) return [];
    return [
      {
        id: 'virtual-malcolm-247',
        number: 1,
        name: 'Malcolm 24/7',
        category: 'Comedia',
        language: 'es',
        country: 'CL',
        network: 'TEVE.cl · Archive.org',
        logo: './logomalcolm.webp',
        poster: './fondomalcolm.webp',
        isVirtualMalcolm: true,
      },
    ];
  }

  async function init() {
    bindEvents();

    // Los canales y el catálogo VOD son independientes: un fallo en uno
    // nunca debe impedir que la otra sección arranque.
    const channelsTask = fetch('./data/channels.json')
      .then((response) => {
        if (!response.ok) throw new Error(`Canales: HTTP ${response.status}`);
        return response.json();
      })
      .catch((error) => {
        console.error('No se pudo cargar la guía de canales:', error);
        return { channels: [], loadError: true };
      });

    const malcolmTask = fetch('./data/malcolm.json')
      .then((response) => {
        if (!response.ok) throw new Error(`Malcolm: HTTP ${response.status}`);
        return response.json();
      })
      .catch((error) => {
        console.error('No se pudo cargar el catálogo de Malcolm:', error);
        return [];
      });

    const [channelsPayload, malcolmEpisodes] = await Promise.all([channelsTask, malcolmTask]);
    state.malcolmEpisodes = Array.isArray(malcolmEpisodes) ? malcolmEpisodes : [];

    const virtuals = buildVirtualChannels();
    const liveList = Array.isArray(channelsPayload.channels)
      ? channelsPayload.channels.map((ch) => ({
          ...ch,
          id: ch.id || `ch-${ch.number}-${ch.name}`,
        }))
      : [];

    state.allChannels = [...virtuals, ...liveList];
    els.navLiveCount.textContent = `(${state.allChannels.length.toLocaleString('es-CL')})`;

    initVodMalcolm();
    renderCategoryPills();
    applyFilters();

    if (channelsPayload.loadError) {
      announce('No se pudo cargar la guía de canales. Puedes volver a intentarlo recargando la página.');
    }

    // La experiencia inicial es TV en vivo. El reproductor parte silenciado
    // por las restricciones de autoplay de Safari, Chrome y navegadores móviles.
    enterLiveScreen({ autoTune: false });

    refreshIcons();
    startClockUpdater();
  }

  function startClockUpdater() {
    if (state.virtualTimer) clearInterval(state.virtualTimer);
    state.virtualTimer = setInterval(() => {
      if (state.activeScreen === 'live' && state.highlightedId) {
        const ch = state.allChannels.find((c) => c.id === state.highlightedId);
        if (ch) updatePreviewCard(ch);
      }
    }, 15000);
  }

  // --- CAMBIO ENTRE VOD (NETFLIX) Y TV EN VIVO 24/7 (ZAPPINGTV) ---
  function enterVodScreen() {
    state.activeScreen = 'vod';
    destroyHls();
    els.liveVideo.pause();
    els.liveVideo.removeAttribute('src');
    els.liveVideo.load();

    els.liveStage.classList.add('is-hidden');
    els.homeView.classList.remove('hidden');
    if (!state.archiveLoaded) {
      state.archiveLoaded = true;
      loadArchiveCollections();
    }

    els.navTabVod.className = 'px-3.5 py-1.5 rounded-full bg-white text-black text-xs md:text-sm font-bold transition inline-flex items-center gap-1.5';
    els.navTabLive.className = 'px-3.5 py-1.5 rounded-full text-slate-200 hover:text-white hover:bg-white/10 text-xs md:text-sm font-bold transition inline-flex items-center gap-1.5';
    refreshIcons();
  }

  function enterLiveScreen({ lang = null, cat = null, channelId = null, autoTune = false } = {}) {
    state.activeScreen = 'live';
    if (lang !== null) {
      state.activeLang = lang;
      syncLangButtons();
    }
    if (cat !== null) {
      state.activeCategory = cat;
      renderCategoryPills();
    }
    state.activeMode = 'live';
    syncModeButtons();
    applyFilters();

    els.homeView.classList.add('hidden');
    els.liveStage.classList.remove('is-hidden');
    setOsdVisible(!autoTune);

    const savedId = loadJson(STORAGE.LAST_CHANNEL, null);
    const target =
      (channelId && state.allChannels.find((c) => c.id === channelId)) ||
      state.filteredChannels.find((c) => c.id === savedId) ||
      state.filteredChannels.find((c) => !c.isVirtualMalcolm) ||
      state.filteredChannels[0];

    if (target) {
      selectChannelInDial(target.id, !autoTune);
      tuneChannel(target.id, { hideOsd: autoTune, autoUnmute: autoTune });
    }
    refreshIcons();
  }

  function syncLangButtons() {
    document.querySelectorAll('.filter-lang-btn').forEach((b) => {
      const active = b.dataset.lang === state.activeLang;
      b.className = `filter-lang-btn px-3 py-1 rounded-full text-xs whitespace-nowrap transition ${
        active ? 'bg-yellow-400 text-black font-bold' : 'bg-white/10 text-gray-200 hover:bg-white/20 font-semibold'
      }`;
    });
  }

  function syncModeButtons() {
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      if (btn.dataset.mode === 'vod') return;
      const isCurrent = btn.dataset.mode === state.activeMode;
      btn.setAttribute('aria-current', isCurrent ? 'page' : 'false');
      btn.classList.toggle('bg-white/12', isCurrent);
      btn.classList.toggle('text-white', isCurrent);
      btn.classList.toggle('font-bold', isCurrent);
      btn.classList.toggle('text-gray-400', !isCurrent);
      const icon = btn.querySelector('i, svg');
      if (icon) icon.classList.toggle('text-yellow-400', isCurrent);
    });
  }

  function renderCategoryPills() {
    const categories = ['Todas', ...new Set(state.allChannels.map((c) => c.category).filter(Boolean))];
    els.categoryPills.innerHTML = categories
      .map((cat) => {
        const active = cat === state.activeCategory;
        return `<button type="button" data-cat="${escapeHtml(cat)}" class="filter-cat-btn px-3 py-1 rounded-full text-xs whitespace-nowrap transition ${
          active
            ? 'bg-white text-black font-bold'
            : 'bg-white/5 text-gray-300 hover:bg-white/15 font-medium'
        }">${escapeHtml(cat)}</button>`;
      })
      .join('');
  }

  function applyFilters() {
    const q = state.searchQuery.trim().toLowerCase();
    let list = state.allChannels.filter((ch) => !state.hiddenIds.has(ch.id));

    if (state.activeMode === 'favorites') {
      list = list.filter((ch) => state.favorites.has(ch.id));
    } else if (state.activeMode === 'popular') {
      list = [...list].sort((a, b) => {
        const va = state.viewCounts[a.id] || 0;
        const vb = state.viewCounts[b.id] || 0;
        if (vb !== va) return vb - va;
        return (a.number || 9999) - (b.number || 9999);
      });
    }

    if (state.activeLang !== 'all') {
      list = list.filter((ch) => ch.language === state.activeLang);
    }

    if (state.activeCategory !== 'Todas') {
      list = list.filter((ch) => ch.category === state.activeCategory);
    }

    if (q) {
      list = list.filter((ch) => {
        const hay = `${ch.number} ${ch.name} ${ch.category} ${ch.network || ''} ${ch.country || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    state.filteredChannels = list;
    state.dialLimit = 200;
    renderDial();
  }

  function renderDial() {
    const list = state.filteredChannels;
    els.dialCount.textContent = `${list.length}`;

    const modeTitles = {
      live: 'Canales 24/7',
      favorites: 'Tus Favoritos',
      popular: 'Más vistos',
    };
    els.dialListLabel.textContent = modeTitles[state.activeMode] || 'Canales 24/7';

    if (!list.length) {
      els.dial.innerHTML = `
        <div class="p-5 text-center text-gray-400 text-sm bg-white/5 rounded-xl border border-white/10">
          No encontramos canales con ese filtro. Prueba limpiando la búsqueda.
        </div>`;
      return;
    }

    if (!list.some((c) => c.id === state.highlightedId)) {
      state.highlightedId = list[0].id;
    }

    const renderSlice = list.slice(0, state.dialLimit);

    let html = renderSlice
      .map((ch) => {
        const selected = ch.id === state.highlightedId;
        const tuned = ch.id === state.tunedId;
        const numStr = String(ch.number).padStart(3, '0');
        const isFav = state.favorites.has(ch.id);

        return `
          <button
            type="button"
            role="option"
            aria-selected="${selected ? 'true' : 'false'}"
            tabindex="${selected ? '0' : '-1'}"
            data-channel-id="${escapeHtml(ch.id)}"
            class="channel-dial-item ${selected ? 'is-selected' : ''}"
          >
            <span class="channel-num">${numStr}</span>
            <span class="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center overflow-hidden flex-none text-[10px] font-bold text-gray-300">
              ${
                ch.logo
                  ? `<img src="${escapeHtml(ch.logo)}" alt="" loading="lazy" class="w-full h-full object-contain p-0.5" onerror="this.remove()">`
                  : escapeHtml(ch.name.slice(0, 2).toUpperCase())
              }
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-bold truncate">${escapeHtml(ch.name)}</span>
              <span class="block text-[11px] text-gray-400 truncate">${escapeHtml(ch.category)} · ${escapeHtml(LANG_LABELS[ch.language] || ch.language)}</span>
            </span>
            ${tuned ? '<span class="w-2 h-2 rounded-full bg-red-500 flex-none" title="Reproduciendo"></span>' : ''}
            ${isFav ? '<span class="text-yellow-400 text-xs flex-none" aria-label="Favorito">★</span>' : ''}
          </button>`;
      })
      .join('');

    if (list.length > renderSlice.length) {
      html += `
        <button type="button" id="btn-load-more-dial" class="w-full py-2.5 mt-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-yellow-400 transition">
          Cargar más canales (${list.length - state.dialLimit} restantes)
        </button>`;
    }

    els.dial.innerHTML = html;

    const highlighted = state.allChannels.find((c) => c.id === state.highlightedId);
    if (highlighted) updatePreviewCard(highlighted);
  }

  function selectChannelInDial(channelId, focusEl = true) {
    state.highlightedId = channelId;
    const buttons = els.dial.querySelectorAll('.channel-dial-item');
    buttons.forEach((btn) => {
      const match = btn.dataset.channelId === channelId;
      btn.classList.toggle('is-selected', match);
      btn.setAttribute('aria-selected', match ? 'true' : 'false');
      btn.setAttribute('tabindex', match ? '0' : '-1');
      if (match) {
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (focusEl) btn.focus({ preventScroll: true });
      }
    });
    const ch = state.allChannels.find((c) => c.id === channelId);
    if (ch) updatePreviewCard(ch);
  }

  function updatePreviewCard(ch) {
    const numStr = String(ch.number).padStart(3, '0');
    els.previewNum.textContent = `#${numStr}`;
    els.previewCat.textContent = ch.category || '24/7';
    els.previewLang.textContent = LANG_LABELS[ch.language] || ch.language || 'LIVE';
    els.previewTitle.textContent = ch.name;
    els.previewNetwork.textContent = ch.network || 'Señal Pública 24/7';

    if (ch.logo) {
      els.previewLogo.src = ch.logo;
      els.previewLogo.classList.remove('hidden');
      els.previewLogo.onerror = () => els.previewLogo.classList.add('hidden');
    } else {
      els.previewLogo.classList.add('hidden');
    }

    if (ch.isVirtualMalcolm) {
      const liveInfo = getMalcolmLivePosition();
      if (liveInfo) {
        els.previewPoster.src = liveInfo.episode.thumbnail || './fondomalcolm.webp';
        els.previewPoster.classList.remove('hidden');
        els.previewProgram.textContent = `${liveInfo.episode.id} · ${liveInfo.episode.title}`;
        els.previewTimeRange.textContent = liveInfo.timeRange;
        els.previewProgressBar.style.width = `${liveInfo.progressPct}%`;
      }
    } else {
      const block = getLiveBlockMeta();
      if (ch.poster) {
        els.previewPoster.src = ch.poster;
        els.previewPoster.classList.remove('hidden');
      } else {
        els.previewPoster.classList.add('hidden');
      }
      els.previewProgram.textContent = `Emisión continua 24/7 · ${ch.category}`;
      els.previewTimeRange.textContent = block.timeRange;
      els.previewProgressBar.style.width = `${block.progressPct}%`;
    }

    const isFav = state.favorites.has(ch.id);
    els.btnPreviewFav.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    els.previewFavText.textContent = isFav ? 'En Favoritos' : 'Favorito';
  }

  function destroyHls() {
    if (state.hls) {
      state.hls.destroy();
      state.hls = null;
    }
  }

  function showStreamStatus(title, desc) {
    els.statusTitle.textContent = title;
    els.statusDesc.textContent = desc;
    els.statusBanner.classList.remove('hidden');
  }

  function hideStreamStatus() {
    els.statusBanner.classList.add('hidden');
  }

  function tuneChannel(channelId, opts = {}) {
    const { hideOsd = true, autoUnmute = true } = opts;
    const ch = state.allChannels.find((c) => c.id === channelId);
    if (!ch) return;

    state.tunedId = ch.id;
    state.highlightedId = ch.id;
    saveJson(STORAGE.LAST_CHANNEL, ch.id);

    state.viewCounts[ch.id] = (state.viewCounts[ch.id] || 0) + 1;
    saveJson(STORAGE.VIEWS, state.viewCounts);

    const numStr = String(ch.number).padStart(3, '0');
    els.hudChNum.textContent = numStr;
    els.hudChName.textContent = ch.name;
    els.osdLiveName.textContent = `${numStr} · ${ch.name}`;
    els.osdLiveMeta.textContent = `${ch.category} · ${LANG_LABELS[ch.language] || ch.language}`;

    updateFavButtonStates();
    hideStreamStatus();
    destroyHls();
    els.liveTrack.src = '';
    if (els.liveVideo.textTracks && els.liveVideo.textTracks.length > 0) {
      els.liveVideo.textTracks[0].mode = 'disabled';
    }
    els.liveVideo.onended = null;

    // Cada sintonización define explícitamente el estado de audio. Así no se
    // hereda un sonido activado accidentalmente desde una sesión anterior.
    els.liveVideo.muted = !autoUnmute;
    updateMuteUi();

    if (ch.isVirtualMalcolm) {
      playVirtualMalcolmEpisode();
    } else {
      playHlsStream(ch);
    }

    renderDial();
    announce(`Sintonizando canal ${numStr}: ${ch.name}`);
    if (hideOsd) setOsdVisible(false);
  }

  function playVirtualMalcolmEpisode() {
    const liveInfo = getMalcolmLivePosition();
    if (!liveInfo) return;
    const ep = liveInfo.episode;
    els.hudChProgram.textContent = `${ep.id} · ${ep.title}`;

    els.liveVideo.src = ep.url;
    loadSubtitleForTrack(ep, els.liveTrack, els.liveVideo, 0);
    els.liveVideo.load();
    els.liveVideo.onloadedmetadata = () => {
      if (liveInfo.offsetSec > 0 && liveInfo.offsetSec < els.liveVideo.duration - 5) {
        els.liveVideo.currentTime = liveInfo.offsetSec;
      }
      els.liveVideo.play().catch(() => {});
    };
    els.liveVideo.onended = () => {
      if (state.activeScreen === 'live' && state.tunedId === 'virtual-malcolm-247') {
        playVirtualMalcolmEpisode();
      }
    };
  }

  function playHlsStream(ch) {
    els.hudChProgram.textContent = `${ch.category} · Señal 24/7`;
    const video = els.liveVideo;

    if (window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: true,
        manifestLoadingTimeOut: 10000,
      });
      state.hls = hls;
      hls.loadSource(ch.url);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        hideStreamStatus();
        video.play().catch(() => {});
      });
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          showStreamStatus(
            `${ch.name} no disponible`,
            'Este canal puede estar temporalmente caído o restringido por región. Prueba con el siguiente canal.'
          );
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = ch.url;
      video.addEventListener('error', () => {
        showStreamStatus(`${ch.name} no disponible`, 'No se pudo cargar este stream en tu navegador.');
      }, { once: true });
      video.play().catch(() => {});
    } else {
      showStreamStatus('Navegador incompatible', 'Tu navegador no soporta reproducción HLS.');
    }
  }

  function stepChannel(delta) {
    const list = state.filteredChannels;
    if (!list.length) return;
    const baseId = state.osdVisible ? state.highlightedId : state.tunedId;
    let idx = list.findIndex((c) => c.id === baseId);
    if (idx === -1) idx = 0;
    const nextIdx = (idx + delta + list.length) % list.length;
    const nextCh = list[nextIdx];

    if (nextIdx >= state.dialLimit) {
      state.dialLimit = Math.min(list.length, nextIdx + 100);
      renderDial();
    }

    if (state.osdVisible) {
      selectChannelInDial(nextCh.id, true);
    } else {
      tuneChannel(nextCh.id, { hideOsd: false, autoUnmute: true });
      pokeFloatingHud();
    }
  }

  function setOsdVisible(visible) {
    state.osdVisible = visible;
    els.osd.classList.toggle('is-hidden', !visible);
    if (visible) {
      els.osd.removeAttribute('inert');
      els.floatingHud.classList.add('is-idle');
      const activeBtn = els.dial.querySelector('.channel-dial-item.is-selected');
      if (activeBtn) activeBtn.focus({ preventScroll: true });
    } else {
      els.osd.setAttribute('inert', '');
      pokeFloatingHud();
    }
  }

  function pokeFloatingHud() {
    if (state.activeScreen !== 'live' || state.osdVisible) return;
    els.floatingHud.classList.remove('is-idle');
    clearTimeout(state.hudTimer);
    state.hudTimer = setTimeout(() => {
      if (state.activeScreen === 'live' && !state.osdVisible) {
        els.floatingHud.classList.add('is-idle');
      }
    }, 3500);
  }

  function toggleMute() {
    els.liveVideo.muted = !els.liveVideo.muted;
    if (!els.liveVideo.muted && els.liveVideo.paused) {
      els.liveVideo.play().catch(() => {});
    }
    updateMuteUi();
  }

  function updateMuteUi() {
    const muted = els.liveVideo.muted;
    els.hudMuteLabel.textContent = muted ? 'Activar sonido' : 'Silenciar';
    els.osdMuteText.textContent = muted ? 'Sin sonido' : 'Con sonido';
    const iconName = muted ? 'volume-x' : 'volume-2';
    els.btnHudMute.querySelector('i, svg')?.setAttribute('data-lucide', iconName);
    els.btnOsdMute.querySelector('i, svg')?.setAttribute('data-lucide', iconName);
    refreshIcons();
  }

  function toggleFavorite(channelId) {
    if (!channelId) return;
    if (state.favorites.has(channelId)) {
      state.favorites.delete(channelId);
      announce('Quitado de favoritos');
    } else {
      state.favorites.add(channelId);
      announce('Agregado a favoritos');
    }
    saveJson(STORAGE.FAVORITES, [...state.favorites]);
    updateFavButtonStates();
    applyFilters();
  }

  function hideChannel(channelId) {
    if (!channelId) return;
    state.hiddenIds.add(channelId);
    saveJson(STORAGE.HIDDEN, [...state.hiddenIds]);
    applyFilters();
    if (state.filteredChannels.length) {
      selectChannelInDial(state.filteredChannels[0].id, false);
    }
    announce('Canal ocultado de tu guía');
  }

  function updateFavButtonStates() {
    const tunedFav = state.tunedId ? state.favorites.has(state.tunedId) : false;
    [els.btnHudFav, els.btnOsdFav].forEach((button) => {
      button.setAttribute('aria-pressed', tunedFav ? 'true' : 'false');
      button.setAttribute('aria-label', tunedFav ? 'Quitar canal de favoritos' : 'Agregar canal a favoritos');
      button.classList.toggle('text-yellow-400', tunedFav);
      button.classList.toggle('bg-yellow-400/15', tunedFav);
      button.classList.toggle('border', tunedFav);
      button.classList.toggle('border-yellow-400/30', tunedFav);
    });
    if (state.highlightedId) {
      const ch = state.allChannels.find((c) => c.id === state.highlightedId);
      if (ch) updatePreviewCard(ch);
    }
  }

  // --- SUBTÍTULOS ---
  function shiftTime(timeStr, offsetMs) {
    const parts = timeStr.split(/[:,]/);
    let totalMs =
      parseInt(parts[0], 10) * 3600000 +
      parseInt(parts[1], 10) * 60000 +
      parseInt(parts[2], 10) * 1000 +
      parseInt(parts[3], 10) +
      offsetMs;
    if (totalMs < 0) totalMs = 0;

    const h = Math.floor(totalMs / 3600000);
    totalMs %= 3600000;
    const m = Math.floor(totalMs / 60000);
    totalMs %= 60000;
    const s = Math.floor(totalMs / 1000);
    const ms = totalMs % 1000;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  function convertSrtToVtt(srt, offsetMs = 0) {
    return (
      'WEBVTT\n\n' +
      srt
        .replace(/\r\n/g, '\n')
        .replace(/\{\\([ibu])\}/g, '<$1>')
        .replace(/\{\\([ibu])0\}/g, '</$1>')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/g, (_, a, b) => {
          return `${shiftTime(a, offsetMs)} --> ${shiftTime(b, offsetMs)}`;
        })
    );
  }

  async function loadSubtitleForTrack(ep, trackEl, videoEl, offsetMs) {
    if (!ep.sub || !ep.sub.path) {
      trackEl.src = '';
      state.currentSrt = '';
      return;
    }
    try {
      const resp = await fetch(encodeURI(ep.sub.path));
      if (!resp.ok) throw new Error('Sub no disponible');
      const srt = await resp.text();
      state.currentSrt = srt;
      applyVttToTrack(srt, offsetMs, trackEl, videoEl, ep.sub.lang === 'en' ? 'English' : 'Español');
    } catch {
      trackEl.src = '';
      state.currentSrt = '';
    }
  }

  function applyVttToTrack(srt, offsetMs, trackEl, videoEl, label = 'Español') {
    const vtt = convertSrtToVtt(srt, offsetMs);
    const blob = new Blob([vtt], { type: 'text/vtt' });
    trackEl.src = URL.createObjectURL(blob);
    trackEl.label = label;
    if (videoEl.textTracks && videoEl.textTracks.length > 0) {
      videoEl.textTracks[0].mode = 'showing';
    }
  }

  // --- VOD MALCOLM + ARCHIVE.ORG ---
  function initVodMalcolm() {
    if (!state.malcolmEpisodes.length) return;
    const saved = loadJson(STORAGE.MALCOLM_PROGRESS, null);
    if (saved && saved.epId) {
      els.heroPlayLabel.textContent = `CONTINUAR VIENDO (${saved.epId})`;
    }
    renderSeasonTabs();
    renderEpisodeGrid();
  }

  function renderSeasonTabs() {
    const seasons = [...new Set(state.malcolmEpisodes.map((e) => e.season))].sort((a, b) => a - b);
    let html = seasons
      .map((s) => {
        const active = s === state.selectedSeason;
        return `<button type="button" data-season="${s}" class="season-tab text-sm md:text-lg font-bold whitespace-nowrap transition pb-2 ${
          active ? 'text-white border-b-2 md:border-b-4 border-red-600' : 'text-gray-500 hover:text-gray-300'
        }">Temporada ${s}</button>`;
      })
      .join('');

    html += `
      <a
        href="https://la.movie/series/malcolm-el-de-en-medio-la-vida-sigue-siendo-injusta-2026"
        target="_blank"
        rel="noopener"
        class="text-sm md:text-lg font-bold whitespace-nowrap transition pb-2 text-gray-500 hover:text-gray-300 inline-flex items-center gap-1.5"
      >
        <span>Temporada 8</span>
        <i data-lucide="external-link" class="w-4 h-4" aria-hidden="true"></i>
      </a>`;

    els.seasonTabs.innerHTML = html;
    refreshIcons();
  }

  function renderEpisodeGrid() {
    const eps = state.malcolmEpisodes.filter((e) => e.season === state.selectedSeason);
    els.episodeGrid.innerHTML = eps
      .map(
        (ep) => `
        <button type="button" data-ep-index="${ep.index}" class="vod-ep-card group text-left bg-[#1a1c23] rounded-lg overflow-hidden hover:z-10 transition-transform duration-200 hover:scale-[1.03] shadow-xl flex flex-col border border-[#2a2c33] hover:border-gray-500">
          <div class="aspect-video w-full relative overflow-hidden flex-shrink-0 flex items-center justify-center border-b border-[#2a2c33] bg-gray-900">
            <img src="${escapeHtml(ep.thumbnail)}" alt="" loading="lazy" class="absolute inset-0 w-full h-full object-cover opacity-55 group-hover:opacity-80 transition-opacity" onerror="this.src='./fondomalcolm.webp'">
            <div class="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
              <i data-lucide="play-circle" class="w-11 h-11 text-white drop-shadow-lg" aria-hidden="true"></i>
            </div>
            <span class="absolute top-2 right-2 bg-black/80 text-gray-200 text-[11px] font-bold px-2 py-0.5 rounded border border-gray-700">22m</span>
          </div>
          <div class="p-3.5 flex-grow flex flex-col justify-start">
            <div class="flex justify-between items-start mb-1 gap-2">
              <h3 class="font-bold text-gray-200 text-xs md:text-sm leading-tight line-clamp-1 group-hover:text-white">
                <span class="text-gray-400 mr-1">${escapeHtml(ep.id.split('E')[1])}.</span>${escapeHtml(ep.title)}
              </h3>
              <span class="inline-flex items-center gap-1 text-[10px] font-bold text-green-400 bg-gray-900 px-1.5 py-0.5 rounded border border-gray-800 flex-none">
                ★ ${escapeHtml(ep.rating)}
              </span>
            </div>
            <p class="text-[11px] md:text-xs text-gray-400 line-clamp-3 mt-1 leading-relaxed pretty-text">${escapeHtml(ep.summary)}</p>
          </div>
        </button>`
      )
      .join('');
    refreshIcons();
  }

  function openVodPlayer(ep, startTime = 0) {
    state.activeVodEp = ep;
    state.subOffsetMs = 0;
    els.vodPlayerCode.textContent = ep.id;
    els.vodPlayerTitle.textContent = ep.title;
    els.btnVodNext.classList.add('hidden');

    els.vodPlayerView.classList.remove('hidden');
    els.vodPlayerView.classList.add('flex');

    els.vodVideo.src = ep.url;
    loadSubtitleForTrack(ep, els.vodTrack, els.vodVideo, 0);
    els.vodVideo.load();
    els.vodVideo.onloadedmetadata = () => {
      if (startTime > 0 && startTime < els.vodVideo.duration - 10) {
        els.vodVideo.currentTime = startTime;
      }
      els.vodVideo.play().catch(() => {});
    };
  }

  function closeVodPlayer() {
    els.vodVideo.pause();
    els.vodVideo.src = '';
    els.vodPlayerView.classList.add('hidden');
    els.vodPlayerView.classList.remove('flex');
    state.activeVodEp = null;
  }

  function adjustVodSubSync(deltaMs) {
    state.subOffsetMs += deltaMs;
    const sign = state.subOffsetMs > 0 ? '+' : '';
    els.vodSyncToast.textContent = `Sincronización: ${sign}${(state.subOffsetMs / 1000).toFixed(1)}s`;
    els.vodSyncToast.style.opacity = '1';
    clearTimeout(window.__subToastTimer);
    window.__subToastTimer = setTimeout(() => {
      els.vodSyncToast.style.opacity = '0';
    }, 1800);
    if (state.currentSrt) {
      applyVttToTrack(state.currentSrt, state.subOffsetMs, els.vodTrack, els.vodVideo);
    }
  }

  async function loadArchiveCollections() {
    await Promise.all([
      fetchArchiveRail(ARCHIVE_COLLECTIONS.movies, els.archiveMoviesRail),
      fetchArchiveRail(ARCHIVE_COLLECTIONS.animation, els.archiveAnimRail),
      fetchArchiveRail(ARCHIVE_COLLECTIONS.tv, els.archiveTvRail),
    ]);
  }

  async function fetchArchiveRail(url, container) {
    try {
      const resp = await fetch(url);
      const data = await resp.json();
      const docs = (data.response && data.response.docs) || [];
      if (!docs.length) {
        container.innerHTML = '<p class="text-sm text-gray-400">No se encontraron títulos disponibles.</p>';
        return;
      }
      container.innerHTML = docs
        .map((doc) => {
          const title = doc.title || 'Archivo Clásico';
          const rawDesc = Array.isArray(doc.description) ? doc.description.join(' ') : doc.description || '';
          const cleanDesc = rawDesc.replace(/<[^>]+>/g, '').slice(0, 400);
          return `
            <button
              type="button"
              class="archive-card flex-none w-52 text-left bg-[#181a20] hover:bg-[#23262f] border border-white/10 hover:border-yellow-400/70 rounded-xl overflow-hidden transition"
              data-archive-id="${escapeHtml(doc.identifier)}"
              data-archive-title="${escapeHtml(title)}"
              data-archive-desc="${escapeHtml(cleanDesc || 'Contenido clásico disponible en Archive.org.')}"
            >
              <div class="aspect-video bg-zinc-900 overflow-hidden relative flex items-center justify-center">
                <span class="text-[11px] font-bold text-zinc-500 px-3 text-center line-clamp-2">${escapeHtml(title)}</span>
                <img src="https://archive.org/services/img/${encodeURIComponent(doc.identifier)}" alt="" class="absolute inset-0 w-full h-full object-cover" onerror="this.remove()">
              </div>
              <div class="p-3">
                <p class="text-xs font-bold text-white line-clamp-2">${escapeHtml(title)}</p>
                ${doc.year ? `<p class="text-[11px] text-gray-400 mt-1">${escapeHtml(doc.year)}</p>` : ''}
              </div>
            </button>`;
        })
        .join('');
    } catch {
      container.innerHTML = '<p class="text-sm text-gray-400">No se pudo conectar con Archive.org en este momento.</p>';
    }
  }

  function bindEvents() {
    // Tabs globales Inicio / VOD vs TV en Vivo
    els.navTabVod.addEventListener('click', enterVodScreen);
    els.navTabLive.addEventListener('click', () => enterLiveScreen());
    els.btnHeroLiveTv.addEventListener('click', () => enterLiveScreen());
    els.btnSeeAllChannels.addEventListener('click', () => enterLiveScreen());
    els.btnHeroMalcolm247.addEventListener('click', () => {
      enterLiveScreen({ channelId: 'virtual-malcolm-247', autoTune: true });
    });

    // Tarjetas rápidas de TV en Vivo en Home
    document.querySelectorAll('.quick-live-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.quickChannel) {
          enterLiveScreen({ channelId: btn.dataset.quickChannel, autoTune: true });
        } else {
          enterLiveScreen({
            lang: btn.dataset.quickLang || 'all',
            cat: btn.dataset.quickCat || 'Todas',
            autoTune: false,
          });
        }
      });
    });

    // Malcolm VOD
    els.btnHeroPlay.addEventListener('click', () => {
      const saved = loadJson(STORAGE.MALCOLM_PROGRESS, null);
      const target = (saved && state.malcolmEpisodes.find((e) => e.id === saved.epId)) || state.malcolmEpisodes[0];
      if (target) openVodPlayer(target, saved ? saved.time : 0);
    });

    els.seasonTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.season-tab');
      if (!btn) return;
      state.selectedSeason = parseInt(btn.dataset.season, 10);
      renderSeasonTabs();
      renderEpisodeGrid();
    });

    els.episodeGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.vod-ep-card');
      if (!card) return;
      const ep = state.malcolmEpisodes[parseInt(card.dataset.epIndex, 10)];
      if (ep) openVodPlayer(ep, 0);
    });

    els.btnVodClosePlayer.addEventListener('click', closeVodPlayer);
    els.btnVodNext.addEventListener('click', () => {
      if (!state.activeVodEp) return;
      const next = state.malcolmEpisodes[state.activeVodEp.index + 1];
      if (next) openVodPlayer(next, 0);
    });

    els.vodVideo.addEventListener('timeupdate', () => {
      if (!state.activeVodEp || !els.vodVideo.duration) return;
      const t = els.vodVideo.currentTime;
      saveJson(STORAGE.MALCOLM_PROGRESS, { epId: state.activeVodEp.id, time: t });
      els.heroPlayLabel.textContent = `CONTINUAR VIENDO (${state.activeVodEp.id})`;
      const left = els.vodVideo.duration - t;
      if (left <= 45 && left > 0 && state.activeVodEp.index < state.malcolmEpisodes.length - 1) {
        els.btnVodNext.classList.remove('hidden');
      } else {
        els.btnVodNext.classList.add('hidden');
      }
    });

    els.vodVideo.addEventListener('ended', () => {
      if (!state.activeVodEp) return;
      const next = state.malcolmEpisodes[state.activeVodEp.index + 1];
      if (next) openVodPlayer(next, 0);
    });

    els.btnSubMinus.addEventListener('click', () => adjustVodSubSync(-500));
    els.btnSubPlus.addEventListener('click', () => adjustVodSubSync(500));

    // Archive.org rails
    [els.archiveMoviesRail, els.archiveAnimRail, els.archiveTvRail].forEach((rail) => {
      rail.addEventListener('click', (e) => {
        const card = e.target.closest('.archive-card');
        if (!card) return;
        state.currentArchiveId = card.dataset.archiveId;
        els.archiveDialogTitle.textContent = card.dataset.archiveTitle;
        els.archiveDialogDesc.textContent = card.dataset.archiveDesc;
        els.archiveDialogIframe.src = '';
        els.archiveDialogVideoWrap.classList.add('hidden');
        els.btnArchivePlay.classList.remove('hidden');
        els.archiveDialog.showModal();
      });
    });

    els.btnArchivePlay.addEventListener('click', () => {
      if (!state.currentArchiveId) return;
      els.archiveDialogIframe.src = `https://archive.org/embed/${encodeURIComponent(state.currentArchiveId)}?autoplay=1`;
      els.archiveDialogVideoWrap.classList.remove('hidden');
      els.btnArchivePlay.classList.add('hidden');
    });

    els.archiveDialog.addEventListener('close', () => {
      els.archiveDialogIframe.src = '';
    });

    // Live TV OSD & HUD
    els.btnOsdBackVod.addEventListener('click', enterVodScreen);
    els.btnHudBackVod.addEventListener('click', enterVodScreen);
    els.btnCloseOsd.addEventListener('click', () => setOsdVisible(false));
    els.btnOpenGuide.addEventListener('click', () => setOsdVisible(true));

    document.querySelectorAll('.filter-lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeLang = btn.dataset.lang;
        syncLangButtons();
        applyFilters();
      });
    });

    els.categoryPills.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-cat-btn');
      if (!btn) return;
      state.activeCategory = btn.dataset.cat;
      renderCategoryPills();
      applyFilters();
    });

    els.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      applyFilters();
    });

    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (mode === 'vod') {
          enterVodScreen();
          return;
        }
        state.activeMode = mode;
        syncModeButtons();
        applyFilters();
      });
    });

    els.dial.addEventListener('click', (e) => {
      if (e.target.closest('#btn-load-more-dial')) {
        state.dialLimit += 250;
        renderDial();
        return;
      }
      const item = e.target.closest('.channel-dial-item');
      if (!item) return;
      const id = item.dataset.channelId;
      if (state.highlightedId === id && state.tunedId === id) {
        setOsdVisible(false);
      } else if (state.highlightedId === id) {
        tuneChannel(id, { hideOsd: true, autoUnmute: true });
      } else {
        selectChannelInDial(id, true);
      }
    });

    els.dial.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        stepChannel(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        stepChannel(-1);
      } else if (e.key === 'Enter' && state.highlightedId) {
        e.preventDefault();
        tuneChannel(state.highlightedId, { hideOsd: true, autoUnmute: true });
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!els.vodPlayerView.classList.contains('hidden')) {
          closeVodPlayer();
          return;
        }
        if (state.activeScreen === 'live') {
          e.preventDefault();
          setOsdVisible(!state.osdVisible);
        }
        return;
      }

      if (state.activeScreen !== 'live' || els.archiveDialog.open) return;

      const target = e.composedPath()[0];
      const isTyping = target && target.matches && target.matches('input, textarea, select, [contenteditable]');
      if (isTyping) return;

      if (e.key === '/') {
        e.preventDefault();
        if (!state.osdVisible) setOsdVisible(true);
        els.searchInput.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        stepChannel(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        stepChannel(-1);
      } else if (e.key === 'Enter' && state.osdVisible && state.highlightedId) {
        e.preventDefault();
        tuneChannel(state.highlightedId, { hideOsd: true, autoUnmute: true });
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFavorite(state.osdVisible ? state.highlightedId : state.tunedId);
      }
    });

    els.btnTuneSelected.addEventListener('click', () => {
      if (state.highlightedId) tuneChannel(state.highlightedId, { hideOsd: true, autoUnmute: true });
    });
    els.btnPreviewFav.addEventListener('click', () => toggleFavorite(state.highlightedId));
    els.btnPreviewHide.addEventListener('click', () => hideChannel(state.highlightedId));

    els.btnHudPrev.addEventListener('click', () => stepChannel(-1));
    els.btnHudNext.addEventListener('click', () => stepChannel(1));
    els.btnHudFav.addEventListener('click', () => toggleFavorite(state.tunedId));
    els.btnOsdFav.addEventListener('click', () => toggleFavorite(state.tunedId));
    els.btnHudMute.addEventListener('click', toggleMute);
    els.btnOsdMute.addEventListener('click', toggleMute);

    els.btnHudFullscreen.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    els.btnRetryStream.addEventListener('click', () => {
      if (state.tunedId) tuneChannel(state.tunedId, { hideOsd: false, autoUnmute: !els.liveVideo.muted });
    });
    els.btnNextWorking.addEventListener('click', () => stepChannel(1));

    document.addEventListener('mousemove', pokeFloatingHud);
    document.addEventListener('touchstart', pokeFloatingHud, { passive: true });
  }

  function refreshIcons() {
    if (window.lucide) window.lucide.createIcons();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
