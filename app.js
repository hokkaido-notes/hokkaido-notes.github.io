/* =========================================================
   홋카이도 여행 가이드 v3.8 — app.js
   - 단일 탐색 화면: 계절 알약(전체/봄/여름/가을/겨울) + 지역 바 + 테마 칩 + 검색 + 필터
   - 고정 툴바(검색·지역·카테고리)가 스크롤해도 헤더 아래에 따라옴
   - 카드: 사진 위 계절 배지 + 특성 배지, 가격 이중 표기(¥ / 약 ___원), + / ✓ 찜 토글, ✓ 다녀옴 칩
   - 우하단 플로팅 찜 버튼 → 찜/다녀온 곳 시트 (localStorage: hokkaido-travel-wishlist-v1 · hokkaido-travel-visited-v1)
   - 상세 바텀 시트: 요약 칩 · 하이라이트 · 실전 팁 · 찾아가기 · 예약 · 투어 · 근처 같이 묶기 · 출처
   - 환율: 미니앱은 오프라인 기준값, 배포 사이트는 실시간 fetch (실패 시 원화 숨김)
   - v3.8: 정렬(추천순·카테고리순·가나다순 · hokkaido-travel-sort-v1) · 편집 모드(✕ 숨기기 · 📷 사진 변경)
           숨긴 장소(hokkaido-travel-hidden-v1) · 사용자 사진(hokkaido-travel-photos-v1)
   ========================================================= */
(function () {
  "use strict";

  var DATA = Array.isArray(window.HOKKAIDO_DATA) ? window.HOKKAIDO_DATA.slice() : [];
  var REGIONS = ["삿포로", "오타루", "하코다테", "비에이·후라노", "아사히카와", "노보리벳쓰·도야", "동부·도토"];
  var CATEGORIES = ["관광지", "맛집", "카페", "축제·행사", "기념품", "공연·문화", "투어"];
  var SEASONS = [
    { key: "all", label: "전체" },
    { key: "spring", label: "봄" },
    { key: "summer", label: "여름" },
    { key: "autumn", label: "가을" },
    { key: "winter", label: "겨울" }
  ];
  var SEASON_KEYS = ["spring", "summer", "autumn", "winter"];
  var SEASON_LABEL = { spring: "봄", summer: "여름", autumn: "가을", winter: "겨울", all: "사계절" };
  var THEMES = [
    { key: "onsen", label: "온천", color: "#B4573A" },
    { key: "night", label: "야경", color: "#3D4C8C" },
    { key: "dessert", label: "디저트·카페", color: "#A65D74" },
    { key: "nature", label: "대자연·드라이브", color: "#2E7668" },
    { key: "gourmet", label: "로컬 미식", color: "#A8762A" }
  ];
  var RESERVATION_LABELS = {
    required: "예약 필수",
    recommended: "예약 권장",
    walkin: "현장 대기 / 워크인",
    check: "예약 여부 확인 권장"
  };
  var CAT_CLASS = {
    "관광지": "sight", "맛집": "food", "카페": "cafe",
    "축제·행사": "fest", "기념품": "gift", "공연·문화": "culture", "투어": "tour"
  };
  var STORAGE_KEY = "hokkaido-travel-wishlist-v1";
  var VISITED_KEY = "hokkaido-travel-visited-v1";
  var HIDDEN_KEY = "hokkaido-travel-hidden-v1";
  var PHOTOS_KEY = "hokkaido-travel-photos-v1";
  var SORT_KEY = "hokkaido-travel-sort-v1";
  var SORT_MODES = ["recommended", "category", "name"];
  var PHOTO_MAX_WIDTH = 480;
  var PHOTO_JPEG_QUALITY = 0.72;
  var CAT_EMOJI = {
    "관광지": "🗺️", "맛집": "🍜", "카페": "☕",
    "축제·행사": "🎉", "기념품": "🎁", "공연·문화": "🎭", "투어": "🚌"
  };
  var NEW_ON = "2026-12-28";

  var state = { season: "all", region: "all", category: "all", theme: "all", sns: false, updated: false, query: "" };
  var wishlist = new Set(loadWishlist());
  var visited = new Set(loadVisited());
  var hidden = new Set(loadHidden());
  var customPhotos = loadPhotos();
  var sortMode = loadSort();
  var editMode = false;
  var photoTargetId = null;
  var wishSheetTab = "wish";
  var currentModalId = null;
  var lastFocused = null;
  var toastTimer = null;

  /* ---------- 작은 유틸 ---------- */
  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function fmtInt(n) {
    var rounded = Math.round(Number(n) || 0);
    try {
      return rounded.toLocaleString("ko-KR");
    } catch (e) {
      return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }
  }

  function findById(id) {
    for (var i = 0; i < DATA.length; i++) {
      if (DATA[i].id === id) return DATA[i];
    }
    return null;
  }

  function isNewItem(item) {
    return item.addedOn === NEW_ON;
  }

  /* ---------- 가격 표기 (엔화 우선 · 원화 참고 환산) ---------- */
  function hasPrice(item) {
    return item.priceJpy !== null && item.priceJpy !== undefined;
  }

  function jpyText(item) {
    var p = item.priceJpy;
    if (p === 0) return "무료";
    if (Array.isArray(p)) {
      if (p.length > 1 && p[0] !== p[p.length - 1]) {
        return "¥" + fmtInt(p[0]) + "~" + fmtInt(p[p.length - 1]);
      }
      return "¥" + fmtInt(p[0]);
    }
    return "¥" + fmtInt(p);
  }

  function krwText(item) {
    if (!fxState || !fxState.rate) return "";
    var p = item.priceJpy;
    if (p === 0) return "";
    var r = fxState.rate;
    if (Array.isArray(p)) {
      var a = Math.round(p[0] * r);
      var b = Math.round(p[p.length - 1] * r);
      return a === b ? "약 " + fmtInt(a) + "원" : "약 " + fmtInt(a) + "원~" + fmtInt(b) + "원";
    }
    return "약 " + fmtInt(Math.round(p * r)) + "원";
  }

  function priceBlockHTML(item) {
    if (!hasPrice(item) || item.priceJpy === 0) return "";
    var krw = krwText(item);
    return '<span class="price-block" data-price-id="' + esc(item.id) + '">' +
      '<span class="price-jpy">' + esc(jpyText(item)) + "</span>" +
      (krw ? '<span class="price-krw">' + esc(krw) + "</span>" : "") +
      "</span>";
  }

  function updateAllPrices() {
    $$(".price-block[data-price-id]").forEach(function (block) {
      var item = findById(block.getAttribute("data-price-id"));
      if (!item || !hasPrice(item) || item.priceJpy === 0) return;
      var krw = krwText(item);
      block.innerHTML = '<span class="price-jpy">' + esc(jpyText(item)) + "</span>" +
        (krw ? '<span class="price-krw">' + esc(krw) + "</span>" : "");
    });
    var modal = $("#modalPrice");
    if (modal && !modal.hidden && currentModalId) {
      var mitem = findById(currentModalId);
      if (mitem && hasPrice(mitem)) {
        $("#modalPriceJpy").textContent = jpyText(mitem);
        var mkrw = krwText(mitem);
        var krwEl = $("#modalPriceKrw");
        krwEl.textContent = mkrw;
        krwEl.hidden = !mkrw;
      }
    }
  }

  /* ---------- wishlist (localStorage) ---------- */
  function loadWishlist() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (x) { return typeof x === "string"; });
    } catch (e) {
      return [];
    }
  }

  function saveWishlist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(wishlist)));
    } catch (e) {
      /* localStorage를 쓸 수 없을 때는 조용히 넘어감 */
    }
  }

  /* ---------- 다녀왔음 (찜과 별도 · localStorage: hokkaido-travel-visited-v1) ---------- */
  function loadVisited() {
    try {
      var raw = localStorage.getItem(VISITED_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (x) { return typeof x === "string"; });
    } catch (e) {
      return [];
    }
  }

  function saveVisited() {
    try {
      localStorage.setItem(VISITED_KEY, JSON.stringify(Array.from(visited)));
    } catch (e) {
      /* localStorage를 쓸 수 없을 때는 조용히 넘어감 */
    }
  }

  /* ---------- 숨긴 장소 · 사용자 사진 · 정렬 (v3.8 개인화 · 키 완전 분리) ---------- */
  function loadHidden() {
    try {
      var raw = localStorage.getItem(HIDDEN_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (x) { return typeof x === "string"; });
    } catch (e) {
      return [];
    }
  }

  function saveHidden() {
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify(Array.from(hidden)));
    } catch (e) {
      /* localStorage를 쓸 수 없을 때는 조용히 넘어감 */
    }
  }

  function loadPhotos() {
    try {
      var raw = localStorage.getItem(PHOTOS_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
      var out = {};
      Object.keys(obj).forEach(function (k) {
        var v = obj[k];
        if (typeof v === "string" && v.indexOf("data:image/") === 0) out[k] = v;
      });
      return out;
    } catch (e) {
      return {};
    }
  }

  function savePhotos() {
    try {
      if (Object.keys(customPhotos).length) {
        localStorage.setItem(PHOTOS_KEY, JSON.stringify(customPhotos));
      } else if (typeof localStorage.removeItem === "function") {
        localStorage.removeItem(PHOTOS_KEY);
      } else {
        localStorage.setItem(PHOTOS_KEY, "{}");
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadSort() {
    try {
      var v = localStorage.getItem(SORT_KEY);
      if (SORT_MODES.indexOf(v) !== -1) return v;
    } catch (e) {
      /* 기본값 사용 */
    }
    return "recommended";
  }

  function saveSort() {
    try {
      localStorage.setItem(SORT_KEY, sortMode);
    } catch (e) {
      /* localStorage를 쓸 수 없을 때는 조용히 넘어감 */
    }
  }

  function visibleData() {
    return DATA.filter(function (d) { return !hidden.has(d.id); });
  }

  function visibleCount(predicate) {
    var list = visibleData();
    if (!predicate) return list.length;
    return list.filter(predicate).length;
  }

  function imageSrcOf(item) {
    if (item && customPhotos[item.id]) return customPhotos[item.id];
    return (item && item.image) || "";
  }

  /* =========================================================
     플레이스홀더 (사진이 없는 항목용 파스텔 틴트 + 얇은 선 아이콘)
     ========================================================= */
  var LINE_ICONS = {
    "관광지": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21Z"/><circle cx="12" cy="10.3" r="2.4"/></svg>',
    "맛집": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4.2 12.2h15.6a7.8 7.8 0 0 1-15.6 0Z"/><path d="M9 8.6c0-1.2 1-1.7 1-3"/><path d="M13.8 8.6c0-1.2 1-1.7 1-3"/><path d="M8.5 20h7"/></svg>',
    "카페": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 9h11v5.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 14.5Z"/><path d="M16 10.5h1.8a2.7 2.7 0 0 1 0 5.4H16"/><path d="M8 5.5c.6.8.6 1.7 0 2.5M11.6 5.5c.6.8.6 1.7 0 2.5"/></svg>',
    "축제·행사": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M11 3.5l1.9 5.6 5.6 1.9-5.6 1.9L11 18.5l-1.9-5.6L3.5 11l5.6-1.9Z"/><path d="M18.2 15.6l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7Z"/></svg>',
    "기념품": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="10" width="16" height="10" rx="1.6"/><path d="M3.5 7h17v3h-17z"/><path d="M12 7v13"/><path d="M12 7c-1.4-3-5-3-5-1s2.4 1 5 1Zm0 0c1.4-3 5-3 5-1s-2.4 1-5 1Z"/></svg>',
    "공연·문화": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 9.5c1.3 0 1.3 2 2.6 2s1.3-2 2.7-2 1.3 2 2.7 2 1.3-2 2.7-2 1.3 2 2.6 2 1.3-2 2.7-2"/><path d="M5 13.5h14V19H5z"/></svg>',
    "투어": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5Z"/></svg>'
  };

  function placeholderHTML(item, variant) {
    var icon = LINE_ICONS[item.category] || LINE_ICONS["관광지"];
    var cls = CAT_CLASS[item.category] || "sight";
    if (variant === "modal") {
      return '<div class="modal-placeholder tint--' + cls + '">' + icon + "<span>" + esc(item.category) + "</span></div>";
    }
    return '<span class="thumb-placeholder tint--' + cls + '" aria-hidden="true">' + icon + "</span>";
  }

  function thumbHTML(item) {
    var src = imageSrcOf(item);
    if (src) {
      return '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async">';
    }
    return placeholderHTML(item, "thumb");
  }

  /* =========================================================
     계절 · 배지 · 필터
     ========================================================= */
  function seasonMatches(item, season) {
    if (season === "all") return true;
    if (item.tier === "allseason") return true;
    return (item.seasons || []).indexOf(season) !== -1;
  }

  function isSeasonSpecific(item) {
    return state.season !== "all" && item.tier !== "allseason" && (item.seasons || []).indexOf(state.season) !== -1;
  }

  function seasonLabelsOf(item) {
    return (item.seasons || [])
      .filter(function (s) { return s !== "all" && SEASON_LABEL[s]; })
      .map(function (s) { return SEASON_LABEL[s]; });
  }

  function seasonBadgeHTML(item) {
    if (item.tier === "allseason") {
      return "";
    }
    var labels = seasonLabelsOf(item);
    if (!labels.length) return "";
    var first = (item.seasons || [])[0];
    return '<span class="badge badge--season badge--season-' + esc(first) + '">' + esc(labels.join("·")) + "</span>";
  }

  function traitBadge(item) {
    if (item.reservation === "required") return { label: "예약 필수", cls: "trait-res" };
    if (item.mustSee) return { label: "필수 명소", cls: "trait-must" };
    if (item.hotPick) return { label: "SNS 추천", cls: "trait-sns" };
    return null;
  }

  /* 상세 모달에서는 예약 권장까지 포함해 모든 특성 배지를 보여 줍니다. (무료는 가격 칩에 표시) */
  function detailTraitBadges(item) {
    var out = [];
    if (item.mustSee) out.push({ label: "필수 명소", cls: "trait-must" });
    if (item.hotPick) out.push({ label: "SNS 추천", cls: "trait-sns" });
    if (item.reservation === "required") out.push({ label: "예약 필수", cls: "trait-res" });
    if (item.reservation === "recommended") out.push({ label: "예약 권장", cls: "trait-res" });
    return out;
  }

  function badgesHTML(item) {
    var html = seasonBadgeHTML(item);
    var t = traitBadge(item);
    if (t) html += '<span class="badge badge--trait badge--' + t.cls + '">' + esc(t.label) + "</span>";
    return '<span class="card-badges">' + html + "</span>";
  }

  function shortPeriod(item) {
    if (item.category !== "축제·행사") return "";
    var p = item.period || "";
    var m = /(\d{1,2})월\s*(\d{1,2})일/.exec(p);
    if (!m) return "";
    var a = Number(m[1]) + "/" + Number(m[2]);
    var rest = p.slice(m.index + m[0].length);
    var m2 = /^\s*[~～-]\s*(?:\d{4}년\s*)?(?:(\d{1,2})월\s*)?(\d{1,2})일/.exec(rest);
    if (m2) {
      var mm = m2[1] ? Number(m2[1]) : Number(m[1]);
      return a + "~" + mm + "/" + Number(m2[2]);
    }
    return a;
  }

  function cardMetaHTML(item) {
    var html = '<span class="meta-text">' + esc(item.category) + "</span>";
    if (visited.has(item.id)) {
      html += '<span class="meta-visited">✓ 다녀옴</span>';
    }
    if (item.category === "축제·행사") {
      var sp = shortPeriod(item);
      html += '<span class="meta-dot" aria-hidden="true">·</span><span class="meta-text">' + esc(sp || "계절 한정") + "</span>";
    }
    return html;
  }

  function searchHaystack(item) {
    return [
      item.name, item.nameOriginal, item.region, item.category,
      item.summary, item.details, item.tips, item.period,
      item.purchaseAt || "", item.reservationNote || "", item.trendNote || "",
      item.bestTime || "", item.accessNote || "", item.localTip || "",
      item.payment || "", item.transitNote || "",
      (item.highlights || []).join(" "), (item.tags || []).join(" ")
    ].join(" ").toLowerCase();
  }

  var HAYSTACK = {};
  DATA.forEach(function (d) { HAYSTACK[d.id] = searchHaystack(d); });

  function getFiltered() {
    var q = state.query.trim().toLowerCase();
    return DATA.filter(function (item) {
      if (hidden.has(item.id)) return false;
      if (!seasonMatches(item, state.season)) return false;
      if (state.region !== "all" && item.region !== state.region) return false;
      if (state.category !== "all" && item.category !== state.category) return false;
      if (state.theme !== "all" && (item.themes || []).indexOf(state.theme) === -1) return false;
      if (state.sns && !item.hotPick) return false;
      if (state.updated && !isNewItem(item)) return false;
      if (q && HAYSTACK[item.id].indexOf(q) === -1) return false;
      return true;
    });
  }

  var CAT_ORDER = {};
  CATEGORIES.forEach(function (c, i) { CAT_ORDER[c] = i; });
  var DATA_INDEX = {};
  DATA.forEach(function (d, i) { DATA_INDEX[d.id] = i; });

  function traitRank(item) {
    /* essential(필수 명소)·snsPick(SNS 추천) 항목을 같은 카테고리 안에서 먼저 */
    return (item.mustSee || item.hotPick) ? 0 : 1;
  }

  function sortForDisplay(list) {
    var base = list.slice();
    if (sortMode === "name") {
      /* 가나다순: 한국어 이름 기준 */
      return base.sort(function (a, b) {
        var c = String(a.name).localeCompare(String(b.name), "ko");
        if (c !== 0) return c;
        return (DATA_INDEX[a.id] || 0) - (DATA_INDEX[b.id] || 0);
      });
    }
    if (sortMode === "category") {
      /* 카테고리순: 관광지 → 맛집 → 카페 → 축제·행사 → 기념품 → 공연·문화 → 투어, 같은 카테고리 안에서 필수 명소·SNS 추천 먼저 */
      return base.sort(function (a, b) {
        var ca = CAT_ORDER[a.category] === undefined ? 99 : CAT_ORDER[a.category];
        var cb = CAT_ORDER[b.category] === undefined ? 99 : CAT_ORDER[b.category];
        if (ca !== cb) return ca - cb;
        var ta = traitRank(a), tb = traitRank(b);
        if (ta !== tb) return ta - tb;
        return (DATA_INDEX[a.id] || 0) - (DATA_INDEX[b.id] || 0);
      });
    }
    /* 추천순(기본): v3.7과 동일 — 계절 선택 시 그 계절 한정 항목이 각 지역 섹션 앞쪽에 먼저 */
    if (state.season === "all") return base;
    return base.sort(function (a, b) {
      var d = (isSeasonSpecific(b) ? 1 : 0) - (isSeasonSpecific(a) ? 1 : 0);
      if (d !== 0) return d;
      return (DATA_INDEX[a.id] || 0) - (DATA_INDEX[b.id] || 0);
    });
  }

  /* =========================================================
     컨트롤 빌드 & 동기화
     ========================================================= */
  function seasonCount(key) {
    if (key === "all") return visibleCount();
    return visibleCount(function (d) { return seasonMatches(d, key); });
  }

  function buildSeasonTabs() {
    var html = "";
    SEASONS.forEach(function (s) {
      html += '<button class="season-tab" type="button" role="tab" data-season="' + s.key + '" aria-selected="false">' +
        '<span class="season-tab-label">' + s.label + '</span><span class="season-count">' + seasonCount(s.key) + "</span></button>";
    });
    $("#seasonTabs").innerHTML = html;
  }

  function buildRegionBar() {
    var html = '<button class="region-chip" type="button" data-region="all" aria-pressed="false">전체</button>';
    REGIONS.forEach(function (r) {
      var n = visibleCount(function (d) { return d.region === r; });
      html += '<button class="region-chip" type="button" data-region="' + esc(r) + '" aria-pressed="false">' +
        esc(r) + '<span class="region-count">' + n + "</span></button>";
    });
    $("#regionBar").innerHTML = html;
  }

  function buildThemeBar() {
    var html = "";
    THEMES.forEach(function (t) {
      html += '<button class="theme-chip" type="button" data-theme="' + t.key + '" aria-pressed="false">' +
        '<span class="theme-dot" style="background:' + t.color + '" aria-hidden="true"></span>' + esc(t.label) + "</button>";
    });
    $("#themeBar").innerHTML = html;
  }

  function buildFilterOptions() {
    var html = '<button class="opt-chip" type="button" data-filter-cat="all">전체</button>';
    CATEGORIES.forEach(function (c) {
      var n = visibleCount(function (d) { return d.category === c; });
      html += '<button class="opt-chip" type="button" data-filter-cat="' + esc(c) + '">' +
        '<span class="opt-emoji" aria-hidden="true">' + CAT_EMOJI[c] + '</span> ' + esc(c) + ' <span class="opt-count">' + n + "</span></button>";
    });
    $("#filterCats").innerHTML = html;

    var sh = "";
    SEASONS.forEach(function (s) {
      sh += '<button class="opt-chip" type="button" data-filter-season="' + s.key + '">' + s.label + ' <span class="opt-count">' + seasonCount(s.key) + "</span></button>";
    });
    $("#filterSeasons").innerHTML = sh;

    var th = '<button class="opt-chip" type="button" data-filter-theme="all">전체</button>';
    THEMES.forEach(function (t) {
      var n = visibleCount(function (d) { return (d.themes || []).indexOf(t.key) !== -1; });
      th += '<button class="opt-chip" type="button" data-filter-theme="' + t.key + '"><span class="theme-dot" style="background:' + t.color + '" aria-hidden="true"></span>' + esc(t.label) + ' <span class="opt-count">' + n + "</span></button>";
    });
    $("#filterThemes").innerHTML = th;
  }

  function activeFilterCount() {
    var n = 0;
    if (state.category !== "all") n++;
    if (state.theme !== "all") n++;
    if (state.sns) n++;
    if (state.updated) n++;
    if (state.query.trim()) n++;
    return n;
  }

  function syncControls() {
    $$("#seasonTabs .season-tab").forEach(function (tab) {
      var active = tab.getAttribute("data-season") === state.season;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    $$("#regionBar .region-chip").forEach(function (chip) {
      var active = chip.getAttribute("data-region") === state.region;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    });
    $$("#themeBar .theme-chip").forEach(function (chip) {
      var active = chip.getAttribute("data-theme") === state.theme;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    });
    var sns = $("#snsToggle");
    sns.setAttribute("aria-pressed", state.sns ? "true" : "false");
    sns.classList.toggle("is-active", state.sns);
    var upd = $("#updatedToggle");
    upd.setAttribute("aria-pressed", state.updated ? "true" : "false");
    upd.classList.toggle("is-active", state.updated);

    $$("#filterCats .opt-chip").forEach(function (chip) {
      chip.classList.toggle("is-active", chip.getAttribute("data-filter-cat") === state.category);
    });
    $$("#filterSeasons .opt-chip").forEach(function (chip) {
      chip.classList.toggle("is-active", chip.getAttribute("data-filter-season") === state.season);
    });
    $$("#filterThemes .opt-chip").forEach(function (chip) {
      chip.classList.toggle("is-active", chip.getAttribute("data-filter-theme") === state.theme);
    });

    $("#searchClear").hidden = !state.query;

    /* v3.8: 정렬 · 편집 모드 · 숨긴 장소/사진 초기화 상태 */
    $$("#sortCtl .sort-btn").forEach(function (btn) {
      var active = btn.getAttribute("data-sort") === sortMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    var editBtn = $("#editToggle");
    if (editBtn) {
      editBtn.textContent = editMode ? "완료" : "편집";
      editBtn.classList.toggle("is-active", editMode);
      editBtn.setAttribute("aria-pressed", editMode ? "true" : "false");
    }
    if (document.body && document.body.classList) document.body.classList.toggle("is-editing", editMode);
    var tip = $("#editTip");
    if (tip) tip.hidden = !editMode;

    var hiddenN = hidden.size;
    var restoreLabel = "숨긴 장소 " + hiddenN + "곳 복원";
    var filterRestore = $("#filterHiddenRestore");
    if (filterRestore) filterRestore.textContent = restoreLabel;
    var sortRestore = $("#hiddenRestore");
    if (sortRestore) {
      sortRestore.textContent = restoreLabel;
      sortRestore.hidden = !(editMode && hiddenN > 0);
    }
    var fhs = $("#filterHiddenStrip");
    if (fhs) fhs.hidden = hiddenN === 0;
    var photoN = Object.keys(customPhotos).length;
    var pr = $("#photosReset");
    if (pr) {
      pr.textContent = "사진 초기화";
      pr.hidden = !(editMode && photoN > 0);
    }

    var total = visibleCount();
    var note = $(".header-note");
    if (note) note.textContent = "2026–27 · " + total + "곳";
    var count = $("#resultsMeta");
    var txt = "전체 " + total + "곳";
    if (lastCount !== total) txt = total + "곳 중 <strong>" + lastCount + "</strong>곳";
    if (state.season !== "all" && sortMode === "recommended") txt += " · " + SEASON_LABEL[state.season] + " 한정 먼저";
    if (hiddenN > 0) txt += " · 숨김 " + hiddenN;
    count.innerHTML = txt;

    var fc = activeFilterCount();
    var fcb = $("#filterCount");
    fcb.textContent = String(fc);
    fcb.hidden = fc === 0;
    $("#filterBtn").classList.toggle("is-active", fc > 0);
    $("#resetFilters").hidden = !(fc > 0 || state.season !== "all" || state.region !== "all");
    $("#wishCount").textContent = String(wishlist.size);
    $("#wishSheetCount").textContent = String(wishlist.size);
    var visitedCountEl = $("#visitedSheetCount");
    if (visitedCountEl) visitedCountEl.textContent = String(visited.size);
    var done = $("#filterDone");
    if (done) done.textContent = lastCount + "곳 보기";
  }

  /* =========================================================
     카드 렌더링
     ========================================================= */
  var PLUS_SVG = '<svg class="wish-icon wish-icon--plus" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5.5v13M5.5 12h13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var CHECK_SVG = '<svg class="wish-icon wish-icon--check" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5.5 12.5l4.2 4.2L18.8 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function wishBtnHTML(item, saved) {
    return '<button class="wish-btn" type="button" data-bookmark="' + esc(item.id) + '" aria-pressed="' + (saved ? "true" : "false") + '" aria-label="' + esc(item.name) + ' 찜하기">' + PLUS_SVG + CHECK_SVG + "</button>";
  }

  function cardHTML(item) {
    var saved = wishlist.has(item.id);
    var been = visited.has(item.id);
    var price = priceBlockHTML(item);
    var editCls = editMode ? " is-editing" : "";
    return '<article class="place-card' + (saved ? " is-saved" : "") + (been ? " is-visited" : "") + editCls + '" data-id="' + esc(item.id) + '">' +
      '<div class="card-media">' +
      '<button class="card-media-open" type="button" data-open="' + esc(item.id) + '" tabindex="-1" aria-label="' + esc(item.name) + ' 상세 보기">' +
      thumbHTML(item) + badgesHTML(item) +
      "</button>" +
      '<button class="visited-card-btn' + (been ? " is-visited" : "") + '" type="button" data-card-visited="' + esc(item.id) + '" aria-pressed="' + (been ? "true" : "false") + '" aria-label="' + esc(item.name) + ' 다녀왔어요 체크" title="' + (been ? "다녀옴 해제" : "다녀왔어요 체크") + '">✓</button>' +
      (editMode ? '<button class="card-photo-btn" type="button" data-photo="' + esc(item.id) + '" aria-label="' + esc(item.name) + ' 사진 변경">📷 변경</button>' : "") +
      "</div>" +
      '<button class="card-open" type="button" data-open="' + esc(item.id) + '" aria-haspopup="dialog" aria-label="' + esc(item.name) + ' 상세 보기">' +
      '<span class="card-info">' +
      '<span class="card-title">' + esc(item.name) + "</span>" +
      '<span class="card-meta">' + cardMetaHTML(item) + "</span>" +
      (price ? '<span class="card-price-row">' + price + "</span>" : "") +
      "</span>" +
      "</button>" +
      (editMode ? '<button class="card-hide-btn" type="button" data-hide="' + esc(item.id) + '" aria-label="' + esc(item.name) + ' 목록에서 숨기기">✕</button>' : "") +
      wishBtnHTML(item, saved) +
      "</article>";
  }

  function sectionHTML(title, list) {
    var cards = list.map(cardHTML).join("");
    return '<section class="region-section" data-region-section="' + esc(title) + '">' +
      '<header class="section-head">' +
      '<h3 class="section-title">' + esc(title) + '<span class="section-count">' + list.length + "</span></h3>" +
      "</header>" +
      '<div class="card-grid">' + cards + "</div>" +
      "</section>";
  }

  function showEmpty() {
    var empt = $("#emptyState");
    var et = $("#emptyTitle");
    var ex = $("#emptyText");
    if (state.query.trim()) {
      et.textContent = "검색 결과가 없어요";
      ex.textContent = "다른 키워드로 찾아보거나 검색어를 지워 보세요. 일본어 표기·지역 이름으로도 찾을 수 있어요.";
    } else if (state.sns) {
      et.textContent = "이 조건의 SNS 추천 장소가 없어요";
      ex.textContent = "SNS 추천 칩을 끄거나 계절·지역 필터를 줄여 보세요.";
    } else if (state.updated) {
      et.textContent = "이 조건의 업데이트 항목이 없어요";
      ex.textContent = "업데이트 칩을 끄거나 계절·지역 필터를 줄여 보세요.";
    } else {
      et.textContent = "조건에 맞는 장소가 없어요";
      ex.textContent = "계절·지역·카테고리·테마 필터를 줄여 다시 찾아보세요.";
    }
    empt.hidden = false;
  }

  var lastCount = 0;

  var SOUVENIR_GROUP_TITLE = "신치토세 공항·전역 대표 기념품";

  function render() {
    var list = sortForDisplay(getFiltered());
    lastCount = list.length;
    var sections = $("#cardSections");
    if (!list.length) {
      sections.innerHTML = "";
      showEmpty();
    } else {
      $("#emptyState").hidden = true;
      var groups = {};
      var order;
      if (state.category === "기념품" && state.region === "all") {
        // 기념품은 어느 지역에서나 신치토세 공항·전역에서 살 수 있어 한 섹션으로 묶습니다.
        // (지역을 직접 고른 경우에는 그 지역 이름으로 보여 줍니다.)
        groups[SOUVENIR_GROUP_TITLE] = list.slice();
        order = [SOUVENIR_GROUP_TITLE];
      } else {
        list.forEach(function (item) {
          (groups[item.region] = groups[item.region] || []).push(item);
        });
        order = REGIONS.filter(function (r) { return groups[r] && groups[r].length; });
      }
      var html = "";
      order.forEach(function (title) {
        html += sectionHTML(title, groups[title]);
      });
      sections.innerHTML = html;
    }
    syncControls();
  }

  function resetFilters() {
    state.season = "all";
    state.region = "all";
    state.category = "all";
    state.theme = "all";
    state.sns = false;
    state.updated = false;
    state.query = "";
    var input = $("#searchInput");
    if (input) input.value = "";
    render();
  }

  /* =========================================================
     v3.8 개인화 동작: 정렬 · 편집 모드 · 숨기기/복원 · 사진 교체
     ========================================================= */
  function setSortMode(mode) {
    if (SORT_MODES.indexOf(mode) === -1) return;
    sortMode = mode;
    saveSort();
    render();
  }

  function setEditMode(on) {
    editMode = !!on;
    if (!editMode) photoTargetId = null;
    render();
  }

  function refreshCountsAndRender() {
    buildSeasonTabs();
    buildRegionBar();
    buildFilterOptions();
    render();
  }

  function hideItem(id) {
    var item = findById(id);
    if (!item || hidden.has(id)) return;
    hidden.add(id);
    saveHidden();
    refreshCountsAndRender();
    showToast("목록에서 숨겼어요 · 숨긴 장소 " + hidden.size + "곳");
  }

  function restoreHidden() {
    if (!hidden.size) return;
    var n = hidden.size;
    hidden.clear();
    saveHidden();
    refreshCountsAndRender();
    showToast("숨긴 장소 " + n + "곳을 모두 복원했어요");
  }

  function resizePhotoToDataUrl(img) {
    var w = Number(img.naturalWidth || img.width) || 0;
    var h = Number(img.naturalHeight || img.height) || 0;
    if (!w || !h) return "";
    var scale = Math.min(1, PHOTO_MAX_WIDTH / w);
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return "";
    try {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      return canvas.toDataURL("image/jpeg", PHOTO_JPEG_QUALITY);
    } catch (e) {
      return "";
    }
  }

  function applyPhotoData(id, dataUrl) {
    if (!dataUrl || dataUrl.indexOf("data:image/") !== 0) {
      showToast("사진을 바꾸지 못했어요");
      return;
    }
    var hadPrev = Object.prototype.hasOwnProperty.call(customPhotos, id);
    var prev = customPhotos[id];
    customPhotos[id] = dataUrl;
    if (!savePhotos()) {
      if (hadPrev) customPhotos[id] = prev;
      else delete customPhotos[id];
      showToast("저장 공간이 부족해요. 일부 사진을 복원해 주세요");
      return;
    }
    render();
    if (currentModalId === id) setModalCover(findById(id));
    showToast("사진을 바꿨어요");
  }

  function resetPhotos() {
    if (!Object.keys(customPhotos).length) return;
    customPhotos = {};
    savePhotos();
    render();
    if (currentModalId) setModalCover(findById(currentModalId));
    showToast("사진을 초기화했어요");
  }

  function handlePhotoFile() {
    var input = $("#photoInput");
    var file = input && input.files && input.files[0];
    var id = photoTargetId;
    photoTargetId = null;
    if (!file || !id) return;
    input.value = "";
    if (typeof FileReader === "undefined" || typeof Image === "undefined") {
      showToast("이 브라우저에서는 사진을 바꿀 수 없어요");
      return;
    }
    try {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var out = "";
          try { out = resizePhotoToDataUrl(img); } catch (e) { out = ""; }
          applyPhotoData(id, out);
        };
        img.onerror = function () { showToast("사진을 읽지 못했어요"); };
        img.src = String(reader.result || "");
      };
      reader.onerror = function () { showToast("사진을 읽지 못했어요"); };
      reader.readAsDataURL(file);
    } catch (e) {
      showToast("사진을 읽지 못했어요");
    }
  }

  function pickPhoto(id) {
    var input = $("#photoInput");
    if (!input) return;
    photoTargetId = id;
    try {
      input.value = "";
      if (typeof input.click === "function") input.click();
    } catch (e) {
      /* 파일 선택기를 열 수 없으면 조용히 넘어감 */
    }
  }

  /* =========================================================
     오버레이(시트·모달) 공통
     ========================================================= */
  var OVERLAYS = ["placeModal", "sourcesModal", "fxSheet", "filterSheet", "wishSheet"];

  function anyOverlayOpen() {
    for (var i = 0; i < OVERLAYS.length; i++) {
      var el = $("#" + OVERLAYS[i]);
      if (el && !el.hidden) return true;
    }
    return false;
  }

  function syncBodyLock() {
    document.body.classList.toggle("modal-open", anyOverlayOpen());
  }

  function openOverlay(id) {
    var el = $("#" + id);
    if (!el) return;
    el.hidden = false;
    syncBodyLock();
    var closeBtn = el.querySelector(".sheet-close, .modal-close");
    if (closeBtn && typeof closeBtn.focus === "function") closeBtn.focus();
  }

  function closeOverlay(id) {
    var el = $("#" + id);
    if (!el || el.hidden) return;
    el.hidden = true;
    syncBodyLock();
    if (id === "placeModal") currentModalId = null;
    if (id === "filterSheet") $("#filterBtn").setAttribute("aria-expanded", "false");
    if (id === "fxSheet") $("#fxToggle").setAttribute("aria-expanded", "false");
    if (id === "wishSheet" && lastFocused && typeof lastFocused.focus === "function") {
      lastFocused.focus();
      lastFocused = null;
    }
  }

  /* =========================================================
     찜 목록 시트
     ========================================================= */
  function showToast(msg) {
    var toast = $("#toast");
    toast.textContent = msg;
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 1900);
  }

  function syncBookmarkButtons(id) {
    var saved = wishlist.has(id);
    $$('[data-bookmark="' + id.replace(/"/g, '\\"') + '"]').forEach(function (btn) {
      btn.setAttribute("aria-pressed", saved ? "true" : "false");
    });
    $$('.place-card[data-id="' + id.replace(/"/g, '\\"') + '"]').forEach(function (card) {
      card.classList.toggle("is-saved", saved);
    });
  }

  function updateModalBookmark(item) {
    var btn = $("#modalBookmark");
    var saved = wishlist.has(item.id);
    btn.setAttribute("aria-pressed", saved ? "true" : "false");
    btn.classList.toggle("is-saved", saved);
    btn.textContent = saved ? "♥ 찜 완료" : "♡ 찜하기";
  }

  function updateModalVisited(item) {
    var btn = $("#modalVisited");
    if (!btn) return;
    var been = visited.has(item.id);
    btn.setAttribute("aria-pressed", been ? "true" : "false");
    btn.classList.toggle("is-visited", been);
    btn.textContent = been ? "✅ 다녀왔음" : "다녀왔어요";
  }

  function syncVisitedCards(id) {
    var item = findById(id);
    if (!item) return;
    var been = visited.has(id);
    $$('.place-card[data-id="' + id.replace(/"/g, '\\"') + '"]').forEach(function (card) {
      card.classList.toggle("is-visited", been);
      var meta = card.querySelector(".card-meta");
      if (meta) meta.innerHTML = cardMetaHTML(item);
    });
  }

  function toggleVisited(id) {
    var item = findById(id);
    if (!item) return;
    if (visited.has(id)) {
      visited.delete(id);
      showToast("다녀온 곳에서 뺐어요");
    } else {
      visited.add(id);
      showToast("다녀온 곳에 기록했어요 · " + visited.size + "곳");
    }
    saveVisited();
    syncVisitedCards(id);
    if (currentModalId === id) updateModalVisited(item);
    var countEl = $("#visitedSheetCount");
    if (countEl) countEl.textContent = String(visited.size);
    if (!$("#wishSheet").hidden) renderWishList();
  }

  function toggleWishlist(id) {
    var item = findById(id);
    if (!item) return;
    if (wishlist.has(id)) {
      wishlist.delete(id);
      showToast("찜 목록에서 뺐어요");
    } else {
      wishlist.add(id);
      showToast("찜 목록에 담았어요 · " + wishlist.size + "곳");
    }
    saveWishlist();
    syncBookmarkButtons(id);
    if (currentModalId === id) updateModalBookmark(item);
    $("#wishCount").textContent = String(wishlist.size);
    $("#wishSheetCount").textContent = String(wishlist.size);
    if (!$("#wishSheet").hidden) renderWishList();
  }

  function setWishTab(tab) {
    wishSheetTab = tab === "visited" ? "visited" : "wish";
    $$("#wishSheet [data-wish-tab]").forEach(function (btn) {
      var active = btn.getAttribute("data-wish-tab") === wishSheetTab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    var clearBtn = $("#wishClear");
    if (clearBtn) clearBtn.textContent = wishSheetTab === "visited" ? "다녀온 곳 비우기" : "찜 전체 지우기";
    $("#wishSheetCount").textContent = String(wishlist.size);
    var vsc = $("#visitedSheetCount");
    if (vsc) vsc.textContent = String(visited.size);
    renderWishList();
  }

  function renderWishList() {
    var wrap = $("#wishList");
    var isVisited = wishSheetTab === "visited";
    var set = isVisited ? visited : wishlist;
    var items = DATA.filter(function (d) { return set.has(d.id); });
    if (!items.length) {
      wrap.innerHTML = isVisited
        ? '<div class="wish-empty"><p>아직 다녀온 곳이 없어요</p><span>장소 상세 화면에서 <strong>다녀왔어요</strong> 버튼을 누르면 이 브라우저에 자동으로 기록됩니다.</span></div>'
        : '<div class="wish-empty"><p>아직 찜한 곳이 없어요</p><span>카드 오른쪽 아래 <strong>+</strong> 버튼을 누르면 이 브라우저에 자동으로 저장됩니다.</span></div>';
      return;
    }
    var html = "";
    REGIONS.forEach(function (region) {
      var group = items.filter(function (d) { return d.region === region; });
      if (!group.length) return;
      html += '<div class="wish-group"><h3 class="wish-group-title">' + esc(region) + '<span>' + group.length + "</span></h3>";
      group.forEach(function (d) {
        html += '<div class="wish-row' + (isVisited ? " is-visited-row" : "") + '">' +
          '<button class="wish-row-open" type="button" data-wish-open="' + esc(d.id) + '">' +
          '<span class="wish-row-thumb">' + (imageSrcOf(d) ? '<img src="' + esc(imageSrcOf(d)) + '" alt="" loading="lazy">' : placeholderHTML(d, "thumb")) + "</span>" +
          '<span class="wish-row-text"><span class="wish-row-name">' + esc(d.name) + '</span><span class="wish-row-meta">' + (isVisited ? "✓ 다녀옴 · " : "") + esc(d.category) + " · " + esc(d.seasonLabel || (d.tier === "allseason" ? "사계절" : seasonLabelsOf(d).join("·"))) + "</span></span>" +
          "</button>" +
          '<button class="wish-row-remove" type="button" data-wish-remove="' + esc(d.id) + '" aria-label="' + esc(d.name) + (isVisited ? " 다녀온 곳에서 빼기" : " 찜에서 빼기") + '">✕</button>' +
          "</div>";
      });
      html += "</div>";
    });
    wrap.innerHTML = html;
  }

  function clearVisited() {
    if (!visited.size) {
      showToast("비울 다녀온 목록이 없어요");
      return;
    }
    var ids = Array.from(visited);
    visited.clear();
    saveVisited();
    ids.forEach(syncVisitedCards);
    var vsc = $("#visitedSheetCount");
    if (vsc) vsc.textContent = "0";
    if (currentModalId && ids.indexOf(currentModalId) !== -1) updateModalVisited(findById(currentModalId));
    renderWishList();
    showToast("다녀온 기록을 비웠어요");
  }

  function clearWishlist() {
    if (wishSheetTab === "visited") {
      clearVisited();
      return;
    }
    if (!wishlist.size) {
      showToast("비울 찜 목록이 없어요");
      return;
    }
    var ids = Array.from(wishlist);
    wishlist.clear();
    saveWishlist();
    ids.forEach(syncBookmarkButtons);
    $("#wishCount").textContent = "0";
    $("#wishSheetCount").textContent = "0";
    renderWishList();
    showToast("찜 목록을 비웠어요");
  }

  /* =========================================================
     상세 모달
     ========================================================= */
  function formatCheckedDate(s) {
    if (!s) return "";
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return s;
    return m[1] + "년 " + Number(m[2]) + "월 " + Number(m[3]) + "일";
  }

  function showStaticGroup(attr, id) {
    $$("[" + attr + "]").forEach(function (el) {
      el.hidden = el.getAttribute(attr) !== id;
    });
  }

  function setModalCover(item) {
    var cover = $("#modalCover");
    var src = imageSrcOf(item);
    if (src) {
      cover.innerHTML = '<img class="modal-photo" src="' + esc(src) + '" alt="' + esc(item.name) + ' 사진">';
      var img = cover.querySelector("img");
      if (img) {
        img.addEventListener("error", function () {
          cover.innerHTML = placeholderHTML(item, "modal");
        });
      }
    } else {
      cover.innerHTML = placeholderHTML(item, "modal");
    }
  }

  function setSection(wrapId, show) {
    var el = $("#" + wrapId);
    if (el) el.hidden = !show;
  }

  function openModal(id) {
    var item = findById(id);
    if (!item) return;
    if (!currentModalId) lastFocused = document.activeElement || null;
    currentModalId = id;

    setModalCover(item);

    $("#modalBadges").innerHTML = seasonBadgeHTML(item) + detailTraitBadges(item).map(function (t) {
      return '<span class="badge badge--trait badge--' + t.cls + '">' + esc(t.label) + "</span>";
    }).join("");

    $("#modalMeta").innerHTML = '<span class="meta-text">' + esc(item.region) + "</span>" +
      '<span class="meta-dot" aria-hidden="true">·</span>' +
      '<span class="meta-text">' + esc(item.category) + "</span>" +
      (item.nameOriginal ? "" : "");

    $("#modalTitle").textContent = item.name;
    $("#modalOrig").textContent = item.nameOriginal || "";

    /* 요약 칩: 추천 시간대 · 체류 시간 · 가격 */
    var hasBest = !!item.bestTime;
    var hasStay = !!item.stayDuration;
    setSection("modalBestTimeWrap", hasBest);
    if (hasBest) $("#modalBestTime").textContent = item.bestTime;
    setSection("modalStayWrap", hasStay);
    if (hasStay) $("#modalStay").textContent = item.stayDuration;

    var priceChip = $("#modalPrice");
    if (hasPrice(item)) {
      priceChip.hidden = false;
      $("#modalPriceJpy").textContent = jpyText(item);
      var krw = krwText(item);
      var krwEl = $("#modalPriceKrw");
      krwEl.textContent = krw;
      krwEl.hidden = !krw;
      var plabel = $("#modalPriceLabel");
      plabel.textContent = item.priceLabel || "";
      plabel.hidden = !item.priceLabel;
    } else {
      priceChip.hidden = true;
      $("#modalPriceLabel").hidden = true;
    }

    $("#modalSummary").textContent = item.summary || "";

    /* 하이라이트 */
    var hl = item.highlights || [];
    setSection("modalHighlightsWrap", hl.length > 0);
    $("#modalHighlights").innerHTML = hl.map(function (h) {
      return "<li>" + esc(h) + "</li>";
    }).join("");

    /* 실전 팁 */
    setSection("modalLocalTipWrap", !!item.localTip);
    $("#modalLocalTip").textContent = item.localTip || "";

    /* 찾아가기 */
    setSection("modalAccessWrap", !!item.accessNote);
    $("#modalAccess").textContent = item.accessNote || "";

    /* 이동·결항 주의 */
    setSection("modalTransitWrap", !!item.transitNote);
    if (item.transitNote) $("#modalTransit").textContent = item.transitNote;

    /* 결제 */
    setSection("modalPaymentWrap", !!item.payment);
    if (item.payment) $("#modalPayment").textContent = item.payment;

    /* 예약 안내 */
    var resSection = $("#modalReservation");
    if (item.reservation && RESERVATION_LABELS[item.reservation]) {
      resSection.hidden = false;
      var badgeEl = $("#modalReservationBadge");
      badgeEl.className = "res-tag res-tag--" + item.reservation;
      badgeEl.textContent = RESERVATION_LABELS[item.reservation];
      var note = item.reservationNote || "";
      if (item.reservation && item.reservation !== "walkin" && item.reservation !== "check") {
        note = "예약 성격: " + RESERVATION_LABELS[item.reservation] + " · " + note;
      }
      $("#modalReservationNote").textContent = note;
    } else {
      resSection.hidden = true;
    }

    /* 투어 정보 */
    var tourRows = !!(item.departure || item.duration || item.recommendedSeason);
    setSection("modalTour", tourRows);
    setSection("modalDepartureRow", !!item.departure);
    if (item.departure) $("#modalDeparture").textContent = item.departure;
    setSection("modalDurationRow", !!item.duration);
    if (item.duration) $("#modalDuration").textContent = item.duration;
    setSection("modalSeasonRow", !!item.recommendedSeason);
    if (item.recommendedSeason) $("#modalRecommendedSeason").textContent = item.recommendedSeason;

    /* 기본 정보 */
    $("#modalPeriod").textContent = item.period || "정보 없음";
    setSection("modalPurchaseRow", !!item.purchaseAt);
    if (item.purchaseAt) $("#modalPurchaseAt").textContent = item.purchaseAt;

    /* SNS 추천 */
    var trend = $("#modalTrend");
    if (item.hotPick) {
      trend.hidden = false;
      $("#modalTrendNote").textContent = item.trendNote || "";
      $("#modalCheckedAt").textContent = formatCheckedDate(item.checkedAt || "");
    } else {
      trend.hidden = true;
    }

    $("#modalDetails").textContent = item.details || "";
    $("#modalTips").textContent = item.tips || "";

    $("#modalTags").innerHTML = (item.tags || []).map(function (t) {
      return "<li>" + esc(t) + "</li>";
    }).join("");

    /* 근처 같이 묶기 */
    var nearby = (item.nearbyIds || []).map(findById).filter(Boolean);
    setSection("modalNearbyWrap", nearby.length > 0);
    $("#modalNearby").innerHTML = nearby.map(function (n) {
      return '<button class="nearby-card" type="button" data-nearby="' + esc(n.id) + '">' +
        '<span class="nearby-thumb">' + (imageSrcOf(n) ? '<img src="' + esc(imageSrcOf(n)) + '" alt="" loading="lazy">' : placeholderHTML(n, "thumb")) + "</span>" +
        '<span class="nearby-text"><span class="nearby-name">' + esc(n.name) + '</span><span class="nearby-meta">' + esc(n.region) + " · " + esc(n.category) + "</span></span>" +
        "</button>";
    }).join("");

    /* 출처·사진 출처·공식/지도 링크: index.html에 정적 <a href>로 미리 적어 둔 묶음 중
       해당 항목 것만 보여 줍니다 (href를 JS로 바꾸지 않음 — 미니앱에서는 파일에 적힌 링크만 열림). */
    showStaticGroup("data-item-source", item.id);
    showStaticGroup("data-item-credit", item.id);
    showStaticGroup("data-item-actions", item.id);

    updateModalBookmark(item);
    updateModalVisited(item);

    var modal = $("#placeModal");
    if (modal.hidden) {
      modal.hidden = false;
      syncBodyLock();
    }
    var scrollBox = $("#modalScroll");
    if (scrollBox) scrollBox.scrollTop = 0;
    var panel = $(".modal-panel");
    if (panel) panel.scrollTop = 0;
    var closeBtn = $("#modalClose");
    if (closeBtn && typeof closeBtn.focus === "function") closeBtn.focus();
  }

  function closeModal() {
    if (!currentModalId && $("#placeModal").hidden) return;
    $("#placeModal").hidden = true;
    currentModalId = null;
    syncBodyLock();
    if (lastFocused && typeof lastFocused.focus === "function") lastFocused.focus();
    lastFocused = null;
  }

  /* =========================================================
     필터 시트
     ========================================================= */
  function openFilter() {
    $("#filterBtn").setAttribute("aria-expanded", "true");
    openOverlay("filterSheet");
  }

  /* =========================================================
     JPY ↔ KRW 환율
     - 1차 open.er-api.com, 2차 frankfurter.dev (키 불필요 · CORS 허용)
     - 실패 시 가짜 숫자 대신 안내 문구 표시 · 원화 숨김
     ========================================================= */
  var fxState = { rate: null, date: "", source: "" };
  var FX_OFFLINE = { rate: 8.2492, date: "2026-12-27", source: "open.er-api.com 기준값" };

  function fxFormatDate(d) {
    return d.getFullYear() + "-" + (d.getMonth() + 1 < 10 ? "0" : "") + (d.getMonth() + 1) + "-" + (d.getDate() < 10 ? "0" : "") + d.getDate();
  }

  function setFxError() {
    fxState = { rate: null, date: "", source: "" };
    $("#fxRate").textContent = "환율 정보 없음";
    $("#fxRateBig").textContent = "환율 정보 없음";
    $("#fxKrwOutput").textContent = "—";
    $("#fxNote").textContent = "실시간 환율을 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 열어 보세요. 가격은 엔화(¥)로 표시됩니다.";
    $("#fxToggle").setAttribute("data-state", "error");
    updateAllPrices();
  }

  function fxApply(parsed, sourceName) {
    fxState = { rate: parsed.rate, date: parsed.date, source: sourceName };
    var per100 = Math.round(parsed.rate * 100);
    var label = "¥100 = " + fmtInt(per100) + "원";
    $("#fxRate").textContent = label;
    $("#fxRateBig").textContent = label;
    $("#fxToggle").setAttribute("data-state", "ok");
    fxUpdateOutput();
    updateAllPrices();
  }

  function fxUpdateOutput() {
    var out = $("#fxKrwOutput");
    if (!fxState.rate) {
      out.textContent = "—";
      return;
    }
    var input = $("#fxJpyInput");
    var raw = input.value;
    var n = Number(raw);
    if (raw === "" || !isFinite(n) || n < 0) {
      out.textContent = "—";
      return;
    }
    out.textContent = fmtInt(Math.round(n * fxState.rate));
  }

  function fxSources() {
    return [
      {
        name: "open.er-api.com",
        url: "https://open.er-api.com/v6/latest/JPY",
        parse: function (d) {
          if (!d || d.result !== "success" || !d.rates || !d.rates.KRW) return null;
          var date = "";
          if (d.time_last_update_utc) {
            var dt = new Date(d.time_last_update_utc);
            if (!isNaN(dt.getTime())) date = fxFormatDate(dt);
          }
          return { rate: Number(d.rates.KRW), date: date };
        }
      },
      {
        name: "frankfurter.dev",
        url: "https://api.frankfurter.dev/v1/latest?base=JPY&symbols=KRW",
        parse: function (d) {
          if (!d || !d.rates || !d.rates.KRW) return null;
          return { rate: Number(d.rates.KRW), date: d.date || "" };
        }
      }
    ];
  }

  function fxTryFetch(sources, index) {
    if (index >= sources.length) {
      setFxError();
      return;
    }
    var src = sources[index];
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (controller) controller.abort();
    }, 7000);
    var options = { method: "GET", cache: "no-store" };
    if (controller) options.signal = controller.signal;
    var request;
    try {
      request = fetch(src.url, options);
    } catch (e) {
      clearTimeout(timer);
      fxTryFetch(sources, index + 1);
      return;
    }
    request
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        clearTimeout(timer);
        var parsed = src.parse(data);
        if (!parsed || !parsed.rate || !isFinite(parsed.rate) || parsed.rate <= 0) {
          throw new Error("unexpected payload");
        }
        fxApply(parsed, src.name);
        $("#fxNote").textContent = "1엔 = " + parsed.rate.toFixed(3) + "원" +
          (parsed.date ? " · " + parsed.date + " 기준" : "") + " · " + src.name +
          " · 실제 결제·환전 환율과 다를 수 있어요.";
      })
      .catch(function () {
        clearTimeout(timer);
        fxTryFetch(sources, index + 1);
      });
  }

  function initFx() {
    var toggle = $("#fxToggle");
    toggle.addEventListener("click", function () {
      var open = $("#fxSheet").hidden;
      if (open) {
        toggle.setAttribute("aria-expanded", "true");
        openOverlay("fxSheet");
      } else {
        toggle.setAttribute("aria-expanded", "false");
        closeOverlay("fxSheet");
      }
    });
    $("#fxJpyInput").addEventListener("input", fxUpdateOutput);
    $("#fxClose").addEventListener("click", function () { closeOverlay("fxSheet"); });
    $("#fxSheet").addEventListener("click", function (ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-fx-close") !== null) closeOverlay("fxSheet");
    });

        /* 실시간 환율: open.er-api.com → frankfurter.dev → 실패 시 원화 숨김 */
    fxTryFetch(fxSources(), 0);
  }

  /* =========================================================
     이벤트
     ========================================================= */
  function trapFocus(panel, ev) {
    var focusable = $$('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])', panel)
      .filter(function (el) { return el.offsetParent !== null || el === document.activeElement; });
    if (!focusable.length) return;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (ev.shiftKey && document.activeElement === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault();
      first.focus();
    }
  }

  function bindEvents() {
    /* 계절 알약 */
    $("#seasonTabs").addEventListener("click", function (ev) {
      var tab = ev.target.closest("[data-season]");
      if (!tab) return;
      state.season = tab.getAttribute("data-season");
      render();
    });

    /* 지역 바 */
    $("#regionBar").addEventListener("click", function (ev) {
      var chip = ev.target.closest("[data-region]");
      if (!chip) return;
      state.region = chip.getAttribute("data-region");
      render();
    });

    /* 테마 칩 (다시 누르면 해제) */
    $("#themeBar").addEventListener("click", function (ev) {
      var chip = ev.target.closest("[data-theme]");
      if (!chip) return;
      var key = chip.getAttribute("data-theme");
      state.theme = state.theme === key ? "all" : key;
      render();
    });

    /* SNS 추천 · 업데이트 토글 */
    $("#snsToggle").addEventListener("click", function () {
      state.sns = !state.sns;
      render();
    });
    $("#updatedToggle").addEventListener("click", function () {
      state.updated = !state.updated;
      render();
    });

    /* 검색 */
    var searchInput = $("#searchInput");
    searchInput.addEventListener("input", function () {
      state.query = searchInput.value;
      render();
    });
    $("#searchClear").addEventListener("click", function () {
      searchInput.value = "";
      state.query = "";
      render();
      searchInput.focus();
    });

    /* 초기화 */
    $("#resetFilters").addEventListener("click", resetFilters);
    $("#emptyReset").addEventListener("click", resetFilters);

    /* v3.8: 정렬 세그먼트 · 편집 모드 · 숨긴 장소 복원 · 사진 초기화/선택 */
    $("#sortCtl").addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-sort]");
      if (!btn) return;
      setSortMode(btn.getAttribute("data-sort"));
    });
    $("#editToggle").addEventListener("click", function () { setEditMode(!editMode); });
    $("#hiddenRestore").addEventListener("click", restoreHidden);
    $("#filterHiddenRestore").addEventListener("click", restoreHidden);
    $("#photosReset").addEventListener("click", resetPhotos);
    $("#photoInput").addEventListener("change", handlePhotoFile);

    /* 필터 시트 */
    $("#filterBtn").addEventListener("click", openFilter);
    $("#filterClose").addEventListener("click", function () { closeOverlay("filterSheet"); });
    $("#filterDone").addEventListener("click", function () { closeOverlay("filterSheet"); });
    $("#filterSheet").addEventListener("click", function (ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-filter-close") !== null) closeOverlay("filterSheet");
    });
    $("#filterCats").addEventListener("click", function (ev) {
      var chip = ev.target.closest("[data-filter-cat]");
      if (!chip) return;
      state.category = chip.getAttribute("data-filter-cat");
      render();
    });
    $("#filterSeasons").addEventListener("click", function (ev) {
      var chip = ev.target.closest("[data-filter-season]");
      if (!chip) return;
      state.season = chip.getAttribute("data-filter-season");
      render();
    });
    $("#filterThemes").addEventListener("click", function (ev) {
      var chip = ev.target.closest("[data-filter-theme]");
      if (!chip) return;
      state.theme = chip.getAttribute("data-filter-theme");
      render();
    });
    $("#filterReset").addEventListener("click", resetFilters);

    /* 카드 클릭 / 찜 토글 (이벤트 위임) */
    $("#cardSections").addEventListener("click", function (ev) {
      var bookmark = ev.target.closest("[data-bookmark]");
      if (bookmark) {
        toggleWishlist(bookmark.getAttribute("data-bookmark"));
        return;
      }
      var photo = ev.target.closest("[data-photo]");
      if (photo) {
        pickPhoto(photo.getAttribute("data-photo"));
        return;
      }
      if (editMode) {
        /* 편집 모드에서는 사진을 탭하면 교체 (제목/메타 탭은 상세 보기) */
        var mediaTap = ev.target.closest(".card-media-open");
        if (mediaTap) {
          pickPhoto(mediaTap.getAttribute("data-open"));
          return;
        }
      }
      var hideBtn = ev.target.closest("[data-hide]");
      if (hideBtn) {
        hideItem(hideBtn.getAttribute("data-hide"));
        return;
      }
      var opener = ev.target.closest("[data-open]");
      if (opener) openModal(opener.getAttribute("data-open"));
    });

    /* 찜 FAB → 찜·다녀온 곳 시트 */
    $("#wishFab").addEventListener("click", function () {
      lastFocused = document.activeElement || null;
      setWishTab("wish");
      openOverlay("wishSheet");
    });
    var wishTabs = $("#wishSheet").querySelector(".wish-tabs");
    if (wishTabs) {
      wishTabs.addEventListener("click", function (ev) {
        var tab = ev.target.closest("[data-wish-tab]");
        if (!tab) return;
        setWishTab(tab.getAttribute("data-wish-tab"));
      });
    }
    $("#wishClose").addEventListener("click", function () { closeOverlay("wishSheet"); });
    $("#wishSheet").addEventListener("click", function (ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-wish-close") !== null) closeOverlay("wishSheet");
    });
    $("#wishClear").addEventListener("click", clearWishlist);
    $("#wishList").addEventListener("click", function (ev) {
      var rm = ev.target.closest("[data-wish-remove]");
      if (rm) {
        var rid = rm.getAttribute("data-wish-remove");
        if (wishSheetTab === "visited") toggleVisited(rid);
        else toggleWishlist(rid);
        return;
      }
      var open = ev.target.closest("[data-wish-open]");
      if (open) {
        closeOverlay("wishSheet");
        openModal(open.getAttribute("data-wish-open"));
      }
    });

    /* 출처 모달 */
    $("#sourcesBtn").addEventListener("click", function () { openOverlay("sourcesModal"); });
    $("#sourcesClose").addEventListener("click", function () { closeOverlay("sourcesModal"); });
    $("#sourcesModal").addEventListener("click", function (ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-sources-close") !== null) closeOverlay("sourcesModal");
    });

    /* 상세 모달 */
    $("#modalClose").addEventListener("click", closeModal);
    $("#placeModal").addEventListener("click", function (ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-modal-close") !== null) {
        closeModal();
      }
    });
    $("#modalBookmark").addEventListener("click", function () {
      if (currentModalId) toggleWishlist(currentModalId);
    });
    $("#modalVisited").addEventListener("click", function () {
      if (currentModalId) toggleVisited(currentModalId);
    });
    $("#modalNearby").addEventListener("click", function (ev) {
      var card = ev.target.closest("[data-nearby]");
      if (!card) return;
      openModal(card.getAttribute("data-nearby"));
    });

    /* 키보드: Esc 닫기, Tab 포커스 트랩 */
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        if (!$("#placeModal").hidden) { ev.preventDefault(); closeModal(); return; }
        if (!$("#sourcesModal").hidden) { ev.preventDefault(); closeOverlay("sourcesModal"); return; }
        if (!$("#fxSheet").hidden) { ev.preventDefault(); closeOverlay("fxSheet"); return; }
        if (!$("#filterSheet").hidden) { ev.preventDefault(); closeOverlay("filterSheet"); return; }
        if (!$("#wishSheet").hidden) { ev.preventDefault(); closeOverlay("wishSheet"); return; }
        if (editMode) { ev.preventDefault(); setEditMode(false); return; }
      }
      if (ev.key === "Tab") {
        if (!$("#placeModal").hidden) trapFocus($("#placeModal"), ev);
        else if (!$("#filterSheet").hidden) trapFocus($("#filterSheet"), ev);
        else if (!$("#wishSheet").hidden) trapFocus($("#wishSheet"), ev);
      }
    });
  }

  /* =========================================================
     초기화
     ========================================================= */
  function fillStaticInfo() {
    var snsCount = DATA.filter(function (d) { return d.hotPick; }).length;
    var newCount = DATA.filter(isNewItem).length;
    $("#snsCount").textContent = String(snsCount);
    $("#updatedCount").textContent = String(newCount);
    var photos = DATA.filter(function (d) { return !!d.image; }).length;
    var withSource = DATA.filter(function (d) { return !!d.sourceUrl; }).length;
    var stats = $("#sourcesStats");
    if (stats) {
      stats.innerHTML =
        '<div class="stat"><span class="stat-num">' + DATA.length + '</span><span class="stat-label">수록 항목</span></div>' +
        '<div class="stat"><span class="stat-num">' + photos + '</span><span class="stat-label">사진 (Wikimedia Commons)</span></div>' +
        '<div class="stat"><span class="stat-num">' + withSource + '</span><span class="stat-label">출처 URL 보존</span></div>' +
        '<div class="stat"><span class="stat-num">' + newCount + '</span><span class="stat-label">12/28 신규 추가</span></div>';
    }
  }

  function syncToolbar() {
    var root = document.documentElement;
    var header = $(".app-header");
    if (root && root.style && typeof root.style.setProperty === "function" && header && header.offsetHeight) {
      root.style.setProperty("--header-h", header.offsetHeight + "px");
    }
    var bar = $("#toolbar");
    if (bar) bar.classList.toggle("is-stuck", typeof window.scrollY === "number" && window.scrollY > 2);
  }

  function initToolbar() {
    syncToolbar();
    window.addEventListener("scroll", syncToolbar, { passive: true });
    window.addEventListener("resize", syncToolbar);
  }

  function init() {
    buildSeasonTabs();
    buildRegionBar();
    buildThemeBar();
    buildFilterOptions();
    fillStaticInfo();
    bindEvents();
    initToolbar();
    initFx();
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

/* === v3.8.3: Scroll-to-top FAB behavior === */
(function () {
  var btn = document.getElementById('scrollTopFab');
  if (!btn) return;
  function syncTopBtn() {
    var y = window.scrollY || document.documentElement.scrollTop || 0;
    btn.hidden = y < 320;
  }
  window.addEventListener('scroll', syncTopBtn, { passive: true });
  btn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  syncTopBtn();
})();

/* === v3.8.7: Hide redundant '전체 100곳' when unfiltered (header already shows '2026–27 · 100곳') === */
(function () {
  var meta = document.getElementById('resultsMeta');
  if (!meta) return;
  function dedupe() {
    var t = (meta.textContent || '').trim();
    meta.style.visibility = /^전체\s+\d+곳$/.test(t) ? 'hidden' : 'visible';
  }
  var mo = new MutationObserver(dedupe);
  mo.observe(meta, { childList: true, characterData: true, subtree: true });
  dedupe();
})();

/* === v4.4: Global delegated click handler for card bottom-left ✓ 다녀왔어요 button === */
(function () {
  var VKEY = 'hokkaido-travel-visited-v1';
  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-card-visited]') : null;
    if (!btn) return;
    ev.preventDefault();
    ev.stopPropagation();
    var id = btn.getAttribute('data-card-visited');
    if (!id) return;
    var arr = [];
    try {
      var raw = localStorage.getItem(VKEY);
      arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) arr = [];
    } catch (e) { arr = []; }
    var idx = arr.indexOf(id);
    var nowVisited = false;
    if (idx >= 0) {
      arr.splice(idx, 1);
      nowVisited = false;
    } else {
      arr.push(id);
      nowVisited = true;
    }
    try { localStorage.setItem(VKEY, JSON.stringify(arr)); } catch (e) {}
    btn.classList.toggle('is-visited', nowVisited);
    btn.setAttribute('aria-pressed', nowVisited ? 'true' : 'false');
    btn.setAttribute('title', nowVisited ? '다녀옴 해제' : '다녀왔어요 체크');
    var card = btn.closest('.place-card');
    if (card) card.classList.toggle('is-visited', nowVisited);
  }, true);
})();

/* === v4.6: Header refresh button === */
(function () {
  var btn = document.getElementById('headerRefreshBtn');
  if (btn) {
    btn.addEventListener('click', function () {
      window.location.reload();
    });
  }
})();
