(() => {
  'use strict';

  const STORAGE = {
    FAVORITES: 'teve_favorites_v1',
    VIEWS: 'teve_views_v1',
  };

  const LANG_LABELS = {
    cl: 'Chile',
    es: 'Español',
    en: 'Inglés',
    multi: 'Internacional',
  };

  const state = {
    allChannels: [],
    filteredChannels: [],
    malcolmEpisodes: [],
    activeLang: 'all',
    activeCategory: 'Todas',
    searchQuery: '',
    highlightedId: null,
    tunedId: null,
    dialLimit: 250,
    drawerOpen: true,
    favorites: new Set(loadJson(STORAGE.FAVORITES, [])),
    viewCounts: loadJson(STORAGE.VIEWS, {}),
    hls: null,
    drawerAutoHideTimer: null,
    bottomOsdTimer: null,
    startupRetries: 0,
    startupWatchdog: null,
    digitBuffer: '',
    digitTimer: null,
  };

  const els = {
    announcer: document.getElementById('live-announcer'),
    tvStage: document.getElementById('tv-stage'),
    remoteAnchor: document.getElementById('tv-remote-anchor'),
    video: document.getElementById('live-video'),
    track: document.getElementById('live-track'),
    unmuteBanner: document.getElementById('btn-unmute-banner'),
    numberOsd: document.getElementById('number-osd'),

    statusBanner: document.getElementById('stream-status-banner'),
    statusTitle: document.getElementById('stream-status-title'),
    statusDesc: document.getElementById('stream-status-desc'),
    btnRetryStream: document.getElementById('btn-retry-stream'),
    btnRandomFallback: document.getElementById('btn-random-fallback'),

    drawer: document.getElementById('channel-drawer'),
    drawerCountLabel: document.getElementById('drawer-count-label'),
    btnDrawerRandom: document.getElementById('btn-drawer-random'),
    btnCloseDrawer: document.getElementById('btn-close-drawer'),
    searchInput: document.getElementById('channel-search'),
    categoryPills: document.getElementById('category-pills'),
    channelList: document.getElementById('channel-list'),

    bottomOsd: document.getElementById('bottom-osd'),
    btnOpenDrawer: document.getElementById('btn-open-drawer'),
    osdChNum: document.getElementById('osd-ch-num'),
    osdChCat: document.getElementById('osd-ch-cat'),
    osdChName: document.getElementById('osd-ch-name'),
    osdChSub: document.getElementById('osd-ch-sub'),
    btnOsdPrev: document.getElementById('btn-osd-prev'),
    btnOsdNext: document.getElementById('btn-osd-next'),
    btnOsdRandom: document.getElementById('btn-osd-random'),
    btnOsdFav: document.getElementById('btn-osd-fav'),
    btnOsdMute: document.getElementById('btn-osd-mute'),
    osdMuteLabel: document.getElementById('osd-mute-label'),
    btnOsdFullscreen: document.getElementById('btn-osd-fullscreen'),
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
      // ignore storage quota errors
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

  // Registrar teclas especiales en navegadores Samsung Tizen Smart TV si está disponible
  function registerSmartTvKeys() {
    try {
      if (window.tizen && window.tizen.tvinputdevice && typeof window.tizen.tvinputdevice.registerKeyBatch === 'function') {
        window.tizen.tvinputdevice.registerKeyBatch([
          'ChannelUp',
          'ChannelDown',
          'MediaPlayPause',
          'MediaPlay',
          'MediaPause',
          'ColorF0Red',
          'ColorF1Green',
        ]);
      }
    } catch {
      // No es Tizen
    }
  }

  // Normaliza teclas de controles remotos Smart TV (Samsung, LG webOS, Android TV, desktop)
  function getRemoteAction(e) {
    const code = e.keyCode || e.which || 0;
    const key = e.key || '';

    if (key === 'ArrowUp' || key === 'Up' || code === 38) return 'UP';
    if (key === 'ArrowDown' || key === 'Down' || code === 40) return 'DOWN';
    if (key === 'ArrowLeft' || key === 'Left' || code === 37) return 'LEFT';
    if (key === 'ArrowRight' || key === 'Right' || code === 39) return 'RIGHT';
    if (key === 'Enter' || key === 'Select' || code === 13 || code === 23) return 'OK';
    if (key === 'ChannelUp' || key === 'PageUp' || code === 33 || code === 427) return 'CH_UP';
    if (key === 'ChannelDown' || key === 'PageDown' || code === 34 || code === 428) return 'CH_DOWN';
    if (
      key === 'Escape' ||
      key === 'Esc' ||
      key === 'Back' ||
      key === 'BrowserBack' ||
      key === 'XF86Back' ||
      code === 27 ||
      code === 461 ||
      code === 10009 ||
      code === 166
    ) {
      return 'BACK';
    }
    if (key === 'Backspace' || code === 8) return 'BACKSPACE';
    if (key === 'MediaPlayPause' || code === 179 || code === 415 || code === 19) return 'PLAY_PAUSE';
    if (key === 'AudioVolumeMute' || key === 'VolumeMute' || code === 173 || code === 449 || key === 'm' || key === 'M') return 'MUTE';
    if (key === 'ColorF0Red' || code === 403 || key === 'f' || key === 'F') return 'FAV';
    if (key === 'ColorF1Green' || code === 404 || key === 'r' || key === 'R') return 'RANDOM';
    if (key === ' ' || code === 32) return 'SPACE';

    if (code >= 48 && code <= 57) return { digit: String(code - 48) };
    if (code >= 96 && code <= 105) return { digit: String(code - 96) };
    if (/^[0-9]$/.test(key)) return { digit: key };

    return null;
  }

  function buildMalcolmChannel() {
    if (!state.malcolmEpisodes.length) return [];
    return [
      {
        id: 'virtual-malcolm-247',
        number: 1,
        name: 'Malcolm 24/7',
        category: 'Comedia',
        language: 'es',
        country: 'CL',
        network: 'Archive.org',
        logo: './logomalcolm.webp',
        isVirtualMalcolm: true,
      },
    ];
  }

  function getMalcolmLivePosition() {
    const eps = state.malcolmEpisodes;
    if (!eps.length) return null;
    const totalSec = eps.reduce((acc, ep) => acc + (ep.durationSec || 1320), 0);
    let cursor = Math.floor(Date.now() / 1000) % totalSec;
    for (let i = 0; i < eps.length; i++) {
      const dur = eps[i].durationSec || 1320;
      if (cursor < dur) {
        return { episode: eps[i], offsetSec: cursor };
      }
      cursor -= dur;
    }
    return { episode: eps[0], offsetSec: 0 };
  }

  async function init() {
    registerSmartTvKeys();
    bindEvents();

    try {
      const [channelsRes, malcolmRes] = await Promise.all([
        fetch('./data/channels.json'),
        fetch('./data/malcolm.json'),
      ]);

      const channelsPayload = channelsRes.ok ? await channelsRes.json() : { channels: [] };
      state.malcolmEpisodes = malcolmRes.ok ? await malcolmRes.json() : [];

      const virtuals = buildMalcolmChannel();
      const liveList = (channelsPayload.channels || []).map((ch) => ({
        ...ch,
        id: ch.id || `ch-${ch.number}-${ch.name}`,
      }));

      state.allChannels = [...virtuals, ...liveList];
      els.drawerCountLabel.textContent = `${state.allChannels.length.toLocaleString('es-CL')} canales 24/7`;

      renderCategoryPills();
      applyFilters();

      // Ver si viene un ?ch=123 en la URL, si no, partir en un canal RANDOM
      const params = new URLSearchParams(window.location.search);
      const requestedNum = parseInt(params.get('ch') || '', 10);
      const requestedCh = !Number.isNaN(requestedNum)
        ? state.allChannels.find((c) => c.number === requestedNum)
        : null;

      if (requestedCh) {
        tuneChannel(requestedCh.id, { isStartup: false, closeDrawer: false });
      } else {
        tuneRandomChannel({ isStartup: true, closeDrawer: false });
      }

      setDrawerOpen(true, true);
    } catch (err) {
      console.error('Error cargando canales en TEVE.cl:', err);
      showStreamStatus('No se pudo cargar la lista', 'Revisa tu conexión e intenta recargar.');
    }

    refreshIcons();
  }

  function pickRandomChannel(excludeId = null) {
    // Priorizar pool en español / Chile / cine / música / entretenimiento para primera entrada
    const spanishPool = state.allChannels.filter(
      (c) => (c.language === 'cl' || c.language === 'es') && c.id !== excludeId
    );
    const pool = spanishPool.length ? spanishPool : state.allChannels.filter((c) => c.id !== excludeId);
    if (!pool.length) return state.allChannels[0] || null;
    const idx = Math.floor(Math.random() * pool.length);
    return pool[idx];
  }

  function tuneRandomChannel({ isStartup = false, closeDrawer = false } = {}) {
    const ch = pickRandomChannel(state.tunedId);
    if (!ch) return;
    tuneChannel(ch.id, { isStartup, closeDrawer });
  }

  function renderCategoryPills() {
    const categories = ['Todas', ...new Set(state.allChannels.map((c) => c.category).filter(Boolean))];
    els.categoryPills.innerHTML = categories
      .map((cat) => {
        const active = cat === state.activeCategory;
        return `<button type="button" data-cat="${escapeHtml(cat)}" class="filter-cat-btn px-2.5 py-1 rounded-full text-xs whitespace-nowrap transition ${
          active ? 'bg-white text-black font-bold' : 'bg-white/10 text-gray-300 hover:bg-white/20 font-medium'
        }">${escapeHtml(cat)}</button>`;
      })
      .join('');
  }

  function applyFilters() {
    const q = state.searchQuery.trim().toLowerCase();
    let list = state.allChannels;

    if (state.activeLang === 'favorites') {
      list = list.filter((ch) => state.favorites.has(ch.id));
    } else if (state.activeLang !== 'all') {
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
    state.dialLimit = 250;
    renderChannelList();
  }

  function renderChannelList() {
    const list = state.filteredChannels;
    if (!list.length) {
      els.channelList.innerHTML = `
        <div class="p-4 text-center text-gray-400 text-sm bg-white/5 rounded-xl border border-white/10">
          Sin resultados para este filtro.
        </div>`;
      return;
    }

    if (!list.some((c) => c.id === state.highlightedId)) {
      state.highlightedId = state.tunedId && list.some((c) => c.id === state.tunedId) ? state.tunedId : list[0].id;
    }

    const slice = state.searchQuery ? list : list.slice(0, state.dialLimit);
    let html = slice
      .map((ch) => {
        const isSelected = ch.id === state.highlightedId;
        const isTuned = ch.id === state.tunedId;
        const isFav = state.favorites.has(ch.id);
        const numStr = String(ch.number).padStart(3, '0');

        return `
          <button
            type="button"
            role="option"
            aria-selected="${isSelected ? 'true' : 'false'}"
            tabindex="${isSelected ? '0' : '-1'}"
            data-channel-id="${escapeHtml(ch.id)}"
            class="channel-item ${isSelected ? 'is-selected' : ''} ${isTuned ? 'is-tuned' : ''}"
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
            ${isTuned ? '<span class="w-2 h-2 rounded-full bg-red-500 flex-none" title="En vivo"></span>' : ''}
            ${isFav ? '<span class="text-yellow-400 text-xs flex-none" aria-label="Favorito">★</span>' : ''}
          </button>`;
      })
      .join('');

    if (!state.searchQuery && list.length > state.dialLimit) {
      html += `
        <button type="button" id="btn-load-more" class="w-full py-2.5 mt-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-yellow-400 transition">
          Ver más canales (${list.length - state.dialLimit} restantes)
        </button>`;
    }

    els.channelList.innerHTML = html;
  }

  function highlightChannel(channelId, focusItem = true) {
    state.highlightedId = channelId;
    const idx = state.filteredChannels.findIndex((c) => c.id === channelId);
    if (idx >= state.dialLimit) {
      state.dialLimit = Math.min(state.filteredChannels.length, idx + 100);
      renderChannelList();
    }

    const items = els.channelList.querySelectorAll('.channel-item');
    items.forEach((btn) => {
      const match = btn.dataset.channelId === channelId;
      btn.classList.toggle('is-selected', match);
      btn.setAttribute('aria-selected', match ? 'true' : 'false');
      btn.setAttribute('tabindex', match ? '0' : '-1');
      if (match) {
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (focusItem && state.drawerOpen && document.activeElement !== els.searchInput) {
          btn.focus({ preventScroll: true });
        }
      }
    });
    resetDrawerAutoHide();
  }

  function destroyHls() {
    if (state.hls) {
      state.hls.destroy();
      state.hls = null;
    }
  }

  function clearWatchdog() {
    if (state.startupWatchdog) {
      clearTimeout(state.startupWatchdog);
      state.startupWatchdog = null;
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

  function playWithAutoplayFallback(videoEl) {
    const p = videoEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Si el navegador bloquea autoplay con sonido, arranca muteado y muestra aviso
        videoEl.muted = true;
        updateMuteUi();
        els.unmuteBanner.classList.remove('hidden');
        videoEl.play().catch(() => {});
      });
    }
  }

  function ensureAudioUnlocked() {
    if (els.video.muted) {
      els.video.muted = false;
      els.unmuteBanner.classList.add('hidden');
      updateMuteUi();
    }
  }

  function tuneChannel(channelId, { isStartup = false, closeDrawer = false } = {}) {
    const ch = state.allChannels.find((c) => c.id === channelId);
    if (!ch) return;

    clearWatchdog();
    if (!isStartup) state.startupRetries = 0;

    state.tunedId = ch.id;
    state.highlightedId = ch.id;
    state.viewCounts[ch.id] = (state.viewCounts[ch.id] || 0) + 1;
    saveJson(STORAGE.VIEWS, state.viewCounts);

    const numStr = String(ch.number).padStart(3, '0');
    els.osdChNum.textContent = numStr;
    els.osdChCat.textContent = ch.category || 'En vivo';
    els.osdChName.textContent = ch.name;
    els.osdChSub.textContent = `${LANG_LABELS[ch.language] || ch.language} · ${ch.network || 'Señal 24/7'}`;
    document.title = `${numStr} ${ch.name} — TEVE.cl`;

    updateFavUi();
    hideStreamStatus();
    destroyHls();
    els.track.src = '';
    if (els.video.textTracks && els.video.textTracks.length > 0) {
      els.video.textTracks[0].mode = 'disabled';
    }
    els.video.onended = null;
    els.video.onloadedmetadata = null;

    if (ch.isVirtualMalcolm) {
      playMalcolmLive();
    } else {
      playHlsChannel(ch, isStartup);
    }

    // Asegurar que la lista muestre el canal sintonizado
    const inFiltered = state.filteredChannels.findIndex((c) => c.id === ch.id);
    if (inFiltered >= state.dialLimit) {
      state.dialLimit = Math.min(state.filteredChannels.length, inFiltered + 100);
    }
    renderChannelList();
    highlightChannel(ch.id, state.drawerOpen);

    if (closeDrawer) {
      setDrawerOpen(false);
    }
    showBottomOsd();
    announce(`Canal ${numStr}: ${ch.name}`);
  }

  function playMalcolmLive() {
    const info = getMalcolmLivePosition();
    if (!info) return;
    const ep = info.episode;
    els.osdChSub.textContent = `${ep.id} · ${ep.title}`;

    els.video.src = ep.url;
    loadSubtitleForMalcolm(ep);
    els.video.load();
    els.video.onloadedmetadata = () => {
      if (info.offsetSec > 0 && info.offsetSec < els.video.duration - 5) {
        els.video.currentTime = info.offsetSec;
      }
      playWithAutoplayFallback(els.video);
    };
    els.video.onended = () => {
      if (state.tunedId === 'virtual-malcolm-247') {
        playMalcolmLive();
      }
    };
  }

  function handleStreamFailure(ch, isStartup) {
    if (isStartup && state.startupRetries < 5) {
      state.startupRetries += 1;
      tuneRandomChannel({ isStartup: true, closeDrawer: false });
      return;
    }
    showStreamStatus(
      `${ch.name} no disponible`,
      'Esta señal puede estar caída temporalmente o bloqueada en tu región.'
    );
  }

  function playHlsChannel(ch, isStartup) {
    if (isStartup) {
      state.startupWatchdog = setTimeout(() => {
        if (els.video.readyState < 2 && state.tunedId === ch.id) {
          handleStreamFailure(ch, true);
        }
      }, 7500);
    }

    if (window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: true,
        manifestLoadingTimeOut: 9000,
      });
      state.hls = hls;
      hls.loadSource(ch.url);
      hls.attachMedia(els.video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        clearWatchdog();
        hideStreamStatus();
        playWithAutoplayFallback(els.video);
      });
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          clearWatchdog();
          handleStreamFailure(ch, isStartup);
        }
      });
    } else if (els.video.canPlayType('application/vnd.apple.mpegurl')) {
      els.video.src = ch.url;
      els.video.onloadedmetadata = () => {
        clearWatchdog();
        hideStreamStatus();
        playWithAutoplayFallback(els.video);
      };
      els.video.onerror = () => {
        clearWatchdog();
        handleStreamFailure(ch, isStartup);
      };
    } else {
      showStreamStatus('Navegador incompatible', 'Tu navegador no soporta reproducción HLS.');
    }
  }

  // --- SUBTÍTULOS PARA MALCOLM 24/7 ---
  function shiftTime(timeStr) {
    const [h, m, s, ms] = timeStr.split(/[:,]/);
    return `${h}:${m}:${s}.${ms}`;
  }

  function convertSrtToVtt(srt) {
    return (
      'WEBVTT\n\n' +
      srt
        .replace(/\r\n/g, '\n')
        .replace(/\{\\([ibu])\}/g, '<$1>')
        .replace(/\{\\([ibu])0\}/g, '</$1>')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/g, (_, a, b) => `${shiftTime(a)} --> ${shiftTime(b)}`)
    );
  }

  async function loadSubtitleForMalcolm(ep) {
    if (!ep.sub || !ep.sub.path) return;
    try {
      const resp = await fetch(encodeURI(ep.sub.path));
      if (!resp.ok) return;
      const vtt = convertSrtToVtt(await resp.text());
      els.track.src = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
      els.track.label = ep.sub.lang === 'en' ? 'English' : 'Español';
      if (els.video.textTracks && els.video.textTracks.length > 0) {
        els.video.textTracks[0].mode = 'showing';
      }
    } catch {
      // ignorar si falta sub
    }
  }

  // --- NAVEGACIÓN DE CANALES Y DRAWER ---
  function moveHighlight(delta) {
    const list = state.filteredChannels;
    if (!list.length) return;
    let idx = list.findIndex((c) => c.id === state.highlightedId);
    if (idx === -1) idx = 0;
    const nextIdx = (idx + delta + list.length) % list.length;
    highlightChannel(list[nextIdx].id, true);
  }

  function zapChannel(delta) {
    const list = state.filteredChannels.length ? state.filteredChannels : state.allChannels;
    if (!list.length) return;
    let idx = list.findIndex((c) => c.id === state.tunedId);
    if (idx === -1) idx = 0;
    const nextIdx = (idx + delta + list.length) % list.length;
    tuneChannel(list[nextIdx].id, { isStartup: false, closeDrawer: false });
  }

  function setDrawerOpen(open, keepAutoHide = false) {
    state.drawerOpen = open;
    els.drawer.classList.toggle('is-closed', !open);
    clearTimeout(state.drawerAutoHideTimer);

    if (open) {
      els.drawer.removeAttribute('inert');
      els.bottomOsd.classList.add('is-hidden');
      clearTimeout(state.bottomOsdTimer);
      if (state.highlightedId) {
        highlightChannel(state.highlightedId, true);
      }
      if (keepAutoHide) resetDrawerAutoHide();
    } else {
      els.drawer.setAttribute('inert', '');
      els.remoteAnchor.focus({ preventScroll: true });
      showBottomOsd();
    }
  }

  function resetDrawerAutoHide() {
    clearTimeout(state.drawerAutoHideTimer);
    if (!state.drawerOpen) return;
    state.drawerAutoHideTimer = setTimeout(() => {
      if (state.drawerOpen && document.activeElement !== els.searchInput) {
        setDrawerOpen(false);
      }
    }, 9000);
  }

  function showBottomOsd() {
    if (state.drawerOpen) return;
    els.bottomOsd.classList.remove('is-hidden');
    clearTimeout(state.bottomOsdTimer);
    state.bottomOsdTimer = setTimeout(() => {
      els.bottomOsd.classList.add('is-hidden');
    }, 4500);
  }

  function toggleMute() {
    els.video.muted = !els.video.muted;
    els.unmuteBanner.classList.add('hidden');
    if (!els.video.muted && els.video.paused) {
      els.video.play().catch(() => {});
    }
    updateMuteUi();
  }

  function updateMuteUi() {
    const muted = els.video.muted;
    els.osdMuteLabel.textContent = muted ? 'Sin sonido' : 'Sonido';
    const icon = muted ? 'volume-x' : 'volume-2';
    els.btnOsdMute.querySelector('i, svg')?.setAttribute('data-lucide', icon);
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
    updateFavUi();
    applyFilters();
  }

  function updateFavUi() {
    const isFav = state.tunedId ? state.favorites.has(state.tunedId) : false;
    els.btnOsdFav.setAttribute('aria-pressed', isFav ? 'true' : 'false');
    els.btnOsdFav.classList.toggle('text-yellow-400', isFav);
  }

  function handleDigitInput(digit) {
    state.digitBuffer = (state.digitBuffer + digit).slice(-4);
    els.numberOsd.textContent = state.digitBuffer;
    els.numberOsd.classList.remove('hidden');

    clearTimeout(state.digitTimer);
    state.digitTimer = setTimeout(() => {
      commitDigitJump();
    }, 1100);
  }

  function commitDigitJump() {
    clearTimeout(state.digitTimer);
    const num = parseInt(state.digitBuffer, 10);
    state.digitBuffer = '';
    els.numberOsd.classList.add('hidden');
    if (Number.isNaN(num)) return;

    const match = state.allChannels.find((c) => c.number === num);
    if (match) {
      tuneChannel(match.id, { isStartup: false, closeDrawer: !state.drawerOpen });
    }
  }

  function bindEvents() {
    // Escuchar en fase de captura en window para adelantarse a la navegación espacial de Smart TVs
    window.addEventListener(
      'keydown',
      (e) => {
        const action = getRemoteAction(e);
        if (!action) return;

        const target = e.composedPath()[0];
        const inSearch = target === els.searchInput;

        // Si escribe en el buscador, solo interceptar flecha abajo o Escape para salir al listado
        if (inSearch) {
          if (action === 'DOWN') {
            e.preventDefault();
            e.stopPropagation();
            els.searchInput.blur();
            if (state.filteredChannels.length) {
              highlightChannel(state.filteredChannels[0].id, true);
            }
          } else if (action === 'BACK') {
            e.preventDefault();
            e.stopPropagation();
            els.searchInput.blur();
            setDrawerOpen(false);
          }
          return;
        }

        // Desbloquear audio al primer toque de control remoto
        if (els.video.muted && action !== 'MUTE') {
          ensureAudioUnlocked();
        }

        if (typeof action === 'object' && action.digit !== undefined) {
          e.preventDefault();
          e.stopPropagation();
          handleDigitInput(action.digit);
          return;
        }

        if (action === 'CH_UP') {
          e.preventDefault();
          e.stopPropagation();
          zapChannel(-1);
          return;
        }
        if (action === 'CH_DOWN') {
          e.preventDefault();
          e.stopPropagation();
          zapChannel(1);
          return;
        }
        if (action === 'MUTE') {
          e.preventDefault();
          e.stopPropagation();
          toggleMute();
          showBottomOsd();
          return;
        }
        if (action === 'PLAY_PAUSE' || action === 'SPACE') {
          e.preventDefault();
          e.stopPropagation();
          if (els.video.paused) els.video.play().catch(() => {});
          else els.video.pause();
          showBottomOsd();
          return;
        }
        if (action === 'FAV') {
          e.preventDefault();
          e.stopPropagation();
          toggleFavorite(state.drawerOpen ? state.highlightedId : state.tunedId);
          return;
        }
        if (action === 'RANDOM') {
          e.preventDefault();
          e.stopPropagation();
          tuneRandomChannel({ isStartup: false, closeDrawer: !state.drawerOpen });
          return;
        }

        if (state.drawerOpen) {
          if (action === 'UP') {
            e.preventDefault();
            e.stopPropagation();
            moveHighlight(-1);
          } else if (action === 'DOWN') {
            e.preventDefault();
            e.stopPropagation();
            moveHighlight(1);
          } else if (action === 'OK') {
            // Permitir Enter en botones de filtro/random si el foco está allí, sino sintonizar canal
            const onFilterOrBtn = target && target.closest && (target.closest('.filter-lang-btn, .filter-cat-btn, #btn-drawer-random, #btn-close-drawer'));
            if (!onFilterOrBtn && state.highlightedId) {
              e.preventDefault();
              e.stopPropagation();
              if (state.digitBuffer) {
                commitDigitJump();
              } else {
                tuneChannel(state.highlightedId, { isStartup: false, closeDrawer: true });
              }
            }
          } else if (action === 'LEFT' || action === 'BACK' || action === 'BACKSPACE') {
            e.preventDefault();
            e.stopPropagation();
            setDrawerOpen(false);
          } else if (action === 'RIGHT') {
            e.preventDefault();
            e.stopPropagation();
            setDrawerOpen(false);
          }
        } else {
          // Modo pantalla completa: ↑/↓ hacen zapping directo, OK/←/→ abren lista
          if (action === 'UP') {
            e.preventDefault();
            e.stopPropagation();
            zapChannel(-1);
          } else if (action === 'DOWN') {
            e.preventDefault();
            e.stopPropagation();
            zapChannel(1);
          } else if (action === 'OK') {
            e.preventDefault();
            e.stopPropagation();
            if (state.digitBuffer) {
              commitDigitJump();
            } else {
              setDrawerOpen(true, true);
            }
          } else if (action === 'LEFT' || action === 'RIGHT' || action === 'BACK') {
            e.preventDefault();
            e.stopPropagation();
            setDrawerOpen(true, true);
          }
        }
      },
      { capture: true, passive: false }
    );

    // Click en el video abre/cierra panel o desbloquea sonido
    els.video.addEventListener('click', () => {
      ensureAudioUnlocked();
      setDrawerOpen(!state.drawerOpen, true);
    });

    els.unmuteBanner.addEventListener('click', () => {
      ensureAudioUnlocked();
    });

    // Click en listado de canales
    els.channelList.addEventListener('click', (e) => {
      ensureAudioUnlocked();
      if (e.target.closest('#btn-load-more')) {
        state.dialLimit += 250;
        renderChannelList();
        resetDrawerAutoHide();
        return;
      }
      const btn = e.target.closest('.channel-item');
      if (!btn) return;
      const id = btn.dataset.channelId;
      tuneChannel(id, { isStartup: false, closeDrawer: false });
      resetDrawerAutoHide();
    });

    // Buscador y filtros
    els.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      applyFilters();
      resetDrawerAutoHide();
    });

    document.querySelectorAll('.filter-lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeLang = btn.dataset.lang;
        document.querySelectorAll('.filter-lang-btn').forEach((b) => {
          const active = b.dataset.lang === state.activeLang;
          b.className = `filter-lang-btn px-2.5 py-1 rounded-full text-xs whitespace-nowrap transition ${
            active ? 'bg-yellow-400 text-black font-bold' : 'bg-white/10 text-gray-200 hover:bg-white/20 font-semibold'
          }`;
        });
        applyFilters();
        resetDrawerAutoHide();
      });
    });

    els.categoryPills.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-cat-btn');
      if (!btn) return;
      state.activeCategory = btn.dataset.cat;
      renderCategoryPills();
      applyFilters();
      resetDrawerAutoHide();
    });

    // Botones del Drawer y Bottom OSD
    els.btnCloseDrawer.addEventListener('click', () => setDrawerOpen(false));
    els.btnOpenDrawer.addEventListener('click', () => setDrawerOpen(true, true));
    els.btnDrawerRandom.addEventListener('click', () => {
      ensureAudioUnlocked();
      tuneRandomChannel({ isStartup: false, closeDrawer: false });
      resetDrawerAutoHide();
    });

    els.btnOsdPrev.addEventListener('click', () => {
      ensureAudioUnlocked();
      zapChannel(-1);
    });
    els.btnOsdNext.addEventListener('click', () => {
      ensureAudioUnlocked();
      zapChannel(1);
    });
    els.btnOsdRandom.addEventListener('click', () => {
      ensureAudioUnlocked();
      tuneRandomChannel({ isStartup: false, closeDrawer: false });
    });
    els.btnOsdFav.addEventListener('click', () => toggleFavorite(state.tunedId));
    els.btnOsdMute.addEventListener('click', toggleMute);
    els.btnOsdFullscreen.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    els.btnRetryStream.addEventListener('click', () => {
      if (state.tunedId) tuneChannel(state.tunedId, { isStartup: false, closeDrawer: false });
    });
    els.btnRandomFallback.addEventListener('click', () => {
      tuneRandomChannel({ isStartup: false, closeDrawer: false });
    });

    document.addEventListener('mousemove', () => {
      if (!state.drawerOpen) showBottomOsd();
      else resetDrawerAutoHide();
    });
    document.addEventListener('touchstart', () => {
      if (!state.drawerOpen) showBottomOsd();
      else resetDrawerAutoHide();
    }, { passive: true });
  }

  function refreshIcons() {
    if (window.lucide) window.lucide.createIcons();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
