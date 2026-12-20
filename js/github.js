// 透過 GitHub API 把變更存回儲存庫（一次 commit 包含所有檔案）
(function (root) {
  'use strict';

  var API = 'https://api.github.com/repos/';
  var HEAD = '// 自動產生，請勿手改。來源是 recipes/*.json，用 python3 tools/build.py 重建\nwindow.RECIPES = ';
  var AUTHOR = { name: '食譜網站', email: 'recipes@users.noreply.github.com' };

  function make(repo, token) {
    function call(method, path, body, raw) {
      return fetch(API + repo + path, {
        method: method,
        cache: 'no-store',
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'
        },
        body: body ? JSON.stringify(body) : undefined
      }).then(function (res) {
        if (!res.ok) {
          var e = new Error('GitHub ' + res.status + ' ' + method + ' ' + path);
          e.status = res.status;
          throw e;
        }
        return raw ? res.text() : res.json();
      });
    }

    // makeChanges(read) 回傳 [{ path, text } | { path, base64 } | { path, remove: true }]
    // read(path) 讀取目前最新版本的檔案內容。若同時有人存檔會自動重試。
    async function commit(message, makeChanges) {
      for (var attempt = 0; ; attempt++) {
        var head = (await call('GET', '/git/ref/heads/main')).object.sha;
        var base = (await call('GET', '/git/commits/' + head)).tree.sha;
        var changes = await makeChanges(function (path) {
          return call('GET', '/contents/' + path + '?ref=' + head, null, true);
        });
        var tree = [];
        for (var i = 0; i < changes.length; i++) {
          var c = changes[i], sha = null;
          if (!c.remove) {
            sha = (await call('POST', '/git/blobs', c.base64 != null
              ? { content: c.base64, encoding: 'base64' }
              : { content: c.text, encoding: 'utf-8' })).sha;
          }
          tree.push({ path: c.path, mode: '100644', type: 'blob', sha: sha });
        }
        var t = await call('POST', '/git/trees', { base_tree: base, tree: tree });
        var n = await call('POST', '/git/commits', {
          message: message, tree: t.sha, parents: [head], author: AUTHOR, committer: AUTHOR
        });
        try {
          await call('PATCH', '/git/refs/heads/main', { sha: n.sha });
          return n.sha;
        } catch (e) {
          if (e.status !== 422 || attempt >= 2) throw e;
        }
      }
    }

    function canWrite() {
      return call('GET', '').then(function (r) { return !!(r.permissions && r.permissions.push); });
    }

    return { commit: commit, canWrite: canWrite };
  }

  function parseBundle(text) {
    var i = text.indexOf('window.RECIPES = ');
    return JSON.parse(text.slice(i + 17).trim().replace(/;$/, ''));
  }

  function sort(list, categories) {
    return list.sort(function (a, b) {
      var d = categories.indexOf(a.category) - categories.indexOf(b.category);
      return d || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
  }

  function bundle(list, categories) {
    return HEAD + JSON.stringify(sort(list, categories)) + ';\n';
  }

  root.GH = { make: make, parseBundle: parseBundle, bundle: bundle, sort: sort };
})(typeof window !== 'undefined' ? window : globalThis);
