(function () {
  "use strict";

  var SPRED = "#FF2229";
  var RED = "#e5232a";
  var BG = "#0a0a0a";
  var SPBLACK = "#0A0A0A";
  var SPPANEL = "#161616";
  var SPGREY = "#A8A8A8";
  var SPLINE = "#3A3A3A";
  var TXT = "#f4f4f4";
  var MUT = "#9b9b9b";
  var DISP = "'Oswald','Bebas Neue','Arial Narrow','Helvetica Neue',Arial,sans-serif";
  var SP_DIV_ORDER = ["Tot", "Bantam", "Intermediate", "Novice", "Senior"];
  var SP_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var SP_PAGE_SIZE = 40;
  var SP_PROVISIONAL_GAP = 8;

  var DATA = null;
  var state = {
    selected: "Kaleb Meier",
    tab: "regionals",
    query: "",
    showAll: false,
    view: "matchups",
    wide: typeof window.innerWidth === "number" ? window.innerWidth >= 700 : true
  };

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "style" && typeof v === "object") Object.assign(node.style, v);
        else if (k === "className") node.className = v;
        else if (k.slice(0, 2) === "on" && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === "text") node.textContent = v;
        else node.setAttribute(k, v === true ? "" : String(v));
      });
    }
    append(node, children);
    return node;
  }

  function append(node, children) {
    if (children == null) return;
    if (Array.isArray(children)) {
      children.forEach(function (c) { append(node, c); });
      return;
    }
    if (typeof children === "string" || typeof children === "number") {
      node.appendChild(document.createTextNode(String(children)));
      return;
    }
    node.appendChild(children);
  }

  function wtChars(s) {
    return String(s).replace(/[·․‧∙٫，．]/g, ".").replace(/[０-９]/g, function (c) {
      return String(c.charCodeAt(0) - 0xFF10);
    });
  }
  function wtNorm(s) {
    var t = wtChars(s).trim().replace(/,/g, ".");
    if (/^\.\d+$/.test(t)) t = "0" + t;
    if (/^\d+\.$/.test(t)) t = t.slice(0, -1);
    return t;
  }
  function spRange(ws) {
    var m = String(ws).match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*[AB]?\s*$/);
    if (m) return [parseFloat(m[1]), parseFloat(m[2])];
    var n = String(ws).match(/(\d+(?:\.\d+)?)\s*$/);
    var x = n ? parseFloat(n[1]) : 0;
    return [x, x];
  }
  function spCleanWeight(ws) {
    return String(ws).replace(/^[A-Za-z]+\d*\s*-\s*/, "");
  }
  function spFmtDate(iso) {
    var p = String(iso).split("-");
    if (p.length !== 3) return iso;
    return SP_MONTHS[parseInt(p[1], 10) - 1] + " " + parseInt(p[2], 10) + ", " + p[0];
  }
  function spFmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";
  }
  function fmtUpdated(iso) {
    try {
      if (/^\d{4}-\d{2}-\d{2}T/.test(iso)) {
        var d = new Date(iso);
        if (!isNaN(d.getTime())) {
          return d.toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";
        }
      }
    } catch (err) { /* show as written */ }
    return iso;
  }
  function spDiffLabel(o) {
    var n = Math.round(o.gap * 10) / 10;
    if (n === 0 || o.dir === 0) return "Same weight";
    return n + (n === 1 ? " lb " : " lbs ") + (o.dir > 0 ? "up" : "down");
  }
  function spShowWt(n) {
    return String(Math.round(n * 100) / 100);
  }
  function spFmtNum(n) {
    return n.toLocaleString("en-US");
  }
  function spNormClub(s) {
    return String(s).toLowerCase().replace(/\(.*?\)/g, "").replace(/['.]/g, "").replace(/\b(wrestling|club|wc|youth|kids|academy|training|jr|team)\b/g, "").replace(/\s+/g, " ").trim();
  }
  function spNameKey(s) {
    return String(s).toLowerCase().replace(/-/g, " ").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  }
  function spHistChange(prev, cur) {
    var a = spRange(prev);
    var b = spRange(cur);
    var d = Math.round(((b[0] + b[1]) / 2 - (a[0] + a[1]) / 2) * 10) / 10;
    if (d === 0) return "Same weight";
    var n = Math.abs(d);
    return n + (n === 1 ? " lb " : " lbs ") + (d > 0 ? "up" : "down");
  }
  function spCleanBracket(s) {
    var t = String(s).trim();
    if (!/^[0-9.\s\-ABab]{1,16}$/.test(t) || !/\d/.test(t)) return null;
    return t;
  }
  function plain(x) {
    if (x === undefined || x === null) return null;
    var t = wtNorm(String(x));
    return /^[0-9]{1,3}([.][0-9]+)?$/.test(t) && parseFloat(t) > 0 ? parseFloat(t) : null;
  }

  function clubOf(refresh, kid) {
    return refresh.clubs[parseInt(kid[1], 10)];
  }

  function buildModel(data) {
    var roster = data.roster;
    var refresh = data.refresh;
    var regional = data.regional;
    var oppWeights = (data.overrides && data.overrides.oppWeights) || {};
    var girls = {};
    var divOf = {};
    var statsW = {};
    roster.bulldogs.forEach(function (b) {
      girls[b[0]] = b[3] === "1";
      divOf[b[0]] = b[1];
      statsW[b[0]] = plain(b[2]);
    });
    function bw(name) {
      return statsW[name] != null ? statsW[name] : null;
    }
    function oppBracket(key, orig) {
      var sv = oppWeights[key];
      if (sv !== undefined) return { b: sv, edited: true };
      return { b: orig, edited: false };
    }
    var recentMap = {};
    refresh.results.forEach(function (r) {
      var key = spNameKey(r[3]) + "|" + spNormClub(r[4]);
      var won = r[5] === "L";
      if (!recentMap[key]) recentMap[key] = [];
      recentMap[key].push((won ? "W over " : "L to ") + r[0] + " · " + r[6] + (r[7] ? " " + r[7] : "") + " · " + spFmtDate(r[1]));
    });
    var regSet = {};
    regional.clubs.forEach(function (c) { regSet[spNormClub(c)] = true; });
    function isReg(club) { return regSet[spNormClub(club)] === true; }
    function linksOf(name) {
      var row = refresh.links.filter(function (l) { return l[0] === name; })[0];
      return row && row[1] !== "" ? row[1].split(",").map(function (x) { return parseInt(x, 10); }) : [];
    }
    function oppsFor(name) {
      var w = bw(name);
      var g = girls[name] === true;
      var links = linksOf(name);
      var idx = [];
      var provisional = false;
      if (links && links.length > 0) {
        idx = links;
      } else if (w != null) {
        provisional = true;
        refresh.kids.forEach(function (k, i) {
          var kg = /girl/i.test(k[2]);
          if (kg !== g) return;
          var club = clubOf(refresh, k);
          var r = spRange(oppBracket(k[0] + "|" + club[0], k[3]).b);
          var gap = w < r[0] ? r[0] - w : w > r[1] ? w - r[1] : 0;
          if (gap <= SP_PROVISIONAL_GAP) idx.push(i);
        });
      }
      var out = [];
      idx.forEach(function (i) {
        var k = refresh.kids[i];
        if (g && !/girl/i.test(k[2])) return;
        var club = clubOf(refresh, k);
        var key = k[0] + "|" + club[0];
        var ob = oppBracket(key, k[3]);
        var r = spRange(ob.b);
        var gap = w == null ? 0 : w < r[0] ? r[0] - w : w > r[1] ? w - r[1] : 0;
        var mid = w == null ? 0 : Math.abs((r[0] + r[1]) / 2 - w);
        var dir = w == null ? 0 : w < r[0] ? 1 : w > r[1] ? -1 : 0;
        var ev = refresh.ev[parseInt(k[4], 10)];
        out.push({
          key: key,
          name: k[0],
          club: club[0],
          city: club[1],
          division: k[2],
          weight: spCleanWeight(ob.b),
          source: ev[0] + " · " + spFmtDate(ev[1]),
          regional: isReg(club[0]),
          gap: gap,
          dir: dir,
          mid: mid,
          isNew: k[5] !== "" && k[5] === refresh.updated,
          recent: (recentMap[spNameKey(k[0]) + "|" + spNormClub(club[0])] || []).slice(0, 2).join("; ")
        });
      });
      out.sort(function (a, b) { return a.gap !== b.gap ? a.gap - b.gap : a.mid - b.mid; });
      return { list: out, provisional: provisional };
    }
    var names = roster.bulldogs.map(function (b) { return b[0]; });
    var all = {};
    names.forEach(function (n) { all[n] = oppsFor(n); });
    var histMap = {};
    if (data.history && data.history.opponents) {
      Object.keys(data.history.opponents).forEach(function (k) {
        var pr = k.split("|");
        histMap[spNameKey(pr[0]) + "|" + spNormClub(pr.slice(1).join("|"))] = data.history.opponents[k];
      });
    }
    var clubKids = {};
    refresh.kids.forEach(function (k) {
      var n = spNormClub(clubOf(refresh, k)[0]);
      clubKids[n] = (clubKids[n] || 0) + 1;
    });
    var clubNameByNorm = {};
    refresh.clubs.forEach(function (c) { clubNameByNorm[spNormClub(c[0])] = c[0]; });
    return {
      roster: roster,
      refresh: refresh,
      regional: regional,
      girls: girls,
      divOf: divOf,
      names: names,
      all: all,
      histMap: histMap,
      clubKids: clubKids,
      clubNameByNorm: clubNameByNorm,
      bw: bw,
      isReg: isReg,
      linksOf: linksOf
    };
  }

  var thStyle = { background: SPBLACK, color: SPRED, textAlign: "left", padding: "10px 12px", fontWeight: "700", letterSpacing: "0.04em", textTransform: "uppercase", fontSize: "12px", whiteSpace: "nowrap", borderBottom: "2px solid " + SPRED };
  var tdStyle = { padding: "10px 12px", borderBottom: "1px solid " + SPLINE, verticalAlign: "top", color: "#F4F4F4", fontSize: "14px" };
  var subStyle = { color: SPGREY, fontSize: "12px" };
  var tagStyle = { background: SPLINE, color: "#FFFFFF", fontWeight: "700", fontSize: "10px", letterSpacing: "0.05em", textTransform: "uppercase", padding: "2px 6px", borderRadius: "4px", marginLeft: "6px", whiteSpace: "nowrap" };
  var newTagStyle = { background: SPBLACK, color: SPRED, border: "1px solid " + SPRED, fontWeight: "700", fontSize: "10px", letterSpacing: "0.05em", textTransform: "uppercase", padding: "1px 6px", borderRadius: "4px", marginLeft: "6px", whiteSpace: "nowrap" };
  var labStyle = { fontSize: "10px", letterSpacing: "1.3px", textTransform: "uppercase", color: MUT, fontWeight: "600" };

  function histView(model, o) {
    var h = model.histMap[spNameKey(o.name) + "|" + spNormClub(o.club)];
    if (!h || h.length === 0) return null;
    var list = h.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return el("details", { style: { marginTop: "4px" } }, [
      el("summary", { style: { cursor: "pointer", color: SPRED, fontSize: "12px", fontWeight: "700" }, text: "Weight history (" + list.length + ")" }),
      el("div", { style: { marginTop: "4px", fontSize: "12px", color: SPGREY, lineHeight: "1.45", fontWeight: "400", whiteSpace: "normal" } },
        list.map(function (e, i) {
          var line = el("div", null, spFmtDate(e.date) + " · " + spCleanWeight(e.bracket) + " lbs" + (e.event ? " · " + e.event : ""));
          if (i > 0) line.appendChild(el("span", { style: { color: SPRED, fontWeight: "700" }, text: " · " + spHistChange(list[i - 1].bracket, e.bracket) }));
          return line;
        })
      )
    ]);
  }

  function render() {
    var root = document.getElementById("root");
    var searchFocus = document.activeElement && document.activeElement.getAttribute("data-search") === "1";
    var searchPos = searchFocus ? document.activeElement.selectionStart : 0;
    root.textContent = "";
    if (!DATA) {
      root.appendChild(el("p", { className: "boot", text: "Loading projections…" }));
      return;
    }
    var model = buildModel(DATA);
    var narrow = !state.wide;
    var names = model.names;
    var cur = names.indexOf(state.selected) >= 0 ? state.selected : names[0];
    var curW = model.bw(cur);
    var curRes = model.all[cur];
    var regionalOnly = state.tab === "regionals";
    var q = state.query.trim().toLowerCase();
    function qMatch(o) {
      return !q || (o.name + " " + o.club + " " + o.city + " " + o.source + " " + o.division).toLowerCase().indexOf(q) >= 0;
    }
    var rows = curRes.list.filter(function (o) {
      if (regionalOnly && !o.regional) return false;
      return qMatch(o);
    });
    var visible = state.showAll ? rows : rows.slice(0, SP_PAGE_SIZE);
    var regCount = curRes.list.filter(function (o) { return o.regional; }).length;
    var regTabCount = curRes.list.filter(function (o) { return o.regional && qMatch(o); }).length;
    var secTabCount = curRes.list.filter(function (o) { return qMatch(o); }).length;
    var allResults = model.refresh.results.filter(function (r) { return r[0] === cur; }).map(function (r) { return r.slice(1); });
    var results = regionalOnly ? allResults.filter(function (r) { return model.isReg(r[3]); }) : allResults;

    var totalRows = 0;
    var regRows = 0;
    model.refresh.links.forEach(function (l) {
      model.linksOf(l[0]).forEach(function (i) {
        totalRows++;
        if (model.isReg(clubOf(model.refresh, model.refresh.kids[i])[0])) regRows++;
      });
    });
    var regKids = model.refresh.kids.filter(function (k) { return model.isReg(clubOf(model.refresh, k)[0]); }).length;
    var newKids = model.refresh.kids.map(function (k, i) { return { k: k, i: i }; }).filter(function (x) {
      return x.k[5] !== "" && x.k[5] === model.refresh.updated;
    });
    var boutOpps = model.refresh.results.slice().sort(function (a, b) {
      return a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : a[1] < b[1] ? -1 : 1;
    });
    var regTable = model.regional.clubs.map(function (c) {
      var n = spNormClub(c);
      return { listed: c, match: model.clubNameByNorm[n] || "", kids: model.clubKids[n] || 0 };
    }).sort(function (a, b) { return b.kids - a.kids; });
    var regMatched = regTable.filter(function (r) { return r.kids > 0; }).length;
    var girlNames = names.filter(function (n) { return model.girls[n]; });
    var sorted = names.slice().sort(function (a, b) {
      var da = SP_DIV_ORDER.indexOf(model.divOf[a]);
      var db = SP_DIV_ORDER.indexOf(model.divOf[b]);
      if (da !== db) return da - db;
      var wa = model.bw(a) == null ? 9999 : model.bw(a);
      var wb = model.bw(b) == null ? 9999 : model.bw(b);
      if (wa !== wb) return wa - wb;
      return a.localeCompare(b);
    });
    var divs = [];
    sorted.forEach(function (n) { if (divs.indexOf(model.divOf[n]) < 0) divs.push(model.divOf[n]); });

    var updatedLine = "Last updated " + spFmtDate(model.refresh.updated) + " (opponents and bout results) · Bulldog weights synced " + spFmtStamp(model.roster.syncedAt) + " · regional list " + spFmtDate(model.regional.updated) + ".";

    var page = el("div", { style: { background: BG, color: TXT, paddingBottom: "24px" } });

    var header = el("div", { style: { position: "relative", background: BG, borderBottom: "2px solid " + RED, overflow: "hidden" } }, [
      el("div", { style: { position: "absolute", inset: "0", backgroundImage: "repeating-linear-gradient(135deg, rgba(229,35,42,0.22) 0 7px, rgba(0,0,0,0) 7px 16px)", pointerEvents: "none" } }),
      el("div", { style: { position: "relative", padding: "18px 12px 14px" } }, [
        el("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" } }, [
          el("div", { style: { display: "flex", gap: "12px", alignItems: "center", minWidth: "0" } }, [
            el("img", {
              src: "logo.png",
              alt: "Streator Bulldogs logo",
              width: "277",
              height: "256",
              style: { display: "block", width: "96px", height: "auto", flex: "0 0 auto", filter: "drop-shadow(0 0 7px rgba(229,35,42,0.55)) drop-shadow(0 2px 3px rgba(0,0,0,0.6))" }
            }),
            el("div", { style: { minWidth: "0" } }, [
              el("div", { style: Object.assign({}, labStyle, { fontSize: "11px", letterSpacing: "2px" }), text: "Streator Bulldog Wrestling Club" }),
              el("div", { style: { fontFamily: DISP, fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.4px", fontStretch: "condensed", fontSize: state.wide ? "38px" : "30px", color: RED, lineHeight: "1.05", marginTop: "2px" }, text: "State Projections" }),
              el("div", { style: { fontSize: "12px", color: MUT, marginTop: "4px" }, text: "IKWF 2027 · West Regional & West Sectional" })
            ])
          ]),
          el("div", { style: { display: "flex", flexDirection: "column", gap: "6px", alignItems: "flex-end", marginLeft: "auto" } }, [
            el("div", { style: { fontSize: "10px", color: MUT, textAlign: "right", maxWidth: "190px" }, text: "Updated " + fmtUpdated(DATA.updatedAt) })
          ])
        ])
      ])
    ]);
    page.appendChild(header);

    var body = el("div", { style: { padding: "16px 12px 0", color: "#F4F4F4" } });
    body.appendChild(el("h2", { style: { margin: "0 0 6px", fontSize: narrow ? "24px" : "30px", fontWeight: "800", color: SPRED, letterSpacing: "0.01em" }, text: "West Sectional Scouting – IKWF 2027" }));
    body.appendChild(el("p", { style: { margin: "0 0 12px", color: SPGREY, fontSize: "14px", lineHeight: "1.5" }, text: "Who each Streator Bulldog could see at IKWF regionals (Feb 27–28, 2027) and the West Sectional (Mar 6, 2027): kids near their weight, closest weight first, with club and tournament." }));
    body.appendChild(el("p", { style: { margin: "0 0 10px", fontSize: "14px", lineHeight: "1.5", color: "#F4F4F4" }, text: "Opponent weights are each kid's weigh-in weight from their latest tournament, from FloWrestling, USA Bracketing and TrackWrestling results only, never estimated. Lillian Dorsam and Kennedy Meier are matched against girls only." }));
    body.appendChild(el("p", { style: { margin: "0 0 10px", fontSize: "14px", lineHeight: "1.5", color: "#F4F4F4" }, text: updatedLine }));

    var cards = [
      { value: String(model.roster.bulldogs.length), label: "Bulldogs", detail: names.filter(function (n) { return model.bw(n) == null; }).length + " with weight not set" },
      { value: spFmtNum(totalRows), label: "Matchup rows", detail: spFmtNum(model.refresh.kids.length) + " opponents from " + model.refresh.clubs.length + " clubs" + (newKids.length > 0 ? " · " + newKids.length + " new" : "") },
      { value: spFmtNum(regRows), label: "Our Regional rows", detail: regKids + " kids from " + regMatched + " of " + model.regional.clubs.length + " regional clubs" },
      { value: girlNames.map(function (g) { return model.linksOf(g).length; }).join(" / "), label: "Girls-only opponents", detail: girlNames.join(" / ") }
    ];
    body.appendChild(el("div", { style: { display: "grid", gridTemplateColumns: narrow ? "repeat(2,minmax(0,1fr))" : "repeat(4,minmax(0,1fr))", gap: "8px", margin: "0 0 16px" } },
      cards.map(function (mm) {
        return el("div", { style: { background: SPPANEL, border: "1px solid " + SPLINE, borderRadius: "10px", padding: "10px 12px", minWidth: "0" } }, [
          el("div", { style: { fontSize: "24px", fontWeight: "800", color: SPRED, lineHeight: "1.1", overflowWrap: "anywhere" }, text: mm.value }),
          el("div", { style: { fontSize: "11px", fontWeight: "700", letterSpacing: "0.06em", textTransform: "uppercase", color: "#F4F4F4", marginTop: "4px" }, text: mm.label }),
          el("div", { style: { fontSize: "12px", color: SPGREY, marginTop: "2px" }, text: mm.detail })
        ]);
      })
    ));

    var pick = el("section", { style: { background: SPPANEL, border: "1px solid " + SPLINE, borderRadius: "12px", padding: "14px 16px", margin: "0 0 16px" } });
    pick.appendChild(el("h3", { style: { margin: "0", fontSize: "20px", fontWeight: "800", color: SPRED }, text: "Pick a Bulldog" }));
    pick.appendChild(el("p", { style: { margin: "4px 0 0", fontSize: "13px", color: SPGREY, lineHeight: "1.45" }, text: "Counts follow the Regionals / Sectionals tab. Reid Austin and Maverick Baker have no matchups until a weight is on file." }));
    var pickInner = el("div", { style: { marginTop: "12px" } });
    var searchWrap = el("div", { style: { marginBottom: "16px" } });
    var search = el("input", {
      "data-search": "1",
      value: state.query,
      placeholder: "Search opponent, club, city, tournament…",
      style: { boxSizing: "border-box", width: "100%", minHeight: "40px", background: SPBLACK, color: "#FFFFFF", border: "1px solid " + SPLINE, borderRadius: "8px", padding: "8px 10px", font: "inherit", fontSize: "14px" }
    });
    search.value = state.query;
    search.addEventListener("input", function () {
      state.query = search.value;
      state.showAll = false;
      render();
    });
    searchWrap.appendChild(search);
    pickInner.appendChild(searchWrap);
    divs.forEach(function (dv) {
      var block = el("div", { style: { marginBottom: "14px" } });
      block.appendChild(el("div", { style: { background: SPBLACK, color: SPRED, fontWeight: "700", fontSize: "12px", letterSpacing: "0.08em", textTransform: "uppercase", padding: "6px 12px", borderRadius: "6px", marginBottom: "8px", display: "inline-block" }, text: dv }));
      var grid = el("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "8px" } });
      sorted.filter(function (n) { return model.divOf[n] === dv; }).forEach(function (n) {
        var on = n === cur;
        var b = model.bw(n);
        var cnt = model.all[n].list.filter(function (o) { return !regionalOnly || o.regional; }).length;
        var btn = el("button", {
          type: "button",
          style: { textAlign: "left", cursor: "pointer", background: on ? SPRED : SPPANEL, color: "#FFFFFF", border: "1px solid " + (on ? SPRED : SPLINE), borderRadius: "8px", padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", font: "inherit" }
        }, [
          el("span", null, [
            el("span", { style: { display: "block", fontWeight: "700", fontSize: "14px" }, text: n }),
            el("span", { style: { display: "block", fontSize: "12px", color: on ? "#FFFFFF" : SPGREY }, text: (b == null ? "Weight not set" : spShowWt(b) + " lbs") + (model.girls[n] ? " · Girls only" : "") })
          ]),
          el("span", { style: { fontWeight: "700", fontSize: "18px" }, text: String(cnt) })
        ]);
        btn.addEventListener("click", function () {
          state.selected = n;
          state.showAll = false;
          render();
        });
        grid.appendChild(btn);
      });
      block.appendChild(grid);
      pickInner.appendChild(block);
    });
    pick.appendChild(pickInner);
    body.appendChild(pick);

    var panel = el("section", { style: { background: SPPANEL, border: "1px solid " + SPLINE, borderRadius: "12px", padding: "14px 16px", margin: "0 0 16px" } });
    panel.appendChild(el("h3", { style: { margin: "0", fontSize: "20px", fontWeight: "800", color: SPRED }, text: cur }));
    panel.appendChild(el("p", { style: { margin: "4px 0 0", fontSize: "13px", color: SPGREY, lineHeight: "1.45" }, text: model.divOf[cur] + (curW == null ? " · weight not set" : " · " + spShowWt(curW) + " lbs") + (model.girls[cur] ? " · girls only" : "") + " · " + curRes.list.length + " opponents, " + regCount + " in our regional · " + results.length + " bouts on file" }));
    var panelInner = el("div", { style: { marginTop: "12px" } });
    var switchRow = el("div", { style: { display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap", marginBottom: "14px" } });
    var switcher = el("div", { style: { display: "inline-flex", background: SPBLACK, border: "1px solid " + SPLINE, borderRadius: "8px", padding: "3px", gap: "3px" } });
    [{ value: "matchups", label: "Matchups" }, { value: "results", label: "Bout results" }].forEach(function (op) {
      var b = el("button", {
        type: "button",
        style: { cursor: "pointer", border: "none", borderRadius: "6px", padding: "8px 14px", font: "inherit", fontSize: "14px", fontWeight: "700", background: state.view === op.value ? SPRED : "transparent", color: state.view === op.value ? "#FFFFFF" : SPGREY },
        text: op.label
      });
      b.addEventListener("click", function () {
        state.view = op.value;
        state.showAll = false;
        render();
      });
      switcher.appendChild(b);
    });
    switchRow.appendChild(switcher);
    panelInner.appendChild(switchRow);

    var tabs = el("div", { role: "tablist", "aria-label": "Regionals or Sectionals", style: { display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "14px" } });
    [["regionals", "Regionals (" + regTabCount + ")"], ["sectionals", "Sectionals (" + secTabCount + ")"]].forEach(function (pair) {
      var on = state.tab === pair[0];
      var b = el("button", {
        role: "tab",
        "aria-selected": on ? "true" : "false",
        style: { cursor: "pointer", background: on ? SPRED : SPBLACK, color: on ? "#FFFFFF" : SPRED, border: "2px solid " + SPRED, borderRadius: "8px", padding: "10px 18px", font: "inherit", fontWeight: "700", fontSize: "15px", letterSpacing: "0.04em", textTransform: "uppercase" },
        text: pair[1]
      });
      b.addEventListener("click", function () {
        state.tab = pair[0];
        state.showAll = false;
        render();
      });
      tabs.appendChild(b);
    });
    panelInner.appendChild(tabs);

    if (state.view === "results") {
      if (results.length > 0) {
        var resWrap = el("div");
        resWrap.appendChild(el("p", { style: { margin: "0 0 10px", fontSize: "14px", lineHeight: "1.5", color: "#F4F4F4" }, text: results.length + " bouts on file: " + results.filter(function (r) { return r[4] === "W"; }).length + " wins, " + results.filter(function (r) { return r[4] === "L"; }).length + " losses. Place is worked out from pool win-loss records (round-robin pools had no official placements), and a fall's clock is the bout clock, not the fall time." }));
        var resScroll = el("div", { style: { overflowX: "auto", border: "1px solid " + SPLINE, borderRadius: "8px" } });
        var resTable = el("table", { style: { width: "100%", borderCollapse: "collapse", minWidth: "1000px" } });
        var resHead = el("tr");
        ["Date", "Event", "Bracket", "Round", "Opponent", "Club", "Result", "Method", "Score", "Place"].forEach(function (h) {
          resHead.appendChild(el("th", { style: thStyle, text: h }));
        });
        resTable.appendChild(el("thead", null, resHead));
        var resBody = el("tbody");
        results.forEach(function (r) {
          var clubTd = el("td", { style: tdStyle }, r[3]);
          if (model.isReg(r[3])) clubTd.appendChild(el("span", { style: Object.assign({}, tagStyle, { background: SPRED }), text: "Our Regional" }));
          else if (model.clubNameByNorm[spNormClub(r[3])]) clubTd.appendChild(el("span", { style: tagStyle, text: "West Sectional" }));
          resBody.appendChild(el("tr", null, [
            el("td", { style: Object.assign({}, tdStyle, { whiteSpace: "nowrap" }), text: spFmtDate(r[0]) }),
            el("td", { style: tdStyle, text: r[1] }),
            el("td", { style: Object.assign({}, tdStyle, { whiteSpace: "nowrap" }), text: r[9] + " lbs" }),
            el("td", { style: tdStyle, text: r[7] }),
            el("td", { style: Object.assign({}, tdStyle, { fontWeight: "600" }), text: r[2] }),
            clubTd,
            el("td", { style: Object.assign({}, tdStyle, { fontWeight: "700" }), text: r[4] === "W" ? "Win" : "Loss" }),
            el("td", { style: tdStyle, text: r[5] + (r[10] ? " · bout clock " + r[10] : "") }),
            el("td", { style: tdStyle, text: r[6] || "—" }),
            el("td", { style: tdStyle, text: r[8] || "—" })
          ]));
        });
        resTable.appendChild(resBody);
        resScroll.appendChild(resTable);
        resWrap.appendChild(resScroll);
        var notes = results.filter(function (r) { return r[11] !== ""; }).map(function (r) { return r[11]; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
        if (notes.length) resWrap.appendChild(el("div", { style: { marginTop: "8px" } }, el("span", { style: subStyle, text: notes.join("; ") })));
        panelInner.appendChild(resWrap);
      } else {
        panelInner.appendChild(el("p", { style: { margin: "0 0 10px", fontSize: "14px", lineHeight: "1.5", color: "#F4F4F4" }, text: regionalOnly && allResults.length > 0 ? "No bouts against regional clubs on file for " + cur + ". Switch to the Sectionals tab to see all " + allResults.length + " bouts." : "No bout results loaded for " + cur + " yet. Bout results update every Monday." }));
      }
    } else if (curW == null) {
      panelInner.appendChild(el("p", { style: { margin: "0 0 10px", fontSize: "14px", lineHeight: "1.5", color: "#F4F4F4" }, text: "Weight not set. " + cur + " has no matchups until a weight is on file." }));
    } else if (rows.length === 0) {
      panelInner.appendChild(el("p", { style: { margin: "0 0 10px", fontSize: "14px", lineHeight: "1.5", color: "#F4F4F4" }, text: q ? "No opponents match the current search on the " + (regionalOnly ? "Regionals" : "Sectionals") + " tab." : regionalOnly ? "No regional opponents for " + cur + " in this data. Switch to the Sectionals tab to see all West Sectional opponents." : "No opponents for " + cur + " in this data." }));
    } else {
      var matchWrap = el("div");
      if (curRes.provisional) {
        matchWrap.appendChild(el("p", { style: { margin: "0 0 10px", fontSize: "14px", lineHeight: "1.5", color: "#F4F4F4" }, text: "Provisional matchups: every kid in this data within " + SP_PROVISIONAL_GAP + " lb of " + spShowWt(curW) + " lbs, " + (model.girls[cur] ? "girls only" : "boys") + ". The Monday refresh replaces this with the full matchup list." }));
      }
      if (narrow) {
        var cardBox = el("div", { style: { border: "1px solid " + SPLINE, borderRadius: "8px", overflow: "hidden" } });
        cardBox.appendChild(el("div", { style: { display: "grid", gridTemplateColumns: "22px minmax(0,1fr) 92px", gap: "6px", background: SPBLACK, borderBottom: "2px solid " + SPRED, padding: "8px 8px" } }, [
          el("div", { style: Object.assign({}, thStyle, { padding: "0", borderBottom: "none", background: "transparent", fontSize: "10px" }), text: "#" }),
          el("div", { style: Object.assign({}, thStyle, { padding: "0", borderBottom: "none", background: "transparent", fontSize: "10px" }), text: "Opponent" }),
          el("div", { style: Object.assign({}, thStyle, { padding: "0", borderBottom: "none", background: "transparent", fontSize: "10px", textAlign: "right" }), text: "Weight / Up-Down" })
        ]));
        visible.forEach(function (o, i) {
          var nameEl = el("div", { style: { fontWeight: "600", fontSize: "14px", overflowWrap: "anywhere" }, text: o.name });
          if (o.isNew) nameEl.appendChild(el("span", { style: newTagStyle, text: "New" }));
          var clubEl = el("div", { style: { fontSize: "12px", color: "#F4F4F4", overflowWrap: "anywhere" }, text: o.club });
          if (o.city) clubEl.appendChild(el("span", { style: { color: SPGREY }, text: " · " + o.city }));
          var mid = el("div", { style: { minWidth: "0" } }, [
            nameEl,
            clubEl,
            el("div", { style: { fontSize: "12px", color: SPGREY, overflowWrap: "anywhere" }, text: (o.division || "—") + " · Tournament: " + o.source })
          ]);
          if (o.recent) mid.appendChild(el("div", { style: { fontSize: "12px", color: SPGREY, overflowWrap: "anywhere" }, text: "Recent: " + o.recent }));
          var hv = histView(model, o);
          if (hv) mid.appendChild(hv);
          if (o.regional) mid.appendChild(el("div", { style: { marginTop: "3px" } }, el("span", { style: { background: SPRED, color: "#FFFFFF", fontWeight: "700", fontSize: "10px", letterSpacing: "0.04em", textTransform: "uppercase", padding: "2px 6px", borderRadius: "4px" }, text: "Our Regional" })));
          cardBox.appendChild(el("div", { style: { display: "grid", gridTemplateColumns: "22px minmax(0,1fr) 92px", gap: "6px", padding: "9px 8px", borderBottom: "1px solid " + SPLINE, alignItems: "start" } }, [
            el("div", { style: { color: SPGREY, fontSize: "12px", paddingTop: "2px" }, text: String(i + 1) }),
            mid,
            el("div", { style: { textAlign: "right", minWidth: "0" } }, [
              el("div", { style: { fontWeight: "600", fontSize: "13px", overflowWrap: "anywhere" }, text: o.weight + " lbs" }),
              el("div", { style: { fontSize: "12px", color: SPRED, fontWeight: "700", marginTop: "2px" }, text: spDiffLabel(o) })
            ])
          ]));
        });
        matchWrap.appendChild(cardBox);
      } else {
        var tableScroll = el("div", { style: { overflowX: "auto", border: "1px solid " + SPLINE, borderRadius: "8px" } });
        var table = el("table", { style: { width: "100%", borderCollapse: "collapse", minWidth: "1100px" } });
        var head = el("tr");
        ["#", "Opponent", "Club", "Weight", "Up / Down", "Division", "Tournament", "Recent", "Regional"].forEach(function (h) {
          head.appendChild(el("th", { style: thStyle, text: h }));
        });
        table.appendChild(el("thead", null, head));
        var tbody = el("tbody");
        visible.forEach(function (o, i) {
          var nameTd = el("td", { style: Object.assign({}, tdStyle, { fontWeight: "600" }), text: o.name });
          if (o.isNew) nameTd.appendChild(el("span", { style: newTagStyle, text: "New" }));
          var clubTd = el("td", { style: tdStyle }, [
            el("div", { text: o.club }),
            o.city ? el("div", { style: subStyle, text: o.city }) : null
          ]);
          var wtTd = el("td", { style: Object.assign({}, tdStyle, { whiteSpace: "nowrap", fontWeight: "600" }), text: o.weight + " lbs" });
          var hv = histView(model, o);
          if (hv) wtTd.appendChild(hv);
          var regTd = el("td", { style: tdStyle });
          if (o.regional) regTd.appendChild(el("span", { style: { background: SPRED, color: "#FFFFFF", fontWeight: "700", fontSize: "11px", letterSpacing: "0.04em", textTransform: "uppercase", padding: "3px 8px", borderRadius: "4px", whiteSpace: "nowrap" }, text: "Our Regional" }));
          tbody.appendChild(el("tr", null, [
            el("td", { style: Object.assign({}, tdStyle, { color: SPGREY }), text: String(i + 1) }),
            nameTd,
            clubTd,
            wtTd,
            el("td", { style: Object.assign({}, tdStyle, { whiteSpace: "nowrap" }), text: spDiffLabel(o) }),
            el("td", { style: tdStyle, text: o.division || "—" }),
            el("td", { style: tdStyle, text: o.source }),
            el("td", { style: Object.assign({}, tdStyle, { fontSize: "13px" }), text: o.recent || "—" }),
            regTd
          ]));
        });
        table.appendChild(tbody);
        tableScroll.appendChild(table);
        matchWrap.appendChild(tableScroll);
      }
      var foot = el("div", { style: { marginTop: "12px", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" } }, [
        el("span", { style: subStyle, text: "Showing " + visible.length + " of " + rows.length + ", closest weight first" })
      ]);
      if (!state.showAll && rows.length > SP_PAGE_SIZE) {
        var more = el("button", {
          type: "button",
          style: { cursor: "pointer", borderRadius: "8px", padding: "8px 14px", font: "inherit", fontSize: "14px", fontWeight: "700", minHeight: "40px", background: SPBLACK, color: SPRED, border: "1px solid " + SPLINE },
          text: "Show all " + rows.length
        });
        more.addEventListener("click", function () {
          state.showAll = true;
          render();
        });
        foot.appendChild(more);
      }
      matchWrap.appendChild(foot);
      panelInner.appendChild(matchWrap);
    }
    panel.appendChild(panelInner);
    body.appendChild(panel);

    if (newKids.length > 0) {
      var newSec = el("section", { style: { background: SPPANEL, border: "1px solid " + SPLINE, borderRadius: "12px", padding: "14px 16px", margin: "0 0 16px" } });
      newSec.appendChild(el("h3", { style: { margin: "0", fontSize: "20px", fontWeight: "800", color: SPRED }, text: "New kids this week" }));
      newSec.appendChild(el("p", { style: { margin: "4px 0 0", fontSize: "13px", color: SPGREY, lineHeight: "1.45" }, text: "Kids from West Sectional clubs first seen in the latest bout pass, in a bracket near a Bulldog's weight." }));
      body.appendChild(newSec);
    }

    if (boutOpps.length > 0) {
      var bout = el("details", { style: { background: SPPANEL, border: "1px solid " + SPLINE, borderRadius: "12px", padding: "14px 16px", margin: "0 0 16px" } });
      bout.appendChild(el("summary", { style: { cursor: "pointer" } }, [
        el("h3", { style: { margin: "0", fontSize: "20px", fontWeight: "800", color: SPRED }, text: "Opponents in Flo bouts" }),
        el("p", { style: { margin: "4px 0 0", fontSize: "13px", color: SPGREY, lineHeight: "1.45" }, text: "Every opponent a Bulldog met in the Flo bout pass, with that opponent's result. Clubs on Kyle's regional list or in the West Sectional data are tagged; the rest are bout history only." })
      ]));
      var boutInner = el("div", { style: { marginTop: "12px" } });
      var boutScroll = el("div", { style: { overflowX: "auto", border: "1px solid " + SPLINE, borderRadius: "8px" } });
      var boutTable = el("table", { style: { width: "100%", borderCollapse: "collapse", minWidth: "900px" } });
      var boutHead = el("tr");
      ["Opponent", "Club", "Club status", "Result", "Against", "Event", "Method"].forEach(function (h) {
        boutHead.appendChild(el("th", { style: thStyle, text: h }));
      });
      boutTable.appendChild(el("thead", null, boutHead));
      var boutBody = el("tbody");
      boutOpps.forEach(function (r) {
        var status = el("td", { style: tdStyle });
        if (model.isReg(r[4])) status.appendChild(el("span", { style: Object.assign({}, tagStyle, { background: SPRED, marginLeft: "0" }), text: "Our Regional" }));
        else if (model.clubNameByNorm[spNormClub(r[4])]) status.appendChild(el("span", { style: Object.assign({}, tagStyle, { marginLeft: "0" }), text: "West Sectional" }));
        else status.textContent = "Other";
        boutBody.appendChild(el("tr", null, [
          el("td", { style: Object.assign({}, tdStyle, { fontWeight: "600" }), text: r[3] }),
          el("td", { style: tdStyle, text: r[4] }),
          status,
          el("td", { style: Object.assign({}, tdStyle, { fontWeight: "700" }), text: r[5] === "L" ? "Win" : "Loss" }),
          el("td", { style: tdStyle, text: r[0] }),
          el("td", { style: tdStyle, text: r[2] + " · " + spFmtDate(r[1]) }),
          el("td", { style: tdStyle, text: r[6] + (r[7] ? " " + r[7] : "") })
        ]));
      });
      boutTable.appendChild(boutBody);
      boutScroll.appendChild(boutTable);
      boutInner.appendChild(boutScroll);
      bout.appendChild(boutInner);
      body.appendChild(bout);
    }

    var clubs = el("details", { style: { background: SPPANEL, border: "1px solid " + SPLINE, borderRadius: "12px", padding: "14px 16px", margin: "0 0 16px" } });
    clubs.appendChild(el("summary", { style: { cursor: "pointer" } }, [
      el("h3", { style: { margin: "0", fontSize: "20px", fontWeight: "800", color: SPRED }, text: "Our regional clubs" }),
      el("p", { style: { margin: "4px 0 0", fontSize: "13px", color: SPGREY, lineHeight: "1.45" }, text: regMatched + " of " + model.regional.clubs.length + " clubs on Kyle's list have kids in this data. The rest have none in the matchups yet." })
    ]));
    var clubInner = el("div", { style: { marginTop: "12px" } });
    var clubScroll = el("div", { style: { overflowX: "auto", border: "1px solid " + SPLINE, borderRadius: "8px" } });
    var clubTable = el("table", { style: { width: "100%", borderCollapse: "collapse" } });
    var clubHead = el("tr");
    ["Club on the list", "Matched club", "Kids in data"].forEach(function (c, ci) {
      clubHead.appendChild(el("th", { style: Object.assign({}, thStyle, { textAlign: ci === 2 ? "right" : "left" }), text: c }));
    });
    clubTable.appendChild(el("thead", null, clubHead));
    var clubBody = el("tbody");
    regTable.forEach(function (r) {
      clubBody.appendChild(el("tr", null, [
        el("td", { style: tdStyle, text: r.listed }),
        el("td", { style: tdStyle, text: r.match || "—" }),
        el("td", { style: Object.assign({}, tdStyle, { textAlign: "right" }), text: String(r.kids) })
      ]));
    });
    clubTable.appendChild(clubBody);
    clubScroll.appendChild(clubTable);
    clubInner.appendChild(clubScroll);
    clubs.appendChild(clubInner);
    body.appendChild(clubs);

    body.appendChild(el("p", { style: { margin: "0 0 10px", fontSize: "14px", lineHeight: "1.5", color: "#F4F4F4" }, text: "Up / Down is how far the opponent's weigh-in weight sits from the Bulldog's weight: up means the opponent is heavier, down means lighter, and Same weight means they are at the same weight. The Our Regional badge marks kids from the " + model.regional.clubs.length + " clubs on Kyle's official regional list. No email addresses are kept anywhere on this page." }));

    page.appendChild(body);
    root.appendChild(page);

    if (searchFocus) {
      var again = root.querySelector("[data-search='1']");
      if (again) {
        again.focus();
        try { again.setSelectionRange(searchPos, searchPos); } catch (err) { /* ignore */ }
      }
    }
  }

  function load() {
    var url = "data/projections.json?v=" + Date.now();
    fetch(url, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("Could not load projections data.");
      return res.json();
    }).then(function (data) {
      DATA = data;
      render();
    }).catch(function (err) {
      var root = document.getElementById("root");
      root.textContent = "";
      root.appendChild(el("p", { className: "boot", text: err && err.message ? err.message : "Could not load projections data." }));
    });
  }

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var wide = window.innerWidth >= 700;
      if (wide !== state.wide) {
        state.wide = wide;
        if (DATA) render();
      }
    }, 200);
  });

  load();
})();
