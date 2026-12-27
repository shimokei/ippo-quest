/* 一歩クエスト 共通ロジック（ブラウザ / シミュレーション共用）
 * 戦闘シミュレーションとエンディング判定はここに集約し、
 * 図鑑カタログ生成（総当たり）と同じコードで検証する。 */
(function (global) {
  "use strict";

  var BOSS = { name: "一歩先の魔王", hp: 120, atk: 8, def: 2, weak: "炎" };
  var BASE = { hp: 30, atk: 5, def: 1 };
  var START_GOLD = 100;
  var START_AP = 3;
  var MAX_TURNS = 30;

  var SHOP_ITEMS = [
    { id: "flame_sword", name: "炎の剣", img: "sword_flame", price: 80, kind: "weapon", desc: "攻撃+5・炎属性（魔王の弱点を突く：与ダメージ1.5倍）" },
    { id: "steel_sword", name: "鋼の剣", img: "sword_steel", price: 60, kind: "weapon", desc: "攻撃+7（純粋な火力）" },
    { id: "shield", name: "革の盾", img: "shield", price: 40, kind: "gear", desc: "防御+3" },
    { id: "armor", name: "鉄の鎧", img: "armor", price: 70, kind: "gear", desc: "防御+5、HP+10" },
    { id: "potion", name: "回復薬", img: "potion", price: 30, kind: "consumable", desc: "戦闘中、HPが35%以下になった時に自動で使いHP+25" },
    { id: "smoke", name: "煙幕玉", img: "smoke", price: 20, kind: "consumable", desc: "戦闘開始時、魔王の最初の2回の攻撃が必ず外れる" },
    { id: "powder", name: "力の粉", img: "powder", price: 25, kind: "consumable", desc: "攻撃+3（安くて確実な火力底上げ）" }
  ];

  var BLESSINGS = [
    { id: "power", name: "力の加護", img: "bless_power", desc: "攻撃+4" },
    { id: "guard", name: "守りの加護", img: "shield", desc: "防御+3、HP+20" },
    { id: "life", name: "命の加護", img: "bless_life", desc: "戦闘中1回だけ、致死ダメージをHP1で耐える" }
  ];

  // 泉の結果（確率つき）。id は記録・エンディング分岐に使う
  var SPRING_OUTCOMES = [
    { id: "power", name: "力の水", rate: 0.5, desc: "攻撃+5" },
    { id: "life", name: "命の水", rate: 0.3, desc: "HP+30" },
    { id: "plain", name: "ただの水", rate: 0.2, desc: "……ただの水だった。" }
  ];

  function itemById(id) {
    for (var i = 0; i < SHOP_ITEMS.length; i++) if (SHOP_ITEMS[i].id === id) return SHOP_ITEMS[i];
    return null;
  }

  // 準備状態 st = { items:[itemId...], blessing:id|null, spring:'power'|'life'|'plain'|null, springVisited:bool, spent:int }
  function computeStats(st) {
    var atk = BASE.atk, def = BASE.def, maxHp = BASE.hp, fire = false;
    var has = function (id) { return st.items.indexOf(id) >= 0; };
    if (has("flame_sword")) { atk += 5; fire = true; }
    if (has("steel_sword")) { atk += 7; }
    if (has("shield")) def += 3;
    if (has("armor")) { def += 5; maxHp += 10; }
    if (has("powder")) atk += 3;
    if (st.blessing === "power") atk += 4;
    if (st.blessing === "guard") { def += 3; maxHp += 20; }
    if (st.spring === "power") atk += 5;
    if (st.spring === "life") maxHp += 30;
    return {
      atk: atk, def: def, maxHp: maxHp, fire: fire,
      potion: has("potion"), smoke: has("smoke"),
      lifeBlessing: st.blessing === "life"
    };
  }

  // 戦闘シミュレーション。rng は 0..1 を返す関数。events は表示用ログ。
  function simulateBattle(st, rng) {
    var s = computeStats(st);
    var bossHp = BOSS.hp, hp = s.maxHp, turn = 0;
    var smokeLeft = s.smoke ? 2 : 0;
    var potionUsed = false, lifeUsed = false;
    var totalDealt = 0, critCount = 0, bossHits = 0, lastCrit = false;
    var events = [];
    var win = false, timeout = false;

    while (turn < MAX_TURNS) {
      turn++;
      // 勇者の攻撃（ダメージに ±1 のばらつき）
      var dmg = Math.max(1, s.atk - BOSS.def + Math.floor(rng() * 3) - 1);
      if (s.fire) dmg = Math.floor(dmg * 1.5);
      var crit = rng() < 0.15;
      if (crit) { dmg = Math.floor(dmg * 1.5); critCount++; }
      lastCrit = crit;
      bossHp -= dmg; totalDealt += dmg;
      events.push({ type: "attack", turn: turn, dmg: dmg, crit: crit, fire: s.fire, bossHp: Math.max(0, bossHp) });
      if (bossHp <= 0) { win = true; break; }
      // 魔王の攻撃
      if (smokeLeft > 0) {
        smokeLeft--;
        events.push({ type: "smoke", turn: turn });
      } else {
        var bd = Math.max(1, BOSS.atk - s.def + Math.floor(rng() * 3) - 1);
        hp -= bd; bossHits++;
        events.push({ type: "boss", turn: turn, dmg: bd, hp: Math.max(0, hp) });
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
    }
    if (!win && turn >= MAX_TURNS && hp > 0) timeout = true;

    return {
      win: win, timeout: timeout, turns: turn,
      remainHp: hp, maxHp: s.maxHp,
      bossRemain: Math.max(0, bossHp), totalDealt: totalDealt,
      critCount: critCount, lastCrit: lastCrit,
      potionUsed: potionUsed, lifeUsed: lifeUsed,
      smokeOwned: s.smoke, bossHits: bossHits,
      stats: s, events: events
    };
  }

  function weaponKind(st) {
    if (st.items.indexOf("flame_sword") >= 0) return "flame";
    if (st.items.indexOf("steel_sword") >= 0) return "steel";
    return "none";
  }

  // エンディング判定。特殊 → 通常（軸の組み合わせ）の順に判定する。
  function resolveEnding(sum, st) {
    var weapon = weaponKind(st);
    var blessing = st.blessing || "none";
    var spring = st.springVisited ? (st.spring || "plain") : "none";
    var goldLeft = START_GOLD - (st.spent || 0);
    var noPrep = st.items.length === 0 && !st.blessing && !st.springVisited;

    if (sum.win) {
      if (sum.lifeUsed) return "S:life-save";
      if (sum.remainHp === 1) return "S:one-hp";
      if (st.spent === 0) return "S:no-spend";
      if (sum.potionUsed && sum.remainHp <= sum.maxHp * 0.25) return "S:potion-clutch";
      if (sum.smokeOwned && sum.turns <= 7) return "S:smoke-rush";
      if (goldLeft === 0) return "S:all-in";
      if (spring === "plain") return "S:plain-win";
      if (!st.springVisited && !st.blessing) return "S:self-reliant";
      if (sum.lastCrit) return "S:crit-finish";
      var ratio = sum.remainHp / sum.maxHp;
      var hpBand = ratio >= 0.7 ? "full" : ratio >= 0.4 ? "high" : ratio >= 0.1 ? "mid" : "miracle";
      var turnBand = sum.turns <= 7 ? "fast" : sum.turns <= 11 ? "normal" : "long";
      return "W:" + weapon + ":" + hpBand + ":" + turnBand + ":" + blessing + ":" + spring;
    }
    // 敗北
    if (noPrep) return "S:no-prep";
    if (sum.bossRemain <= 5) return "S:so-close";
    if (spring === "plain" && sum.turns >= 4) return "S:plain-lose";
    var cause;
    if (sum.timeout) cause = "timeout";
    else if (sum.turns <= 2) cause = "instant";
    else if (sum.turns >= 6 || sum.bossRemain <= 20) cause = "close";
    else cause = "mid";
    var goldBand = goldLeft === 0 ? "broke" : goldLeft >= 50 ? "rich" : "some";
    return "L:" + cause + ":" + weapon + ":" + blessing + ":" + spring + ":" + goldBand;
  }

  global.IPPO = {
    BOSS: BOSS, BASE: BASE, START_GOLD: START_GOLD, START_AP: START_AP, MAX_TURNS: MAX_TURNS,
    SHOP_ITEMS: SHOP_ITEMS, BLESSINGS: BLESSINGS, SPRING_OUTCOMES: SPRING_OUTCOMES,
    itemById: itemById, computeStats: computeStats,
    simulateBattle: simulateBattle, resolveEnding: resolveEnding, weaponKind: weaponKind
  };
})(typeof window !== "undefined" ? window : globalThis);
