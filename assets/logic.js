/* 一歩クエスト 共通ロジック（ブラウザ / シミュレーション共用）
 * 戦闘シミュレーションとエンディング判定はここに集約し、
 * 図鑑カタログ生成（総当たり）と同じコードで検証する。
 * v2: 魔法の書・追加アイテム・黒い書・追加選択肢フラグ・ホラー分岐・エンディング軸の統合 */
(function (global) {
  "use strict";

  var BOSS = { name: "一歩先の魔王", hp: 120, atk: 8, def: 2, weak: "炎", resist: "氷" };
  var BASE = { hp: 30, atk: 5, def: 1 };
  var START_GOLD = 100;
  var START_AP = 3;
  var MAX_TURNS = 30;

  /* 店主は元・冒険者。売り文句には昔の自分の失敗談が混じる。
   * 神父は帳面をつけている。祈りには、前の勇者たちの気配が混じる。 */
  var SHOP_ITEMS = [
    { id: "flame_sword", name: "炎の剣", img: "sword_flame", price: 80, kind: "weapon", desc: "攻撃+5・炎属性（魔王の弱点を突く：与ダメージ1.5倍）", shop: "店主「あいつの弱点は炎だ。俺が若い頃、それを知らずに3回挑んで、3回とも担がれて帰ってきた。80Gのうち半分は剣の値段で、半分はその話の授業料だ」" },
    { id: "steel_sword", name: "鋼の剣", img: "sword_steel", price: 60, kind: "weapon", desc: "攻撃+7（純粋な火力）", shop: "店主「迷ったら鋼だ。俺の初代の相棒も鋼だった。2代目も鋼だった。3代目は泉の底にある。……聞くなと言ったのに、もう半分話したな」" },
    { id: "shield", name: "革の盾", img: "shield", price: 40, kind: "gear", desc: "防御+3", shop: "店主「革は軽い。逃げる時も邪魔にならない。俺はこの盾を抱えて3里逃げて、生きて帰った。傷跡は今も残ってる。盾のほうの話だ」" },
    { id: "armor", name: "鉄の鎧", img: "armor", price: 70, kind: "gear", desc: "防御+5、HP+10", shop: "店主「重いぞ。試着はタダだ、着てみな。……ほら、立つのに手が要るだろう。門の前で転んだ時、その重さが下敷きになるか、踏ん張りになるかは、あんた次第だ」" },
    { id: "book_fire", name: "炎の書", img: "book_fire", price: 35, kind: "book", desc: "魔法の書：3ターンごとに炎魔法（防御無視・弱点で18ダメージ）", shop: "店主「ページが勝手にめくれて、勝手に唱える。あんたは立ってればいい。……ただし、めくる速さは本が決める。焦っても、ページは飛ばせない」" },
    { id: "book_ice", name: "氷の書", img: "book_ice", price: 35, kind: "book", desc: "魔法の書：4ターンごとに氷魔法（魔王は氷に強く5ダメージ）＋魔王の次の攻撃を凍結させて外す", shop: "店主「あいつは氷じゃ傷つかない。だが凍れば止まる。止まった一呼吸の間に、薬でも剣でも、次の手を打てる。氷の仕事は、時間を買うことだ」" },
    { id: "book_thunder", name: "雷の書", img: "book_thunder", price: 40, kind: "book", desc: "魔法の書：2ターンごとに雷魔法（防御無視7ダメージ・よく回る）", shop: "店主「7ずつ、7ずつ削る本だ。地味だろう。だが俺の帳簿じゃ、派手な一撃より、こういう確かな数字のほうが、最後まで残ってる」" },
    { id: "book_heal", name: "癒しの書", img: "book_heal", price: 45, kind: "book", desc: "魔法の書：4ターンごとに回復魔法（HP+12）", shop: "店主「倒れなきゃ負けじゃない。現役の頃、俺はこの本のおかげで、負け戦を11ターン粘った。勝ちはしなかった。だが、帰っては来られた」" },
    { id: "potion", name: "回復薬", img: "potion", price: 30, kind: "consumable", desc: "戦闘中、HPが35%以下になった時に自動で使いHP+25", shop: "店主「ピンチで勝手に効く。飲む暇もない戦いだからな。味は苦い。苦さで意識が戻る分まで計算済みだ。……たぶん」" },
    { id: "smoke", name: "煙幕玉", img: "smoke", price: 20, kind: "consumable", desc: "戦闘開始時、魔王の最初の2回の攻撃が必ず外れる", shop: "店主「出だしの2発を消せる品だ。俺は若い頃、これをケチって初手で片腕をやられた。20Gと片腕、どっちが高いかは分かるだろう」" },
    { id: "powder", name: "力の粉", img: "powder", price: 25, kind: "consumable", desc: "攻撃+3（安くて確実な火力底上げ）", shop: "店主「地味？ ああ地味だ。だが地味なもんほど裏切らない。あと3、あと3と積んだ奴が、だいたい最後まで立ってる」" },
    { id: "poison", name: "毒の小瓶", img: "poison", price: 25, kind: "consumable", desc: "戦闘中5ターン、ターンのはじめに魔王へ3ダメージ（防御無視）", shop: "店主「卑怯？ 門の向こうで何十年も待ち構えてる奴に言え。……俺は現役の頃、意地で使わなかった。あの時の傷を見るたび、今でも思う。使えばよかった、と」" },
    { id: "boots", name: "疾風のブーツ", img: "boots", price: 30, kind: "gear", desc: "魔王の攻撃を15%の確率で回避する", shop: "店主「当たらなきゃ痛くない。運任せに見えるだろうが、現役の頃の俺の回避率は、だいたいこのブーツの数字どおりだった。当たる時は当たる。それでも、履く」" },
    { id: "dark_book", name: "黒い書", img: "book_dark", price: 10, kind: "special", desc: "⚠ 棚の奥にあった怪しい書。店主が「それだけはやめておけ」と止める。買うと『読む／読まない』を選べる", shop: "店主「……それに触るなと言ったはずだ。値札の10Gは、前に持ってた奴が勝手に付けた値段だ。あいつはもう、値段を付け替えに来られない」" }
  ];

  var BLESSINGS = [
    { id: "power", name: "力の加護", img: "bless_power", desc: "攻撃+4", line: "神父「力を授けます。帳面には、あなたの名前を太字で書きました。……力の加護を選んだ人は字が大きい。だいたい、書き足す欄が要るもので」" },
    { id: "guard", name: "守りの加護", img: "shield", desc: "防御+3、HP+20", line: "神父「守りの祈りは、地味です。でも私の帳面で、名前の横に『帰還』と書けた回数が一番多いのは、いつも守りを選んだ人たちです」" },
    { id: "life", name: "命の加護", img: "bless_life", desc: "戦闘中1回だけ、致死ダメージをHP1で耐える", line: "神父「一度だけ、引き戻します。帳面の、この欄に印をつけました。……この印をつけたのは、あなたで14人目です。消しに来た人は、まだ一人もいません」" }
  ];

  // 泉の結果（確率つき）。id は記録・エンディング分岐に使う
  var SPRING_OUTCOMES = [
    { id: "power", name: "力の水", rate: 0.5, desc: "攻撃+5" },
    { id: "life", name: "命の水", rate: 0.3, desc: "HP+30" },
    { id: "plain", name: "ただの水", rate: 0.2, desc: "……ただの水だった。" }
  ];

  var BOOKS = ["book_fire", "book_ice", "book_thunder", "book_heal"];

  function itemById(id) {
    for (var i = 0; i < SHOP_ITEMS.length; i++) if (SHOP_ITEMS[i].id === id) return SHOP_ITEMS[i];
    return null;
  }
  function hasBook(st) {
    return BOOKS.some(function (id) { return st.items.indexOf(id) >= 0; });
  }

  // 準備状態 st = { items:[itemId...], blessing:id|null, spring:'power'|'life'|'plain'|null,
  //                springVisited:bool, spent:int,
  //                flags:{ talked, invite, nameAsked, reflection, stone, grabbed, peekedBad, readDark } }
  function computeStats(st) {
    var atk = BASE.atk, def = BASE.def, maxHp = BASE.hp, fire = false;
    var flags = st.flags || {};
    var has = function (id) { return st.items.indexOf(id) >= 0; };
    if (has("flame_sword")) { atk += 5; fire = true; }
    if (has("steel_sword")) { atk += 7; }
    if (has("shield")) def += 3;
    if (has("armor")) { def += 5; maxHp += 10; }
    if (has("powder")) atk += 3;
    if (flags.charm) def += 1; // 教会で拾った古いお守り
    if (flags.readDark) atk += 3; // 黒い書の知識（ただし魔王も強くなる）
    // 五つの「いけないこと」を全部踏むと、呪われた力が完成する。
    // 魔王に全く負けない力：戦いは成立せず、一撃で終わる。
    if (flags.readDark && flags.nameAsked && flags.reflection && flags.grabbed && flags.peekedBad) atk += 999;
    if (st.blessing === "power") atk += 4;
    if (st.blessing === "guard") { def += 3; maxHp += 20; }
    if (st.spring === "power") atk += 5;
    if (st.spring === "life") maxHp += 30;
    if (flags.grabbed) maxHp -= 5; // 泉で何かに掴まれた
    return {
      atk: atk, def: def, maxHp: Math.max(10, maxHp), fire: fire,
      potion: has("potion"), smoke: has("smoke"),
      poison: has("poison"), boots: has("boots"),
      darkBook: has("dark_book"),
      books: BOOKS.filter(function (id) { return has(id); }),
      lifeBlessing: st.blessing === "life",
      bossAtk: BOSS.atk + (flags.readDark ? 2 : 0)
    };
  }

  // 戦闘シミュレーション。rng は 0..1 を返す関数。events は表示用ログ。
  function simulateBattle(st, rng) {
    var s = computeStats(st);
    var flags = st.flags || {};
    var bossHp = BOSS.hp, hp = s.maxHp, turn = 0;
    var smokeLeft = s.smoke ? 2 : 0;
    var freezeNext = false;
    var potionUsed = false, lifeUsed = false, bookThrowUsed = false;
    var totalDealt = 0, critCount = 0, bossHits = 0, lastCrit = false, spellsCast = 0;
    var events = [];
    var win = false, timeout = false;
    var tauntBands = [90, 60, 30]; // 魔王HP 75% / 50% / 25% を切ったら台詞イベント
    var pinchFired = false;

    function hurtBoss(dmg, ev) {
      var before = bossHp;
      bossHp -= dmg; totalDealt += dmg;
      if (ev) events.push(ev);
      for (var ti = 0; ti < tauntBands.length; ti++) {
        if (before > tauntBands[ti] && bossHp <= tauntBands[ti] && bossHp > 0) {
          events.push({ type: "taunt", turn: turn, band: tauntBands[ti], bossHp: Math.max(0, bossHp) });
        }
      }
      if (bossHp <= 0) { win = true; }
    }

    while (turn < MAX_TURNS && !win) {
      turn++;
      // 毒（ターン開始時）
      if (s.poison && turn <= 5) {
        hurtBoss(3, { type: "poison", turn: turn, dmg: 3, bossHp: Math.max(0, bossHp - 3) });
        if (win) break;
      }
      // 黒い書の投擲（読まなかった場合のみ、1ターン目）
      if (s.darkBook && !flags.readDark && turn === 1) {
        bookThrowUsed = true;
        hurtBoss(15, { type: "book_throw", turn: turn, dmg: 15, bossHp: Math.max(0, bossHp - 15) });
        if (win) break;
      }
      // 勇者の攻撃（ダメージに ±1 のばらつき）
      var dmg = Math.max(1, s.atk - BOSS.def + Math.floor(rng() * 3) - 1);
      if (s.fire) dmg = Math.floor(dmg * 1.5);
      var crit = rng() < 0.15;
      if (crit) { dmg = Math.floor(dmg * 1.5); critCount++; }
      lastCrit = crit;
      hurtBoss(dmg, { type: "attack", turn: turn, dmg: dmg, crit: crit, fire: s.fire, bossHp: Math.max(0, bossHp - dmg) });
      if (win) break;
      // 攻撃魔法（書）
      if (s.books.indexOf("book_thunder") >= 0 && turn % 2 === 0) {
        spellsCast++;
        hurtBoss(7, { type: "spell", spell: "thunder", turn: turn, dmg: 7, bossHp: Math.max(0, bossHp - 7) });
        if (win) break;
      }
      if (s.books.indexOf("book_fire") >= 0 && turn % 3 === 0) {
        spellsCast++;
        hurtBoss(18, { type: "spell", spell: "fire", turn: turn, dmg: 18, bossHp: Math.max(0, bossHp - 18) });
        if (win) break;
      }
      if (s.books.indexOf("book_ice") >= 0 && turn % 4 === 0) {
        spellsCast++;
        hurtBoss(5, { type: "spell", spell: "ice", turn: turn, dmg: 5, bossHp: Math.max(0, bossHp - 5) });
        freezeNext = true;
        if (win) break;
      }
      // 魔王の攻撃
      var missed = false, missKind = null;
      if (smokeLeft > 0) { smokeLeft--; missed = true; missKind = "smoke"; }
      else if (freezeNext) { freezeNext = false; missed = true; missKind = "freeze"; }
      else if (flags.invite && turn === 1) { missed = true; missKind = "invite"; }
      else if (s.boots && rng() < 0.15) { missed = true; missKind = "evade"; }
      if (missed) {
        events.push({ type: missKind, turn: turn });
      } else {
        var bd = Math.max(1, s.bossAtk - s.def + Math.floor(rng() * 3) - 1);
        var hpBefore = hp;
        hp -= bd; bossHits++;
        events.push({ type: "boss", turn: turn, dmg: bd, hp: Math.max(0, hp) });
        if (!pinchFired && hp > 0 && hpBefore > s.maxHp * 0.35 && hp <= s.maxHp * 0.35) {
          pinchFired = true;
          events.push({ type: "pinch", turn: turn, hp: hp });
        }
        if (hp <= 0) {
          if (s.lifeBlessing && !lifeUsed) {
            lifeUsed = true; hp = 1;
            events.push({ type: "life_save", turn: turn });
          } else {
            hp = 0;
            events.push({ type: "down", turn: turn });
            break;
          }
        }
      }
      // 回復薬（自動）
      if (s.potion && !potionUsed && hp > 0 && hp <= s.maxHp * 0.35) {
        potionUsed = true;
        hp = Math.min(s.maxHp, hp + 25);
        events.push({ type: "potion", turn: turn, hp: hp });
      }
      // 癒しの書（ターン終わり）
      if (s.books.indexOf("book_heal") >= 0 && turn % 4 === 0 && hp > 0 && hp < s.maxHp) {
        spellsCast++;
        hp = Math.min(s.maxHp, hp + 12);
        events.push({ type: "spell", spell: "heal", turn: turn, hp: hp });
      }
    }
    if (!win && turn >= MAX_TURNS && hp > 0) timeout = true;

    return {
      win: win, timeout: timeout, turns: turn,
      remainHp: hp, maxHp: s.maxHp,
      bossRemain: Math.max(0, bossHp), totalDealt: totalDealt,
      critCount: critCount, lastCrit: lastCrit,
      potionUsed: potionUsed, lifeUsed: lifeUsed,
      bookThrowUsed: bookThrowUsed, spellsCast: spellsCast,
      smokeOwned: s.smoke, bossHits: bossHits,
      stats: s, events: events
    };
  }

  function weaponKind(st) {
    if (st.items.indexOf("flame_sword") >= 0) return "flame";
    if (st.items.indexOf("steel_sword") >= 0) return "steel";
    if (hasBook(st)) return "book";
    return "none";
  }

  // エンディング判定。ホラー → 分岐特殊 → 通常特殊 → 軸の組み合わせ の順に判定する。
  function resolveEnding(sum, st) {
    var flags = st.flags || {};
    var weapon = weaponKind(st);
    var blessing = st.blessing || "none";
    // 泉に「行った」ことと「飲んで、ただの水だった」ことは分ける。
    // のぞく/手を入れるだけで飲んでいない場合（spring=null）は "none" 扱いにし、
    // 「ただの水を飲んだ者」の結末が、飲んでいないプレイに付かないようにする。
    var springRaw = st.springVisited ? (st.spring || "none") : "none";
    var spring = springRaw === "power" || springRaw === "life" ? "blessed" : springRaw;
    var goldLeft = START_GOLD - (st.spent || 0);
    var noPrep = st.items.length === 0 && !st.blessing && !st.springVisited;
    var horrorSeeds = (flags.readDark ? 1 : 0) + (flags.nameAsked ? 1 : 0) + (flags.reflection ? 1 : 0);
    // 最深ホラー：5つの「いけないこと」（黒い書を読む／祭壇の裏をのぞく／水面をのぞく／底に手を入れて掴まれる／魔王の名を聞く）を全部踏んだ場合のみ
    var allForbidden = flags.readDark && flags.nameAsked && flags.reflection && flags.grabbed && flags.peekedBad;
    if (allForbidden) return "H:abyss";

    if (sum.win) {
      if (horrorSeeds >= 3) return "H:truth";
      if (flags.readDark) return "H:dark-win";
      if (flags.peekedBad && sum.lifeUsed) return "H:church";
      if (sum.bookThrowUsed) return "S:book-throw";
      if (flags.invite) return "S:invite";
      if (flags.nameAsked) return "S:name";
      if (flags.stone) return "S:stone";
      if (sum.lifeUsed) return "S:life-save";
      if (sum.remainHp === 1) return "S:one-hp";
      if (st.spent === 0) return "S:no-spend";
      if (!st.blessing && !st.springVisited && !flags.talked) return "D:silent-hero";
      if (!st.springVisited && !st.blessing) return "S:self-reliant";
      if (sum.potionUsed && sum.remainHp <= sum.maxHp * 0.25) return "S:potion-clutch";
      if (sum.smokeOwned && sum.turns <= 7) return "S:smoke-rush";
      if (goldLeft === 0) return "S:all-in";
      if (springRaw === "plain") return "S:plain-win";
      if (sum.lastCrit) return "S:crit-finish";
      if (sum.spellsCast >= 3 && weapon === "book") return "S:book-master";
      var ratio = sum.remainHp / sum.maxHp;
      var hpBand = ratio >= 0.4 ? "high" : ratio >= 0.1 ? "mid" : "miracle";
      var blessAxis = blessing === "none" ? "none" : "some";
      return "W:" + weapon + ":" + hpBand + ":" + blessAxis + ":" + spring;
    }
    // 敗北
    if (horrorSeeds >= 3) return "H:truth";
    if (flags.readDark) return "H:dark-lose";
    if (flags.reflection) return "H:reflection";
    if (flags.grabbed) return "H:grabbed";
    if (flags.peekedBad) return "H:church";
    if (noPrep) return "S:no-prep";
    if (!st.blessing && !st.springVisited && sum.turns >= 6) return "D:unseen";
    if (sum.bossRemain <= 5) return "S:so-close";
    if (springRaw === "plain" && sum.turns >= 4) return "S:plain-lose";
    var cause;
    if (sum.turns <= 2) cause = "instant";
    else if (sum.turns >= 6 || sum.bossRemain <= 20 || sum.timeout) cause = "close";
    else cause = "mid";
    var blessAxisL = blessing === "none" ? "none" : "some";
    var springAxisL = st.springVisited ? "went" : "none";
    return "L:" + cause + ":" + weapon + ":" + blessAxisL + ":" + springAxisL;
  }

  global.IPPO = {
    BOSS: BOSS, BASE: BASE, START_GOLD: START_GOLD, START_AP: START_AP, MAX_TURNS: MAX_TURNS,
    SHOP_ITEMS: SHOP_ITEMS, BLESSINGS: BLESSINGS, SPRING_OUTCOMES: SPRING_OUTCOMES, BOOKS: BOOKS,
    itemById: itemById, computeStats: computeStats,
    simulateBattle: simulateBattle, resolveEnding: resolveEnding, weaponKind: weaponKind
  };
})(typeof window !== "undefined" ? window : globalThis);
