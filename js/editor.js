// 新增／編輯食譜的表單，以及「家人密碼」
(function () {
  'use strict';

  var app = document.getElementById('app');
  var TOKEN = 'gh';
  var SITE = window.SITE;

  function esc(s) { return window.App.esc(s); }
  function $(id) { return document.getElementById(id); }
  function token() { return localStorage.getItem(TOKEN); }
  var cancelTo = null;   // 從食譜頁進到家人密碼時，取消要回到原本那一頁

  function shell(title, body) {
    app.innerHTML = '<div class="bar"><div class="wrap">' +
      '<button class="back" id="cancel">‹ 取消</button><span class="bar-title">' + esc(title) + '</span>' +
      '<span style="width:60px"></span></div></div><main class="wrap form">' + body + '</main>';
    $('cancel').onclick = function () {
      if (cancelTo) { var f = cancelTo; cancelTo = null; return f(); }
      history.length > 1 ? history.back() : (location.hash = '#/');
    };
    window.scrollTo(0, 0);
  }

  /* ---------- 家人密碼：用密碼把存檔金鑰加密後放在 data/key.json ---------- */

  function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }

  async function keyFrom(pw, salt) {
    var km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 600000, hash: 'SHA-256' },
      km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(text, pw) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await keyFrom(pw, salt), new TextEncoder().encode(text));
    return { v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
  }
  async function unseal(box, pw) {
    var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) },
      await keyFrom(pw, unb64(box.salt)), unb64(box.ct));
    return new TextDecoder().decode(pt);
  }

  async function gate() {
    shell('家人密碼', '<p class="hint">讀取中…</p>');
    var box = null;
    try {
      var res = await fetch('data/key.json?' + Date.now(), { cache: 'no-store' });
      if (res.ok) box = await res.json();
    } catch (e) { /* 當作尚未設定 */ }
    if (box) unlockView(box); else setupView();
  }

  function unlockView(box) {
    shell('家人密碼',
      '<p class="hint">新增或修改食譜前，請先輸入家人密碼。這支手機只需要輸入一次。</p>' +
      '<label class="field"><span>家人密碼</span><input id="pw" type="password" autocomplete="current-password"></label>' +
      '<p class="error" id="err"></p><button class="primary" id="go">確定</button>' +
      '<button class="link" id="reset">我是管理者，要重新設定</button>');
    $('go').onclick = async function () {
      this.disabled = true;
      try {
        localStorage.setItem(TOKEN, await unseal(box, $('pw').value.trim()));
        cancelTo = null;
        window.App.route();
      } catch (e) {
        $('err').textContent = '密碼不對，再試一次。';
        this.disabled = false;
      }
    };
    $('reset').onclick = setupView;
  }

  function setupView() {
    shell('第一次設定',
      '<p class="hint">這個步驟只有管理者要做一次。之後家人只要輸入「家人密碼」就能新增食譜。</p>' +
      '<ol class="hint"><li>到 GitHub 建立一組 fine-grained token：<a target="_blank" rel="noopener" href="https://github.com/settings/personal-access-tokens/new">開啟設定頁</a></li>' +
      '<li>Repository access 選「Only select repositories」，只勾 <b>' + esc(SITE.repo) + '</b></li>' +
      '<li>Permissions → Repository permissions → <b>Contents</b> 設為 Read and write</li>' +
      '<li>產生後把 token 貼到下面</li></ol>' +
      '<label class="field"><span>GitHub token</span><input id="tk" type="password" autocomplete="off"></label>' +
      '<label class="field"><span>設定家人密碼（至少 8 個字）</span><input id="pw" type="text" autocomplete="off"></label>' +
      '<p class="error" id="err"></p><button class="primary" id="go">完成設定</button>');
    $('go').onclick = async function () {
      var tk = $('tk').value.trim(), pw = $('pw').value.trim(), err = $('err'), btn = this;
      if (!tk) return void (err.textContent = '請貼上 token。');
      if (pw.length < 8) return void (err.textContent = '家人密碼至少要 8 個字。');
      btn.disabled = true; btn.textContent = '設定中…'; err.textContent = '';
      try {
        var gh = window.GH.make(SITE.repo, tk);
        if (!(await gh.canWrite())) throw new Error('no push');
        var box = await seal(tk, pw);
        await gh.commit('設定家人密碼', function () {
          return [{ path: 'data/key.json', text: JSON.stringify(box) + '\n' }];
        });
        localStorage.setItem(TOKEN, tk);
        cancelTo = null;
        window.App.route();
      } catch (e) {
        err.textContent = 'token 無法寫入這個儲存庫，請確認權限設定後再試一次。';
        btn.disabled = false; btn.textContent = '完成設定';
      }
    };
  }

  /* ---------- 份量文字 ⇄ 數字 ---------- */

  var GLYPH = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 0.33, '⅔': 0.67 };

  function parseAmount(s) {
    s = s.trim();
    if (!s) return {};
    var t = s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); })
      .replace(/／/g, '/').replace(/．/g, '.');
    var m, n, u;
    if ((m = t.match(/^(\d+)\s*又\s*(\d+)\s*\/\s*(\d+)\s*(.*)$/))) { n = +m[1] + m[2] / m[3]; u = m[4]; }
    else if ((m = t.match(/^(\d+)\s*\/\s*(\d+)\s*(.*)$/))) { n = m[1] / m[2]; u = m[3]; }
    else if ((m = t.match(/^(\d+)?\s*([½¼¾⅓⅔])\s*(.*)$/))) { n = (+m[1] || 0) + GLYPH[m[2]]; u = m[3]; }
    else if ((m = t.match(/^(\d+(?:\.\d+)?)\s*(.*)$/))) { n = +m[1]; u = m[2]; }
    else if ((m = t.match(/^半\s*(.+)$/))) { n = 0.5; u = m[1]; }
    else return { amount: s };
    // 「2-3 顆」「1 到 2 匙」這類範圍無法換算，照原文保留
    if (!(n > 0) || !isFinite(n) || /^[-~～到至]/.test(u)) return { amount: s };
    n = Math.round(n * 100) / 100;
    return u ? { amount: n, unit: u.trim() } : { amount: n };
  }

  function amountText(it) {
    if (typeof it.amount !== 'number') return it.amount || '';
    var whole = Math.floor(it.amount + 1e-9), f = Math.round((it.amount - whole) * 100) / 100;
    var frac = { 0.5: '1/2', 0.25: '1/4', 0.75: '3/4', 0.33: '1/3', 0.67: '2/3' }[f];
    var n = !f ? String(whole) : frac ? (whole ? whole + '又' + frac : frac) : String(it.amount);
    return n + (it.unit ? ' ' + it.unit : '');
  }

  /* ---------- 照片：縮到長邊 1600 再上傳 ---------- */

  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { reject(new Error('image')); };
      img.src = url;
    });
  }

  /* ---------- 表單 ---------- */

  function ingRow(it) {
    var name = it ? it.name + (it.note ? '（' + it.note + '）' : '') : '';
    return '<div class="row ing"><input class="i-name" placeholder="食材，例如：奶油（室溫放軟）" value="' + esc(name) + '">' +
      '<input class="i-amt" placeholder="份量，例如：100 公克" value="' + esc(it ? amountText(it) : '') + '">' +
      '<button type="button" class="del" aria-label="刪除這一項">×</button></div>';
  }
  function groupRow(name) {
    return '<div class="row grp"><input class="g-name" placeholder="分組名稱，例如：調味" value="' + esc(name || '') + '">' +
      '<button type="button" class="del" aria-label="刪除這個分組">×</button></div>';
  }
  function stepRow(text) {
    return '<div class="row step"><textarea rows="2" placeholder="這一步要做什麼">' + esc(text || '') + '</textarea>' +
      '<button type="button" class="del" aria-label="刪除這一步">×</button></div>';
  }

  function open(orig) {
    cancelTo = null;
    if (!token()) return gate();
    var r = orig || {};
    var cat = r.category || '';
    var sub = r.sub || '';
    var photo = null;   // 新選的照片（data URL）

    var ings = '';
    (r.ingredients || [{ items: [null, null, null] }]).forEach(function (g) {
      if (g.group) ings += groupRow(g.group);
      g.items.forEach(function (it) { ings += ingRow(it); });
    });

    // 份量單位：依大類（細項優先）帶入常用單位，使用者自己改過就不再自動換
    var UNITS = {
      '中式點心': ['個', '片', '塊', '碗', '人份'], '中式料理': ['人份', '盤', '碗', '張'],
      '西式料理': ['人份', '盤', '個'], '麵包': ['個', '條', '片'], '蛋糕': ['個', '條', '片'],
      '西點': ['個', '片', '杯', '盤'], '冰淇淋': ['球', '盒', '杯', '支'], '其他': ['人份', '個', '杯']
    };
    var SUB_UNIT = {
      '甜湯': '碗', '凍類': '杯', '酥餅餅乾': '片', '糕粿': '塊', '吐司': '條', '蛋糕捲': '條', '磅蛋糕': '條',
      '餅乾': '片', '布丁': '杯', '果凍': '杯', '餅類': '張', '湯品': '碗', '濃湯': '碗', '披薩': '個'
    };
    function unitList() {
      var list = (UNITS[cat] || ['人份', '個']).slice(), d = SUB_UNIT[sub];
      if (d) { list = list.filter(function (u) { return u !== d; }); list.unshift(d); }
      return list;
    }
    var unitAuto = !(r.servings || r.servingsUnit);
    var unit0 = unitAuto ? unitList()[0] : (r.servingsUnit || '人份');

    shell(orig ? '編輯食譜' : '新增食譜',
      '<label class="field"><span>菜名</span><input id="f-title" value="' + esc(r.title) + '"></label>' +
      '<div class="field"><span>分類</span><div class="pick" id="f-cat">' +
      SITE.categories.map(function (c) {
        return '<button type="button" class="chip' + (c === cat ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('') + '</div><div class="pick subpick" id="f-sub"></div></div>' +
      '<div class="field"><span>這個配方做出來的份量</span><div class="two">' +
      '<input id="f-serv" type="number" inputmode="numeric" min="1" placeholder="數量，例如：12" value="' + esc(r.servings) + '">' +
      '<input id="f-unit" placeholder="單位，可以自己打" value="' + esc(unit0) + '"></div><div class="pick subpick" id="f-units"></div></div>' +
      '<label class="field"><span>全部大約幾分鐘<em>可不填，含發酵或冷藏</em></span><input id="f-time" type="number" inputmode="numeric" min="1" value="' + esc(r.time) + '"></label>' +
      '<div class="two"><label class="field"><span>烤溫與時間<em>可不填</em></span><input id="f-oven" placeholder="例如：180°C 烤 15 分鐘" value="' + esc(r.oven) + '"></label>' +
      '<label class="field"><span>模具<em>可不填</em></span><input id="f-mold" placeholder="例如：6 吋圓模" value="' + esc(r.mold) + '"></label></div>' +
      '<label class="field"><span>一句話介紹<em>可不填</em></span><input id="f-intro" value="' + esc(r.intro) + '"></label>' +
      '<div class="field"><span>照片<em>可不填</em></span>' +
      '<img id="f-preview" class="preview"' + (r.image ? ' src="' + esc(r.image) + '"' : ' hidden') + ' alt="">' +
      '<label class="ghost">選擇照片<input id="f-photo" type="file" accept="image/*" hidden></label></div>' +
      '<div class="field"><span>食材</span><div id="f-ings">' + ings + '</div>' +
      '<div class="adds"><button type="button" class="ghost" id="add-ing">＋ 加一項食材</button>' +
      '<button type="button" class="ghost" id="add-grp">＋ 加分組</button></div></div>' +
      '<div class="field"><span>作法</span><div id="f-steps">' +
      (r.steps || ['', '']).map(stepRow).join('') + '</div>' +
      '<div class="adds"><button type="button" class="ghost" id="add-step">＋ 加一個步驟</button></div></div>' +
      '<label class="field"><span>小叮嚀<em>可不填，一行寫一點</em></span><textarea id="f-tips" rows="3">' + esc((r.tips || []).join('\n')) + '</textarea></label>' +
      '<label class="field"><span>標籤<em>可不填，用空格分開</em></span><input id="f-tags" placeholder="例如：家常 電鍋" value="' + esc((r.tags || []).join(' ')) + '"></label>' +
      '<p class="hint small">只填菜名和分類也可以先存，會標成「待編輯」，之後再補。</p>' +
      '<p class="error" id="err"></p><button class="primary" id="save">儲存</button>' +
      (orig ? '<button class="link danger" id="remove">刪除這道食譜</button>' : ''));

    function drawSub() {
      $('f-sub').innerHTML = ((SITE.subs || {})[cat] || []).map(function (s) {
        return '<button type="button" class="chip' + (s === sub ? ' on' : '') + '" data-s="' + esc(s) + '">' + esc(s) + '</button>';
      }).join('');
    }
    drawSub();
    function drawUnits(refill) {
      if (refill && unitAuto) $('f-unit').value = unitList()[0];
      var now = $('f-unit').value.trim();
      $('f-units').innerHTML = unitList().map(function (u) {
        return '<button type="button" class="chip' + (u === now ? ' on' : '') + '" data-u="' + esc(u) + '">' + esc(u) + '</button>';
      }).join('');
    }
    drawUnits();
    $('f-unit').oninput = function () { unitAuto = false; drawUnits(); };
    $('f-units').onclick = function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      $('f-unit').value = b.dataset.u;
      unitAuto = false;
      drawUnits();
    };
    $('f-sub').onclick = function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      sub = sub === b.dataset.s ? '' : b.dataset.s;
      drawSub();
      drawUnits(true);
    };
    $('f-cat').onclick = function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      if (cat !== b.dataset.c) sub = '';
      cat = b.dataset.c;
      drawSub();
      drawUnits(true);
      this.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === b); });
    };
    function add(listId, html) {
      $(listId).insertAdjacentHTML('beforeend', html);
      $(listId).lastElementChild.querySelector('input,textarea').focus();
    }
    $('add-ing').onclick = function () { add('f-ings', ingRow()); };
    $('add-grp').onclick = function () { add('f-ings', groupRow()); };
    $('add-step').onclick = function () { add('f-steps', stepRow()); };
    app.querySelector('.form').addEventListener('click', function (e) {
      var d = e.target.closest('.del');
      if (d) d.parentNode.remove();
    });
    $('f-photo').onchange = async function () {
      if (!this.files[0]) return;
      try {
        photo = await shrink(this.files[0]);
        $('f-preview').src = photo; $('f-preview').hidden = false;
      } catch (e) { $('err').textContent = '這張照片讀不出來，換一張試試。'; }
    };

    function collect() {
      var out = Object.assign({}, r);
      delete out.id;
      function set(k, v) { if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete out[k]; else out[k] = v; }
      set('title', $('f-title').value.trim());
      set('category', cat);
      set('sub', sub);
      set('servings', parseInt($('f-serv').value, 10) || null);
      var unit = $('f-unit').value.trim();
      set('servingsUnit', unit === '人份' || !parseInt($('f-serv').value, 10) ? '' : unit);
      set('time', parseInt($('f-time').value, 10) || null);
      set('oven', $('f-oven').value.trim());
      set('mold', $('f-mold').value.trim());
      set('intro', $('f-intro').value.trim());
      set('tips', $('f-tips').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean));
      set('tags', $('f-tags').value.split(/[\s,，、]+/).filter(Boolean));
      set('steps', Array.from(document.querySelectorAll('#f-steps textarea'))
        .map(function (t) { return t.value.trim(); }).filter(Boolean));

      var groups = [], g = null;
      Array.from($('f-ings').children).forEach(function (row) {
        if (row.classList.contains('grp')) {
          var name = row.querySelector('input').value.trim();
          g = name ? { group: name, items: [] } : { items: [] };
          groups.push(g);
          return;
        }
        var raw = row.querySelector('.i-name').value.trim();
        if (!raw) return;
        var m = raw.match(/^(.*?)[（(](.+)[）)]$/);
        var it = Object.assign({ name: (m ? m[1] : raw).trim() }, parseAmount(row.querySelector('.i-amt').value));
        if (m) it.note = m[2].trim();
        if (!g) { g = { items: [] }; groups.push(g); }
        g.items.push(it);
      });
      set('ingredients', groups.filter(function (x) { return x.items.length; }));

      if (!out.title) return '請填菜名。';
      if (!out.category) return '請選一個分類。';
      // 食材或作法還沒填就先存成「待編輯」，之後再補
      if (!out.ingredients || !out.steps) out.draft = true; else delete out.draft;
      return out;
    }

    function fail(e, btn, label) {
      if (e.status === 401) {
        localStorage.removeItem(TOKEN);
        $('err').textContent = '密碼已經失效，請回上一頁重新輸入家人密碼。';
      } else {
        $('err').textContent = '沒有存成功，請確認網路後再按一次。';
      }
      btn.disabled = false; btn.textContent = label;
    }

    $('save').onclick = async function () {
      var btn = this, rec = collect();
      if (typeof rec === 'string') return void ($('err').textContent = rec);
      $('err').textContent = '';
      btn.disabled = true; btn.textContent = '儲存中…';
      var id = r.id || 'r-' + Date.now().toString(36);
      if (photo) rec.image = 'images/' + id + '-' + Date.now().toString(36) + '.jpg';
      try {
        await window.GH.make(SITE.repo, token()).commit((orig ? '修改：' : '新增：') + rec.title, async function (read) {
          var list = window.GH.parseBundle(await read('data/recipes.js'));
          var old = list.find(function (x) { return x.id === id; });
          var changes = [];
          if (photo) {
            changes.push({ path: rec.image, base64: photo.split(',')[1] });
            if (old && old.image && old.image !== rec.image) changes.push({ path: old.image, remove: true });
          }
          list = list.filter(function (x) { return x.id !== id; });
          list.push(Object.assign({ id: id }, rec));
          changes.push({ path: 'recipes/' + id + '.json', text: JSON.stringify(rec, null, 2) + '\n' });
          changes.push({ path: 'data/recipes.js', text: window.GH.bundle(list, SITE.categories) });
          return changes;
        });
        window.App.saved(id, Object.assign({ id: id }, rec));
        location.replace('#/r/' + encodeURIComponent(id));
      } catch (e) { fail(e, btn, '儲存'); }
    };

    if (orig) $('remove').onclick = async function () {
      if (!confirm('確定要刪除「' + r.title + '」嗎？')) return;
      var btn = this;
      btn.disabled = true; btn.textContent = '刪除中…';
      try {
        await window.GH.make(SITE.repo, token()).commit('刪除：' + r.title, async function (read) {
          var list = window.GH.parseBundle(await read('data/recipes.js'));
          var old = list.find(function (x) { return x.id === r.id; });
          if (!old) return [];
          var changes = [{ path: 'recipes/' + r.id + '.json', remove: true }];
          ['image', 'source'].forEach(function (k) { if (old[k]) changes.push({ path: old[k], remove: true }); });
          list = list.filter(function (x) { return x.id !== r.id; });
          changes.push({ path: 'data/recipes.js', text: window.GH.bundle(list, SITE.categories) });
          return changes;
        });
        window.App.saved(r.id, null);
        location.replace('#/');
      } catch (e) { fail(e, btn, '刪除這道食譜'); }
    };
  }

  /* ---------- 做過的筆記 ---------- */

  // change(notes) 回傳新的筆記陣列；沒有家人密碼時先去輸入密碼並回傳 null
  async function saveNotes(r, change, message) {
    if (!token()) {
      cancelTo = window.App.route;
      gate();
      return null;
    }
    var out;
    try {
      await window.GH.make(SITE.repo, token()).commit(message, async function (read) {
        var list = window.GH.parseBundle(await read('data/recipes.js'));
        var cur = list.find(function (x) { return x.id === r.id; });
        if (!cur) throw new Error('recipe gone');
        var notes = change((cur.notes || []).slice());
        if (notes.length) cur.notes = notes; else delete cur.notes;
        out = cur;
        var rec = Object.assign({}, cur);
        delete rec.id;
        return [
          { path: 'recipes/' + r.id + '.json', text: JSON.stringify(rec, null, 2) + '\n' },
          { path: 'data/recipes.js', text: window.GH.bundle(list, SITE.categories) }
        ];
      });
    } catch (e) {
      if (e.status === 401) localStorage.removeItem(TOKEN);
      throw e;
    }
    window.App.saved(r.id, out);
    return out;
  }

  /* ---------- 想做清單 ---------- */

  // change(list) 回傳 { list, files }；files 是要一起新增或移除的截圖
  async function saveWishes(change, message) {
    if (!token()) {
      cancelTo = window.App.route;
      gate();
      return null;
    }
    var out;
    try {
      await window.GH.make(SITE.repo, token()).commit(message, async function (read) {
        var text = await read('data/wishes.js');
        var res = change(JSON.parse(text.slice(text.indexOf('window.WISHES = ') + 16).trim().replace(/;$/, '')));
        out = res.list;
        return res.files.concat([{
          path: 'data/wishes.js',
          text: '// 想做清單：由網站自動寫入，請勿手改\nwindow.WISHES = ' + JSON.stringify(out, null, 1) + ';\n'
        }]);
      });
    } catch (e) {
      if (e.status === 401) localStorage.removeItem(TOKEN);
      throw e;
    }
    return out;
  }

  window.Editor = { saveWishes: saveWishes, shrink: shrink, saveNotes: saveNotes, open: open, parseAmount: parseAmount, amountText: amountText, seal: seal, unseal: unseal };
})();
