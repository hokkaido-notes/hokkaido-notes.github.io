(function () {
  var BM_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>';
  var items = Array.isArray(window.HOKKAIDO_DATA) ? window.HOKKAIDO_DATA.slice() : [];
  var WISH_KEY = "hokkaido-travel-wishlist-v1";
  var VISIT_KEY = "hokkaido-travel-visited-v1";
  var REQ_URL = "https://script.google.com/macros/s/AKfycby1n0Kd-fCG6shz0ve7I0bEFdDonXad0Eepo_HOGfnqNuoTJKhKFZ3Mq9DWjuVbYU_X/exec";
  var RATE = 9.0; // fallback JPY->KRW (live fetched below)

  var state = {
    cat: "all",
    sub: "all",
    region: "all",
    sort: "rec",
    q: "",
    subCat: "all",
    season: "all",
    resOnly: false,
    hideVisited: false,
    listTab: "wish",
    reqType: "추가"
  };

  function loadSet(key) {
    try {
      var raw = localStorage.getItem(key);
      var arr = raw ? JSON.parse(raw) : [];
      var map = {};
      if (Array.isArray(arr)) arr.forEach(function (id) { map[id] = true; });
      return map;
    } catch (e) { return {}; }
  }
  function saveSet(key, map) {
    try {
      var arr = Object.keys(map).filter(function (k) { return map[k]; });
      localStorage.setItem(key, JSON.stringify(arr));
    } catch (e) {}
  }

  var wished = loadSet(WISH_KEY);
  var visited = loadSet(VISIT_KEY);

  var REGION_ORDER = ["삿포로", "오타루", "하코다테", "비에이·후라노", "아사히카와", "노보리벳쓰·도야", "동부·도토"];
  var CAT_MAP = {
    "관광지": "sight", "공연·문화": "sight",
    "맛집": "food", "카페": "food",
    "축제·행사": "fest", "투어": "fest",
    "기념품": "gift"
  };
  var SEASON_LABELS = { spring: "봄", summer: "여름", autumn: "가을", winter: "겨울", all: "사계절" };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._tm);
    showToast._tm = setTimeout(function () { t.hidden = true; }, 2400);
  }

  function formatSeasonLabel(sList) {
    if (!sList.length) return "";
    if (sList.length === 1) return SEASON_LABELS[sList[0]] || sList[0];
    if (sList.length === 3 && sList.indexOf("spring") >= 0 && sList.indexOf("summer") >= 0 && sList.indexOf("autumn") >= 0) {
      return "봄~가을";
    }
    return sList.map(function (k) { return SEASON_LABELS[k] || k; }).join("·");
  }

  function getBadges(it) {
    var arr = [];
    var sList = (it.seasons || []).filter(function (x) { return x && x !== "all"; });
    var sLbl = formatSeasonLabel(sList);
    if (sLbl) arr.push({ label: sLbl, kind: "season" });
    if (it.mustSee) arr.push({ label: "꼭 갈 곳", kind: "must" });
    if (it.hotPick) arr.push({ label: "SNS 추천", kind: "sns" });
    if (it.reservationStatus === "required" || String(it.reservation || "").indexOf("필수") >= 0) {
      arr.push({ label: "예약 필수", kind: "res" });
    }
    return arr.slice(0, 3);
  }

  function badgeHtml(it, inlineMode) {
    var b = getBadges(it);
    if (!b.length) return "";
    var cls = inlineMode ? "b-inline" : "b-row";
    return '<div class="' + cls + '">' + b.map(function (x) {
      return '<span class="tag tag-' + x.kind + '">' + esc(x.label) + '</span>';
    }).join("") + '</div>';
  }

  function cardPrice(it) {
    if (Array.isArray(it.priceJpy) && it.priceJpy.length >= 2 && it.priceJpy[0] > 0) {
      return "¥" + Number(it.priceJpy[0]).toLocaleString("ko-KR") + "~";
    }
    if (typeof it.priceJpy === "number" && it.priceJpy > 0) {
      return "¥" + Number(it.priceJpy).toLocaleString("ko-KR");
    }
    var lbl = String(it.priceLabel || "").trim();
    if (!lbl || lbl === "무료" || lbl === "무료 입장" || lbl === "무료 관람") return "";
    return lbl.length <= 14 ? lbl : "";
  }

  function detailPrice(it) {
    if (Array.isArray(it.priceJpy) && it.priceJpy.length >= 2 && it.priceJpy[0] > 0) {
      var k1 = Math.round(it.priceJpy[0] * RATE / 100) * 100;
      var k2 = Math.round(it.priceJpy[1] * RATE / 100) * 100;
      return "¥" + Number(it.priceJpy[0]).toLocaleString("ko-KR") + "~" + Number(it.priceJpy[1]).toLocaleString("ko-KR") + " (약 " + k1.toLocaleString("ko-KR") + "~" + k2.toLocaleString("ko-KR") + "원)";
    }
    if (typeof it.priceJpy === "number" && it.priceJpy > 0) {
      var krw = Math.round(it.priceJpy * RATE / 100) * 100;
      return "¥" + Number(it.priceJpy).toLocaleString("ko-KR") + " (약 " + krw.toLocaleString("ko-KR") + "원)";
    }
    return it.priceLabel || "무료";
  }

  function hasActiveDrawerFilters() {
    return state.subCat !== "all" || state.season !== "all" || state.resOnly || state.hideVisited;
  }

  function updateIndicators() {
    var wCnt = Object.keys(wished).filter(function (k) { return wished[k]; }).length;
    var el = document.getElementById("fabCnt");
    el.textContent = String(wCnt);
    el.hidden = wCnt === 0;
    document.getElementById("filterDot").hidden = !hasActiveDrawerFilters();
    document.getElementById("searchClear").hidden = !state.q;
  }

  function renderRegChips() {
    var present = {};
    items.forEach(function (it) { present[it.region] = true; });
    var regs = REGION_ORDER.filter(function (r) { return present[r]; });
    var box = document.getElementById("regChips");
    box.innerHTML = ['<button type="button" class="r-chip' + (state.region === "all" ? " active" : "") + '" data-reg="all">전 지역</button>']
      .concat(regs.map(function (r) {
        return '<button type="button" class="r-chip' + (state.region === r ? " active" : "") + '" data-reg="' + esc(r) + '">' + esc(r) + '</button>';
      })).join("");
    box.querySelectorAll("[data-reg]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.region = b.getAttribute("data-reg");
        renderRegChips();
        render();
      });
    });
  }

  function filterItems() {
    var q = state.q.trim().toLowerCase();
    return items.filter(function (it) {
      if (state.cat !== "all" && CAT_MAP[it.category] !== state.cat) return false;
      if (state.sub === "must" && !it.mustSee) return false;
      if (state.sub === "sns" && !it.hotPick) return false;
      if (state.sub === "new" && it.addedOn !== "2026-12-28") return false;
      if (state.region !== "all" && it.region !== state.region) return false;
      if (state.subCat !== "all" && it.category !== state.subCat) return false;
      if (state.season !== "all") {
        var ss = it.seasons || [];
        if (state.season === "all" ? false : (ss.indexOf(state.season) < 0 && ss.indexOf("all") < 0)) return false;
      }
      if (state.resOnly && !(it.reservationStatus === "required" || String(it.reservation || "").indexOf("필수") >= 0)) return false;
      if (state.hideVisited && visited[it.id]) return false;
      if (q) {
        var hay = (it.name + " " + (it.nameOriginal || "") + " " + it.region + " " + it.category + " " + (it.summary || "") + " " + (it.tags || []).join(" ")).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function render() {
    var list = filterItems();
    var root = document.getElementById("viewRoot");
    updateIndicators();

    if (!list.length) {
      root.innerHTML = '<div class="empty-note">조건에 맞는 장소가 없어요.<br>검색어나 필터를 조금 풀어 보세요.</div>';
      return;
    }

    if (state.sort === "season") {
      var m = new Date().getMonth() + 1;
      var curOrder = (m === 12 || m <= 2) ? ["winter", "spring", "summer", "autumn"]
        : (m <= 5) ? ["spring", "summer", "autumn", "winter"]
        : (m <= 8) ? ["summer", "autumn", "winter", "spring"]
        : ["autumn", "winter", "spring", "summer"];
      var seasonRank = function (it) {
        var ss = (it.seasons || []).filter(function (x) { return x && x !== "all"; });
        if (!ss.length) return 10;
        var best = 9;
        ss.forEach(function (k) {
          var idx = curOrder.indexOf(k);
          if (idx >= 0 && idx < best) best = idx;
        });
        return best;
      };
      list.sort(function (a, b) {
        var d = seasonRank(a) - seasonRank(b);
        if (d !== 0) return d;
        return ((b.mustSee ? 2 : 0) + (b.hotPick ? 1 : 0)) - ((a.mustSee ? 2 : 0) + (a.hotPick ? 1 : 0));
      });
    } else if (state.sort === "rec") {
      list.sort(function (a, b) {
        var sa = (a.mustSee ? 2 : 0) + (a.hotPick ? 1 : 0);
        var sb = (b.mustSee ? 2 : 0) + (b.hotPick ? 1 : 0);
        return sb - sa;
      });
    }

    // Region Swipe Rails ONLY when 지역순 + 전 지역 + no search text
    if (state.sort === "region" && state.region === "all" && !state.q.trim()) {
      var groups = {};
      list.forEach(function (it) {
        if (!groups[it.region]) groups[it.region] = [];
        groups[it.region].push(it);
      });
      var regs = REGION_ORDER.filter(function (r) { return groups[r] && groups[r].length; });
      root.innerHTML = regs.map(function (reg) {
        var arr = groups[reg];
        return '<section class="rail-sec">' +
          '<div class="rail-head"><h2 class="rail-title">' + esc(reg) + '</h2><span class="rail-cnt">' + arr.length + '곳</span></div>' +
          '<div class="rail-row">' + arr.map(function (it) {
            var p = cardPrice(it);
            var wOn = wished[it.id] ? " on" : "";
            var vCls = visited[it.id] ? " is-visited" : "";
            return '<article class="rail-card' + vCls + '" data-id="' + esc(it.id) + '">' +
              '<div class="rail-img"><img src="' + esc(it.image) + '" alt="' + esc(it.name) + '" loading="lazy" /></div>' +
              '<div class="rail-info">' +
                '<div class="title-row"><h3 class="rail-name">' + esc(it.name) + '</h3>' + badgeHtml(it, true) + '</div>' +
                '<div class="rail-foot">' +
                  '<span class="rail-meta">' + esc(it.category) + (p ? ' · ' + esc(p) : '') + (visited[it.id] ? ' · 다녀옴' : '') + '</span>' +
                  '<button type="button" class="wish-btn' + wOn + '" data-wish="' + esc(it.id) + '" aria-label="저장하기">' + BM_SVG + '</button>' +
                '</div></div></article>';
          }).join("") + '</div></section>';
      }).join("");
    } else {
      root.innerHTML = '<section class="split-list">' + list.map(function (it) {
        var p = cardPrice(it);
        var wOn = wished[it.id] ? " on" : "";
        var vCls = visited[it.id] ? " is-visited" : "";
        return '<article class="split-card' + vCls + '" data-id="' + esc(it.id) + '">' +
          '<div class="split-img"><img src="' + esc(it.image) + '" alt="' + esc(it.name) + '" loading="lazy" /></div>' +
          '<div class="split-body">' +
            '<div class="split-head">' +
              '<div class="title-row"><h3 class="split-name">' + esc(it.name) + '</h3>' + badgeHtml(it, true) + '</div>' +
              '<button type="button" class="wish-btn' + wOn + '" data-wish="' + esc(it.id) + '" aria-label="저장하기">' + BM_SVG + '</button>' +
            '</div>' +
            '<p class="split-meta"><span>' + esc(it.region) + ' · ' + esc(it.category) + '</span>' + (visited[it.id] ? '<span class="v-dot">· 다녀옴</span>' : '') + '</p>' +
            '<p class="split-desc">' + esc(it.summary || "") + '</p>' +
            (p ? '<span class="split-price">' + esc(p) + '</span>' : '') +
          '</div></article>';
      }).join("") + '</section>';
    }

    root.querySelectorAll("[data-id]").forEach(function (card) {
      card.addEventListener("click", function () {
        var id = card.getAttribute("data-id");
        var it = items.find(function (x) { return x.id === id; });
        if (it) openDetail(it);
      });
    });
    root.querySelectorAll("[data-wish]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var id = btn.getAttribute("data-wish");
        if (wished[id]) delete wished[id]; else wished[id] = true;
        saveSet(WISH_KEY, wished);
        render();
      });
    });
  }

  function closeAllSheets() {
    document.getElementById("backdrop").hidden = true;
    document.querySelectorAll(".sheet").forEach(function (s) { s.hidden = true; });
  }
  function openSheet(id) {
    closeAllSheets();
    document.getElementById("backdrop").hidden = false;
    document.getElementById(id).hidden = false;
  }

  function openDetail(it) {
    var facts = "";
    if (Array.isArray(it.highlights) && it.highlights.length) {
      facts += '<div class="sh-fact"><b>핵심 포인트</b><ul class="sh-hl">' + it.highlights.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join("") + '</ul></div>';
    }
    if (it.period) facts += '<div class="sh-fact"><b>운영·시기</b><br>' + esc(it.period) + '</div>';
    if (it.stayDuration) facts += '<div class="sh-fact"><b>권장 소요 시간</b><br>' + esc(it.stayDuration) + '</div>';
    if (it.bestTime) facts += '<div class="sh-fact"><b>추천 시간대</b><br>' + esc(it.bestTime) + '</div>';
    if (it.departure) facts += '<div class="sh-fact"><b>출발지</b><br>' + esc(it.departure) + '</div>';
    if (it.purchaseAt) facts += '<div class="sh-fact"><b>구매처</b><br>' + esc(it.purchaseAt) + '</div>';
    if (it.reservationNote || it.reservation) facts += '<div class="sh-fact"><b>예약 안내</b><br>' + esc(it.reservationNote || it.reservation) + '</div>';
    if (it.payment) facts += '<div class="sh-fact"><b>결제</b><br>' + esc(it.payment) + '</div>';
    if (it.transitNote || it.accessNote) facts += '<div class="sh-fact"><b>이동·결항 주의</b><br>' + esc(it.transitNote || it.accessNote) + '</div>';
    if (it.tips || it.localTip) facts += '<div class="sh-fact"><b>알아두면 좋은 팁</b><br>' + esc(it.tips || it.localTip) + '</div>';
    if (Array.isArray(it.nearbyIds) && it.nearbyIds.length) {
      var nbs = it.nearbyIds.map(function (nid) { return items.find(function (x) { return x.id === nid; }); }).filter(Boolean);
      if (nbs.length) {
        facts += '<div class="sh-fact"><b>가까운 주변 장소</b><div class="nearby-row">' +
          nbs.map(function (nb) { return '<button type="button" class="nb-chip" data-nb="' + esc(nb.id) + '">' + esc(nb.name) + ' →</button>'; }).join("") +
        '</div></div>';
      }
    }

    var links = "";
    if (it.mapUrl) links += '<a class="sh-link" href="' + esc(it.mapUrl) + '" target="_blank" rel="noopener">구글맵 보기</a>';
    if (it.officialUrl || it.sourceUrl) links += '<a class="sh-link" href="' + esc(it.officialUrl || it.sourceUrl) + '" target="_blank" rel="noopener">공식 안내</a>';

    var body = document.getElementById("detailBody");
    body.innerHTML =
      '<img class="sh-img" src="' + esc(it.image) + '" alt="' + esc(it.name) + '" />' +
      badgeHtml(it) +
      '<h2 class="sh-title">' + esc(it.name) + '</h2>' +
      (it.nameOriginal ? '<p class="sh-orig">' + esc(it.nameOriginal) + '</p>' : '') +
      '<p class="sh-price-line">' + esc(it.region) + ' · ' + esc(it.category) + ' · ' + esc(detailPrice(it)) + '</p>' +
      '<p class="sh-desc">' + esc(it.details || it.summary || "") + '</p>' +
      facts +
      '<div class="sh-acts">' +
        '<button type="button" class="sh-btn visit' + (visited[it.id] ? ' on' : '') + '" id="dtVisit">' + (visited[it.id] ? '✓ 다녀왔음' : '다녀왔음 표시') + '</button>' +
        '<button type="button" class="sh-btn wish' + (wished[it.id] ? ' on' : '') + '" id="dtWish">' + (wished[it.id] ? '저장됨 ✓' : '저장하기') + '</button>' +
      '</div>' +
      (links ? '<div class="sh-links">' + links + '</div>' : '');

    document.getElementById("dtVisit").addEventListener("click", function () {
      if (visited[it.id]) delete visited[it.id]; else visited[it.id] = true;
      saveSet(VISIT_KEY, visited);
      render();
      openDetail(it);
      showToast(visited[it.id] ? "다녀온 곳에 기록했어요." : "다녀온 곳 표시를 해제했어요.");
    });
    document.getElementById("dtWish").addEventListener("click", function () {
      if (wished[it.id]) delete wished[it.id]; else wished[it.id] = true;
      saveSet(WISH_KEY, wished);
      render();
      openDetail(it);
    });
    body.querySelectorAll("[data-nb]").forEach(function (nbBtn) {
      nbBtn.addEventListener("click", function () {
        var target = items.find(function (x) { return x.id === nbBtn.getAttribute("data-nb"); });
        if (target) {
          body.scrollTop = 0;
          openDetail(target);
        }
      });
    });
    openSheet("detailSheet");
  }

  function openFilterSheet() {
    var cats = ["all", "관광지", "공연·문화", "맛집", "카페", "축제·행사", "투어", "기념품"];
    var seasons = [["all", "전체"], ["spring", "봄"], ["summer", "여름"], ["autumn", "가을"], ["winter", "겨울"]];
    var body = document.getElementById("filterBody");
    body.innerHTML =
      '<h2 class="sh-title">필터</h2>' +
      '<div class="switch-row">' +
        '<div><b>다녀온 곳 숨기기</b><span>이미 가 본 곳은 목록에서 잠시 감춰요</span></div>' +
        '<button type="button" class="switch-btn' + (state.hideVisited ? ' on' : '') + '" id="swVisited" aria-pressed="' + state.hideVisited + '"></button>' +
      '</div>' +
      '<div class="fl-group"><span class="fl-label">세부 카테고리</span><div class="fl-chips">' +
        cats.map(function (c) {
          return '<button type="button" class="fl-chip' + (state.subCat === c ? ' active' : '') + '" data-sc="' + esc(c) + '">' + (c === "all" ? "전체" : esc(c)) + '</button>';
        }).join("") + '</div></div>' +
      '<div class="fl-group"><span class="fl-label">계절</span><div class="fl-chips">' +
        seasons.map(function (pair) {
          return '<button type="button" class="fl-chip' + (state.season === pair[0] ? ' active' : '') + '" data-se="' + pair[0] + '">' + pair[1] + '</button>';
        }).join("") + '</div></div>' +
      '<div class="fl-group"><span class="fl-label">예약</span><div class="fl-chips">' +
        '<button type="button" class="fl-chip' + (state.resOnly ? ' active' : '') + '" id="flRes">예약 필수만</button>' +
      '</div></div>' +
      '<div class="fl-foot">' +
        '<button type="button" class="ghost-btn" id="flReset">초기화</button>' +
        '<button type="button" class="primary-btn" id="flApply">적용하기</button>' +
      '</div>';

    document.getElementById("swVisited").addEventListener("click", function () {
      state.hideVisited = !state.hideVisited;
      openFilterSheet();
    });
    body.querySelectorAll("[data-sc]").forEach(function (b) {
      b.addEventListener("click", function () { state.subCat = b.getAttribute("data-sc"); openFilterSheet(); });
    });
    body.querySelectorAll("[data-se]").forEach(function (b) {
      b.addEventListener("click", function () { state.season = b.getAttribute("data-se"); openFilterSheet(); });
    });
    document.getElementById("flRes").addEventListener("click", function () { state.resOnly = !state.resOnly; openFilterSheet(); });
    document.getElementById("flReset").addEventListener("click", function () {
      state.subCat = "all"; state.season = "all"; state.resOnly = false; state.hideVisited = false;
      openFilterSheet();
    });
    document.getElementById("flApply").addEventListener("click", function () {
      closeAllSheets();
      render();
    });
    openSheet("filterSheet");
  }

  function openListSheet() {
    var wList = items.filter(function (it) { return wished[it.id]; });
    var vList = items.filter(function (it) { return visited[it.id]; });
    var cur = state.listTab === "wish" ? wList : vList;
    var body = document.getElementById("listBody");
    body.innerHTML =
      '<h2 class="sh-title">내 목록</h2>' +
      '<div class="list-tabs">' +
        '<button type="button" class="lt-btn' + (state.listTab === "wish" ? ' active' : '') + '" data-lt="wish">저장한 곳 (' + wList.length + ')</button>' +
        '<button type="button" class="lt-btn' + (state.listTab === "visit" ? ' active' : '') + '" data-lt="visit">✅ 다녀온 곳 (' + vList.length + ')</button>' +
      '</div>' +
      (cur.length ? cur.map(function (it) {
        return '<div class="mini-row" data-mid="' + esc(it.id) + '">' +
          '<img src="' + esc(it.image) + '" alt="' + esc(it.name) + '" />' +
          '<div class="mini-meta"><div class="mini-name">' + esc(it.name) + '</div><div class="mini-sub">' + esc(it.region) + ' · ' + esc(it.category) + '</div></div>' +
          '<button type="button" class="mini-del" data-mdel="' + esc(it.id) + '" aria-label="제거">✕</button>' +
        '</div>';
      }).join("") : '<div class="empty-note">' + (state.listTab === "wish" ? '아직 저장한 곳이 없어요.<br>카드 오른쪽 책갈피로 담아 보세요.' : '아직 기록한 곳이 없어요.<br>상세 창에서 다녀왔음을 눌러 보세요.') + '</div>');

    body.querySelectorAll("[data-lt]").forEach(function (b) {
      b.addEventListener("click", function () { state.listTab = b.getAttribute("data-lt"); openListSheet(); });
    });
    body.querySelectorAll("[data-mid]").forEach(function (r) {
      r.addEventListener("click", function () {
        var it = items.find(function (x) { return x.id === r.getAttribute("data-mid"); });
        if (it) openDetail(it);
      });
    });
    body.querySelectorAll("[data-mdel]").forEach(function (d) {
      d.addEventListener("click", function (e) {
        e.stopPropagation();
        var id = d.getAttribute("data-mdel");
        if (state.listTab === "wish") { delete wished[id]; saveSet(WISH_KEY, wished); }
        else { delete visited[id]; saveSet(VISIT_KEY, visited); }
        render();
        openListSheet();
      });
    });
    openSheet("listSheet");
  }

  // Event Wiring
  document.getElementById("backdrop").addEventListener("click", closeAllSheets);
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closeAllSheets); });

  document.querySelectorAll(".cat-tab").forEach(function (t) {
    t.addEventListener("click", function () {
      state.cat = t.getAttribute("data-cat");
      document.querySelectorAll(".cat-tab").forEach(function (x) { x.classList.toggle("active", x === t); });
      render();
    });
  });
  document.querySelectorAll(".sub-tab").forEach(function (t) {
    t.addEventListener("click", function () {
      state.sub = t.getAttribute("data-sub");
      document.querySelectorAll(".sub-tab").forEach(function (x) { x.classList.toggle("active", x === t); });
      render();
    });
  });
  document.querySelectorAll(".s-pill").forEach(function (b) {
    b.addEventListener("click", function () {
      state.sort = b.getAttribute("data-sort");
      document.querySelectorAll(".s-pill").forEach(function (x) { x.classList.toggle("active", x === b); });
      render();
    });
  });

  var sInput = document.getElementById("searchInput");
  sInput.addEventListener("input", function () { state.q = sInput.value || ""; render(); });
  document.getElementById("searchClear").addEventListener("click", function () { state.q = ""; sInput.value = ""; render(); sInput.focus(); });

  document.getElementById("filterBtn").addEventListener("click", openFilterSheet);
  document.getElementById("wishFab").addEventListener("click", openListSheet);
  document.getElementById("sourceBtn").addEventListener("click", function () { openSheet("sourceSheet"); });
  document.getElementById("reqBtn").addEventListener("click", function () { openSheet("reqSheet"); });

  document.querySelectorAll(".rq-pill").forEach(function (b) {
    b.addEventListener("click", function () {
      state.reqType = b.getAttribute("data-rtype");
      document.querySelectorAll(".rq-pill").forEach(function (x) { x.classList.toggle("active", x === b); });
    });
  });
  document.getElementById("reqSubmit").addEventListener("click", function () {
    var txt = (document.getElementById("reqText").value || "").trim();
    if (!txt) { showToast("요청할 내용을 입력해 주세요."); return; }
    var btn = document.getElementById("reqSubmit");
    btn.disabled = true; btn.textContent = "보내는 중…";
    fetch(REQ_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ site: "hokkaido", type: state.reqType, content: txt })
    }).then(function () {
      document.getElementById("reqText").value = "";
      closeAllSheets();
      showToast("비공개 시트에 요청을 접수했어요!");
    }).catch(function () {
      showToast("전송에 실패했어요. 잠시 후 다시 시도해 주세요.");
    }).finally(function () {
      btn.disabled = false; btn.textContent = "요청 보내기";
    });
  });

  function fetchLiveFx() {
    return fetch("https://open.er-api.com/v6/latest/JPY?t=" + Date.now())
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.rates && d.rates.KRW) {
          RATE = Number(d.rates.KRW);
          var el = document.getElementById("fxFooter");
          if (el) el.textContent = "100엔 ≈ " + Math.round(RATE * 100).toLocaleString("ko-KR") + "원 (실시간 환율)";
          return true;
        }
        return false;
      }).catch(function () { return false; });
  }

  function reloadLatestData() {
    return new Promise(function (resolve) {
      var s = document.createElement("script");
      s.src = "data.js?t=" + Date.now();
      s.onload = function () {
        if (Array.isArray(window.HOKKAIDO_DATA) && window.HOKKAIDO_DATA.length) {
          items = window.HOKKAIDO_DATA.slice();
          renderRegChips();
          render();
          resolve(true);
        } else resolve(false);
        s.remove();
      };
      s.onerror = function () { s.remove(); resolve(false); };
      document.head.appendChild(s);
    });
  }

  document.getElementById("refreshBtn").addEventListener("click", function () {
    var btn = document.getElementById("refreshBtn");
    btn.disabled = true;
    showToast("최신 환율·목록 불러오고 갱신 요청 보내는 중…");
    var sentReq = fetch(REQ_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ site: "hokkaido", type: "refresh", content: "직접 갱신 요청" })
    }).then(function () { return true; }).catch(function () { return false; });
    Promise.all([fetchLiveFx(), reloadLatestData(), sentReq]).then(function (res) {
      var okFx = res[0], okData = res[1], okReq = res[2];
      if (okReq) showToast("최신 목록 반영 + 새 장소 갱신 요청 접수(약 5분 내 확인)!");
      else if (okFx && okData) showToast("최신 환율과 목록(" + items.length + "곳)을 반영했어요!");
      else if (okData) showToast("최신 목록(" + items.length + "곳)을 불러왔어요!");
      else if (okFx) showToast("실시간 환율을 새로고침했어요!");
      else showToast("잠시 후 다시 시도해 주세요.");
    }).finally(function () {
      setTimeout(function () { btn.disabled = false; }, 1200);
    });
  });

  // Scroll-to-top button
  var topBtn = document.getElementById("topBtn");
  window.addEventListener("scroll", function () {
    topBtn.hidden = window.scrollY < 280;
  }, { passive: true });
  topBtn.addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Live JPY/KRW FX
  fetchLiveFx();

  renderRegChips();
  render();
})();
