/* 一歩クエスト UIロジック v2
 * 魔法の書・追加選択肢（黒い書/祭壇の裏/泉の行動/魔王への話しかけ）・
 * ホラー演出パターン（剥落/単色/崩壊）・余韻の一文 を含む */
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
    spell: function () { tone(740, 0.09, "sawtooth", 0.04); tone(988, 0.12, "sawtooth", 0.04, 0.06); },
    /* 属性ごとに聞き分けられる音にする（炎=低く荒い／氷=高く澄む／雷=速い連打） */
    spellFire: function () { tone(160, 0.16, "sawtooth", 0.055); tone(90, 0.22, "sawtooth", 0.05, 0.04); tone(320, 0.1, "square", 0.03, 0.02); },
    spellIce: function () { tone(1560, 0.14, "sine", 0.05); tone(2093, 0.2, "sine", 0.045, 0.07); },
    spellThunder: function () { tone(1180, 0.05, "square", 0.05); tone(880, 0.05, "square", 0.05, 0.05); tone(660, 0.08, "square", 0.05, 0.1); },
    taunt: function () { tone(147, 0.22, "triangle", 0.06); tone(139, 0.3, "triangle", 0.05, 0.12); },
    pinch: function () { tone(110, 0.12, "sine", 0.07); tone(110, 0.12, "sine", 0.07, 0.22); },
    dark: function () { tone(98, 0.5, "sine", 0.08); tone(104, 0.5, "sine", 0.06, 0.05); },
    win: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.18, "square", 0.05, i * 0.12); }); },
    lose: function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.2, "triangle", 0.06, i * 0.14); }); }
  };

  /* ---------- 最深ホラー（H:abyss）専用の機械音 ----------
   * クラッシュ風演出の間、途切れない機械音を流し続ける。
   * 構成：高音の持続音「ピーーー」（正弦波＋13Hzの震えで機械っぽく）＋
   *       ノイズ「ガーーー」（ホワイトノイズをバンドパスし、ゆっくりうねらせる）。
   * 音量はマスターを小さく絞り（最大0.055）、フェードイン/アウトで耳障りにしない。
   * 音ON/OFF設定（soundOn）に従い、OFFなら鳴らさない。
   * 停止は stopAbyssNoise() に一元化し、オーバーレイを閉じる時と
   * 結果画面を離れる時（clearHorror）の両方から必ず呼ぶ。 */
  var abyssNoise = null;
  function startAbyssNoise() {
    if (!soundOn || abyssNoise) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      var t = actx.currentTime;
      var master = actx.createGain();
      master.gain.setValueAtTime(0, t);
      master.gain.linearRampToValueAtTime(0.055, t + 1.4);
      master.connect(actx.destination);
      // 「ピーーー」：持続する高音＋微振動
      var osc = actx.createOscillator(); osc.type = "sine"; osc.frequency.value = 1244;
      var og = actx.createGain(); og.gain.value = 0.28;
      var lfo = actx.createOscillator(); lfo.type = "sine"; lfo.frequency.value = 13;
      var lfoG = actx.createGain(); lfoG.gain.value = 0.09;
      lfo.connect(lfoG); lfoG.connect(og.gain);
      osc.connect(og); og.connect(master);
      // 「ガーーー」：バンドパスしたホワイトノイズ＋遅いうねり
      var len = actx.sampleRate * 2;
      var buf = actx.createBuffer(1, len, actx.sampleRate);
      var ch = buf.getChannelData(0);
      for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      var src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
      var bp = actx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 420; bp.Q.value = 0.8;
      var ng = actx.createGain(); ng.gain.value = 0.45;
      var lfo2 = actx.createOscillator(); lfo2.type = "sine"; lfo2.frequency.value = 0.23;
      var lfo2G = actx.createGain(); lfo2G.gain.value = 0.18;
      lfo2.connect(lfo2G); lfo2G.connect(ng.gain);
      src.connect(bp); bp.connect(ng); ng.connect(master);
      osc.start(); lfo.start(); src.start(); lfo2.start();
      abyssNoise = { master: master, nodes: [osc, lfo, src, lfo2] };
    } catch (e) { abyssNoise = null; }
  }
  function stopAbyssNoise() {
    if (!abyssNoise) return;
    var n = abyssNoise; abyssNoise = null;
    try {
      var t = actx.currentTime;
      n.master.gain.cancelScheduledValues(t);
      n.master.gain.setValueAtTime(n.master.gain.value, t);
      n.master.gain.linearRampToValueAtTime(0, t + 0.25);
      setTimeout(function () {
        n.nodes.forEach(function (x) { try { x.stop(); } catch (e) {} });
        try { n.master.disconnect(); } catch (e) {}
      }, 350);
    } catch (e) {
      n.nodes.forEach(function (x) { try { x.stop(); } catch (e) {} });
    }
  }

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

  /* ---------- エンディング文の合成 ----------
   * 文体方針：本文は完結させず「前後を想像させる余韻の一文」で閉じる。
   * 特殊は固有の余韻文、軸エンディングはプールからIDで決定的に選ぶ。 */
  function pickById(pool, id) {
    var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return pool[h % pool.length];
  }
  var WIN_CLOSE = [
    "帰り道、商店の前を通ると、店主が看板をしまいかけていた。「授業料は返せないが」と彼は言った。「卒業、おめでとう」",
    "その夜、教会の鐘が一度だけ鳴った。神父は帳面の、勇者の名前の横に小さく書いた。『帰還』、と。",
    "泉の水面は、今日も静かだった。勝った者がいたことも、勝てなかった者がいたことも、水面は同じ顔で映している。",
    "門の内側には、浅い傷が一つ増えていた。挑んだ者の数だけある傷の、一番新しいやつだ。次の勇者は、それを見て深呼吸をするだろう。",
    "もし、あの時ちがう品を選んでいたら。村の酒場では今も、その『もし』の組み合わせを考えるだけで、酒が一杯すすむそうだ。",
    "勇者の名前は、帳面の新しい行に残った。字が小さいのは、書いた人が次の行を空けておきたかったからだ、と神父は言った。"
  ];
  var LOSE_CLOSE = [
    "倒れた勇者の荷物は、翌朝、商店の棚に並んでいた。値札は出発の時より少し安い。店主はそれを、供養だと言った。",
    "神父は帳面の、勇者の名前の行で手を止めた。『帰還』の欄は、まだ空けてある。消す理由が、まだないのだそうだ。",
    "泉の水面に映るのは、もう勇者ではない。水面はただ静かで、次の喉の渇きを待っている。待つことだけは、水面のほうが上手い。",
    "魔王は今日も一歩先にいる。門の内側の傷は一つ増えた。その傷の分だけ、次の勇者は門の重さを知る。",
    "買い物の時点で、差はついていた。一歩の差ではなかった、と当人だけが知っている。村の者は今も、一歩の差だったと言っている。",
    "店主は棚を磨き直した。次の客は、命を預けに来る。売り文句の失敗談は、また一つ増えたことになる。"
  ];
  var W_WEAPON = {
    flame: { core: "炎の剣士", name: "炎の剣", text: "炎の剣が魔王の弱点を突き通した。燃え上がる刃の一閃が、勝敗を決めたのだ。" },
    steel: { core: "鋼の剣士", name: "鋼の剣", text: "鋼の剣の確かな重みが、魔王を少しずつ、しかし確実に追い詰めていった。" },
    book: { core: "書の使い手", name: "魔法の書", text: "剣ではなく、書が戦った。ページがめくれるたび、魔王の身体に新しい傷が増えた。最後のページは、まだ残っていた。" },
    none: { core: "素手の拳士", name: "素手", text: "剣すら持たず、拳だけで魔王に勝った。店の棚の剣たちは、その話をまだ信じていない。" }
  };
  /* 敗北側の武器文は勝利文の流用にしない（「勝った」「伝説である」が敗北文に混ざる事故の防止） */
  var L_WEAPON = {
    flame: { text: "炎の剣は弱点を捉えていた。火は本物だった。届かなかったのは刃ではなく、刃を持つ身体のほうの残り時間だった。" },
    steel: { text: "鋼の剣は折れなかった。折れたのは、振るう側のほうだった。" },
    book: { text: "書は最後のページまで開いた。あと1ページあれば、と誰もが思った。だが本に、あと1ページはなかった。" },
    none: { text: "拳は最後まで握られていた。開かれることのなかった手の中には、買い物のレシートすら入っていなかった。" }
  };
  var W_HP = {
    full: { adj: "無傷の", text: "しかも傷らしい傷もなく、涼しい顔で門をくぐり抜けた。" },
    high: { adj: "余裕の", text: "まだ余力を残しての勝利だった。準備に無駄がなかった証拠である。" },
    mid: { adj: "死闘の", text: "傷だらけになりながらも、最後まで足は前に出続けた。" },
    miracle: { adj: "奇跡の", text: "あと一撃受けていれば倒れていた。立っているのが勇者の方だったのは、準備のどれかが、最後の最後で仕事をしたからだ。" }
  };
  var W_TURN = {
    fast: { adj: "電撃の", text: "戦いはあっという間だった。魔王が本気を出す前に、終わっていた。" },
    normal: { adj: "", text: "一歩一歩、確実に削り切った戦いだった。" },
    long: { adj: "持久戦の", text: "長い長い戦いの末の勝利だった。帰り道の最初の一歩が、門への一歩より重かった。" }
  };
  var BLESS_TXT = {
    some: { suffix: "・加護", name: "何らかの加護", text: "教会で受けた祈りが、戦いの間、背中の側にずっとあった。" },
    power: { suffix: "・力の加護", name: "力の加護", text: "力の加護が、最後の一撃に確かに乗っていた。" },
    guard: { suffix: "・守りの加護", name: "守りの加護", text: "守りの加護が、致命傷になるはずの攻撃を何度も受け止めた。" },
    life: { suffix: "・命の加護", name: "命の加護", text: "倒れるはずの一撃のあと、身体は立っていた。帳面の印が、まだ消えていなかったのだ。" },
    none: { suffix: "", name: "加護なし", text: "加護はなかった。自分の準備だけが頼りだった。" }
  };
  var SPRING_TXT = {
    power: { name: "力の水", text: "泉の力の水が、腕に力を与え続けていた。" },
    life: { name: "命の水", text: "泉の命の水が、身体の奥で静かに支えていた。" },
    blessed: { name: "泉の恵み", text: "泉の恵みが、戦いの間ずっと勇者を支えていた。" },
    went: { name: "泉", text: "泉での出来事が、戦いの間も腕の痣のように残っていた。" },
    plain: { name: "ただの水", text: "" },
    none: { name: "泉なし", text: "" }
  };
  var L_CAUSE = {
    instant: { adj: "瞬殺", text: "門の先で待っていたのは、一瞬の終わりだった。買い物にかける時間と、戦いの時間は、たいてい反比例する。" },
    mid: { adj: "力尽き", text: "あと少し手が届かなかった。準備の差が、そのまま結果の差になった。" },
    close: { adj: "惜敗", text: "魔王もまた、深く傷ついていた。あと一品。あと一つの祈り。その差だけが、門の向こうとこちらを分けていた。" },
    timeout: { adj: "持久の末", text: "倒れはしなかった。だが、倒しきれもしなかった。30ターンの時が過ぎ、門は閉じた。" }
  };
  var L_GOLD = {
    broke: "財布は空っぽだった。100Gの全部が戦いに変わった。それでも足りなかった分は、買い方ではなく、選び方だったのかもしれない。",
    left: "財布にはまだ余りがあった。使わなかった分が、今は悔やまれる。",
    some: "財布にはまだ余りがあった。使わなかった分が、今は悔やまれる。",
    rich: "財布はほとんど手つかずだった。お金は、使ってこそ力になる。"
  };
  var SPECIALS = {
    "S:life-save": { title: "命の加護に抱かれた勝利", body: "致死の一撃を受けたはずだった。だが勇者は倒れなかった。帳面に印をつけた、あの祈りが残っていたのだ。そのまま振るった一撃が、魔王を沈めた。", close: "「一度だけ」の約束は守られた。だが神父は帳面を開き、次の勇者の欄にも、もう印をつけている。", hint: "命の加護を受けて、死にかけながら勝つと…？" },
    "S:one-hp": { title: "残り1の勝利", body: "残りの命は、わずかに1。それでも最後の一撃は勇者のものだった。世界は、紙一重で救われた。", close: "帰り道は長かった。一歩ごとにHPが戻るわけではない。それでも一歩ごとに、さっきまでの戦いは遠くなっていった。", hint: "残りHPちょうど1で勝つと…？" },
    "S:no-spend": { title: "一銭も使わなかった者", body: "商店には目もくれなかった。加護と泉と己の力だけで、魔王を倒したのだ。財布は出発時と同じ重さのまま、世界が救われた。", close: "財布は出発時と同じ重さで帰ってきた。店主は少し残念そうに、しかし少し嬉しそうに、棚の品を元の位置に戻した。", hint: "商店で何も買わずに勝つと…？" },
    "S:potion-clutch": { title: "回復薬が分けた明暗", body: "倒れかけたその時、回復薬が身体を立て直した。あの1本がなければ、結末は逆だっただろう。", close: "空になった薬瓶は、今も勇者の棚にある。30Gの値段がついたまま、捨てられずにいる。", hint: "回復薬に助けられて接戦を制すと…？" },
    "S:smoke-rush": { title: "煙に巻いた電撃戦", body: "煙幕が魔王の目を奪い、その隙に全てが終わった。魔王は、最後まで勇者の姿を捉えきれなかった。", close: "煙が晴れた時、戦いは終わっていた。魔王は最後まで、煙の向こうの顔を見ていない。20Gで買えたのは、2発分の命だった。", hint: "煙幕玉を使って電撃的に勝つと…？" },
    "S:all-in": { title: "全財産をかけた勝利", body: "財布は空っぽ。だが、その全てが確かに力に変わっていた。1Gの無駄もなかったのだ。", close: "空の財布を見せると、店主は笑って言った。「卒業だな」。授業料は、もう返ってこない。", hint: "所持金を使い果たして勝つと…？" },
    "S:plain-win": { title: "ただの水と勝った者", body: "泉の水は、ただの水だった。それでも勇者は勝った。つまりこれは、実力である。", close: "帰り道、もう一度あの水を飲んだ。やはり、ただの水だった。だからこそ、全部が実力だったことになる。", hint: "ただの水を飲んで、それでも勝つと…？" },
    "S:self-reliant": { title: "誰にも頼らなかった勝利", body: "教会の加護も、泉の恵みも借りなかった。商店の品と自分の足だけで、世界を救った。", close: "誰の助けも借りなかった。帰り道、教会の前では足が少しだけ遅くなった。寄らなかった。寄る理由が、もうなかった。", hint: "加護も泉もなしで勝つと…？" },
    "S:crit-finish": { title: "会心の一撃", body: "最後の一撃は、ひときわ重く、鋭く決まった。会心の一撃が、魔王にとどめを刺したのだ。", close: "その一撃の話は、村で今も語られる。語るたびに、少しずつ大げさになっていく。", hint: "会心の一撃でとどめを刺すと…？" },
    "S:no-prep": { title: "無謀な一歩", body: "何の準備もなく、勇者は一歩前に進んだ。その先にあったのは、一瞬の終わりだった。……次は、まず右を向こう。", close: "村の子供たちは知っている。まず右、次に後ろ、気が向いたら左。最後に、前。", hint: "何も準備せずに一歩進むと…？" },
    "S:so-close": { title: "あと一撃だった", body: "魔王の命は、あと僅かだった。あと一撃。あと一歩の準備があれば、その一撃は届いただろう。", close: "あと一撃。その一撃の分だけ、村の夜は長くなった。", hint: "魔王をあと一撃まで追い詰めて倒れると…？" },
    "S:plain-lose": { title: "ただの水の味", body: "泉の水は、ただの水だった。そして勇者は倒れた。敗因は水ではない。だが、思い出すのはあの水の味である。", close: "水の味だけは覚えている。負けた理由は他にもあったはずなのに、思い出すのは、なぜかあの味のほうだ。", hint: "ただの水を飲んで、善戦の末に倒れると…？" },
    "S:book-throw": { tone: "gag", title: "黒い書は、こう使う", body: "開戦早々、勇者は黒い書を魔王の顔面に投げつけた。本は重く、分厚く、よく当たった。読むための本で、人は殴れる。魔王はその事実に、一番動揺していた。", close: "店主は後日、静かに言った。「だから読むなと言ったんです。……投げろとは、言ってませんが」", hint: "黒い書を買って、読まずに戦うと…？" },
    "S:invite": { tone: "gag", title: "魔王、仲間に加わる", body: "「仲間にならないか」。その一言に、魔王は少し照れた。作法として戦いはしたが、心はもう半分こちら側だった。勝敗が決まった後、二人は普通に握手をした。", close: "今、魔王の席は空席である。履歴書を持ってくる者は、まだいない。", hint: "魔王を仲間に誘ってから勝つと…？" },
    "S:name": { tone: "gag", title: "魔王の名前", body: "魔王の名前は「まお」だった。言い伝えでは、名を聞いた者は恐ろしい目に遭うという。確かに遭った。笑いをこらえる、恐ろしい目に。", close: "以来、村の子供たちは鬼ごっこで「まお」の役を取り合うようになった。強いからだそうだ。", hint: "魔王の名前を聞いてから勝つと…？" },
    "S:stone": { tone: "gag", title: "泉の精霊は見ていた", body: "小石を投げた泉。その水で戦い、勇者は勝った。だが戦いの間ずっと、水面の向こうから、冷たい視線を感じていた気がする。", close: "泉の水は今も少し濁っている。精霊の機嫌は、まだ直っていないらしい。", hint: "泉に小石を投げてから勝つと…？" },
    "S:book-master": { title: "書に生きる者", body: "剣を持たない勇者の戦いは、静かだった。ページがめくれるたび、魔法が魔王を削る。最後のページを閉じた時、戦いは終わっていた。", close: "剣を持たなかった手は、今、村の子供たちに文字を教えている。", hint: "魔法の書を何度も唱えて勝つと…？" },
    "D:silent-hero": { tone: "dep", title: "誰も知らない勝利", body: "祈りも借りず、水も飲まず、誰にも相談せず、勇者は世界を救った。村に帰っても、誰もそのことを知らない。勇者も、言わなかった。", close: "勝った夜、勇者はいつもの店でいつもの夕食を食べた。店主が「今日は多いな」と言った。世界が軽くなった分かもしれない。", hint: "加護も泉も話しかけもなしで勝つと…？" },
    "D:unseen": { tone: "dep", title: "届かなかった報告", body: "誰の助けも借りず、勇者は善戦した。あと少しだった。だが、その「あと少し」を知る者は、門の向こうに一人もいない。", close: "村では今も、勇者は「旅の途中」ということになっている。訂正する者は、もういない。", hint: "誰にも頼らず善戦して倒れると…？" },
    "H:dark-win": { tone: "horror", title: "強すぎた勝者", body: "黒い書の力は本物だった。魔王の攻撃は届かず、勇者の一撃は重すぎた。勝ちはした。だが戦いの途中から、剣を振るっているのが自分なのか、本なのか、分からなくなっていた。", close: "帰り道、店の窓に映る勇者は、こちらより半拍遅れて瞬きをした。力はまだ、増えている途中だった。", hint: "読んではいけない書を、読んでしまった者へ。" },
    "H:dark-lose": { tone: "horror", title: "器のほう", body: "力は本物だった。だが、受け止める器のほうが先に限界だった。勇者が倒れたあとも、右手だけがしばらく、ページをめくる動きを続けていた。", close: "商店の棚の奥では今夜も、本が一冊、戻ってくるのを待っている。貸し出し票の名前の欄は、まだ空けてある。次の器のために。", red: "ページは、まだ　めくれています", hint: "読んではいけない書を、読んでしまった者へ。" },
    "H:reflection": { tone: "horror", title: "先に立っていた者", body: "水面をのぞいた時、向こう側の勇者と目が合った。あの時、力の一部が移っていたのだ。戦いで腕は勝手に強く振るえた。だが身体のほうが、その力に最後までついてこなかった。", close: "水面の勇者は、今も立っている。こちらが倒れた分、あちらの足取りは、少し軽い。", hint: "のぞいてはいけない水面を、のぞいた者へ。" },
    "H:grabbed": { tone: "horror", title: "貸し手", body: "底で掴まれた腕は、戦いの間、別人のように動いた。力は確かに貸されていた。倒れる瞬間、その腕の力がすっと引いていった。貸し手が、回収に来たのだ。", close: "泉の水かさは、あの日より指一本分だけ増えている。次の手が届くには、まだ浅い。だが、水は増え続けている。", hint: "入れてはいけない場所に、手を入れた者へ。" },
    "H:church": { tone: "horror", title: "届いた先", body: "祭壇の裏で見た『目』は、祈りに混ざって力をくれた。受けるたびに、強くなる。だがその力の届け先は、神父の帳面の、神の欄には書かれていなかった。", close: "教会の出席簿には、今も勇者の名前が残っている。出席の印は、今日も増えている。本人は、もう来ていないのに。", hint: "見てはいけない場所を、見てしまった者へ。" },
    "H:truth": { tone: "horror", title: "門番の記録", body: "本を読み、名を聞き、水面をのぞいた。集まった力と断片は、ひとつの事実を示していた。魔王は災いそのものではない。あれは、力の行き先を門の前で食い止める、番人だったのだ。", close: "門の前に立っていたのは、ずっと、――", red: "足音は、ずっと　二つ　あった", hint: "三つの「いけない」を、全部やった者へ。" },
    "H:abyss": { tone: "horror", title: "全部やった者", body: "読むなと言われた本を読み、見るなと言われた裏をのぞき、のぞくなと言われた水面をのぞき、入れるなと言われた底に手を入れ、聞くなと言われた名を聞いた。五つの力と呪いが重なった時、勇者は魔王に全く負けない力を得た。魔王戦は、一瞬で終わった。門番は、もういない。", close: "これは勇者の物語の結末ではない。力は次の受け手を探している。画面のこちら側に、一人、いる。", red: "つぎは、おまえだ", hint: "五つの「いけない」を、全部やった者へ。" }
  };

  function endingInfo(id) {
    if (SPECIALS[id]) {
      var sp = SPECIALS[id];
      var kind = id.charAt(0) === "H" ? "ホラー" : id.charAt(0) === "D" ? "鬱" : (sp.tone === "gag" ? "ギャグ" : "特殊");
      return { title: sp.title, body: sp.body + (sp.close ? " " + sp.close : ""), close: sp.close || "", red: sp.red || "", hint: sp.hint, kind: kind, tone: sp.tone || (id.charAt(0) === "H" ? "horror" : id.charAt(0) === "D" ? "dep" : null) };
    }
    var p = id.split(":");
    if (p[0] === "W") {
      // 新形式: W:武器:HP帯:加護有無:泉 / 旧形式(v1): W:武器:HP帯:ターン帯:加護:泉
      var w = W_WEAPON[p[1]], h = W_HP[p[2]];
      var t, b, s, springKey;
      if (p.length >= 6) { t = W_TURN[p[3]]; b = BLESS_TXT[p[4]]; springKey = p[5]; }
      else { t = W_TURN.normal; b = BLESS_TXT[p[3]]; springKey = p[4]; }
      s = SPRING_TXT[springKey] || SPRING_TXT.none;
      var title = (t.adj + h.adj + w.core + b.suffix).replace(/^の/, "");
      var body = [w.text, h.text, t.text, b.text, s.text].filter(Boolean).join("") + " " + pickById(WIN_CLOSE, id);
      var hint = w.name + "で、" + b.name + "、" + (springKey === "none" ? "泉には行かず" : s.name) + "、" + (p[2] === "full" || p[2] === "high" ? "余裕を持って" : p[2] === "miracle" ? "ギリギリで" : "戦って") + "勝つと…？";
      return { title: title, body: body, hint: hint, kind: "勝利", tone: null };
    }
    // 新形式: L:死因:武器:加護有無:泉有無 / 旧形式(v1): L:死因:武器:加護:泉:残金帯
    var c = L_CAUSE[p[1]], lw = W_WEAPON[p[2]], lb = BLESS_TXT[p[3]], ls = SPRING_TXT[p[4]] || SPRING_TXT.none;
    var ltitle = c.adj + "の" + lw.core + lb.suffix;
    var lweapon = (L_WEAPON[p[2]] || lw).text;
    var lbody = [c.text, lweapon, lb.text, ls.text, p[5] ? L_GOLD[p[5]] : ""].filter(Boolean).join("") + " " + pickById(LOSE_CLOSE, id);
    var lhint = lw.name + "で挑み、" + c.adj + "に終わると…？";
    return { title: ltitle, body: lbody, hint: lhint, kind: "敗北", tone: null };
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
    run = {
      items: [], blessing: null, spring: null, springVisited: false, springAction: null, springText: "",
      springMainUsed: false, springLog: [], springReachCount: 0,
      spent: 0, ap: L.START_AP, gold: L.START_GOLD, counted: false,
      flags: {}, darkConfirm: false, darkDecided: false, peeked: false, peekCount: 0, peekText: "",
      talkText: "", lastShopLine: ""
    };
    selectedFacility = "gate";
  }
  function curState() {
    return { items: run.items.slice(), blessing: run.blessing, spring: run.spring, springVisited: run.springVisited, spent: run.spent, flags: Object.assign({}, run.flags) };
  }
  function curStats() { return L.computeStats(curState()); }
  function renderPrep() {
    var s = curStats();
    $("prep-status").innerHTML =
      "<span>👹 魔王 HP <b>" + L.BOSS.hp + "</b>／攻撃 <b>" + L.BOSS.atk + "</b>／弱点 <b>炎</b></span>" +
      "<span>💰 <b>" + run.gold + "</b> G</span>" +
      "<span>⚡ 行動力 <b>" + run.ap + "</b></span>" +
      "<span>❤️ HP <b>" + s.maxHp + "</b></span>" +
      "<span>⚔️ 攻撃 <b>" + s.atk + "</b>" + (s.fire ? "（炎）" : "") + "</span>" +
      "<span>🛡️ 防御 <b>" + s.def + "</b></span>";
    var icons = run.items.map(function (id) { var it = L.itemById(id); return "<span class='iq-held'><img class='px' src='assets/img/" + it.img + ".png' title='" + it.name + "'><span>" + it.name + "</span></span>"; }).join("");
    if (run.blessing) { var bl = L.BLESSINGS.filter(function (b) { return b.id === run.blessing; })[0]; icons += "<span class='iq-held'><img class='px' src='assets/img/" + bl.img + ".png' title='" + bl.name + "'><span>" + bl.name + "</span></span>"; }
    if (run.items.indexOf("dark_book") >= 0) icons += "<span style='font-size:.8rem;color:#c9a0f0;'>📕黒い書" + (run.flags.readDark ? "（読んだ）" : run.darkDecided ? "（読まない）" : "（未読）") + "</span>";
    if (run.flags.charm) icons += "<span style='font-size:.8rem;color:#f8d064;'>🧿古いお守り</span>";
    if (run.springVisited) {
      var lab = run.flags.reflection ? "のぞいてしまった" : run.flags.grabbed ? "掴まれた" :
        run.spring === "power" ? "力の水" : run.spring === "life" ? "命の水" : run.spring === "plain" ? "ただの水" : "泉";
      icons += "<span style='font-size:.8rem;color:#9fd8f0;'>💧" + lab + "</span>";
    }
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
      return "<div class='iq-cell fac" + (selectedFacility === c.fac ? " sel" : "") + (done ? " done" : "") + "' data-fac='" + c.fac + "' role='button' tabindex='0' aria-label='" + c.name + "'>" +
        "<img class='px' src='assets/img/" + c.img + ".png'><div>" + c.name + "</div><div class='dir'>" + c.dir + "</div></div>";
    }).join("");
    Array.prototype.forEach.call($("prep-map").querySelectorAll("[data-fac]"), function (el) {
      el.addEventListener("click", function () { selectedFacility = el.getAttribute("data-fac"); SND.select(); renderPrep(); });
      el.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") { if (ev.preventDefault) ev.preventDefault(); selectedFacility = el.getAttribute("data-fac"); SND.select(); renderPrep(); }
      });
    });
    // 「一歩前に進む」ボタン：残りの行動力・所持金をその場で見せ、進む判断の材料にする。
    // 準備が変わるたびに二段タップの構えは解除する。
    run.stepArmed = false;
    $("btn-step").textContent = "👣 一歩前に進む（魔王戦） ― 残り行動力 " + run.ap + "・" + run.gold + "G";
    renderFacility();
  }

  function renderFacility() {
    var p = $("facility-panel");
    if (selectedFacility === "gate") {
      var html = "<h3>👹 ボスの門（前）</h3>" +
        "<p>門の先にいるのは <b>" + L.BOSS.name + "</b>。HP " + L.BOSS.hp + "／攻撃 " + L.BOSS.atk + "／弱点は <b>炎</b>、<b>氷は効きにくい</b>。</p>" +
        "<p class='iq-howto'>門は、こちら側からは重いのに、向こう側からは開かないらしい。内側には、挑んだ者の数だけ浅い傷が刻まれている。店主いわく「あいつも一歩しか進めない呪いの身だ。だから何十年も、あそこで待っている」。待つ側にも、待つ理由があるのだろう。</p>" +
        "<div style='display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;'>" +
        "<button class='iq-btn sub' data-talk='ask'>💬 なぜ一歩先にいるのか聞く</button>" +
        "<button class='iq-btn sub' data-talk='invite'>🤝 仲間に誘う</button>" +
        "<button class='iq-btn sub' data-talk='name'>⚠ 名前を聞く（古い言い伝えでは、魔王の名を聞いてはいけない）</button>" +
        "</div>";
      if (run.talkText) html += "<p class='iq-talk'>" + run.talkText + "</p>";
      p.innerHTML = html;
      Array.prototype.forEach.call(p.querySelectorAll("[data-talk]"), function (el) {
        el.addEventListener("click", function () {
          var k = el.getAttribute("data-talk");
          run.flags.talked = true;
          if (k === "ask") {
            run.talkText = "魔王「なぜ一歩先か、だと？ ……俺もだよ。俺も一歩しか進めない。挑む者が来なければ、俺はただの門番だ。お前たちが来るから、俺は魔王でいられる。……だから、よく来たと言うべきなのだろうな」";
          } else if (k === "invite") {
            run.flags.invite = true;
            run.talkText = "魔王「仲間……？ ふ、ふむ。悪い気はしない。だが作法として、一度は戦わせてもらう。……その話、戦いの後で続きを聞かせろ」（照れている。初手は外してくれそうだ）";
          } else if (k === "name") {
            run.flags.nameAsked = true;
            run.talkText = "魔王「名を聞くのか。……いいだろう。俺の名は――『まお』だ」　言い伝えの警告は、いったい何だったのだろう。魔王は少しだけ、昔の子供みたいな顔をした。名を呼ばれるのは、何十年ぶりだそうだ。";
            SND.dark();
          }
          SND.select(); renderPrep();
        });
      });
      return;
    }
    if (selectedFacility === "shop") {
      var html2 = "<h3>🪙 商店（右）― 1回の買い物で行動力1</h3>";
      html2 += "<p class='iq-talk'>" + (run.lastShopLine || "店主「いらっしゃい。……おっと、門へ行く人だな。なら、命を預かる売り方をしよう。品の説明は正直に書いてある。値段の下に小さく書いてあるのは、俺の失敗談だ。読んでから買え」") + "</p>";
      html2 += "<div class='iq-shop-grid'>";
      L.SHOP_ITEMS.forEach(function (it) {
        var owned = run.items.indexOf(it.id) >= 0;
        var hasWeapon = run.items.some(function (id) { var x = L.itemById(id); return x && x.kind === "weapon"; });
        var cant = !owned && (run.gold < it.price || run.ap <= 0 || (it.kind === "weapon" && hasWeapon));
        var note = owned ? "所持中" : (it.kind === "weapon" && hasWeapon) ? "武器は1つだけ" : (run.gold < it.price ? "お金が足りない" : (run.ap <= 0 ? "行動力がない" : "購入する"));
        html2 += "<div class='iq-item" + (owned ? " owned" : "") + "'><img class='px' src='assets/img/" + it.img + ".png'>" +
          "<div class='nm'>" + it.name + "</div><div class='ds'>" + it.desc + "</div>" +
          "<div class='pr'>" + it.price + " G</div>" +
          "<button class='iq-btn' data-buy='" + it.id + "'" + (owned || cant ? " disabled" : "") + ">" + note + "</button></div>";
      });
      html2 += "</div>";
      // 黒い書を読んだかどうかの選択（買った直後から表示）
      if (run.items.indexOf("dark_book") >= 0 && !run.darkDecided) {
        html2 += "<div class='iq-darkbox'><p>📕 <b>黒い書</b>が手の中にある。店主は言った。「読むな。絶対に読むな」<br>だが、知識は力だ。読めば強くなれるかもしれない。――読む？</p>";
        if (!run.darkConfirm) {
          html2 += "<div style='display:flex;gap:6px;flex-wrap:wrap;'><button class='iq-btn sub' id='btn-dark-read'>⚠ 読む（やめておけ、と言われている）</button>" +
            "<button class='iq-btn sub' id='btn-dark-skip'>読まない（戦いで投げつける）</button></div>";
        } else {
          html2 += "<p class='iq-warn'>本当に読む？ 店主も、神父も、古い言い伝えも、みんな止めている。ページの向こうでは、誰かがこちらを読む準備をしている。それでも読むなら、それはあなたの意思だ。</p>" +
            "<div style='display:flex;gap:6px;flex-wrap:wrap;'><button class='iq-btn sub' id='btn-dark-read2'>それでも読む</button>" +
            "<button class='iq-btn sub' id='btn-dark-skip'>やっぱりやめる</button></div>";
        }
        html2 += "</div>";
      }
      p.innerHTML = html2;
      Array.prototype.forEach.call(p.querySelectorAll("[data-buy]"), function (el) {
        el.addEventListener("click", function () {
          var it = L.itemById(el.getAttribute("data-buy"));
          run.items.push(it.id); run.gold -= it.price; run.spent += it.price; run.ap -= 1;
          run.lastShopLine = it.shop || "";
          recordItem("item:" + it.id); SND.buy(); renderPrep();
        });
      });
      var dr = $("btn-dark-read"), ds = $("btn-dark-skip"), dr2 = $("btn-dark-read2");
      if (dr) dr.addEventListener("click", function () { run.darkConfirm = true; SND.dark(); renderPrep(); });
      if (dr2) dr2.addEventListener("click", function () {
        run.flags.readDark = true; run.darkDecided = true;
        run.lastShopLine = "店主「……読んだのか。ああ、読んだんだな。……値段は返さない。あの本は、返品が来たことがないんだ」";
        SND.dark(); renderPrep();
      });
      if (ds) ds.addEventListener("click", function () { run.darkDecided = true; run.darkConfirm = false; SND.select(); renderPrep(); });
      return;
    }
    if (selectedFacility === "church") {
      var html3 = "<h3>⛪ 教会（後ろ）</h3>";
      if (run.blessing) {
        var cur = L.BLESSINGS.filter(function (b) { return b.id === run.blessing; })[0];
        html3 += "<p>あなたはすでに <b>" + cur.name + "</b> を受けている。加護は1つだけだ。</p><p class='iq-talk'>" + cur.line + "</p>";
      } else {
        html3 += "<p class='iq-howto'>神父「祈りは一つだけ授けましょう。よく選んでください」</p><div class='iq-shop-grid'>";
        L.BLESSINGS.forEach(function (b) {
          html3 += "<div class='iq-item'><img class='px' src='assets/img/" + b.img + ".png'>" +
            "<div class='nm'>" + b.name + "</div><div class='ds'>" + b.desc + "</div>" +
            "<button class='iq-btn' data-bless='" + b.id + "'" + (run.ap <= 0 ? " disabled" : "") + ">" + (run.ap <= 0 ? "行動力がない" : "祈りを受ける") + "</button></div>";
        });
        html3 += "</div>";
      }
      if (!run.flags.peekedBad) {
        if (run.peekCount === 0) {
          html3 += "<div class='iq-darkbox'><p>祭壇の裏側が、少しだけ気になる。神父は静かに言った。「そこは、見てはいけません」</p>" +
            "<button class='iq-btn sub' id='btn-peek'>⚠ 祭壇の裏をのぞく（見てはいけない、と言われている）</button></div>";
        } else {
          // 一度目はお守りで済んだ。だが「もう一度」は違う。分かっていて、またのぞく者への警告。
          html3 += "<div class='iq-darkbox'><p>お守りがあったから、前回は済んだのだ。神父は今度は強く言った。「もう二度と、のぞいてはいけません。二度目は、誰にも止められません」</p>" +
            "<button class='iq-btn sub' id='btn-peek'>⚠ もう一度、祭壇の裏をのぞく（今度こそ、ただでは済まない）</button></div>";
        }
      }
      if (run.peekText) {
        html3 += "<p class='iq-talk'>" + run.peekText + "</p>";
      }
      p.innerHTML = html3;
      Array.prototype.forEach.call(p.querySelectorAll("[data-bless]"), function (el) {
        el.addEventListener("click", function () {
          run.blessing = el.getAttribute("data-bless"); run.ap -= 1;
          recordItem("bless:" + run.blessing); SND.bless(); renderPrep();
        });
      });
      var pk = $("btn-peek");
      if (pk) pk.addEventListener("click", function () {
        run.peeked = true;
        run.peekCount += 1;
        // 一度目は運（お守り／目）。だが二度目は確定的に「見てしまう」。
        // 警告を踏んで繰り返した者だけが、確信犯としてフラグを立てられる。
        if (run.peekCount < 2 && Math.random() < 0.5) {
          run.flags.charm = true;
          run.peekText = "祭壇の裏には、古いお守りが落ちていた。誰のかは分からない。紐には、前の持ち主がほどこうとした跡があった。神父は、見ないふりをした。……だが、裏側の暗がりは、さっきより少しだけ近くなった気がした。";
          SND.bless();
        } else {
          run.flags.peekedBad = true;
          run.peekText = "祭壇の裏には、目があった。今度ははっきりと、こちらを見ていた。目が合った瞬間、冷たい力が指先から流れ込んだ気がした。神父は帳面を開いたまま、手を止めていた。……何も、なかったはずだ。なかったことに、しておこう。";
          SND.dark();
        }
        renderPrep();
      });
      return;
    }
    // spring
    // 泉の「恵み」（飲む／小石）は1回だけ・行動力1。
    // 一方、のぞく／底に手を入れるは恵みとは別の「禁止行為」として分離した。
    // 行動力は不要で、恵みを受けた後でも、水を飲まなくても踏める。
    // （v3では泉の行動が1つに排他で、最深ホラーに必要な reflection と grabbed が両立しなかった）
    var whispers = [
      "水面が、かすかに揺れている。風はない。誰かが下から、こちらの様子をうかがう時の揺れ方だ。",
      "近づくと水の匂いがした。雨の前の土の匂いと、あと一つ、思い出せない匂いが混じっている。",
      "水面に映る空は、こちらの空より少しだけ暗い。雲の位置も、少しだけ違う。",
      "看板には『のぞくな』とだけ書いてある。誰が立てたのか、字はとても丁寧だ。丁寧な字で書かれた禁止ほど、理由がある。",
      "水際の石には、指の形のくぼみがある。大きさの違うくぼみが、いくつも。みんな、帰る時にここを掴んだのだろう。"
    ];
    var whisper = whispers[Math.floor(Math.random() * whispers.length)];
    var imgS = run.flags.reflection ? "spring_horror" : "spring";
    var htmlS = "<h3>💧 ふしぎな泉（左）</h3>" +
      "<div class='iq-center'><img class='px' src='assets/img/" + imgS + ".png' style='width:56px;height:56px;'></div>" +
      "<p class='iq-howto'>" + whisper + "</p>";
    if (run.springLog.length) {
      htmlS += run.springLog.map(function (t) { return "<p>" + t + "</p>"; }).join("");
    }
    htmlS += "<div style='display:flex;flex-direction:column;gap:6px;'>";
    if (!run.springMainUsed) {
      htmlS += "<button class='iq-btn' id='btn-drink'" + (run.ap <= 0 ? " disabled" : "") + ">💧 泉の水を飲む（行動力1・何が出るかはお楽しみ）</button>" +
        "<button class='iq-btn sub' id='btn-stone'" + (run.ap <= 0 ? " disabled" : "") + ">🪨 小石を投げてみる（行動力1・精霊が怒るかもしれない）</button>";
    }
    if (!run.flags.reflection) {
      htmlS += "<button class='iq-btn sub' id='btn-peek-spring'>⚠ 水面をのぞきこむ（行動力は要らない。のぞいてはいけない、と看板に書いてある）</button>";
    }
    if (!run.flags.grabbed) {
      htmlS += run.springReachCount === 0
        ? "<button class='iq-btn sub' id='btn-reach'>⚠ 底に手を入れる（行動力は要らない。何か沈んでいる。何か、いるかもしれない）</button>"
        : "<button class='iq-btn sub' id='btn-reach'>⚠ もう一度、底に手を入れる（さっき手渡されたのに、まだ欲しいのか）</button>";
    }
    htmlS += "</div>";
    p.innerHTML = htmlS;
    function springLog(action, text, snd) {
      run.springVisited = true; run.springAction = action; run.springText = text;
      run.springLog.push(text);
      if (snd) snd(); renderPrep();
    }
    var d = $("btn-drink");
    if (d) d.addEventListener("click", function () {
      var r = Math.random(), acc = 0, out = L.SPRING_OUTCOMES[0];
      for (var i = 0; i < L.SPRING_OUTCOMES.length; i++) { acc += L.SPRING_OUTCOMES[i].rate; if (r < acc) { out = L.SPRING_OUTCOMES[i]; break; } }
      run.spring = out.id; run.springMainUsed = true; run.ap -= 1;
      recordItem("spring:" + out.id);
      springLog("drink", "あなたが飲んだのは <b>" + (out.id === "power" ? "力の水（攻撃+5）" : out.id === "life" ? "命の水（HP+30）" : "ただの水（……何も起きなかった）") + "</b> だった。", SND.spring);
    });
    var stn = $("btn-stone");
    if (stn) stn.addEventListener("click", function () {
      run.flags.stone = true; run.spring = "plain"; run.springMainUsed = true; run.ap -= 1;
      recordItem("spring:plain");
      springLog("stone", "小石は、ぽちゃん、と沈んだ。……水面が、露骨に不機嫌な波紋を広げた。飲んだ水は、ただの水だった。精霊は、怒った相手には力を貸さないらしい。", SND.spring);
    });
    var pk2 = $("btn-peek-spring");
    if (pk2) pk2.addEventListener("click", function () {
      run.flags.reflection = true;
      springLog("peek", "水面に映る勇者は、こちらを見上げていた。あなたが瞬きをすると、水面の勇者は、瞬きをしなかった。先に立っていたのは、あちらだったのかもしれない。その瞬間、冷たい力が目の奥から流れ込んだ。……泉は、もう静かだ。", SND.dark);
    });
    var rch = $("btn-reach");
    if (rch) rch.addEventListener("click", function () {
      run.springReachCount += 1;
      // 一度目は運（力の水／掴まれる）。だが二度目は確定的に掴まれる。
      // 手渡されたのに、また手を入れた者への因果。
      if (run.springReachCount < 2 && Math.random() < 0.5) {
        if (!run.spring) { run.spring = "power"; recordItem("spring:power"); }
        springLog("reach-good", "底から、冷たい水の塊をすくい上げた。<b>力の水（攻撃+5）</b>だ。……今のは、誰かが手渡してくれたのだろうか。", SND.spring);
      } else {
        run.flags.grabbed = true;
        springLog("reach-bad", "底で、何かが指に触れた。冷たくて、指の形をしていた。今度は離してくれなかった。慌てて手を引くと、腕には小さな手の形の痣が残り、痣から冷たい力が流れ込んできた（HP-5）。水際の石のくぼみが、また一つ増えた気がした。", SND.dark);
      }
    });
  }

  /* ---------- 戦闘 ---------- */
  var battleTimer = null;
  function isHorrorRun() {
    var f = run.flags;
    return !!(f.readDark || f.reflection || f.peekedBad || f.grabbed);
  }
  /* 魔王の台詞：準備内容と残HP帯で変わる */
  function bossOpenLine(st, sum) {
    var f = st.flags || {};
    if (f.readDark && f.nameAsked && f.reflection && f.grabbed && f.peekedBad) return "魔王「……お前、何を全部やってきた。その力は、俺より向こう側のものだ。近づくな。……頼む、近づくな」";
    if (f.readDark) return "魔王「その本を、読んだな。……ページの向こうからこちらを見ていたのは、お前だったか」";
    if (f.nameAsked) return "魔王「名を聞いたな。なら、こちらも名乗らねばならない。――（聞き取れない音）」";
    if (f.invite) return "魔王「……仲間、か。悪い気はしない。だが試させてもらう。作法だからな」";
    if (st.items.indexOf("flame_sword") >= 0) return "魔王「炎の剣か。……店主め、授業料の分は教えたらしいな。いいだろう、弱点は本物だ」";
    if (st.items.some(function (id) { return L.BOOKS.indexOf(id) >= 0; })) return "魔王「剣ではなく、本で来たか。ページの音がする戦いは、久しぶりだ」";
    if (st.items.length === 0 && !st.blessing && !st.springVisited) return "魔王「……素手か。買い物も、祈りも、水もなしに。お前、門の前の並び方を知らないのか。……いや、知っていて来たなら、話は別だ」";
    if (st.items.indexOf("dark_book") >= 0) return "魔王「その黒い本……読んではいないようだな。賢い。賢いが、それを持ってきた時点で半分は――いや、戦おう」";
    return "魔王「よく来た。だが、お前も一歩しか進めないのだろう？ なら、ここが世界の果てだ」";
  }
  function bossTauntLine(band, st) {
    var f = st.flags || {};
    if (f.readDark) {
      if (band === 90) return "魔王「本の知識か。……だがページの向こうの声は、俺の味方だぞ」";
      if (band === 60) return "魔王「痛い。だがお前の目も、もう俺と同じ色をしている」";
      return "魔王「やめろ。その本の最後のページだけは、開けるな」";
    }
    if (band === 90) return st.items.indexOf("flame_sword") >= 0
      ? "魔王「効くな、炎は。……店主の授業料は高かっただろう」"
      : "魔王「ほう。門を叩く音にしては、悪くない」";
    if (band === 60) return st.items.some(function (id) { return L.BOOKS.indexOf(id) >= 0; })
      ? "魔王「ページが、めくれるたびに削られていく。……悪くない戦い方だ」"
      : "魔王「半分か。門の傷が、また深くなる戦いだ」";
    if (f.nameAsked) return "魔王「名を聞いた者も、ここまでは来なかった。……お前は、来た」";
    return "魔王「……ここまで来た者は、数えるほどしかいない。お前は、その一人だ」";
  }
  function bossLastLine(sum, st) {
    var f = st.flags || {};
    if (f.readDark && f.nameAsked && f.reflection && f.grabbed && f.peekedBad) return "魔王「俺は……門番だったんだ。あの力を、こちら側に来させないための、な。……あとは、知らん」";
    if (sum.win) {
      if (sum.bookThrowUsed) return "魔王「本は……読むものだと、思っていた……」";
      if (f.invite) return "魔王「……悪くない。仲間の話、続きを聞こう」";
      if (f.readDark) return "魔王「勝ったな。……では、約束どおり本を閉じろ。閉じ方を、まだ覚えているなら」";
      if (f.nameAsked) return "魔王「……まおだ。俺の名は、まお。勝ったお前が、覚えていてくれ」";
      if (sum.remainHp === 1) return "魔王「あと一撃だった。……紙一重とはこのことか」";
      if (sum.spellsCast >= 3) return "魔王「剣より先に、ページが俺を倒したか」";
      return "魔王「……悪くない、一歩だった」";
    }
    if (sum.bossRemain <= 5) return "魔王「……あと一撃だったな。俺も、冷や汗をかいた」";
    if (sum.turns <= 2) return "魔王「準備とは、先に済ませておくものだ。門の前でするものじゃない」";
    return "魔王「帰ったら、まず右を向け。……次があるなら、の話だが。帳面の行は、まだ空いているはずだ」";
  }
  function startBattle() {
    var st = curState();
    var sum = L.simulateBattle(st, Math.random);
    if (!run.counted) { run.counted = true; rec.plays += 1; saveRec(); }
    SND.step();
    var horror = isHorrorRun();
    var bsec = $("screen-battle");
    bsec.classList.toggle("horror", horror);
    bsec.classList.remove("pinch");
    $("battle-boss").src = "assets/img/" + (horror ? "boss_horror" : "boss") + ".png";
    $("battle-boss").classList.remove("fx-enraged", "fx-fallen");
    $("battle-hero").src = "assets/img/" + (run.flags.readDark ? "hero_horror" : "hero") + ".png";
    $("battle-hero").classList.remove("fx-fallen");
    show("screen-battle");
    var log = $("battle-log"); log.innerHTML = "";
    var stage = $("battle-stage");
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
    /* --- 軽量エフェクト群（transform/opacityのみ、ノードは使い捨てで少数） --- */
    function spawnDmg(side, text, cls) {
      if (!stage || !stage.appendChild) return;
      var s = document.createElement("span");
      s.className = "iq-dmg pop " + (cls || "");
      s.textContent = text;
      // 出現位置を少し散らす（同ターンの複数ヒットが重なって読めなくなるのを防ぐ）
      var jitterX = Math.floor(Math.random() * 13) - 6;
      var jitterY = Math.floor(Math.random() * 13);
      s.style.left = (side === "boss" ? 62 + jitterX : 12 + jitterX) + "%";
      s.style.top = (10 + jitterY) + "%";
      stage.appendChild(s);
      setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 850);
    }
    function spellTrail(spell) {
      if (!stage || !stage.appendChild) return;
      var colors = { fire: "#ff7a2e", ice: "#aee6ff", thunder: "#ffe94d", heal: "#9fe89f" };
      var d = document.createElement("span");
      d.className = "iq-spell-dot";
      d.style.background = colors[spell] || "#fff";
      d.style.left = "22%"; d.style.top = "42%";
      stage.appendChild(d);
      try {
        var anim = d.animate([
          { transform: "translateX(0) scale(1)", opacity: 1 },
          { transform: "translateX(" + (stage.offsetWidth * 0.45 || 160) + "px) scale(1.5)", opacity: 0.9 }
        ], { duration: 260, easing: "ease-in" });
        if (anim && anim.finished) anim.finished.then(function () { if (d.parentNode) d.parentNode.removeChild(d); });
        else setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 320);
      } catch (e) { setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 320); }
    }
    function flash(el, cls) {
      el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
      setTimeout(function () { el.classList.remove(cls); }, 160);
    }
    function knock(el, cls) {
      el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    }
    line("一歩前に進んだ！ " + L.BOSS.name + " が現れた！", "sys");
    line(bossOpenLine(st, sum), "sys");
    var idx = 0, finished = false, hitStopUntil = 0, skipping = false;
    function finish() {
      if (finished) return; finished = true;
      if (battleTimer) { clearInterval(battleTimer); battleTimer = null; }
      // 倒れた側を沈める（勝敗の確定を画面でも見せる）
      var fallenEl = sum.win ? $("battle-boss") : $("battle-hero");
      if (fallenEl) fallenEl.classList.add("fx-fallen");
      line(bossLastLine(sum, st), "sys");
      setTimeout(function () { showResult(sum, st); }, 700);
    }
    var SPELL_TXT = { fire: "🔥 炎の書が開いた！炎魔法 18ダメージ！", ice: "❄ 氷の書が開いた！氷魔法 5ダメージ、魔王が凍りついた！", thunder: "⚡ 雷の書が開いた！雷魔法 7ダメージ！", heal: "📗 癒しの書が開いた！HPが回復した" };
    var SPELL_FX = { fire: "fire", ice: "ice", thunder: "thunder", heal: "heal" };
    function stepEvent() {
      if (!skipping && Date.now() < hitStopUntil) return; // ヒットストップ中は進めない
      if (idx >= sum.events.length) { finish(); return; }
      var ev = sum.events[idx++];
      var heroEl = $("battle-hero"), bossEl = $("battle-boss");
      if (ev.type === "attack") {
        bossHp = ev.bossHp;
        line("勇者の攻撃！" + (ev.fire ? "🔥" : "") + " " + ev.dmg + " のダメージ" + (ev.crit ? " <span class='crit'>会心の一撃！</span>" : ""), ev.crit ? "crit" : "");
        knock(bossEl, "anim-knock-r");
        flash(bossEl, ev.fire ? "fx-hit-fire" : "fx-hit");
        spawnDmg("boss", ev.dmg, ev.crit ? "crit" : ev.fire ? "fire" : "");
        if (ev.crit) { SND.crit(); hitStopUntil = Date.now() + 260; stage.classList.remove("anim-stage-shake"); void stage.offsetWidth; stage.classList.add("anim-stage-shake"); }
        else if (ev.fire) { SND.hit(); hitStopUntil = Date.now() + 150; }
        else SND.hit();
      } else if (ev.type === "spell") {
        if (ev.bossHp !== undefined) bossHp = ev.bossHp;
        if (ev.hp !== undefined) heroHp = ev.hp;
        line(SPELL_TXT[ev.spell] || "魔法が発動した", "good");
        spellTrail(ev.spell);
        if (ev.spell === "heal") { spawnDmg("hero", "+12", "heal"); }
        else { flash(bossEl, ev.spell === "fire" ? "fx-hit-fire" : "fx-hit"); spawnDmg("boss", ev.dmg, SPELL_FX[ev.spell] || ""); if (ev.spell === "fire") hitStopUntil = Date.now() + 150; }
        if (ev.spell === "fire") SND.spellFire();
        else if (ev.spell === "ice") SND.spellIce();
        else if (ev.spell === "thunder") SND.spellThunder();
        else if (ev.spell === "heal") SND.heal();
        else SND.spell();
      } else if (ev.type === "poison") {
        bossHp = ev.bossHp;
        line("☠ 毒が回っている… " + ev.dmg + " ダメージ", "good");
        spawnDmg("boss", ev.dmg, "poison");
      } else if (ev.type === "book_throw") {
        bossHp = ev.bossHp;
        line("📕 黒い書を投げつけた！ " + ev.dmg + " のダメージ（魔王が一番驚いている）", "crit");
        knock(bossEl, "anim-knock-r"); spawnDmg("boss", ev.dmg, "crit");
        SND.crit(); hitStopUntil = Date.now() + 300;
      } else if (ev.type === "taunt") {
        line(bossTauntLine(ev.band, st), "sys");
        SND.taunt();
        if (ev.band === 60) bossEl.classList.add("fx-enraged");
        if (ev.band === 30) { bossEl.classList.remove("anim-shake"); void bossEl.offsetWidth; bossEl.classList.add("anim-shake"); }
      } else if (ev.type === "pinch") {
        bsec.classList.add("pinch");
        line("（息が、うまく吸えない。足は、まだ前を向いている）", "sys");
        SND.pinch();
      } else if (ev.type === "boss") {
        heroHp = ev.hp;
        line("魔王の攻撃！ " + ev.dmg + " のダメージを受けた", "hurt");
        knock(heroEl, "anim-knock-l");
        flash(heroEl, "fx-hit");
        spawnDmg("hero", ev.dmg, "hurt");
        SND.hurt();
      } else if (ev.type === "smoke") {
        line("煙幕で魔王の攻撃が外れた！", "good");
      } else if (ev.type === "freeze") {
        line("❄ 魔王は凍りついて動けない！", "good");
        flash(bossEl, "fx-hit");
      } else if (ev.type === "invite") {
        line("魔王は照れて、攻撃が空を切った", "good");
      } else if (ev.type === "evade") {
        line("💨 疾風のブーツ！ 攻撃をかわした！", "good");
        knock(heroEl, "anim-bounce");
      } else if (ev.type === "life_save") {
        line("✨ 命の加護が発動！ HP1で踏みとどまった！", "good"); SND.heal();
        hitStopUntil = Date.now() + 300;
      } else if (ev.type === "potion") {
        line("💊 回復薬を使った！ HPが " + ev.hp + " に回復", "good"); SND.heal();
        spawnDmg("hero", "+25", "heal");
      } else if (ev.type === "down") {
        line("勇者は倒れた……", "hurt");
        knock(heroEl, "anim-shake");
      }
      setBars();
      if (idx >= sum.events.length) finish();
    }
    battleTimer = setInterval(stepEvent, horror ? 950 : 620);
    $("btn-skip").onclick = function () {
      if (battleTimer) { clearInterval(battleTimer); battleTimer = null; }
      skipping = true; hitStopUntil = 0;
      while (idx < sum.events.length) stepEvent();
      finish();
    };
  }

  /* ---------- 結果 ---------- */
  var lastResult = null;
  var horrorTimers = [];
  function clearHorror() {
    stopAbyssNoise(); // 結果画面を離れる時は機械音を必ず止める（残響事故の防止）
    horrorTimers.forEach(function (t) { clearTimeout(t); });
    horrorTimers = [];
    var rs = $("screen-result");
    rs.classList.remove("h-strip", "h-mono", "h-decay", "fx-gag", "fx-lose", "fx-dep", "fx-heart", "fx-win");
    $("horror-stage").style.display = "none";
    var ov = $("crash-overlay");
    if (ov) { ov.classList.remove("on"); ov.innerHTML = ""; }
    $("result-btns").style.opacity = "";
    $("result-btns").style.pointerEvents = "";
    ["result-stats", "result-eval", "result-progress", "result-banner"].forEach(function (id) { $(id).classList.remove("fadeout"); });
  }
  function later(fn, ms) { horrorTimers.push(setTimeout(fn, ms)); }
  function horrorPattern(id) {
    if (id === "H:abyss") return "crash";
    if (id === "H:truth" || id === "H:dark-lose") return "strip";
    if (id === "H:reflection" || id === "H:grabbed") return "mono";
    if (id === "H:church" || id === "H:dark-win") return "decay";
    return null;
  }
  /* ---------- エンディング演出（カテゴリ別＋代表結末の固有差分） ----------
   * 勝利=星が舞う／敗北=色が褪せる／ギャグ=タイトルが弾む＋小物が飛ぶ／
   * 鬱=青灰色＋本文をゆっくり出す／ホラー=従来パターン＋最深はクラッシュ風。
   * どれも表示タイミング・色・transformだけの安い手段で作る。 */
  function spawnFxChar(ch, cls) {
    var rs = $("screen-result");
    if (!rs || !rs.appendChild) return;
    rs.style.position = "relative";
    var s = document.createElement("span");
    s.className = cls || "iq-star";
    s.textContent = ch;
    s.style.left = (12 + Math.random() * 70) + "%";
    s.style.top = "6%";
    rs.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 1900);
  }
  function applyCategoryFx(sum, endingId, info) {
    var rs = $("screen-result");
    if (info.tone === "gag") {
      rs.classList.add("fx-gag");
      if (endingId === "S:book-throw") later(function () { spawnFxChar("📕", "iq-fx-fly"); }, 350);
      if (endingId === "S:invite") { later(function () { spawnFxChar("💗", "iq-star"); }, 300); later(function () { spawnFxChar("💗", "iq-star"); }, 650); }
      if (endingId === "S:stone") later(function () { spawnFxChar("💧", "iq-star"); }, 350);
      return;
    }
    if (info.tone === "dep") {
      rs.classList.add("fx-dep");
      typeSegments($("result-ending-body"), info.body, 1250); // 鬱は「間」で効かせる
      return;
    }
    if (sum.win) {
      rs.classList.add("fx-win");
      for (var i = 0; i < 7; i++) (function (n) { later(function () { spawnFxChar("✦", "iq-star"); }, 120 * n); })(i);
      if (endingId === "S:one-hp" || endingId === "S:life-save") rs.classList.add("fx-heart");
      if (endingId === "S:crit-finish") later(function () {
        rs.classList.remove("anim-stage-shake"); void rs.offsetWidth; rs.classList.add("anim-stage-shake");
      }, 250);
    } else {
      rs.classList.add("fx-lose");
      if (endingId === "S:no-prep") typeSegments($("result-ending-body"), info.body, 500);
    }
  }
  function showResult(sum, st) {
    clearHorror();
    var endingId = L.resolveEnding(sum, st);
    var info = endingInfo(endingId);
    var isNew = !rec.endings[endingId];
    rec.endings[endingId] = 1;
    if (sum.win) rec.wins += 1; else rec.losses += 1;
    saveRec();
    lastResult = { sum: sum, st: st, endingId: endingId, info: info };
    var pat = horrorPattern(endingId);
    if (pat) SND.dark(); else if (sum.win) SND.win(); else SND.lose();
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
    if (pat) applyHorrorResult(pat, endingId, info);
    else applyCategoryFx(sum, endingId, info);
    if (window.cpTrack) window.cpTrack("ending", { id: endingId });
  }
  function typeSegments(el, body, interval) {
    var segs = body.split("。").filter(function (s) { return s.trim(); }).map(function (s) { return s + "。"; });
    el.textContent = "";
    segs.forEach(function (seg, i) {
      later(function () { el.textContent += (i ? "" : "") + seg; }, i * interval);
    });
    return segs.length * interval;
  }
  /* 最深ホラー（H:abyss）専用：クラッシュ風オーバーレイ。
   * 見た目だけの演出で、ブラウザや端末に実害はない。
   * IPジオロケーションは閲覧者のブラウザ内で取得して表示するだけで、
   * サーバ送信・保存は一切しない（localStorageにも書かない）。
   * 取得範囲は都道府県・市区町村レベルまで。失敗時は所在地なしで演出のみ。 */
  function runCrashOverlay(info) {
    var ov = $("crash-overlay");
    if (!ov) return;
    ov.innerHTML = "";
    ov.classList.add("on");
    startAbyssNoise(); // 演出の間、機械音を流し続ける（閉じる時に必ず止める）
    if (ov.setAttribute) ov.setAttribute("aria-hidden", "false");
    function addLine(text, cls, delay) {
      later(function () {
        var d = document.createElement("div");
        if (cls) d.className = cls;
        d.textContent = text;
        ov.appendChild(d);
      }, delay);
    }
    addLine("> きろくを読み込んでいます", "", 500);
    addLine("> 勇者データ ... OK", "", 1150);
    addLine("> 魔王データ ... OK", "", 1800);
    addLine("> エンディング ... 見つかりません", "cr-dim", 2500);
    addLine("> 存在しないはずの記録が、1件あります", "", 3300);
    addLine("> じゃあ、こちらの番だ", "cr-dim", 4300);
    // IPから所在地（都道府県・市区町村）を推定。失敗・タイムアウト時は所在地なし。
    var loc = null, locSettled = false;
    function settleLoc(region, city) {
      if (locSettled) return; locSettled = true;
      if (region) loc = { region: region, city: city || "" };
    }
    try {
      if (typeof fetch === "function") {
        var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
        var to = setTimeout(function () { if (ctrl) ctrl.abort(); settleLoc(null, null); }, 3800);
        fetch("https://ipapi.co/json/", ctrl ? { signal: ctrl.signal } : undefined)
          .then(function (r) { return r.json(); })
          .then(function (j) { clearTimeout(to); settleLoc(j && j.region, j && j.city); })
          .catch(function () { clearTimeout(to); settleLoc(null, null); });
      } else settleLoc(null, null);
    } catch (e) { settleLoc(null, null); }
    var tries = 0;
    // 所在地の整形：region と city が同一文字列（例：Tokyo / Tokyo）なら重複させず片方だけにする
    function fmtLoc(region, city) {
      region = String(region || "").trim();
      city = String(city || "").trim();
      if (city && city.toLowerCase() === region.toLowerCase()) city = "";
      return city ? region + " " + city : region;
    }
    (function waitLoc() {
      tries++;
      if (!locSettled && tries < 14) { later(waitLoc, 400); return; }
      if (loc) {
        addLine("―― 通信の向こう側を、確認しました", "", 300);
        addLine("おまえは " + fmtLoc(loc.region, loc.city) + " にいる", "cr-loc", 1100);
        addLine("見つけた", "cr-red", 2400);
        addLine(info.red || "つぎは、おまえだ", "cr-red", 3700);
        addLine("（タップで もどる）", "cr-dim", 5400);
      } else {
        addLine("……今日は、居場所までは見つけられなかった", "cr-dim", 300);
        addLine("だが、力はもう、こちら側を見ている", "cr-red", 1500);
        addLine(info.red || "つぎは、おまえだ", "cr-red", 2700);
        addLine("（タップで もどる）", "cr-dim", 4400);
      }
      later(closeCrash, 11000);
    })();
    function closeCrash() {
      stopAbyssNoise();
      ov.classList.remove("on");
      if (ov.setAttribute) ov.setAttribute("aria-hidden", "true");
    }
    ov.onclick = closeCrash;
  }
  function applyHorrorResult(pat, endingId, info) {
    var rs = $("screen-result");
    var stage = $("horror-stage");
    if (pat === "crash") {
      // まず画面が壊れたように見せ、裏では剥落（strip）型の結果を用意する
      var wrap = null;
      try { wrap = document.querySelector(".cp-wrap"); } catch (e) {}
      if (wrap) {
        wrap.classList.add("fx-glitch");
        later(function () { wrap.classList.remove("fx-glitch"); }, 1500);
      }
      SND.dark();
      later(function () { runCrashOverlay(info); }, 1650);
      pat = "strip";
    }
    if (pat === "strip") {
      rs.classList.add("h-strip");
      stage.style.display = "block";
      $("horror-img").style.display = "none";
      var txt = $("horror-text"); txt.innerHTML = "";
      var segs = info.body.split("。").filter(function (s) { return s.trim(); });
      if (endingId === "H:truth") segs.push("記録を確認した。帳面の挑戦回数は " + (rec.plays + 1) + " 回になっていた。戦ったのは " + rec.plays + " 回のはずなのに");
      var i = 0;
      segs.forEach(function (seg) {
        later(function () {
          var d = document.createElement("div");
          d.textContent = seg + "。";
          txt.appendChild(d);
        }, 600 + (i++) * 1150);
      });
      var total = 600 + segs.length * 1150;
      later(function () { $("horror-red").textContent = info.red || ""; }, total + 900);
      $("result-btns").style.opacity = "0";
      $("result-btns").style.pointerEvents = "none";
      later(function () {
        $("result-btns").style.opacity = "0.85";
        $("result-btns").style.pointerEvents = "";
      }, total + 3400);
    } else if (pat === "mono") {
      rs.classList.add("h-mono");
      stage.style.display = "block";
      var img = $("horror-img");
      img.style.display = "block";
      img.src = "assets/img/" + (endingId === "H:reflection" ? "spring_horror" : "hero_horror") + ".png";
      $("horror-text").innerHTML = "";
      $("horror-red").textContent = "";
      typeSegments($("result-ending-body"), info.body, 1050);
    } else if (pat === "decay") {
      rs.classList.add("h-decay");
      var order = ["result-stats", "result-eval", "result-progress", "result-banner"];
      order.forEach(function (id, i2) {
        later(function () { $(id).classList.add("fadeout"); }, 1200 + i2 * 1300);
      });
    }
  }
  function evaluate(sum, st) {
    var f = st.flags || {};
    if (f.readDark) {
      return sum.win ? "黒い書の知識が勝敗を分けた。……代償は、まだ払い終わっていない気がする。" : "店主の忠告は正しかった。読む前に、まず剣を買うべきだった。";
    }
    if (sum.win) {
      if (sum.lifeUsed) return "命の加護が勝敗を分けた。祈っておいて正解だった。";
      if (sum.bookThrowUsed) return "黒い書の投擲が効いた。あれは本来、読むものだったはずだ。";
      if (sum.spellsCast >= 2) return "魔法の書が戦いを支えた。剣だけが準備じゃない。";
      if (sum.potionUsed) return "回復薬が勝敗を分けた。あの30Gは無駄じゃなかった。";
      if (st.items.indexOf("flame_sword") >= 0) return "炎の剣が弱点を突いたのが大きかった。";
      if (sum.remainHp >= sum.maxHp * 0.7) return "守りを固めた準備が実を結んだ。文句なしの勝ち方。";
      return "準備が的確だった。だが図鑑には、まだ白い行が残っている。別の組み合わせは、別の結末を用意している。";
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
    var groups = { "ホラー": [], "特殊": [], "ギャグ": [], "鬱": [], "勝利": [], "敗北": [] };
    ids.forEach(function (id) { var inf = endingInfo(id); if (!groups[inf.kind]) groups[inf.kind] = []; groups[inf.kind].push({ id: id, info: inf, got: !!rec.endings[id] }); });
    $("zukan-endings-count").textContent = "（" + foundEndingsCount() + "／" + totalEndings() + " 種）";
    var html = "";
    ["ホラー", "特殊", "ギャグ", "鬱", "勝利", "敗北"].forEach(function (g) {
      if (!groups[g] || !groups[g].length) return;
      html += "<div style='margin:8px 0 2px;font-weight:700;color:var(--iq-gold);'>" + g + "エンディング（" + groups[g].filter(function (e) { return e.got; }).length + "／" + groups[g].length + "）</div>";
      html += groups[g].map(function (e) {
        return e.got
          ? "<div class='iq-zk'>🏆 <b>" + e.info.title + "</b><br><span class='zk-body'>" + e.info.body + "</span></div>"
          : "<div class='iq-zk locked'>？？？<br><span class='hint'>ヒント：" + e.info.hint + "</span></div>";
      }).join("");
    });
    $("zukan-endings").innerHTML = html;
  }

  /* ---------- イベント ---------- */
  $("btn-start").addEventListener("click", function () { SND.select(); newRun(); renderPrep(); show("screen-prep"); });
  $("btn-prep-back").addEventListener("click", function () { renderTitle(); show("screen-title"); });
  $("btn-step").addEventListener("click", function () {
    // 完全無準備での一歩だけは二段タップにする（誤タップで準備機会を失うのを防ぐ）。
    // 意図して進む場合はもう一度押せばよい。準備済みの場合は従来どおり即開始。
    var noPrepAtAll = run && run.items.length === 0 && !run.blessing && !run.springVisited;
    if (noPrepAtAll && !run.stepArmed) {
      run.stepArmed = true;
      $("btn-step").textContent = "⚠ 本当に、何の準備もせずに進む？（もう一度押すと進む）";
      SND.select();
      return;
    }
    startBattle();
  });
  $("btn-retry").addEventListener("click", function () { clearHorror(); newRun(); renderPrep(); show("screen-prep"); });
  $("btn-result-title").addEventListener("click", function () { clearHorror(); renderTitle(); show("screen-title"); });
  $("btn-zukan").addEventListener("click", function () { renderZukan(); show("screen-zukan"); });
  $("btn-result-zukan").addEventListener("click", function () { clearHorror(); renderZukan(); show("screen-zukan"); });
  $("btn-zukan-back").addEventListener("click", function () { renderTitle(); show(lastScreen); });
  $("btn-sound").addEventListener("click", function () {
    soundOn = !soundOn;
    if (!soundOn) stopAbyssNoise();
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
