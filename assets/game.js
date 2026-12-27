/* 一歩クエスト UIロジック */
(function () {
  "use strict";
  var L = window.IPPO;
  var CATALOG = window.IPPO_ENDINGS || [];
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- 音（WebAudio合成・軽量） ---------- */
  var soundOn = true;
  try { soundOn = localStorage.getItem("ippo_sound") !== "off"; } catch (e) {}
  var actx = null;
  function tone(freq, dur, type, vol, delay) {
    if (!soundOn) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      var t = actx.currentTime + (delay || 0);
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || "square"; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) {}
  }
  var SND = {
    select: function () { tone(660, 0.07, "square", 0.04); },
    buy: function () { tone(880, 0.08, "square", 0.05); tone(1320, 0.12, "square", 0.05, 0.08); },
    bless: function () { tone(523, 0.12, "triangle", 0.07); tone(659, 0.12, "triangle", 0.07, 0.1); tone(784, 0.2, "triangle", 0.07, 0.2); },
    spring: function () { tone(392, 0.1, "sine", 0.07); tone(587, 0.16, "sine", 0.07, 0.09); },
    step: function () { tone(196, 0.15, "square", 0.06); },
    hit: function () { tone(220, 0.08, "square", 0.06); },
    crit: function () { tone(1180, 0.1, "square", 0.07); tone(1560, 0.14, "square", 0.06, 0.07); },
    hurt: function () { tone(130, 0.14, "sawtooth", 0.06); },
    heal: function () { tone(659, 0.1, "triangle", 0.07); tone(880, 0.16, "triangle", 0.07, 0.09); },
    win: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.18, "square", 0.05, i * 0.12); }); },
    lose: function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.2, "triangle", 0.06, i * 0.14); }); }
  };

  /* ---------- 通算記録 ---------- */
  var REC_KEY = "ippo_records_v1";
  var rec = { plays: 0, wins: 0, losses: 0, endings: {}, items: {} };
  try {
    var raw = localStorage.getItem(REC_KEY);
    if (raw) { var p = JSON.parse(raw); if (p && typeof p === "object") rec = Object.assign(rec, p); }
  } catch (e) {}
  function saveRec() { try { localStorage.setItem(REC_KEY, JSON.stringify(rec)); } catch (e) {} }
  function foundEndingsCount() { return Object.keys(rec.endings).length; }
  function totalEndings() {
    var extra = Object.keys(rec.endings).filter(function (id) { return CATALOG.indexOf(id) < 0; }).length;
    return CATALOG.length + extra;
  }
  function recordItem(key) { if (!rec.items[key]) { rec.items[key] = 1; saveRec(); } }

  /* ---------- エンディング文の合成 ---------- */
  var W_WEAPON = {
    flame: { core: "炎の剣士", name: "炎の剣", text: "炎の剣が魔王の弱点を突き通した。燃え上がる刃の一閃が、勝敗を決めたのだ。" },
    steel: { core: "鋼の剣士", name: "鋼の剣", text: "鋼の剣の確かな重みが、魔王を少しずつ、しかし確実に追い詰めていった。" },
    none: { core: "素手の拳士", name: "素手", text: "剣すら持たず、拳と準備だけで魔王に勝った。もはや伝説である。" }
  };
  var W_HP = {
    full: { adj: "無傷の", text: "しかも傷らしい傷もなく、涼しい顔で門をくぐり抜けた。" },
    high: { adj: "余裕の", text: "まだ余力を残しての勝利だった。準備に無駄がなかった証拠である。" },
    mid: { adj: "死闘の", text: "傷だらけになりながらも、最後まで足は前に出続けた。" },
    miracle: { adj: "奇跡の", text: "あと一撃受けていれば倒れていた。それでも、立っているのは勇者の方だった。" }
  };
  var W_TURN = {
    fast: { adj: "電撃の", text: "戦いはあっという間だった。魔王が本気を出す前に、終わっていた。" },
    normal: { adj: "", text: "一歩一歩、確実に削り切った戦いだった。" },
    long: { adj: "持久戦の", text: "長い長い戦いの末の勝利だった。足が棒のようである。" }
  };
  var BLESS_TXT = {
    power: { suffix: "・力の加護", name: "力の加護", text: "力の加護が、最後の一撃に確かに乗っていた。" },
    guard: { suffix: "・守りの加護", name: "守りの加護", text: "守りの加護が、致命傷になるはずの攻撃を何度も受け止めた。" },
    life: { suffix: "・命の加護", name: "命の加護", text: "命の加護への祈りが、この戦いを静かに支えていた。" },
    none: { suffix: "", name: "加護なし", text: "加護はなかった。自分の準備だけが頼りだった。" }
  };
  var SPRING_TXT = {
    power: { name: "力の水", text: "泉の力の水が、腕に力を与え続けていた。" },
    life: { name: "命の水", text: "泉の命の水が、身体の奥で静かに支えていた。" },
    plain: { name: "ただの水", text: "" },
    none: { name: "泉なし", text: "" }
  };
  var L_CAUSE = {
    instant: { adj: "瞬殺", text: "門の先で待っていたのは、一瞬の終わりだった。準備とは、これほどまでに重い。" },
    mid: { adj: "力尽き", text: "あと少し手が届かなかった。準備の差が、そのまま結果の差になった。" },
    close: { adj: "惜敗", text: "魔王もまた、深く傷ついていた。あと少し、あと一歩の準備があれば――。" },
    timeout: { adj: "持久の末", text: "倒れはしなかった。だが、倒しきれもしなかった。30ターンの時が過ぎ、門は閉じた。" }
  };
  var L_GOLD = {
    broke: "財布は空っぽだった。かけた分の、何かが足りなかったのだ。",
    some: "財布にはまだ余りがあった。使わなかった分が、今は悔やまれる。",
    rich: "財布はほとんど手つかずだった。お金は、使ってこそ力になる。"
  };
  var SPECIALS = {
    "S:life-save": { title: "命の加護に抱かれた勝利", body: "致死の一撃を受けたはずだった。だが勇者は倒れなかった。命の加護が、最後の1点の命を握りしめていたのだ。そのまま振るった一撃が、魔王を沈めた。", hint: "命の加護を受けて、死にかけながら勝つと…？" },
    "S:one-hp": { title: "残り1の勝利", body: "残りの命は、わずかに1。それでも最後の一撃は勇者のものだった。世界は、紙一重で救われた。", hint: "残りHPちょうど1で勝つと…？" },
    "S:no-spend": { title: "一銭も使わなかった者", body: "商店には目もくれなかった。加護と泉と己の力だけで、魔王を倒したのだ。財布は出発時と同じ重さのまま、世界が救われた。", hint: "商店で何も買わずに勝つと…？" },
    "S:potion-clutch": { title: "回復薬が分けた明暗", body: "倒れかけたその時、回復薬が身体を立て直した。あの1本がなければ、結末は逆だっただろう。", hint: "回復薬に助けられて接戦を制すと…？" },
    "S:smoke-rush": { title: "煙に巻いた電撃戦", body: "煙幕が魔王の目を奪い、その隙に全てが終わった。魔王は、最後まで勇者の姿を捉えきれなかった。", hint: "煙幕玉を使って電撃的に勝つと…？" },
    "S:all-in": { title: "全財産をかけた勝利", body: "財布は空っぽ。だが、その全てが確かに力に変わっていた。1Gの無駄もなかったのだ。", hint: "所持金を使い果たして勝つと…？" },
    "S:plain-win": { title: "ただの水と勝った者", body: "泉の水は、ただの水だった。それでも勇者は勝った。つまりこれは、実力である。", hint: "ただの水を飲んで、それでも勝つと…？" },
    "S:self-reliant": { title: "誰にも頼らなかった勝利", body: "教会の加護も、泉の恵みも借りなかった。商店の品と自分の足だけで、世界を救った。", hint: "加護も泉もなしで勝つと…？" },
    "S:crit-finish": { title: "会心の一撃", body: "最後の一撃は、ひときわ重く、鋭く決まった。会心の一撃が、魔王にとどめを刺したのだ。", hint: "会心の一撃でとどめを刺すと…？" },
    "S:no-prep": { title: "無謀な一歩", body: "何の準備もなく、勇者は一歩前に進んだ。その先にあったのは、一瞬の終わりだった。……次は、まず右を向こう。", hint: "何も準備せずに一歩進むと…？" },
    "S:so-close": { title: "あと一撃だった", body: "魔王の命は、あと僅かだった。あと一撃。あと一歩の準備があれば、その一撃は届いただろう。", hint: "魔王をあと一撃まで追い詰めて倒れると…？" },
    "S:plain-lose": { title: "ただの水の味", body: "泉の水は、ただの水だった。そして勇者は倒れた。敗因は水ではない。だが、思い出すのはあの水の味である。", hint: "ただの水を飲んで、善戦の末に倒れると…？" }
  };

  function endingInfo(id) {
    if (SPECIALS[id]) return { title: SPECIALS[id].title, body: SPECIALS[id].body, hint: SPECIALS[id].hint, kind: "特殊" };
    var p = id.split(":");
    if (p[0] === "W") {
      var w = W_WEAPON[p[1]], h = W_HP[p[2]], t = W_TURN[p[3]], b = BLESS_TXT[p[4]], s = SPRING_TXT[p[5]];
      var title = (t.adj + h.adj + w.core + b.suffix).replace(/^の/, "");
      var body = [w.text, h.text, t.text, b.text, s.text].filter(Boolean).join("");
      var hint = w.name + "で、" + b.name + "、" + (p[5] === "none" ? "泉には行かず" : s.name) + "、" + (p[2] === "full" ? "無傷で" : p[2] === "miracle" ? "ギリギリで" : "戦って") + "勝つと…？";
      return { title: title, body: body, hint: hint, kind: "勝利" };
    }
    var c = L_CAUSE[p[1]], lw = W_WEAPON[p[2]], lb = BLESS_TXT[p[3]], ls = SPRING_TXT[p[4]];
    var ltitle = c.adj + "の" + lw.core + lb.suffix;
    var lbody = [c.text, lw.text.replace("勝った", "挑んだ"), lb.text, ls.text, L_GOLD[p[5]]].filter(Boolean).join("");
    var lhint = lw.name + "で挑み、" + c.adj + "に終わると…？";
    return { title: ltitle, body: lbody, hint: lhint, kind: "敗北" };
  }

  /* ---------- 画面遷移 ---------- */
  var lastScreen = "screen-title";
  function show(id) {
    ["screen-title", "screen-prep", "screen-battle", "screen-result", "screen-zukan"].forEach(function (s) {
      $(s).classList.toggle("on", s === id);
    });
    if (id !== "screen-zukan") lastScreen = id;
    window.scrollTo(0, 0);
  }

  /* ---------- 記録表示 ---------- */
  function recordsHTML() {
    return "<span class='iq-rec'>挑戦 <b>" + rec.plays + "</b> 回</span>" +
      "<span class='iq-rec'>世界を救った数 <b>" + rec.wins + "</b></span>" +
      "<span class='iq-rec'>ゲームオーバー <b>" + rec.losses + "</b> 回</span>" +
      "<span class='iq-rec'>エンディング <b>" + foundEndingsCount() + "</b>／" + totalEndings() + " 種</span>";
  }
  function renderTitle() {
    $("title-records").innerHTML = recordsHTML();
    $("howto-total").textContent = CATALOG.length;
    $("btn-sound").textContent = soundOn ? "🔊 音：ON" : "🔇 音：OFF";
  }

  /* ---------- 準備フェーズ ---------- */
  var run = null;
  var selectedFacility = "gate";
  function newRun() {
    run = { items: [], blessing: null, spring: null, springVisited: false, spent: 0, ap: L.START_AP, gold: L.START_GOLD, counted: false };
    selectedFacility = "gate";
  }
  function curStats() {
    return L.computeStats({ items: run.items, blessing: run.blessing, spring: run.spring, springVisited: run.springVisited, spent: run.spent });
  }
  function renderPrep() {
    var s = curStats();
    $("prep-status").innerHTML =
      "<span>💰 <b>" + run.gold + "</b> G</span>" +
      "<span>⚡ 行動力 <b>" + run.ap + "</b></span>" +
      "<span>❤️ HP <b>" + s.maxHp + "</b></span>" +
      "<span>⚔️ 攻撃 <b>" + s.atk + "</b>" + (s.fire ? "（炎）" : "") + "</span>" +
      "<span>🛡️ 防御 <b>" + s.def + "</b></span>";
    var icons = run.items.map(function (id) { var it = L.itemById(id); return "<img class='px' src='assets/img/" + it.img + ".png' title='" + it.name + "'>"; }).join("");
    if (run.blessing) { var bl = L.BLESSINGS.filter(function (b) { return b.id === run.blessing; })[0]; icons += "<img class='px' src='assets/img/" + bl.img + ".png' title='" + bl.name + "'>"; }
    if (run.spring) { icons += "<span style='font-size:.8rem;color:#9fd8f0;'>💧" + (run.spring === "power" ? "力の水" : run.spring === "life" ? "命の水" : "ただの水") + "</span>"; }
    $("prep-items").innerHTML = icons || "<span style='font-size:.8rem;color:#8d84ad;'>まだ何も持っていない</span>";

    var cells = [
      { pos: 0, empty: true }, { pos: 1, fac: "gate", img: "gate", name: "ボスの門", dir: "▲ 前" }, { pos: 2, empty: true },
      { pos: 3, fac: "spring", img: "spring", name: "ふしぎな泉", dir: "◀ 左" },
      { pos: 4, hero: true },
      { pos: 5, fac: "shop", img: "shop", name: "商店", dir: "右 ▶" },
      { pos: 6, empty: true }, { pos: 7, fac: "church", img: "church", name: "教会", dir: "▼ 後ろ" }, { pos: 8, empty: true }
    ];
    $("prep-map").innerHTML = cells.map(function (c) {
      if (c.empty) return "<div class='iq-cell'></div>";
      if (c.hero) return "<div class='iq-cell'><img class='px' src='assets/img/hero.png'><div>あなた</div></div>";
      var done = (c.fac === "church" && run.blessing) || (c.fac === "spring" && run.springVisited);
      return "<div class='iq-cell fac" + (selectedFacility === c.fac ? " sel" : "") + (done ? " done" : "") + "' data-fac='" + c.fac + "' role='button'>" +
        "<img class='px' src='assets/img/" + c.img + ".png'><div>" + c.name + "</div><div class='dir'>" + c.dir + "</div></div>";
    }).join("");
    Array.prototype.forEach.call($("prep-map").querySelectorAll("[data-fac]"), function (el) {
      el.addEventListener("click", function () { selectedFacility = el.getAttribute("data-fac"); SND.select(); renderPrep(); });
    });
    renderFacility();
  }

  function renderFacility() {
    var p = $("facility-panel");
    if (selectedFacility === "gate") {
      p.innerHTML = "<h3>👹 ボスの門（前）</h3>" +
        "<p>門の先にいるのは <b>" + L.BOSS.name + "</b>。HP " + L.BOSS.hp + "／攻撃 " + L.BOSS.atk + "／弱点は <b>炎</b>。</p>" +
        "<p class='iq-howto'>準備ができたら、下のボタンで一歩前に進もう。まだなら、周りの施設を回って準備を整えること。</p>";
      return;
    }
    if (selectedFacility === "shop") {
      var html = "<h3>🪙 商店（右）― 1回の買い物で行動力1</h3><div class='iq-shop-grid'>";
      L.SHOP_ITEMS.forEach(function (it) {
        var owned = run.items.indexOf(it.id) >= 0;
        var hasWeapon = run.items.some(function (id) { var x = L.itemById(id); return x && x.kind === "weapon"; });
        var cant = !owned && (run.gold < it.price || run.ap <= 0 || (it.kind === "weapon" && hasWeapon));
        var note = owned ? "所持中" : (it.kind === "weapon" && hasWeapon) ? "武器は1つだけ" : (run.gold < it.price ? "お金が足りない" : (run.ap <= 0 ? "行動力がない" : "購入する"));
        html += "<div class='iq-item" + (owned ? " owned" : "") + "'><img class='px' src='assets/img/" + it.img + ".png'>" +
          "<div class='nm'>" + it.name + "</div><div class='ds'>" + it.desc + "</div>" +
          "<div class='pr'>" + it.price + " G</div>" +
          "<button class='iq-btn' data-buy='" + it.id + "'" + (owned || cant ? " disabled" : "") + ">" + note + "</button></div>";
      });
      p.innerHTML = html + "</div>";
      Array.prototype.forEach.call(p.querySelectorAll("[data-buy]"), function (el) {
        el.addEventListener("click", function () {
          var it = L.itemById(el.getAttribute("data-buy"));
          run.items.push(it.id); run.gold -= it.price; run.spent += it.price; run.ap -= 1;
          recordItem("item:" + it.id); SND.buy(); renderPrep();
        });
      });
      return;
    }
    if (selectedFacility === "church") {
      if (run.blessing) {
        var cur = L.BLESSINGS.filter(function (b) { return b.id === run.blessing; })[0];
        p.innerHTML = "<h3>⛪ 教会（後ろ）</h3><p>あなたはすでに <b>" + cur.name + "</b> を受けている。加護は1つだけだ。</p>";
        return;
      }
      var html2 = "<h3>⛪ 教会（後ろ）― 加護は1つだけ・行動力1</h3><div class='iq-shop-grid'>";
      L.BLESSINGS.forEach(function (b) {
        html2 += "<div class='iq-item'><img class='px' src='assets/img/" + b.img + ".png'>" +
          "<div class='nm'>" + b.name + "</div><div class='ds'>" + b.desc + "</div>" +
          "<button class='iq-btn' data-bless='" + b.id + "'" + (run.ap <= 0 ? " disabled" : "") + ">" + (run.ap <= 0 ? "行動力がない" : "祈りを受ける") + "</button></div>";
      });
      p.innerHTML = html2 + "</div>";
      Array.prototype.forEach.call(p.querySelectorAll("[data-bless]"), function (el) {
        el.addEventListener("click", function () {
          run.blessing = el.getAttribute("data-bless"); run.ap -= 1;
          recordItem("bless:" + run.blessing); SND.bless(); renderPrep();
        });
      });
      return;
    }
    // spring
    if (run.springVisited) {
      var res = run.spring === "power" ? "力の水（攻撃+5）" : run.spring === "life" ? "命の水（HP+30）" : "ただの水（……何も起きなかった）";
      p.innerHTML = "<h3>💧 ふしぎな泉（左）</h3><p>あなたが飲んだのは <b>" + res + "</b> だった。泉はもう静かだ。</p>";
      return;
    }
    p.innerHTML = "<h3>💧 ふしぎな泉（左）― 行動力1・ギャンブル</h3>" +
      "<p>何が出るかは飲んでみるまで分からない。力の水か、命の水か、それとも……ただの水か。無料だが、行動力は使う。</p>" +
      "<button class='iq-btn' id='btn-drink'" + (run.ap <= 0 ? " disabled" : "") + ">💧 泉の水を飲む</button>";
    var d = $("btn-drink");
    if (d) d.addEventListener("click", function () {
      var r = Math.random(), acc = 0, out = L.SPRING_OUTCOMES[0];
      for (var i = 0; i < L.SPRING_OUTCOMES.length; i++) { acc += L.SPRING_OUTCOMES[i].rate; if (r < acc) { out = L.SPRING_OUTCOMES[i]; break; } }
      run.spring = out.id; run.springVisited = true; run.ap -= 1;
      recordItem("spring:" + out.id); SND.spring(); renderPrep();
    });
  }

  /* ---------- 戦闘 ---------- */
  var battleTimer = null;
  function startBattle() {
    var st = { items: run.items.slice(), blessing: run.blessing, spring: run.spring, springVisited: run.springVisited, spent: run.spent };
    var sum = L.simulateBattle(st, Math.random);
    if (!run.counted) { run.counted = true; rec.plays += 1; saveRec(); }
    SND.step();
    show("screen-battle");
    var log = $("battle-log"); log.innerHTML = "";
    var heroHp = sum.maxHp, bossHp = L.BOSS.hp;
    function setBars() {
      $("battle-hero-hp").textContent = heroHp;
      $("battle-boss-hp").textContent = bossHp;
      $("battle-hero-bar").style.width = Math.max(0, heroHp / sum.maxHp * 100) + "%";
      $("battle-boss-bar").style.width = Math.max(0, bossHp / L.BOSS.hp * 100) + "%";
    }
    setBars();
    function line(html, cls) {
      var div = document.createElement("div");
      if (cls) div.className = cls;
      div.innerHTML = html;
      log.appendChild(div); log.scrollTop = log.scrollHeight;
    }
    line("一歩前に進んだ！ " + L.BOSS.name + " が現れた！", "sys");
    var idx = 0, finished = false;
    function finish() {
      if (finished) return; finished = true;
      if (battleTimer) { clearInterval(battleTimer); battleTimer = null; }
      setTimeout(function () { showResult(sum, st); }, 700);
    }
    function stepEvent() {
      if (idx >= sum.events.length) { finish(); return; }
      var ev = sum.events[idx++];
      var heroEl = $("battle-hero"), bossEl = $("battle-boss");
      if (ev.type === "attack") {
        bossHp = ev.bossHp;
        line("勇者の攻撃！" + (ev.fire ? "🔥" : "") + " " + ev.dmg + " のダメージ" + (ev.crit ? " <span class='crit'>会心の一撃！</span>" : ""), ev.crit ? "crit" : "");
        bossEl.classList.remove("anim-shake"); void bossEl.offsetWidth; bossEl.classList.add("anim-shake");
        if (ev.crit) SND.crit(); else SND.hit();
      } else if (ev.type === "boss") {
        heroHp = ev.hp;
        line("魔王の攻撃！ " + ev.dmg + " のダメージを受けた", "hurt");
        heroEl.classList.remove("anim-shake"); void heroEl.offsetWidth; heroEl.classList.add("anim-shake");
        SND.hurt();
      } else if (ev.type === "smoke") {
        line("煙幕で魔王の攻撃が外れた！", "good");
      } else if (ev.type === "life_save") {
        line("✨ 命の加護が発動！ HP1で踏みとどまった！", "good"); SND.heal();
      } else if (ev.type === "potion") {
        line("💊 回復薬を使った！ HPが " + ev.hp + " に回復", "good"); SND.heal();
      } else if (ev.type === "down") {
        line("勇者は倒れた……", "hurt");
      }
      setBars();
      if (idx >= sum.events.length) finish();
    }
    battleTimer = setInterval(stepEvent, 620);
    $("btn-skip").onclick = function () {
      if (battleTimer) { clearInterval(battleTimer); battleTimer = null; }
      while (idx < sum.events.length) stepEvent();
      finish();
    };
  }

  /* ---------- 結果 ---------- */
  var lastResult = null;
  function showResult(sum, st) {
    var endingId = L.resolveEnding(sum, st);
    var info = endingInfo(endingId);
    var isNew = !rec.endings[endingId];
    rec.endings[endingId] = 1;
    if (sum.win) rec.wins += 1; else rec.losses += 1;
    saveRec();
    lastResult = { sum: sum, st: st, endingId: endingId, info: info };
    if (sum.win) SND.win(); else SND.lose();
    $("result-banner").textContent = sum.win ? "🎉 魔王を倒した！世界は救われた" : "💀 ゲームオーバー";
    $("result-ending-title").innerHTML = "「" + info.title + "」" + (isNew ? "<span class='iq-new'>NEW!</span>" : "");
    $("result-ending-body").textContent = info.body;
    $("result-eval").innerHTML = "🧭 準備の評価：" + evaluate(sum, st);
    $("result-stats").innerHTML =
      "<span class='iq-rec'>与えたダメージ <b>" + sum.totalDealt + "</b></span>" +
      "<span class='iq-rec'>魔王の残りHP <b>" + sum.bossRemain + "</b></span>" +
      "<span class='iq-rec'>ターン数 <b>" + sum.turns + "</b></span>" +
      "<span class='iq-rec'>残りHP <b>" + sum.remainHp + "</b>／" + sum.maxHp + "</span>";
    $("result-progress").textContent = "エンディング図鑑：" + foundEndingsCount() + "／" + totalEndings() + " 種" + (isNew ? "（新しい結末を発見！）" : "");
    $("share-msg").textContent = "";
    show("screen-result");
    if (window.cpTrack) window.cpTrack("ending", { id: endingId });
  }
  function evaluate(sum, st) {
    if (sum.win) {
      if (sum.lifeUsed) return "命の加護が勝敗を分けた。祈っておいて正解だった。";
      if (sum.potionUsed) return "回復薬が勝敗を分けた。あの30Gは無駄じゃなかった。";
      if (st.items.indexOf("flame_sword") >= 0) return "炎の剣が弱点を突いたのが大きかった。";
      if (sum.remainHp >= sum.maxHp * 0.7) return "守りを固めた準備が実を結んだ。文句なしの勝ち方。";
      return "準備が的確だった。次は別の組み合わせで別の結末を探してみよう。";
    }
    if (sum.bossRemain <= 20) return "あと少しで火力が足りなかった。炎の剣・力の加護・力の粉あたりを足してみよう。";
    if (sum.turns <= 3) return "防御が足りなかった。革の盾・鉄の鎧・守りの加護で受けを固めよう。";
    if (!st.springVisited) return "左の泉、まだ試していない。タダ（行動力だけ）で化けるかもしれない。";
    if (!st.blessing) return "教会の加護を受けていない。1つだけで戦いぶりが変わる。";
    return "組み合わせを変えてみよう。同じ準備では、だいたい同じ結末になる。";
  }

  /* ---------- 図鑑 ---------- */
  var ITEM_CATALOG = [];
  L.SHOP_ITEMS.forEach(function (it) { ITEM_CATALOG.push({ key: "item:" + it.id, name: it.name, img: it.img, desc: it.desc }); });
  L.BLESSINGS.forEach(function (b) { ITEM_CATALOG.push({ key: "bless:" + b.id, name: b.name + "（加護）", img: b.img, desc: b.desc }); });
  L.SPRING_OUTCOMES.forEach(function (o) { ITEM_CATALOG.push({ key: "spring:" + o.id, name: o.name + "（泉）", img: "spring", desc: o.desc }); });

  function renderZukan() {
    $("zukan-records").innerHTML = recordsHTML();
    var gotItems = ITEM_CATALOG.filter(function (c) { return rec.items[c.key]; }).length;
    $("zukan-items-count").textContent = "（" + gotItems + "／" + ITEM_CATALOG.length + "）";
    $("zukan-items").innerHTML = ITEM_CATALOG.map(function (c) {
      var got = !!rec.items[c.key];
      return "<div class='iq-zk" + (got ? "" : " locked") + "'><img class='px' src='assets/img/" + c.img + ".png'>" +
        (got ? "<b>" + c.name + "</b> ― " + c.desc : "？？？ <span class='hint'>まだ手に入れたことがない</span>") + "</div>";
    }).join("");
    var ids = CATALOG.slice();
    Object.keys(rec.endings).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    var groups = { "勝利": [], "敗北": [], "特殊": [] };
    ids.forEach(function (id) { var inf = endingInfo(id); groups[inf.kind].push({ id: id, info: inf, got: !!rec.endings[id] }); });
    $("zukan-endings-count").textContent = "（" + foundEndingsCount() + "／" + totalEndings() + " 種）";
    var html = "";
    ["特殊", "勝利", "敗北"].forEach(function (g) {
      if (!groups[g].length) return;
      html += "<div style='margin:8px 0 2px;font-weight:700;color:var(--iq-gold);'>" + g + "エンディング（" + groups[g].filter(function (e) { return e.got; }).length + "／" + groups[g].length + "）</div>";
      html += groups[g].map(function (e) {
        return e.got
          ? "<div class='iq-zk'>🏆 <b>" + e.info.title + "</b></div>"
          : "<div class='iq-zk locked'>？？？<br><span class='hint'>ヒント：" + e.info.hint + "</span></div>";
      }).join("");
    });
    $("zukan-endings").innerHTML = html;
  }

  /* ---------- イベント ---------- */
  $("btn-start").addEventListener("click", function () { SND.select(); newRun(); renderPrep(); show("screen-prep"); });
  $("btn-prep-back").addEventListener("click", function () { renderTitle(); show("screen-title"); });
  $("btn-step").addEventListener("click", startBattle);
  $("btn-retry").addEventListener("click", function () { newRun(); renderPrep(); show("screen-prep"); });
  $("btn-result-title").addEventListener("click", function () { renderTitle(); show("screen-title"); });
  $("btn-zukan").addEventListener("click", function () { renderZukan(); show("screen-zukan"); });
  $("btn-result-zukan").addEventListener("click", function () { renderZukan(); show("screen-zukan"); });
  $("btn-zukan-back").addEventListener("click", function () { renderTitle(); show(lastScreen); });
  $("btn-sound").addEventListener("click", function () {
    soundOn = !soundOn;
    try { localStorage.setItem("ippo_sound", soundOn ? "on" : "off"); } catch (e) {}
    renderTitle(); if (soundOn) SND.select();
  });
  $("btn-share").addEventListener("click", function () {
    if (!lastResult) return;
    var r = lastResult;
    var text = "【一歩クエスト】" + (r.sum.win ? "魔王を倒して" : "魔王に倒れて") + "「" + r.info.title + "」エンド到達！" +
      "（エンディング " + foundEndingsCount() + "／" + totalEndings() + " 種）" +
      " 与ダメージ" + r.sum.totalDealt + "／" + r.sum.turns + "ターン https://shimokei.github.io/ippo-quest/ #一歩クエスト";
    function done() { $("share-msg").textContent = "コピーしました！"; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { $("share-msg").textContent = text; }
      document.body.removeChild(ta);
    }
  });

  renderTitle();
})();
