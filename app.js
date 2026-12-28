(function () {
  "use strict";

  var RATE = 8.2492;
  var DATA = Array.isArray(window.HOKKAIDO_DATA) ? window.HOKKAIDO_DATA : [];
  var REGION_ORDER = ["삿포로", "오타루", "하코다테", "비에이·후라노", "아사히카와", "노보리벳쓰·도야", "동부·도토"];
  var CAT_EMOJI = { "관광지": "🗺️", "맛집": "🍜", "카페": "☕", "축제·행사": "🎉", "기념품": "🎁", "공연·문화": "🎭", "투어": "🚌" };
  var SEASON_LABEL = { spring: "봄", summer: "여름", autumn: "가을", winter: "겨울", all: "사계절" };

  var KEY_WISH = "hk-preview-wish-v1";
  var KEY_VISIT = "hk-preview-visit-v1";
  var KEY_HIDE = "hk-preview-hide-v1";

  function loadSet(k) {
    try { return new Set(JSON.parse(localStorage.getItem(k) || "[]")); }
    catch (_) { return new Set(); }
  }
  function saveSet(k, s) {
    try { localStorage.setItem(k, JSON.stringify(Array.from(s))); } catch (_) {}
  }

  var MAIN_CATS = {
    sight: ["관광지", "공연·문화"],
    food: ["맛집", "카페"],
    event: ["축제·행사", "투어"],
    souvenir: ["기념품"]
  };
  var RES_LABEL = {
    required: "예약 필수",
    recommended: "예약 권장",
    walkin: "현장 대기",
    check: "예약 확인 필요"
  };

  var state = {
    main: "sight",    // sight | food | event | souvenir
    sub: "all",       // all | must | rising | recent
    region: "all",
    season: "all",
    cat: "all",
    sort: "rec",      // rec | region | date
    query: "",
    editing: false,
    wishTab: "wish",
    wish: loadSet(KEY_WISH),
    visit: loadSet(KEY_VISIT),
    hidden: loadSet(KEY_HIDE)
  };

  function inMainTab(item, main) {
    var list = MAIN_CATS[main] || [];
    return list.indexOf(item.category) !== -1;
  }

  function inSubTab(item, sub) {
    if (sub === "must") return !!item.mustSee;
    if (sub === "rising") return !!item.hotPick;
    if (sub === "recent") return item.addedOn === "2026-12-28";
    return true;
  }

  function fmtYen(v) {
    if (v == null) return "";
    if (Array.isArray(v)) {
      var a = v[0], b = v[1];
      if (!a && !b) return "무료";
      return "¥" + a.toLocaleString() + "~" + b.toLocaleString();
    }
    if (v === 0) return "무료";
    return "¥" + v.toLocaleString();
  }
  function fmtWon(v) {
    if (v == null) return "";
    if (Array.isArray(v)) {
      if (!v[0] && !v[1]) return "";
      return "약 " + Math.round(v[0] * RATE).toLocaleString() + "~" + Math.round(v[1] * RATE).toLocaleString() + "원";
    }
    if (v === 0) return "";
    return "약 " + Math.round(v * RATE).toLocaleString() + "원";
  }

  function metaLine(item) {
    return item.region + " · " + item.category;
  }

  function badgesHtml(item) {
    var out = "";
    var res = item.reservation || item.reservationStatus;
    if (item.tier === "seasonal" && Array.isArray(item.seasons)) {
      item.seasons.forEach(function (s) {
        if (s && s !== "all" && SEASON_LABEL[s]) {
          out += '<span class="cbadge ' + esc(s) + '">' + esc(SEASON_LABEL[s]) + '</span>';
        }
      });
    }
    if (item.hotPick) {
      out += '<span class="cbadge sns">SNS 추천</span>';
    }
    if (res === "required") {
      out += '<span class="cbadge res">예약 필수</span>';
    }
    return out ? '<div class="card-badges">' + out + '</div>' : "";
  }

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function filteredItems(skipRegion) {
    var q = state.query.trim().toLowerCase();
    return DATA.filter(function (it) {
      if (!state.editing && state.hidden.has(it.id)) return false;
      if (state.hidden.has(it.id)) return false;
      if (!inMainTab(it, state.main)) return false;
      if (!inSubTab(it, state.sub)) return false;
      if (!skipRegion && state.region !== "all" && it.region !== state.region) return false;
      if (state.season !== "all") {
        var ss = it.seasons || [];
        if (ss.indexOf("all") === -1 && ss.indexOf(state.season) === -1) return false;
      }
      if (state.cat !== "all" && it.category !== state.cat) return false;
      if (q) {
        var hay = [it.name, it.nameOriginal, it.region, it.category, it.summary, (it.tags || []).join(" ")].join(" ").toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderSubCatChips() {
    var cats = MAIN_CATS[state.main] || [];
    var grp = document.getElementById("catFilterGroup");
    if (cats.length <= 1) {
      grp.hidden = true;
      return;
    }
    grp.hidden = false;
    var box = document.getElementById("catChips");
    var html = '<button type="button" class="fp-chip' + (state.cat === "all" ? " active" : "") + '" data-cat="all">전체</button>';
    cats.forEach(function (c) {
      html += '<button type="button" class="fp-chip' + (state.cat === c ? " active" : "") + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
    });
    box.innerHTML = html;
  }

  function updateSubCounts() {
    var base = DATA.filter(function (it) { return !state.hidden.has(it.id) && inMainTab(it, state.main); });
    document.getElementById("cntAll").textContent = base.length;
    document.getElementById("cntMust").textContent = base.filter(function (it) { return !!it.mustSee; }).length;
    document.getElementById("cntRising").textContent = base.filter(function (it) { return !!it.hotPick; }).length;
    document.getElementById("cntRecent").textContent = base.filter(function (it) { return it.addedOn === "2026-12-28"; }).length;
    document.getElementById("totalBadge").textContent = base.length + "곳";
    renderSubCatChips();
  }

  function renderRegionTabs() {
    var box = document.getElementById("regionTabs");
    var html = '<button type="button" class="rtab' + (state.region === "all" ? " active" : "") + '" data-region="all">전체</button>';
    var base = filteredItems(true);
    REGION_ORDER.forEach(function (r) {
      var n = base.filter(function (it) { return it.region === r; }).length;
      if (n === 0 && state.region !== r) return;
      html += '<button type="button" class="rtab' + (state.region === r ? " active" : "") + '" data-region="' + esc(r) + '">' + esc(r) + '</button>';
    });
    box.innerHTML = html;
  }

  function renderFilterBadge() {
    var cnt = 0;
    if (state.season !== "all") cnt++;
    if (state.cat !== "all") cnt++;
    var el = document.getElementById("filterCount");
    el.hidden = cnt === 0;
    el.textContent = cnt;
  }

  function cardHtml(it) {
    var yen = fmtYen(it.priceJpy);
    var won = fmtWon(it.priceJpy);
    var isW = state.wish.has(it.id);
    var isV = state.visit.has(it.id);
    var imgHtml = it.image
      ? '<img src="' + esc(it.image) + '" alt="' + esc(it.name) + '" loading="lazy" />'
      : '<span class="thumb-ph">' + (CAT_EMOJI[it.category] || "📍") + '</span>';

    var priceBlock = yen && yen !== "무료"
      ? '<div class="price">' + esc(yen) + (won ? '<span class="won">' + esc(won) + '</span>' : "") + '</div>'
      : '<div class="price"></div>';

    return (
      '<article class="card' + (isV ? " is-visited" : "") + '" data-id="' + esc(it.id) + '">' +
        '<div class="thumb">' +
          imgHtml +
          badgesHtml(it) +
          '<button type="button" class="visit-btn' + (isV ? " on" : "") + '" data-act="visit" data-id="' + esc(it.id) + '" aria-label="다녀왔어요">✓</button>' +
          '<button type="button" class="hide-btn" data-act="hide" data-id="' + esc(it.id) + '" aria-label="숨기기">✕</button>' +
        '</div>' +
        '<div class="card-name">' + esc(it.name) + '</div>' +
        '<div class="card-meta">' + esc(metaLine(it)) + '</div>' +
        '<div class="card-bottom">' +
          priceBlock +
          '<button type="button" class="add-circle' + (isW ? " on" : "") + '" data-act="wish" data-id="' + esc(it.id) + '" aria-label="찜">' + (isW ? "✓" : "+") + '</button>' +
        '</div>' +
      '</article>'
    );
  }

  function render() {
    updateSubCounts();
    renderFilterBadge();
    renderRegionTabs();
    document.getElementById("wishCount").textContent = state.wish.size;
    document.body.classList.toggle("editing", state.editing);

    var items = filteredItems(false);
    var root = document.getElementById("content");
    if (!items.length) {
      root.innerHTML = '<div class="empty-state">조건에 맞는 항목이 없어요.</div>';
      return;
    }

    var list = items.slice();
    if (state.sort === "region") {
      list.sort(function (a, b) {
        var ia = REGION_ORDER.indexOf(a.region);
        var ib = REGION_ORDER.indexOf(b.region);
        if (ia === -1) ia = 99;
        if (ib === -1) ib = 99;
        if (ia !== ib) return ia - ib;
        return a.name.localeCompare(b.name, "ko");
      });
    } else if (state.sort === "date") {
      var parseDateKey = function (it) {
        var p = String(it.period || "");
        var m = p.match(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
        if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
        m = p.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
        if (m) return 2027 * 10000 + Number(m[1]) * 100 + Number(m[2]);
        m = p.match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
        if (m) return 2027 * 10000 + Number(m[1]) * 100 + Number(m[2]);
        m = p.match(/(\d{1,2})\s*월/);
        if (m) return 2027 * 10000 + Number(m[1]) * 100 + 99;
        return 99999999;
      };
      list.sort(function (a, b) {
        var ka = parseDateKey(a), kb = parseDateKey(b);
        if (ka !== kb) return ka - kb;
        return a.name.localeCompare(b.name, "ko");
      });
    }
    root.innerHTML = '<div class="grid3">' + list.map(cardHtml).join("") + '</div>';
  }

  function closeSheets() {
    document.getElementById("backdrop").hidden = true;
    document.getElementById("detailSheet").hidden = true;
    document.getElementById("wishSheet").hidden = true;
    document.getElementById("sourceSheet").hidden = true;
  }

  function openDetail(id) {
    var it = DATA.find(function (x) { return x.id === id; });
    if (!it) return;
    var isW = state.wish.has(id);
    var isV = state.visit.has(id);
    var yen = fmtYen(it.priceJpy);
    var won = fmtWon(it.priceJpy);

    var body = "";
    if (it.image) body += '<img class="d-img" src="' + esc(it.image) + '" alt="' + esc(it.name) + '" />';
    body += '<div class="d-kicker">' + esc(it.region) + ' · ' + esc(metaLine(it)) + '</div>';
    body += '<h2 class="d-title">' + esc(it.name) + '</h2>';
    if (it.nameOriginal) body += '<div class="d-sub">' + esc(it.nameOriginal) + '</div>';
    if (yen) body += '<div class="d-block"><div class="d-label">가격 참고</div><p class="d-text"><strong>' + esc(yen) + '</strong>' + (won ? ' (' + esc(won) + ')' : '') + (it.priceLabel ? '<br>' + esc(it.priceLabel) : '') + '</p></div>';
    if (it.summary) body += '<div class="d-block"><div class="d-label">한눈에 보기</div><p class="d-text">' + esc(it.summary) + '</p></div>';
    var res = it.reservation || it.reservationStatus;
    if (res && RES_LABEL[res]) {
      body += '<div class="d-block"><div class="d-label">예약 안내</div><p class="d-text"><strong>' + esc(RES_LABEL[res]) + '</strong>' + (it.reservationNote ? '<br>' + esc(it.reservationNote) : '') + '</p></div>';
    } else if (it.reservationNote) {
      body += '<div class="d-block"><div class="d-label">예약 안내</div><p class="d-text">' + esc(it.reservationNote) + '</p></div>';
    }
    if (it.period) body += '<div class="d-block"><div class="d-label">운영 · 기간</div><p class="d-text">' + esc(it.period) + '</p></div>';
    if (it.accessNote) body += '<div class="d-block"><div class="d-label">가는 법</div><p class="d-text">' + esc(it.accessNote) + '</p></div>';
    if (it.localTip || it.tips) body += '<div class="d-block"><div class="d-label">현지 팁</div><p class="d-text">' + esc(it.localTip || it.tips) + '</p></div>';
    body += '<div class="d-actions">';
    body += '<button type="button" class="d-btn' + (isV ? " primary" : "") + '" id="dVisitBtn">' + (isV ? "✓ 다녀왔어요" : "다녀왔어요 체크") + '</button>';
    body += '<button type="button" class="d-btn' + (isW ? "" : " primary") + '" id="dWishBtn">' + (isW ? "찜 해제" : "🤍 찜하기") + '</button>';
    body += '</div>';

    document.getElementById("detailBody").innerHTML = body;
    document.getElementById("backdrop").hidden = false;
    document.getElementById("detailSheet").hidden = false;

    document.getElementById("dWishBtn").onclick = function () {
      if (state.wish.has(id)) state.wish.delete(id); else state.wish.add(id);
      saveSet(KEY_WISH, state.wish);
      openDetail(id);
      render();
    };
    document.getElementById("dVisitBtn").onclick = function () {
      if (state.visit.has(id)) state.visit.delete(id); else state.visit.add(id);
      saveSet(KEY_VISIT, state.visit);
      openDetail(id);
      render();
    };
  }

  function openWish() {
    var list = DATA.filter(function (it) {
      return state.wishTab === "wish" ? state.wish.has(it.id) : state.visit.has(it.id);
    });
    var html = (
      '<h2 class="d-title" style="margin-bottom:10px;">내 목록</h2>' +
      '<div class="w-tabs">' +
        '<button type="button" class="w-tab' + (state.wishTab === "wish" ? " active" : "") + '" data-wt="wish">🤍 찜한 곳 (' + state.wish.size + ')</button>' +
        '<button type="button" class="w-tab' + (state.wishTab === "visit" ? " active" : "") + '" data-wt="visit">✓ 다녀온 곳 (' + state.visit.size + ')</button>' +
      '</div>'
    );
    if (!list.length) {
      html += '<div class="empty-state">' + (state.wishTab === "wish" ? "아직 찜한 곳이 없어요." : "아직 체크한 곳이 없어요.") + '</div>';
    } else {
      html += list.map(function (it) {
        return (
          '<div class="w-item">' +
            (it.image ? '<img class="w-thumb" src="' + esc(it.image) + '" alt="" />' : '<div class="w-thumb"></div>') +
            '<div class="w-info"><div class="w-name">' + esc(it.name) + '</div><div class="w-meta">' + esc(it.region) + ' · ' + esc(it.category) + '</div></div>' +
          '</div>'
        );
      }).join("");
    }
    var box = document.getElementById("wishBody");
    box.innerHTML = html;
    box.querySelectorAll("[data-wt]").forEach(function (b) {
      b.onclick = function () { state.wishTab = b.dataset.wt; openWish(); };
    });
    document.getElementById("backdrop").hidden = false;
    document.getElementById("wishSheet").hidden = false;
  }

  // Events
  document.getElementById("mainTabs").addEventListener("click", function (e) {
    var b = e.target.closest("[data-main]");
    if (!b) return;
    state.main = b.dataset.main;
    state.sub = "all";
    state.region = "all";
    state.cat = "all";
    document.querySelectorAll("#mainTabs .main-tab").forEach(function (x) { x.classList.toggle("active", x === b); });
    document.querySelectorAll("#subTabs .sub-tab").forEach(function (x) { x.classList.toggle("active", x.dataset.sub === "all"); });
    document.querySelectorAll("#catChips .fp-chip").forEach(function (x) { x.classList.toggle("active", x.dataset.cat === "all"); });
    render();
  });

  document.getElementById("subTabs").addEventListener("click", function (e) {
    var b = e.target.closest("[data-sub]");
    if (!b) return;
    state.sub = b.dataset.sub;
    document.querySelectorAll("#subTabs .sub-tab").forEach(function (x) { x.classList.toggle("active", x === b); });
    render();
  });

  document.querySelectorAll("[data-sort]").forEach(function (b) {
    b.addEventListener("click", function () {
      state.sort = b.dataset.sort;
      document.querySelectorAll("[data-sort]").forEach(function (x) { x.classList.toggle("active", x === b); });
      render();
    });
  });

  document.getElementById("editBtn").addEventListener("click", function () {
    state.editing = !state.editing;
    this.classList.toggle("edit-active", state.editing);
    this.textContent = state.editing ? "완료" : "편집";
    render();
  });

  document.getElementById("searchInput").addEventListener("input", function () {
    state.query = this.value;
    render();
  });

  document.getElementById("filterBtn").addEventListener("click", function () {
    var p = document.getElementById("filterPanel");
    var open = p.hidden;
    p.hidden = !open;
    this.classList.toggle("open", open);
    this.setAttribute("aria-expanded", String(open));
  });

  document.getElementById("seasonChips").addEventListener("click", function (e) {
    var b = e.target.closest("[data-season]");
    if (!b) return;
    state.season = b.dataset.season;
    document.querySelectorAll("#seasonChips .fp-chip").forEach(function (x) { x.classList.toggle("active", x === b); });
    render();
  });

  document.getElementById("catChips").addEventListener("click", function (e) {
    var b = e.target.closest("[data-cat]");
    if (!b) return;
    state.cat = b.dataset.cat;
    document.querySelectorAll("#catChips .fp-chip").forEach(function (x) { x.classList.toggle("active", x === b); });
    render();
  });

  document.getElementById("regionTabs").addEventListener("click", function (e) {
    var b = e.target.closest("[data-region]");
    if (!b) return;
    state.region = b.dataset.region;
    render();
  });

  document.getElementById("content").addEventListener("click", function (e) {
    var act = e.target.closest("[data-act]");
    if (act) {
      e.stopPropagation();
      var id = act.dataset.id;
      if (act.dataset.act === "wish") {
        if (state.wish.has(id)) state.wish.delete(id); else state.wish.add(id);
        saveSet(KEY_WISH, state.wish);
        render();
      } else if (act.dataset.act === "visit") {
        if (state.visit.has(id)) state.visit.delete(id); else state.visit.add(id);
        saveSet(KEY_VISIT, state.visit);
        render();
      } else if (act.dataset.act === "hide") {
        state.hidden.add(id);
        saveSet(KEY_HIDE, state.hidden);
        render();
      }
      return;
    }
    var card = e.target.closest(".card");
    if (card) openDetail(card.dataset.id);
  });

  document.getElementById("wishFab").addEventListener("click", openWish);
  document.getElementById("sourceBanner").addEventListener("click", function () {
    document.getElementById("backdrop").hidden = false;
    document.getElementById("sourceSheet").hidden = false;
  });
  document.getElementById("fxBtn").addEventListener("click", function () {
    document.getElementById("backdrop").hidden = false;
    document.getElementById("sourceSheet").hidden = false;
  });
  document.getElementById("backdrop").addEventListener("click", closeSheets);
  document.getElementById("detailClose").addEventListener("click", closeSheets);
  document.getElementById("wishClose").addEventListener("click", closeSheets);
  document.getElementById("sourceClose").addEventListener("click", closeSheets);
  function fetchLiveRate() {
    var fxText = document.getElementById("fxText");
    var fxFooter = document.getElementById("fxFooter");
    fetch("https://open.er-api.com/v6/latest/JPY")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.rates && typeof d.rates.KRW === "number") {
          RATE = d.rates.KRW;
          if (fxText) fxText.textContent = "100엔 = " + Math.round(RATE * 100).toLocaleString() + "원";
          if (fxFooter) fxFooter.textContent = "실시간 환율 1엔 = " + RATE.toFixed(4) + "원 (open.er-api.com 자동 갱신)";
          render();
        }
      }).catch(function () {});
  }
  var fxRf = document.getElementById("fxRefreshBtn");
  if (fxRf) fxRf.addEventListener("click", function (e) { e.stopPropagation(); fetchLiveRate(); });
  fetchLiveRate();

  render();
})();

/* Google Apps Script private sheet request wiring */
(function () {
  var REQ_URL = "https://script.google.com/macros/s/AKfycby1n0Kd-fCG6shz0ve7I0bEFdDonXad0Eepo_HOGfnqNuoTJKhKFZ3Mq9DWjuVbYU_X/exec";
  var btn = document.getElementById("reqBtn");
  var rfBtn = document.getElementById("directRefreshBtn");
  var sheet = document.getElementById("gasReqSheet");
  var bg = document.getElementById("backdrop");
  var closeBtn = document.getElementById("gasReqClose");
  var input = document.getElementById("gasReqInput");
  var sendBtn = document.getElementById("gasReqSend");
  var msg = document.getElementById("gasReqMsg");
  var toast = document.getElementById("gasToast");

  function showToast(text) {
    if (!toast) return;
    toast.textContent = text;
    toast.hidden = false;
    setTimeout(function () { toast.hidden = true; }, 2400);
  }
  function sendGas(payload) {
    return fetch(REQ_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
  }
  function openReq() {
    if (!sheet) return;
    msg.textContent = "";
    if (bg) bg.hidden = false;
    sheet.hidden = false;
    setTimeout(function () { if (input) input.focus(); }, 80);
  }
  function closeReq() {
    if (sheet) sheet.hidden = true;
    if (bg) bg.hidden = true;
  }

  if (btn) btn.addEventListener("click", openReq);
  if (closeBtn) closeBtn.addEventListener("click", closeReq);
  if (bg) bg.addEventListener("click", function () { if (sheet && !sheet.hidden) closeReq(); });

  if (sendBtn) sendBtn.addEventListener("click", function () {
    var val = (input && input.value || "").trim();
    if (!val) { msg.textContent = "장소 이름이나 링크를 입력해 주세요."; return; }
    sendBtn.disabled = true;
    msg.textContent = "저장하는 중…";
    sendGas({ site: "hokkaido", type: "add", text: val })
      .then(function () {
        input.value = "";
        msg.textContent = "✅ 비공개 시트에 저장됐어요!";
        setTimeout(closeReq, 900);
      })
      .catch(function () {
        msg.textContent = "전송에 실패했어요. 잠시 후 다시 시도해 주세요.";
      })
      .finally(function () { sendBtn.disabled = false; });
  });

  if (rfBtn) rfBtn.addEventListener("click", function () {
    rfBtn.disabled = true;
    sendGas({ site: "hokkaido", type: "refresh", text: "직접 갱신 요청" })
      .then(function () { showToast("↻ 비공개 시트에 갱신 요청을 남겼어요!"); })
      .catch(function () { showToast("전송 실패 · 잠시 후 다시 시도해 주세요"); })
      .finally(function () { setTimeout(function () { rfBtn.disabled = false; }, 1200); });
  });
})();
