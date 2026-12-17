// Движок «Подкидного дурака». Работает и в браузере, и в Node (для тестов).
(function (root) {
  const SUITS = ['♠', '♥', '♦', '♣'];

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function Game(names) {
    this.names = names.slice();
    const n = (this.n = names.length);
    this.hands = names.map(() => []);
    const deck = [];
    for (let s = 0; s < 4; s++) for (let r = 6; r <= 14; r++) deck.push({ s, r });
    shuffle(deck);
    this.deck = deck; // добираем с конца (pop); козырь лежит внизу — deck[0]
    this.trump = deck[0];
    this.ts = deck[0].s;
    for (let k = 0; k < 6; k++) for (let i = 0; i < n; i++) this.hands[i].push(deck.pop());

    let best = 99, bi = 0;
    this.hands.forEach((h, i) => h.forEach(c => { if (c.s === this.ts && c.r < best) { best = c.r; bi = i; } }));
    this.att = bi;
    this.def = this.nextActive(bi);
    this.table = [];
    this.passed = new Set();
    this.taking = false;
    this.over = false;
    this.loser = null;
    this.discard = 0;
    this.msg = best < 99 ? `${this.names[bi]} ходит первым (младший козырь)` : `${this.names[bi]} ходит первым`;
  }

  const P = Game.prototype;

  P.active = function (i) { return this.hands[i].length > 0; };
  P.nextActive = function (i) {
    let j = i;
    for (let k = 0; k < this.n; k++) {
      j = (j + 1) % this.n;
      if (this.active(j)) return j;
    }
    return i;
  };
  P.undef = function () { return this.table.filter(p => !p.d).length; };
  P.allDefended = function () { return this.table.length > 0 && this.undef() === 0; };
  P.settled = function () { return this.table.length > 0 && (this.taking || this.allDefended()); };
  P.ranksOnTable = function () {
    const s = new Set();
    this.table.forEach(p => { s.add(p.a.r); if (p.d) s.add(p.d.r); });
    return s;
  };
  P.beats = function (a, d) {
    if (d.s === a.s) return d.r > a.r;
    return d.s === this.ts && a.s !== this.ts;
  };
  P.limitOK = function () {
    return this.table.length < 6 && this.undef() + 1 <= this.hands[this.def].length;
  };
  P.attackOK = function (p, c) {
    if (this.over || p === this.def || !this.active(p)) return false;
    if (this.table.length === 0) return p === this.att;
    return this.ranksOnTable().has(c.r) && this.limitOK();
  };
  P.canThrow = function (p) {
    if (p === this.def || !this.active(p) || this.table.length === 0) return false;
    return this.hands[p].some(c => this.attackOK(p, c));
  };

  P.find = function (p, c) {
    return this.hands[p].findIndex(x => x.s === c.s && x.r === c.r);
  };

  P.act = function (p, m) {
    if (this.over) return 'Игра окончена';
    const hand = this.hands[p];
    if (m.t === 'attack') {
      const j = this.find(p, m.card || {});
      if (j < 0) return 'Нет такой карты';
      if (!this.attackOK(p, hand[j])) return 'Так ходить нельзя';
      const [c] = hand.splice(j, 1);
      this.table.push({ a: c, d: null });
      this.passed.clear();
      this.msg = `${this.names[p]} ходит`;
    } else if (m.t === 'defend') {
      if (p !== this.def || this.taking) return 'Сейчас нельзя';
      const j = this.find(p, m.card || {});
      const pair = this.table[m.target];
      if (j < 0 || !pair || pair.d) return 'Нельзя';
      if (!this.beats(pair.a, hand[j])) return 'Эта карта не бьёт';
      pair.d = hand.splice(j, 1)[0];
      this.passed.clear();
      this.msg = `${this.names[p]} отбивается`;
    } else if (m.t === 'take') {
      if (p !== this.def || this.taking || this.undef() === 0) return 'Нельзя взять';
      this.taking = true;
      this.passed.clear();
      this.msg = `${this.names[p]} берёт — можно подкинуть`;
    } else if (m.t === 'pass') {
      if (p === this.def || !this.settled() || !this.active(p)) return 'Нельзя';
      this.passed.add(p);
    } else return '?';
    this.check();
    return null;
  };

  P.check = function () {
    if (!this.settled()) return;
    for (let p = 0; p < this.n; p++) {
      if (p !== this.def && this.active(p) && !this.passed.has(p) && this.canThrow(p)) return;
    }
    this.endBout();
  };

  P.endBout = function () {
    const d = this.def, took = this.taking || this.undef() > 0;
    if (took) {
      this.table.forEach(p => { this.hands[d].push(p.a); if (p.d) this.hands[d].push(p.d); });
      this.msg = `${this.names[d]} забрал карты`;
    } else {
      this.discard += this.table.length * 2;
      this.msg = `Бито`;
    }
    this.table = [];
    this.passed.clear();
    this.taking = false;

    // добор: сначала атакующий, потом остальные по кругу, защитник последним
    const order = [this.att];
    for (let k = 1; k < this.n; k++) {
      const i = (this.att + k) % this.n;
      if (i !== d && i !== this.att) order.push(i);
    }
    order.push(d);
    for (const i of order) {
      while (this.hands[i].length < 6 && this.deck.length) this.hands[i].push(this.deck.pop());
    }

    const alive = [];
    for (let i = 0; i < this.n; i++) if (this.active(i)) alive.push(i);
    if (alive.length <= 1) {
      this.over = true;
      this.loser = alive.length ? alive[0] : null;
      return;
    }
    this.att = took ? this.nextActive(d) : (this.active(d) ? d : this.nextActive(d));
    this.def = this.nextActive(this.att);
  };

  P.view = function (i) {
    const hand = this.hands[i];
    const settled = this.settled();
    const moves = hand.map(c => {
      if (this.over) return { atk: false, def: [] };
      if (i === this.def) {
        const t = [];
        if (!this.taking) this.table.forEach((p, k) => { if (!p.d && this.beats(p.a, c)) t.push(k); });
        return { atk: false, def: t };
      }
      return { atk: this.attackOK(i, c), def: [] };
    });
    return {
      n: this.n,
      names: this.names,
      you: i,
      hand,
      moves,
      counts: this.hands.map(h => h.length),
      table: this.table,
      trump: this.trump,
      deckCount: this.deck.length,
      discard: this.discard,
      att: this.att,
      def: this.def,
      taking: this.taking,
      over: this.over,
      loser: this.loser,
      msg: this.msg,
      canTake: !this.over && i === this.def && !this.taking && this.undef() > 0,
      canPass: !this.over && i !== this.def && settled && this.active(i) && !this.passed.has(i),
    };
  };

  const api = { Game, SUITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DurakEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
