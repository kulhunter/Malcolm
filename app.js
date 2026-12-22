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
  };

  const state = {
    allChannels: [],
    filteredChannels: [],
    malcolmEpisodes: [],
    selectedSeason: 1,
    activeMode: 'live', // live | favorites | popular | vod
    activeLang: 'all',
    activeCategory: 'Todas',
    searchQuery: '',
    highlightedId: null, // Canal seleccionado en la ruleta
    tunedId: null,      // Canal reproduciéndose ahora
    dialLimit: 200,
    osdVisible: true,
    favorites: new Set(loadJson(STORAGE.FAVORITES, [])),
    hiddenIds: new Set(loadJson(STORAGE.HIDDEN, [])),
    viewCounts: loadJson(STORAGE.VIEWS, {}),
    hls: null,
    subOffsetMs: 0,
    currentSrt: '',
    activeVodEp: null,
    archiveLoaded: false,
    currentArchiveId: null,
    hudTimer: null,
    virtualTimer: null,
  };

  // DOM refs
  const els = {
    announcer: document.getElementById('live-announcer'),
    liveVideo: document.getElementById('live-video'),
    liveTrack: document.getElementById('live-track'),
    statusBanner: document.getElementById('stream-status-banner'),
    statusTitle: document.getElementById('stream-status-title'),
    statusDesc: document.getElementById('stream-status-desc'),
    btnRetryStream: document.getElementById('btn-retry-stream'),
    btnNextWorking: document.getElementById('btn-next-working'),

    osd: document.getElementById('zapping-osd'),
    btnCloseOsd: document.getElementById('btn-close-osd'),
    btnOpenGuide: document.getElementById('btn-open-guide'),
    floatingHud: document.getElementById('floating-hud'),
    hudChNum: document.getElementById('hud-ch-num'),
    hudChName: document.getElementById('hud-ch-name'),
    hudChProgram: document.getElementById('hud-ch-program'),
    btnHudPrev: document.getElementById('btn-hud-prev'),
    btnHudNext: document.getElementById('btn-hud-next'),
    btnHudFav: document.getElementById('btn-hud-fav'),
    btnHudMute: document.getElementById('btn-hud-mute'),
    hudMuteLabel: document.getElementById('hud-mute-label'),
    btnHudFullscreen: document.getElementById('btn-hud-fullscreen'),

    totalBadge: document.getElementById('total-channels-badge'),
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

    vodView: document.getElementById('vod-view'),
    btnVodBackTv: document.getElementById('btn-vod-back-tv'),
    btnVodPlayMalcolm: document.getElementById('btn-vod-play-malcolm'),
    vodPlayLabel: document.getElementById('vod-play-label'),
    btnVodMalcolm247: document.getElementById('btn-vod-malcolm-247'),
    vodSeasonTabs: document.getElementById('vod-season-tabs'),
    vodEpisodeGrid: document.getElementById('vod-episode-grid'),
    archiveMoviesRail: document.getElementById('archive-rail-movies'),
    archiveAnimRail: document.getElementById('archive-rail-animation'),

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
      // Ignorar errores de cuota
    }
  }

  function announce(msg) {
    if (els.announcer) {
      els.announcer.textContent = msg;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  // Calcula qué episodio de Malcolm va sonando ahora mismo en el canal virtual 001
  function getMalcolmLivePosition() {
    const eps = state.malcolmEpisodes;
    if (!eps.length) return null;

    const totalSec = eps.reduce((acc, ep) => acc + (ep.durationSec || 1320), 0);
    const nowSec = Math.floor(Date.now() / 1000);
    let cursor = nowSec % totalSec;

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

  function formatClock(ms) {
    const d = new Date(ms);
    return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  // Bloque horario simulado realista (bloques de 1h) para canales 24/7 sin XMLTV pesado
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
    try {
      const [channelsRes, malcolmRes] = await Promise.all([
        fetch('./data/channels.json'),
        fetch('./data/malcolm.json'),
      ]);

      const channelsPayload = channelsRes.ok ? await channelsRes.json() : { channels: [] };
      state.malcolmEpisodes = malcolmRes.ok ? await malcolmRes.json() : [];

      const virtuals = buildVirtualChannels();
      const liveList = (channelsPayload.channels || []).map((ch) => ({
        ...ch,
        id: ch.id || `ch-${ch.number}-${ch.name}`,
      }));

      state.allChannels = [...virtuals, ...liveList];
      els.totalBadge.textContent = `${state.allChannels.length} canales 24/7 activos`;

      renderCategoryPills();
      applyFilters();
      initVodMalcolm();

      const savedId = loadJson(STORAGE.LAST_CHANNEL, null);
      const initial = state.filteredChannels.find((c) => c.id === savedId) || state.filteredChannels[0];
      if (initial) {
        selectChannelInDial(initial.id, false);
        tuneChannel(initial.id, { hideOsd: false, autoUnmute: false });
      }
    } catch (err) {
      console.error('Error inicializando TEVE.cl:', err);
      els.totalBadge.textContent = 'Error cargando canales';
    }

    bindEvents();
    refreshIcons();
    startClockUpdater();
  }

  function startClockUpdater() {
    if (state.virtualTimer) clearInterval(state.virtualTimer);
    state.virtualTimer = setInterval(() => {
      if (state.highlightedId) {
        const ch = state.allChannels.find((c) => c.id === state.highlightedId);
        if (ch) updatePreviewCard(ch);
      }
    }, 15000);
  }

  function renderCategoryPills() {
    const categories = ['Todas', ...new Set(state.allChannels.map((c) => c.category).filter(Boolean))];
    els.categoryPills.innerHTML = categories
      .map((cat) => {
        const active = cat === state.activeCategory;
        return `<button type="button" data-cat="${escapeHtml(cat)}" class="filter-cat-btn px-3 py-1 rounded-full text-xs whitespace-nowrap transition ${
          active
            ? 'bg-white text-black font-bold'
            : 'bg-white/5 text-slate-300 hover:bg-white/15 font-medium'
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
        <div class="p-6 text-center text-slate-400 text-sm bg-white/5 rounded-xl border border-white/10">
          No encontramos canales con ese filtro. Prueba limpiando la búsqueda o cambiando de idioma.
        </div>`;
      return;
    }

    if (!list.some((c) => c.id === state.highlightedId)) {
      state.highlightedId = list[0].id;
    }

    const renderSlice = state.searchQuery ? list : list.slice(0, state.dialLimit);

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
            <span class="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center overflow-hidden flex-none text-[10px] font-bold text-slate-300">
              ${
                ch.logo
                  ? `<img src="${escapeHtml(ch.logo)}" alt="" loading="lazy" class="w-full h-full object-contain p-0.5" onerror="this.remove()">`
                  : escapeHtml(ch.name.slice(0, 2).toUpperCase())
              }
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-bold truncate">${escapeHtml(ch.name)}</span>
              <span class="block text-[11px] text-slate-400 truncate">${escapeHtml(ch.category)} · ${escapeHtml(LANG_LABELS[ch.language] || ch.language)}</span>
            </span>
            ${tuned ? '<span class="w-2 h-2 rounded-full bg-red-500 flex-none" title="Reproduciendo"></span>' : ''}
            ${isFav ? '<span class="text-yellow-400 text-xs flex-none" aria-label="Favorito">★</span>' : ''}
          </button>`;
      })
      .join('');

    if (!state.searchQuery && list.length > state.dialLimit) {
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
        els.previewProgram.textContent = `${liveInfo.episode.id} · ${liveInfo.episode.title}`;
        els.previewTimeRange.textContent = liveInfo.timeRange;
        els.previewProgressBar.style.width = `${liveInfo.progressPct}%`;
      }
    } else {
      const block = getLiveBlockMeta();
      els.previewPoster.src = ch.poster || ch.logo || './fondomalcolm.webp';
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
    els.liveVideo.onended = null;

    if (autoUnmute) {
      els.liveVideo.muted = false;
      updateMuteUi();
    }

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
      playVirtualMalcolmEpisode();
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
    if (state.osdVisible || state.activeMode === 'vod') return;
    els.floatingHud.classList.remove('is-idle');
    clearTimeout(state.hudTimer);
    state.hudTimer = setTimeout(() => {
      if (!state.osdVisible) {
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
    els.btnHudFav.setAttribute('aria-pressed', tunedFav ? 'true' : 'false');
    els.btnHudFav.classList.toggle('text-yellow-400', tunedFav);

    if (state.highlightedId) {
      const ch = state.allChannels.find((c) => c.id === state.highlightedId);
      if (ch) updatePreviewCard(ch);
    }
  }

  function setMode(mode) {
    state.activeMode = mode;
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      const isCurrent = btn.dataset.mode === mode;
      btn.setAttribute('aria-current', isCurrent ? 'page' : 'false');
      btn.classList.toggle('bg-white/12', isCurrent);
      btn.classList.toggle('text-white', isCurrent);
      btn.classList.toggle('font-bold', isCurrent);
      btn.classList.toggle('text-slate-400', !isCurrent);
      const icon = btn.querySelector('i, svg');
      if (icon) icon.classList.toggle('text-yellow-400', isCurrent);
    });

    if (mode === 'vod') {
      els.liveVideo.pause();
      els.vodView.classList.remove('hidden');
      els.osd.classList.add('is-hidden');
      els.floatingHud.classList.add('is-idle');
      if (!state.archiveLoaded) loadArchiveCollections();
    } else {
      els.vodView.classList.add('hidden');
      setOsdVisible(true);
      applyFilters();
      if (els.liveVideo.paused) els.liveVideo.play().catch(() => {});
    }
  }

  // --- SUBTÍTULOS SRT -> WebVTT ---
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

  // --- MODO ON DEMAND (MALCOLM + ARCHIVE.ORG) ---
  function initVodMalcolm() {
    if (!state.malcolmEpisodes.length) return;
    const saved = loadJson(STORAGE.MALCOLM_PROGRESS, null);
    if (saved && saved.epId) {
      els.vodPlayLabel.textContent = `Continuar viendo (${saved.epId})`;
    }

    renderSeasonTabs();
    renderEpisodeGrid();
  }

  function renderSeasonTabs() {
    const seasons = [...new Set(state.malcolmEpisodes.map((e) => e.season))].sort((a, b) => a - b);
    els.vodSeasonTabs.innerHTML = seasons
      .map((s) => {
        const active = s === state.selectedSeason;
        return `<button type="button" data-season="${s}" class="season-tab px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition ${
          active ? 'bg-yellow-400 text-black' : 'bg-white/5 text-slate-300 hover:bg-white/15'
        }">Temporada ${s}</button>`;
      })
      .join('');
  }

  function renderEpisodeGrid() {
    const eps = state.malcolmEpisodes.filter((e) => e.season === state.selectedSeason);
    els.vodEpisodeGrid.innerHTML = eps
      .map(
        (ep) => `
        <button type="button" data-ep-index="${ep.index}" class="vod-ep-card group text-left bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-yellow-400/60 rounded-2xl overflow-hidden transition flex flex-col">
          <div class="aspect-video w-full relative bg-slate-900 overflow-hidden">
            <img src="${escapeHtml(ep.thumbnail)}" alt="" loading="lazy" class="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition" onerror="this.src='./fondomalcolm.webp'">
            <span class="absolute top-2 right-2 bg-black/80 text-white text-[11px] font-bold px-2 py-0.5 rounded-md">${escapeHtml(ep.id)}</span>
          </div>
          <div class="p-3.5 flex-1 flex flex-col gap-1">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-white line-clamp-1">${escapeHtml(ep.title)}</h3>
              <span class="text-xs font-bold text-emerald-400">★ ${escapeHtml(ep.rating)}</span>
            </div>
            <p class="text-xs text-slate-400 line-clamp-2 pretty-text">${escapeHtml(ep.summary)}</p>
          </div>
        </button>`
      )
      .join('');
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

  async function loadArchiveCollections() {
    state.archiveLoaded = true;
    await Promise.all([
      fetchArchiveRail(ARCHIVE_COLLECTIONS.movies, els.archiveMoviesRail),
      fetchArchiveRail(ARCHIVE_COLLECTIONS.animation, els.archiveAnimRail),
    ]);
  }

  async function fetchArchiveRail(url, container) {
    try {
      const resp = await fetch(url);
      const data = await resp.json();
      const docs = (data.response && data.response.docs) || [];
      if (!docs.length) {
        container.innerHTML = '<p class="text-sm text-slate-400">No se encontraron títulos disponibles.</p>';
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
              class="archive-card flex-none w-52 text-left bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 hover:border-yellow-400/60 rounded-xl overflow-hidden transition"
              data-archive-id="${escapeHtml(doc.identifier)}"
              data-archive-title="${escapeHtml(title)}"
              data-archive-desc="${escapeHtml(cleanDesc || 'Contenido clásico disponible en Archive.org.')}"
            >
              <div class="aspect-video bg-slate-900 overflow-hidden relative flex items-center justify-center">
                <img src="https://archive.org/services/img/${encodeURIComponent(doc.identifier)}" alt="" class="w-full h-full object-cover" onerror="this.style.display='none'">
              </div>
              <div class="p-3">
                <p class="text-xs font-bold text-white line-clamp-2">${escapeHtml(title)}</p>
                ${doc.year ? `<p class="text-[11px] text-slate-400 mt-1">${escapeHtml(doc.year)}</p>` : ''}
              </div>
            </button>`;
        })
        .join('');
    } catch {
      container.innerHTML = '<p class="text-sm text-slate-400">No se pudo conectar con Archive.org en este momento.</p>';
    }
  }

  function bindEvents() {
    // Filtro idioma
    document.querySelectorAll('.filter-lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeLang = btn.dataset.lang;
        document.querySelectorAll('.filter-lang-btn').forEach((b) => {
          const active = b.dataset.lang === state.activeLang;
          b.className = `filter-lang-btn px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition ${
            active ? 'bg-yellow-400 text-black font-bold' : 'bg-white/10 text-slate-200 hover:bg-white/20 font-semibold'
          }`;
        });
        applyFilters();
      });
    });

    // Filtro categoría (delegación)
    els.categoryPills.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-cat-btn');
      if (!btn) return;
      state.activeCategory = btn.dataset.cat;
      renderCategoryPills();
      applyFilters();
    });

    // Buscador
    els.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      applyFilters();
    });

    // Modos barra izquierda
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });

    // Click en ruleta de canales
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

    // Navegación con flechas dentro de la ruleta (spatial navigation accesible)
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

    // Atajos globales en TV en Vivo
    document.addEventListener('keydown', (e) => {
      const target = e.composedPath()[0];
      const isTyping = target && target.matches && target.matches('input, textarea, select, [contenteditable]');

      if (e.key === 'Escape') {
        if (!els.vodPlayerView.classList.contains('hidden')) {
          closeVodPlayer();
          return;
        }
        if (state.activeMode !== 'vod') {
          e.preventDefault();
          setOsdVisible(!state.osdVisible);
        }
        return;
      }

      if (isTyping || state.activeMode === 'vod' || els.archiveDialog.open) return;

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

    // Botones Preview / OSD / HUD
    els.btnTuneSelected.addEventListener('click', () => {
      if (state.highlightedId) tuneChannel(state.highlightedId, { hideOsd: true, autoUnmute: true });
    });
    els.btnPreviewFav.addEventListener('click', () => toggleFavorite(state.highlightedId));
    els.btnPreviewHide.addEventListener('click', () => hideChannel(state.highlightedId));

    els.btnCloseOsd.addEventListener('click', () => setOsdVisible(false));
    els.btnOpenGuide.addEventListener('click', () => setOsdVisible(true));
    els.btnHudPrev.addEventListener('click', () => stepChannel(-1));
    els.btnHudNext.addEventListener('click', () => stepChannel(1));
    els.btnHudFav.addEventListener('click', () => toggleFavorite(state.tunedId));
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

    // Mostrar HUD al mover mouse o tocar pantalla en TV fullscreen
    document.addEventListener('mousemove', pokeFloatingHud);
    document.addEventListener('touchstart', pokeFloatingHud, { passive: true });

    // VOD eventos
    els.btnVodBackTv.addEventListener('click', () => setMode('live'));
    els.btnVodMalcolm247.addEventListener('click', () => {
      setMode('live');
      tuneChannel('virtual-malcolm-247', { hideOsd: true, autoUnmute: true });
    });

    els.btnVodPlayMalcolm.addEventListener('click', () => {
      const saved = loadJson(STORAGE.MALCOLM_PROGRESS, null);
      const target = (saved && state.malcolmEpisodes.find((e) => e.id === saved.epId)) || state.malcolmEpisodes[0];
      if (target) openVodPlayer(target, saved ? saved.time : 0);
    });

    els.vodSeasonTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.season-tab');
      if (!btn) return;
      state.selectedSeason = parseInt(btn.dataset.season, 10);
      renderSeasonTabs();
      renderEpisodeGrid();
    });

    els.vodEpisodeGrid.addEventListener('click', (e) => {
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
      els.vodPlayLabel.textContent = `Continuar viendo (${state.activeVodEp.id})`;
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

    // Archive.org dialog
    [els.archiveMoviesRail, els.archiveAnimRail].forEach((rail) => {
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

  function refreshIcons() {
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
