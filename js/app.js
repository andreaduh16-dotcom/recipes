(function () {
  'use strict';

  var SITE = window.SITE;
  var RECIPES = window.RECIPES;
  var app = document.getElementById('app');
  var TONES = ['#7d92a5', '#c4a29e', '#a0af9d', '#cdbb9f', '#a99bb0', '#c19a7e', '#8fa3a0', '#b3a8a0', '#b7b09a'];
  var FAV = '♥ 常做';

  var state = { q: '', cat: '全部', sub: '', scroll: 0 };
  var favs = new Set(JSON.parse(localStorage.getItem('favs') || '[]'));
  var wakeLock = null;
  var wantAwake = false;

  // 剛存檔的變更要等約一分鐘網站才會更新，這段時間先用本機記下的版本
  function upsert(id, r) {
    var i = RECIPES.findIndex(function (x) { return x.id === id; });
    if (i >= 0) RECIPES.splice(i, 1);
    if (r) RECIPES.push(r);
    window.GH.sort(RECIPES, SITE.categories);
  }
  function pending() { return JSON.parse(localStorage.getItem('pending') || '{}'); }
  function saved(id, r) {
    var p = pending();
    p[id] = { t: Date.now(), r: r };
    localStorage.setItem('pending', JSON.stringify(p));
    upsert(id, r);
  }
  (function () {
    var p = pending(), keep = {};
    Object.keys(p).forEach(function (id) {
      if (Date.now() - p[id].t > 10 * 60000) return;
      keep[id] = p[id];
      upsert(id, p[id].r);
    });
    localStorage.setItem('pending', JSON.stringify(keep));
  })();

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function tone(cat) {
    var i = SITE.categories.indexOf(cat);
    return TONES[(i < 0 ? TONES.length - 1 : i) % TONES.length];
  }

  function timeText(min) {
    if (!min) return '';
    if (min < 60) return min + ' 分鐘';
    var h = Math.floor(min / 60), m = min % 60;
    return h + ' 小時' + (m ? ' ' + m + ' 分' : '');
  }

  // 份量換算後的數字：常見分數用 ½ ¼ 表示，其餘取一位小數
  function num(n) {
    if (n >= 20) return String(Math.round(n));
    var whole = Math.floor(n + 1e-9), frac = n - whole;
    var table = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '+']];
    for (var i = 0; i < table.length; i++) {
      if (Math.abs(frac - table[i][0]) < 0.04) {
        if (table[i][1] === '+') return String(whole + 1);
        if (!table[i][1]) return String(whole);
        return (whole ? whole : '') + table[i][1];
      }
    }
    return String(Math.round(n * 10) / 10);
  }

  function amount(item, factor) {
    if (typeof item.amount !== 'number') return esc(item.amount || '');
    return num(item.amount * factor) + (item.unit ? ' ' + esc(item.unit) : '');
  }

  /* ---------- 首頁 ---------- */

  var GLYPH = { '全部': '全', '中式點心': '點', '中式餅類': '餅', '中式料理': '菜', '西式料理': '洋', '麵包': '麵', '蛋糕': '糕', '西點': '西', '冰淇淋': '冰', '其他': '他' };

  function searching() { return !!state.q.trim(); }

  function matches(r) {
    if (state.cat === FAV && !favs.has(r.id)) return false;
    if (state.cat !== '全部' && state.cat !== FAV && r.category !== state.cat) return false;
    if (state.sub && r.sub !== state.sub) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    var hay = [r.title, r.category, r.sub || ''].concat(r.tags || []);
    (r.ingredients || []).forEach(function (g) {
      g.items.forEach(function (it) { hay.push(it.name); });
    });
    return hay.join(' ').toLowerCase().indexOf(q) >= 0;
  }

  function metaText(r) {
    return [timeText(r.time), r.servings ? r.servings + ' ' + (r.servingsUnit || '人份') : '']
      .filter(Boolean).join(' · ');
  }

  function coverHTML(r) {
    return '<div class="cover" style="--tone:' + tone(r.category) + '">' +
      (r.image ? '<img src="' + esc(r.image) + '" alt="" loading="lazy" onerror="this.remove()">' : esc(r.title.charAt(0))) +
      (favs.has(r.id) ? '<span class="heart">♥</span>' : '') + '</div>';
  }

  function cardHTML(r) {
    return '<button class="card" data-id="' + esc(r.id) + '">' + coverHTML(r) +
      '<div class="card-body"><div class="kind">' + esc(r.category) + (r.sub ? ' · ' + esc(r.sub) : '') +
      (r.draft ? '<span class="draft">待編輯</span>' : '') + '</div>' +
      '<h2>' + esc(r.title) + '</h2><div class="meta">' + esc(metaText(r)) + '</div></div></button>';
  }

  // 每天固定推薦一道
  function featureHTML() {
    var ready = RECIPES.filter(function (x) { return !x.draft; });
    if (!ready.length) return '';
    var r = ready[Math.floor(Date.now() / 86400000) % ready.length];
    return '<button class="card feature" data-id="' + esc(r.id) + '">' + coverHTML(r) +
      '<div class="card-body"><span class="label">今日推薦</span><h2>' + esc(r.title) + '</h2>' +
      (r.intro ? '<p>' + esc(r.intro) + '</p>' : '') +
      '<div class="meta">' + esc(metaText(r)) + '</div></div></button>';
  }

  function section(title, list) {
    return '<div class="sec"><h3>' + esc(title) + '</h3><span>' + list.length + ' 道</span></div>' +
      '<div class="grid">' + list.map(cardHTML).join('') + '</div>';
  }

  // 依 order 的順序分組；不在 order 裡的歸到 rest
  function grouped(list, key, order, rest) {
    var html = '';
    order.concat([null]).forEach(function (name) {
      var part = list.filter(function (r) {
        return name === null ? order.indexOf(r[key]) < 0 : r[key] === name;
      });
      if (part.length) html += section(name === null ? rest : name, part);
    });
    return html;
  }

  function drawGrid() {
    var list = RECIPES.filter(matches);
    var subs = (SITE.subs || {})[state.cat] || [];
    var html;
    if (!list.length) {
      html = '<div class="empty">' + (searching() ? '找不到符合的食譜，換個關鍵字試試。'
        : state.cat === FAV ? '還沒有標記常做的食譜。<br>打開食譜，點右上角的「♡ 常做」就會出現在這裡。'
        : '這裡還沒有食譜。<br>按右下角的「＋ 新增食譜」加第一道。') + '</div>';
    } else if (searching()) {
      html = section('找到的食譜', list);
    } else if (state.cat === '全部') {
      html = featureHTML() + grouped(list, 'category', SITE.categories, '其他');
    } else if (state.cat === FAV) {
      html = section('常做的食譜', list);
    } else if (subs.length && !state.sub) {
      html = grouped(list, 'sub', subs, '還沒分細項');
    } else {
      html = section(state.sub || state.cat, list);
    }
    document.getElementById('grid').innerHTML = html;
  }

  function drawChips() {
    function count(c) { return RECIPES.filter(function (r) { return r.category === c; }).length; }
    var tiles = ['全部'].concat(SITE.categories).map(function (c) {
      var n = c === '全部' ? RECIPES.length : count(c);
      return '<button class="tile' + (c === state.cat ? ' on' : '') + '" data-cat="' + esc(c) + '" style="--tone:' +
        (c === '全部' ? 'var(--blue)' : tone(c)) + '"><span class="glyph">' + esc(GLYPH[c] || c.charAt(0)) + '</span>' +
        '<b>' + esc(c) + '</b><small>' + n + ' 道</small></button>';
    }).join('');

    // 第二層：選到有細項的大類時，列出全部細項
    var subs = (SITE.subs || {})[state.cat] || [];
    var subHTML = !subs.length ? '' : '<div class="subs"><span class="subs-title">' + esc(state.cat) + '的細項</span><div class="chips">' +
      [''].concat(subs).map(function (s) {
        var n = RECIPES.filter(function (r) { return r.category === state.cat && (!s || r.sub === s); }).length;
        return '<button class="chip' + (s === state.sub ? ' on' : '') + (n ? '' : ' none') + '" data-sub="' + esc(s) + '">' +
          esc(s || '全部') + '<i>' + n + '</i></button>';
      }).join('') + '</div></div>';

    document.getElementById('chips').innerHTML =
      '<div class="sec"><h3>分類</h3><button class="chip fav-chip' + (state.cat === FAV ? ' on' : '') + '" data-cat="' + FAV + '">' +
      FAV + '<i>' + favs.size + '</i></button></div><div class="tiles">' + tiles + '</div>' + subHTML;
  }

  function home() {
    document.title = SITE.name;
    var used = SITE.categories.filter(function (c) { return RECIPES.some(function (r) { return r.category === c; }); });
    app.innerHTML =
      '<header class="hero"><div class="wrap"><p class="kicker">' + esc(SITE.subtitle) + '</p><h1>' + esc(SITE.name) + '</h1>' +
      '<div class="stats"><span><b>' + RECIPES.length + '</b>道食譜</span><span><b>' + used.length + '</b>個分類</span>' +
      '<span><b>' + favs.size + '</b>道常做</span></div></div></header>' +
      '<main class="wrap">' +
      '<div class="search"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>' +
      '<input id="q" type="search" placeholder="找菜名或食材，例如：奶油" autocomplete="off" value="' + esc(state.q) + '"></div>' +
      '<button class="wish-strip"><b>想做清單</b><span>' + (wishTodo() ? '有 ' + wishTodo() + ' 則還沒分類，記得整理' : '先存連結或截圖，之後再做') +
      '</span><i>' + wishes().length + ' 則 ›</i></button>' +
      '<div id="chips"></div><div id="grid" class="list"></div></main>' +
      '<button class="fab" id="add">＋ 新增食譜</button>';
    drawChips();
    drawGrid();
    document.getElementById('q').addEventListener('input', function (e) {
      state.q = e.target.value;
      drawGrid();
    });
    window.scrollTo(0, state.scroll);
  }

  /* ---------- 食譜頁 ---------- */

  function ingredientsHTML(r, servings) {
    var factor = r.servings ? servings / r.servings : 1;
    if (!r.ingredients || !r.ingredients.length) return '<p class="blank">還沒填食材。</p>';
    return r.ingredients.map(function (g) {
      return (g.group ? '<div class="group">' + esc(g.group) + '</div>' : '') +
        '<ul class="ings">' + g.items.map(function (it) {
          return '<li><span class="box">✓</span><span class="name">' + esc(it.name) +
            (it.note ? '<span class="note">' + esc(it.note) + '</span>' : '') +
            '</span><span class="amt">' + amount(it, factor) + '</span></li>';
        }).join('') + '</ul>';
    }).join('');
  }

  function recipe(r) {
    var servings = r.servings;
    var unit = r.servingsUnit || '人份';
    document.title = r.title + '｜' + SITE.name;

    app.innerHTML =
      '<div class="bar"><div class="wrap">' +
      '<button class="back" id="back">‹ 全部食譜</button>' +
      '<span><button id="print">列印</button><button id="edit">編輯</button><button class="fav" id="fav"></button></span></div></div>' +
      '<main class="wrap">' +
      '<div class="head" style="--tone:' + tone(r.category) + '" data-glyph="' + esc(r.title.charAt(0)) + '"><div class="cat">' + esc(r.category) + (r.sub ? ' · ' + esc(r.sub) : '') + '</div><h1>' + esc(r.title) + '</h1>' +
      (r.intro ? '<p class="intro">' + esc(r.intro) + '</p>' : '') +
      '<div class="facts">' +
      (r.time ? '<span class="fact">約 ' + esc(timeText(r.time)) + '</span>' : '') +
      (r.oven ? '<span class="fact">烤溫 ' + esc(r.oven) + '</span>' : '') +
      (r.mold ? '<span class="fact">模具 ' + esc(r.mold) + '</span>' : '') +
      (r.tags || []).map(function (t) { return '<span class="fact">' + esc(t) + '</span>'; }).join('') +
      '</div>' +
      (r.image ? '<div class="photo"><img src="' + esc(r.image) + '" alt="' + esc(r.title) + '" onerror="this.parentNode.remove()"></div>' : '') +
      '</div>' +
      (r.draft ? '<button class="draft-note" id="fill"><b>待編輯</b><span>這道食譜還沒填完，點這裡補上內容</span><i>›</i></button>' : '') +
      '<div class="cols"><section class="panel">' +
      '<div class="panel-head"><h3>食材</h3>' +
      (r.servings ? '<div class="stepper"><button id="minus" aria-label="減少份量">−</button>' +
        '<span><b id="sv"></b> ' + esc(unit) + '</span><button id="plus" aria-label="增加份量">+</button></div>' : '') +
      '</div><div id="ings"></div></section>' +
      '<div><section class="panel"><div class="panel-head"><h3>作法</h3></div><ol class="steps" id="steps">' +
      (r.steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      (r.steps && r.steps.length ? '' : '<p class="blank">還沒填作法。</p>') + '</section>' +
      (r.tips && r.tips.length ? '<section class="panel"><div class="panel-head"><h3>小叮嚀</h3></div><ul class="tips">' +
        r.tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></section>' : '') +
      '<section class="panel" id="notes-panel"><div class="panel-head"><h3>做過的筆記</h3></div>' +
      '<ul class="notes" id="notes"></ul>' +
      '<div class="note-new"><textarea id="note" rows="2" placeholder="做完記一筆，例如：這次烤 170 度太焦，下次改 160 度"></textarea>' +
      '<p class="error" id="note-err"></p><button class="primary" id="note-add">記一筆</button></div></section>' +
      (r.source ? '<section class="panel origin"><div class="panel-head"><h3>原稿</h3></div>' +
        '<p>媽媽原本的筆記，點一下可以放大。</p><a href="' + esc(r.source) + '" target="_blank" rel="noopener">' +
        '<img src="' + esc(r.source) + '" alt="食譜原稿" loading="lazy"></a></section>' : '') +
      '<button class="awake" id="print2"><span>列印這道食譜<small>在列印畫面選「儲存為 PDF」就能匯出檔案</small></span><span class="go">›</span></button>' +
      ('wakeLock' in navigator ? '<button class="awake" id="awake"><span>煮菜時螢幕不要熄滅' +
        '<small>打開後，手機放在旁邊也不會自動鎖定</small></span><span class="switch"></span></button>' : '') +
      '</div></div><p class="print-foot">' + esc(SITE.name) + '</p></main>';

    function drawIngs() {
      document.getElementById('ings').innerHTML = ingredientsHTML(r, servings);
      if (r.servings) {
        document.getElementById('sv').textContent = servings;
        document.getElementById('minus').disabled = servings <= 1;
      }
    }
    function drawFav() {
      var b = document.getElementById('fav');
      var on = favs.has(r.id);
      b.textContent = on ? '♥ 常做' : '♡ 常做';
      b.classList.toggle('on', on);
    }
    drawIngs();
    drawFav();

    document.getElementById('back').onclick = function () { location.hash = '#/'; };
    document.getElementById('edit').onclick = function () { location.hash = '#/edit/' + encodeURIComponent(r.id); };
    document.getElementById('print').onclick = document.getElementById('print2').onclick = function () { window.print(); };
    if (r.draft) document.getElementById('fill').onclick = document.getElementById('edit').onclick;
    document.getElementById('fav').onclick = function () {
      if (favs.has(r.id)) favs.delete(r.id); else favs.add(r.id);
      localStorage.setItem('favs', JSON.stringify(Array.from(favs)));
      drawFav();
    };
    if (r.servings) {
      document.getElementById('minus').onclick = function () { if (servings > 1) { servings--; drawIngs(); } };
      document.getElementById('plus').onclick = function () { servings++; drawIngs(); };
    }
    document.getElementById('ings').onclick = function (e) {
      var li = e.target.closest('li');
      if (li) li.classList.toggle('done');
    };
    document.getElementById('steps').onclick = function (e) {
      var li = e.target.closest('li');
      if (!li) return;
      var was = li.classList.contains('now');
      this.querySelectorAll('.now').forEach(function (x) { x.classList.remove('now'); });
      if (!was) li.classList.add('now');
    };
    // 做過的筆記：新的在上面
    var noteBox = document.getElementById('note'), noteErr = document.getElementById('note-err');
    noteBox.value = sessionStorage.getItem('note:' + r.id) || '';
    function drawNotes() {
      document.getElementById('notes').innerHTML = (r.notes || []).map(function (n, i) {
        return '<li data-i="' + i + '"><div><span class="when">' + esc(String(n.date).replace(/-/g, '/')) + '</span>' +
          esc(n.text) + '</div><button class="del" aria-label="刪除這則筆記">×</button></li>';
      }).reverse().join('');
      document.getElementById('notes-panel').classList.toggle('no-notes', !(r.notes && r.notes.length));
    }
    drawNotes();
    function noteSave(btn, change, message, done) {
      noteErr.textContent = '';
      btn.disabled = true;
      sessionStorage.setItem('note:' + r.id, noteBox.value);
      window.Editor.saveNotes(r, change, message).then(function (out) {
        if (!out) return;   // 已轉到家人密碼畫面
        r.notes = out.notes;
        done();
        drawNotes();
      }).catch(function () {
        noteErr.textContent = '沒有存成功，請確認網路後再按一次。';
      }).then(function () { btn.disabled = false; });
    }
    document.getElementById('note-add').onclick = function () {
      var text = noteBox.value.trim();
      if (!text) return void (noteErr.textContent = '先寫一點內容再按。');
      var d = new Date();
      var date = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      noteSave(this, function (notes) { notes.push({ date: date, text: text }); return notes; },
        '筆記：' + r.title, function () { noteBox.value = ''; sessionStorage.removeItem('note:' + r.id); });
    };
    document.getElementById('notes').onclick = function (e) {
      var b = e.target.closest('.del');
      if (!b) return;
      var n = r.notes[+b.parentNode.dataset.i];
      if (!confirm('確定要刪除這則筆記嗎？')) return;
      noteSave(b, function (notes) {
        return notes.filter(function (x) { return !(x.date === n.date && x.text === n.text); });
      }, '刪除筆記：' + r.title, function () {});
    };

    var awake = document.getElementById('awake');
    if (awake) {
      awake.onclick = function () {
        wantAwake = !wantAwake;
        awake.classList.toggle('on', wantAwake);
        setAwake();
      };
    }
    window.scrollTo(0, 0);
  }

  function setAwake() {
    if (!('wakeLock' in navigator)) return;
    if (wantAwake && !wakeLock) {
      navigator.wakeLock.request('screen').then(function (l) {
        wakeLock = l;
        l.addEventListener('release', function () { wakeLock = null; });
      }).catch(function () {});
    } else if (!wantAwake && wakeLock) {
      wakeLock.release();
      wakeLock = null;
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') setAwake();
  });

  /* ---------- 想做清單 ---------- */

  var wishImg = {};   // 剛上傳、網站還沒更新的截圖先用本機的版本顯示
  (function () {
    var c = JSON.parse(localStorage.getItem('wishes') || 'null');
    if (c && Date.now() - c.t < 10 * 60000) window.WISHES = c.list;
    else localStorage.removeItem('wishes');
  })();
  function wishes() { return window.WISHES || []; }
  function wishTodo() { return wishes().filter(function (w) { return !w.category; }).length; }

  function linkify(t) {
    return esc(t).replace(/https?:\/\/[^\s<]+/g, function (u) {
      return '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>';
    });
  }

  function wish() {
    document.title = '想做清單｜' + SITE.name;
    var photo = null;
    app.innerHTML =
      '<div class="bar"><div class="wrap"><button class="back" id="back">‹ 全部食譜</button>' +
      '<span class="bar-title">想做清單</span><span style="width:96px"></span></div></div>' +
      '<main class="wrap form wish">' +
      '<p class="hint">看到想試的食譜，先把連結或截圖存在這裡，家人都看得到。</p>' +
      '<section class="panel"><textarea id="w-text" rows="3" placeholder="想做什麼？可以直接貼上連結"></textarea>' +
      '<img id="w-preview" class="preview" hidden alt="">' +
      '<div class="adds"><label class="ghost">＋ 加截圖<input id="w-photo" type="file" accept="image/*" hidden></label></div>' +
      '<div class="w-pick"><span>分類<em>可以先不選，之後再整理</em></span><div class="pick" id="w-cat"></div></div>' +
      '<p class="error" id="w-err"></p><button class="primary" id="w-add">加入清單</button></section>' +
      '<div id="w-filter"></div><ul class="wishes" id="w-list"></ul></main>';

    var text = document.getElementById('w-text'), err = document.getElementById('w-err');
    text.value = sessionStorage.getItem('wish-draft') || '';

    var filter = '';      // 目前只看哪一類（'' 是全部，TODO 是還沒分類的）
    var picking = null;   // 正在替哪一則選分類
    var newCat = '';      // 新增時選的分類
    var TODO = '待整理';

    function catChips(cur, attr) {
      return SITE.categories.map(function (c) {
        return '<button type="button" class="chip' + (c === cur ? ' on' : '') + '" ' + attr + '="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('');
    }
    function drawNewCat() { document.getElementById('w-cat').innerHTML = catChips(newCat, 'data-new'); }
    drawNewCat();

    function draw() {
      var all = wishes();
      var todo = all.filter(function (w) { return !w.category; }).length;
      var cats = SITE.categories.filter(function (c) { return all.some(function (w) { return w.category === c; }); });
      if ((filter === TODO && !todo) || (filter && filter !== TODO && cats.indexOf(filter) < 0)) filter = '';

      var tabs = [['', '全部', all.length]];
      if (todo) tabs.push([TODO, TODO, todo]);
      cats.forEach(function (c) { tabs.push([c, c, all.filter(function (w) { return w.category === c; }).length]); });
      document.getElementById('w-filter').innerHTML = !all.length ? '' :
        (todo ? '<p class="w-remind">有 ' + todo + ' 則還沒分類。點那一則下面的「＋ 分類」整理一下，知道家人密碼的人都可以幫忙。</p>' : '') +
        '<div class="chips">' + tabs.map(function (t) {
          return '<button class="chip' + (t[0] === filter ? ' on' : '') + '" data-f="' + esc(t[0]) + '">' + esc(t[1]) + '<i>' + t[2] + '</i></button>';
        }).join('') + '</div>';

      var list = all.filter(function (w) {
        return !filter || (filter === TODO ? !w.category : w.category === filter);
      });
      document.getElementById('w-list').innerHTML = list.length ? list.map(function (w) {
        return '<li data-id="' + esc(w.id) + '">' +
          (w.image ? '<a href="' + esc(wishImg[w.image] ? '#/wish' : w.image) + '"' + (wishImg[w.image] ? '' : ' target="_blank" rel="noopener"') +
            '><img src="' + esc(wishImg[w.image] || w.image) + '" alt="截圖" loading="lazy" onerror="this.parentNode.remove()"></a>' : '') +
          '<div class="w-body">' + (w.text ? '<div class="w-text">' + linkify(w.text) + '</div>' : '') +
          '<div class="w-meta"><button class="w-tag' + (w.category ? '' : ' todo') + '">' + (w.category ? esc(w.category) + ' ▾' : '＋ 分類') + '</button>' +
          '<span class="when">' + esc(String(w.date).replace(/-/g, '/')) + '</span></div>' +
          (picking === w.id ? '<div class="pick w-picker">' + catChips(w.category, 'data-set') +
            (w.category ? '<button type="button" class="chip" data-set="">取消分類</button>' : '') + '</div>' : '') +
          '</div><button class="del" aria-label="從清單移除">×</button></li>';
      }).reverse().join('') : '<li class="empty">清單是空的。</li>';
    }
    draw();

    function save(btn, change, message, done) {
      err.textContent = '';
      btn.disabled = true;
      sessionStorage.setItem('wish-draft', text.value);
      window.Editor.saveWishes(change, message).then(function (list) {
        if (!list) return;   // 已轉到家人密碼畫面
        window.WISHES = list;
        localStorage.setItem('wishes', JSON.stringify({ t: Date.now(), list: list }));
        done();
        draw();
      }).catch(function () {
        err.textContent = '沒有存成功，請確認網路後再按一次。';
      }).then(function () { btn.disabled = false; });
    }

    document.getElementById('w-cat').onclick = function (e) {
      var c = e.target.closest('[data-new]');
      if (!c) return;
      newCat = newCat === c.dataset.new ? '' : c.dataset.new;
      drawNewCat();
    };
    document.getElementById('w-filter').onclick = function (e) {
      var f = e.target.closest('[data-f]');
      if (!f) return;
      filter = f.dataset.f;
      draw();
    };
    document.getElementById('back').onclick = function () { location.hash = '#/'; };
    document.getElementById('w-photo').onchange = function () {
      var f = this.files[0], pv = document.getElementById('w-preview');
      if (!f) return;
      window.Editor.shrink(f).then(function (url) { photo = url; pv.src = url; pv.hidden = false; })
        .catch(function () { err.textContent = '這張圖讀不出來，換一張試試。'; });
    };
    document.getElementById('w-add').onclick = function () {
      var t = text.value.trim();
      if (!t && !photo) return void (err.textContent = '先寫一點內容、貼連結或加一張截圖。');
      var d = new Date(), id = 'w-' + Date.now().toString(36);
      var item = { id: id, date: d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) };
      if (t) item.text = t;
      if (newCat) item.category = newCat;
      var files = [];
      if (photo) {
        item.image = 'images/wish/' + id + '.jpg';
        files.push({ path: item.image, base64: photo.split(',')[1] });
        wishImg[item.image] = photo;
      }
      save(this, function (list) { list.push(item); return { list: list, files: files }; }, '想做清單：新增', function () {
        text.value = ''; photo = null; newCat = ''; drawNewCat();
        sessionStorage.removeItem('wish-draft');
        document.getElementById('w-preview').hidden = true;
        document.getElementById('w-photo').value = '';
      });
    };
    document.getElementById('w-list').onclick = function (e) {
      var li = e.target.closest('li[data-id]');
      if (!li) return;
      var id = li.dataset.id;
      if (e.target.closest('.w-tag')) {
        picking = picking === id ? null : id;
        return draw();
      }
      var set = e.target.closest('[data-set]');
      if (set) {
        var value = set.dataset.set;
        return save(set, function (list) {
          var w = list.find(function (x) { return x.id === id; });
          if (w) { if (value) w.category = value; else delete w.category; }
          return { list: list, files: [] };
        }, '想做清單：整理', function () { picking = null; });
      }
      var b = e.target.closest('.del');
      if (!b) return;
      if (!confirm('確定要從清單移除嗎？')) return;
      save(b, function (list) {
        var w = list.find(function (x) { return x.id === id; });
        return {
          list: list.filter(function (x) { return x.id !== id; }),
          files: w && w.image ? [{ path: w.image, remove: true }] : []
        };
      }, '想做清單：移除', function () {});
    };
    window.scrollTo(0, 0);
  }

  /* ---------- 路由 ---------- */

  function route() {
    var e = location.hash.match(/^#\/(new|edit\/(.+))$/);
    if (e) {
      var target = e[2] && RECIPES.find(function (x) { return x.id === decodeURIComponent(e[2]); });
      if (e[1] === 'new' || target) return window.Editor.open(target || null);
    }
    if (location.hash === '#/wish') return wish();
    var m = location.hash.match(/^#\/r\/(.+)$/);
    var r = m && RECIPES.find(function (x) { return x.id === decodeURIComponent(m[1]); });
    if (r) {
      recipe(r);
    } else {
      wantAwake = false;
      setAwake();
      home();
    }
  }

  app.addEventListener('click', function (e) {
    var card = e.target.closest('.card');
    if (card) {
      state.scroll = window.scrollY;
      location.hash = '#/r/' + encodeURIComponent(card.dataset.id);
      return;
    }
    if (e.target.closest('.wish-strip')) {
      state.scroll = window.scrollY;
      location.hash = '#/wish';
      return;
    }
    if (e.target.closest('.fab')) {
      state.scroll = window.scrollY;
      location.hash = '#/new';
      return;
    }
    var sub = e.target.closest('.chip[data-sub]');
    if (sub) {
      state.sub = sub.dataset.sub;
      drawChips();
      drawGrid();
      return;
    }
    var chip = e.target.closest('[data-cat]');
    if (chip) {
      // 再點一次已選的分類就回到全部
      state.cat = chip.dataset.cat === state.cat ? '全部' : chip.dataset.cat;
      state.sub = '';
      drawChips();
      drawGrid();
    }
  });

  window.App = { esc: esc, route: route, saved: saved };
  window.addEventListener('hashchange', route);
  route();
})();
