/* Alfred web app bridge.
   The page is the same one that runs as a Claude artifact. There it asks the Claude app for its abilities with
   window.claude.use(name). Here this file answers instead: database, Claude, voice notes and downloads come
   from Darius' own server (Cloudflare Pages + D1 + his Claude API key). Loaded before the page's own script. */
(function () {
  'use strict';
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  /* ---------- sign-in ---------- */
  var gateResolve, gate = new Promise(function (r) { gateResolve = r; });
  var loginShown = false;

  function css() {
    var s = document.createElement('style');
    s.textContent =
      '#awLogin{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;background:#05080b;color:#e6f1f5;font:16px/1.45 Inter,system-ui,-apple-system,sans-serif}' +
      '#awLogin form{width:100%;max-width:340px;display:flex;flex-direction:column;gap:14px}' +
      '#awLogin .orb{width:84px;height:84px;border-radius:50%;margin:0 auto 6px;background:radial-gradient(circle at 38% 35%,#bff4ff 0,#39d0ff 28%,#0d4a63 62%,#05080b 100%);box-shadow:0 0 40px #39d0ff55}' +
      '#awLogin h1{margin:0;text-align:center;font:600 26px/1.2 "Space Grotesk",Inter,system-ui,sans-serif;letter-spacing:.01em}' +
      '#awLogin p{margin:0;text-align:center;color:#8aa0aa;font-size:15px}' +
      '#awLogin input{width:100%;padding:14px 16px;border-radius:14px;border:1px solid #1a2630;background:#0b1117;color:#e6f1f5;font-size:17px}' +
      '#awLogin input:focus{outline:2px solid #39d0ff;outline-offset:1px}' +
      '#awLogin button{padding:14px 16px;border:0;border-radius:14px;background:#39d0ff;color:#03202b;font-weight:600;font-size:17px;cursor:pointer}' +
      '#awLogin button:disabled{opacity:.6}' +
      '#awLogin .err{color:#ff8a8a;min-height:1.4em}';
    document.head.appendChild(s);
  }

  function showLogin(message) {
    if (loginShown) return;
    loginShown = true;
    var draw = function () {
      css();
      var d = document.createElement('div');
      d.id = 'awLogin';
      d.innerHTML = '<form autocomplete="on"><div class="orb" aria-hidden="true"></div><h1>Alfred</h1>' +
        '<p id="awMsg"></p>' +
        '<input type="text" name="username" value="Darius" autocomplete="username" hidden>' +
        '<input id="awPw" type="password" name="password" autocomplete="current-password" placeholder="Password" aria-label="Password" required>' +
        '<button id="awGo" type="submit">Sign in</button><p class="err" id="awErr" role="alert"></p></form>';
      document.body.appendChild(d);
      document.getElementById('awMsg').textContent = message || 'Good to see you, Darius. Your password, please.';
      var pw = document.getElementById('awPw'), go = document.getElementById('awGo'), err = document.getElementById('awErr');
      if (message && /Cloudflare/.test(message)) { pw.hidden = true; go.hidden = true; return; }
      setTimeout(function () { pw.focus(); }, 50);
      d.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        go.disabled = true; err.textContent = '';
        fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw.value }), credentials: 'same-origin' })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (x) {
            if (x.ok) { location.reload(); return; }
            go.disabled = false;
            err.textContent = (x.j && x.j.error && x.j.error.message) || 'That did not work.';
            pw.select();
          })
          .catch(function () { go.disabled = false; err.textContent = 'No connection. Try again.'; });
      });
    };
    if (document.body) draw(); else document.addEventListener('DOMContentLoaded', draw);
  }

  fetch('/api/me', { credentials: 'same-origin' }).then(function (r) {
    if (r.ok) return r.json().then(function (j) { gateResolve(j); });
    return r.json().catch(function () { return {}; }).then(function (j) {
      var code = j && j.error && j.error.code;
      if (code === 'not_configured' || code === 'db_not_ready') showLogin(j.error.message);
      else showLogin();
    });
  }).catch(function () { gateResolve({ ok: true, offline: true }); });

  /* ---------- server calls ---------- */
  function api(method, url, data) {
    return fetch(url, {
      method: method, credentials: 'same-origin',
      headers: data !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: data !== undefined ? JSON.stringify(data) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) showLogin('You were signed out. Your password, please.');
        if (!r.ok) { var e = new Error((j.error && j.error.message) || ('HTTP ' + r.status)); e.code = (j.error && j.error.code) || 'http_' + r.status; throw e; }
        return j;
      });
    });
  }
  var clone = function (v) { return v == null ? v : JSON.parse(JSON.stringify(v)); };

  /* ---------- database ---------- */
  var colls = {}; // name → { docs: {id: data}, subs: [{next, error}], sig }
  function snap(c) {
    var docs = Object.keys(c.docs).sort().map(function (id) { var d = c.docs[id]; return { id: id, exists: true, data: function () { return clone(d); } }; });
    return { docs: docs, size: docs.length, empty: !docs.length, forEach: function (f) { docs.forEach(f); }, metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function notify(name) {
    var c = colls[name]; if (!c || !c.loaded) return;
    var s = snap(c);
    c.subs.slice().forEach(function (x) { try { x.next(s); } catch (e) { console.error(e); } });
  }
  function load(name) {
    var c = colls[name];
    return api('GET', '/api/db?c=' + encodeURIComponent(name)).then(function (j) {
      var docs = {}; (j.docs || []).forEach(function (d) { docs[d.id] = d.data; });
      var sig = JSON.stringify(j.docs || []);
      var changed = !c.loaded || sig !== c.sig;
      c.docs = docs; c.sig = sig; c.loaded = true;
      if (changed) notify(name);
    }, function (e) {
      if (!c.loaded) c.subs.slice().forEach(function (x) { if (x.error) try { x.error(e); } catch (_) {} });
    });
  }
  function local(name, id, data) { // keep a subscribed collection in step with our own writes
    var c = colls[name]; if (!c || !c.loaded) return;
    if (data === null) delete c.docs[id]; else c.docs[id] = clone(data);
    c.sig = null; notify(name);
  }
  function refreshAll() { Object.keys(colls).forEach(function (n) { if (colls[n].subs.length) load(n); }); }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refreshAll(); });
  setInterval(function () { if (document.visibilityState === 'visible') refreshAll(); }, 45000);

  function splitPath(p) {
    var s = String(p), i = s.indexOf('/');
    if (i < 1 || i === s.length - 1) throw new Error('bad document path: ' + s);
    return [s.slice(0, i), s.slice(i + 1)];
  }
  var db = {
    collection: function (name) {
      name = String(name);
      return {
        onSnapshot: function (next, error) {
          var c = colls[name] || (colls[name] = { docs: {}, subs: [], loaded: false, sig: null });
          var sub = { next: next, error: error };
          c.subs.push(sub);
          if (c.loaded) setTimeout(function () { next(snap(c)); }, 0); else load(name);
          return function () { var i = c.subs.indexOf(sub); if (i >= 0) c.subs.splice(i, 1); };
        },
        add: function (data) {
          return api('POST', '/api/db?c=' + encodeURIComponent(name), { data: clone(data) }).then(function (j) {
            local(name, j.id, data); return { id: j.id, path: name + '/' + j.id };
          });
        },
        get: function () {
          return api('GET', '/api/db?c=' + encodeURIComponent(name)).then(function (j) {
            var docs = (j.docs || []).map(function (d) { return { id: d.id, exists: true, data: function () { return clone(d.data); } }; });
            return { docs: docs, size: docs.length, empty: !docs.length, forEach: function (f) { docs.forEach(f); } };
          });
        },
        doc: function (id) { return db.doc(name + '/' + id); }
      };
    },
    doc: function (path) {
      var pr = splitPath(path), name = pr[0], id = pr[1], url = '/api/db?d=' + encodeURIComponent(name + '/' + id);
      return {
        id: id, path: name + '/' + id,
        get: function () {
          return api('GET', url).then(function (j) { return { id: id, exists: !!j.exists, data: function () { return j.exists ? clone(j.data) : undefined; } }; });
        },
        set: function (data) { return api('PUT', url, { data: clone(data) }).then(function () { local(name, id, data); }); },
        update: function (part) {
          return api('PATCH', url, { data: clone(part) }).then(function () {
            var c = colls[name]; if (c && c.loaded) { var cur = c.docs[id] || {}; local(name, id, Object.assign({}, cur, part)); }
          });
        },
        delete: function () { return api('DELETE', url).then(function () { local(name, id, null); }); }
      };
    }
  };

  /* ---------- Claude ---------- */
  var MAX_ROUNDS = 16, RESULT_MAX = 32000;
  function blobToJpeg(blob) { // downsize to about 1.2 megapixels, like the Claude app does
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, Math.sqrt(1200000 / (w * h || 1)));
        var cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        res(cv.toDataURL('image/jpeg', 0.85).split(',')[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Could not read the photo.')); };
      img.src = url;
    });
  }
  function textOf(content) {
    return (content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('');
  }
  function sourcesOf(content, out) {
    (content || []).forEach(function (b) {
      if (b.type === 'text' && Array.isArray(b.citations)) b.citations.forEach(function (c) {
        if (c.url && !out.some(function (s) { return s.url === c.url; })) out.push({ url: c.url, title: c.title || c.url });
      });
    });
    if (!out.length) (content || []).forEach(function (b) {
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) b.content.slice(0, 5).forEach(function (r) {
        if (r.url && !out.some(function (s) { return s.url === r.url; })) out.push({ url: r.url, title: r.title || r.url });
      });
    });
    return out;
  }
  function abortErr(text) { return { name: 'AbortError', code: 'cancelled', message: 'Cancelled.', text: text }; }

  // One round: POST to /api/claude and read the event stream.
  function round(payload, signal, onDelta) {
    return fetch('/api/claude', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: signal })
      .then(function (r) {
        if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 401) showLogin('You were signed out. Your password, please.');
          throw { code: (j.error && j.error.code) || 'upstream_error', message: (j.error && j.error.message) || ('HTTP ' + r.status) };
        });
        var reader = r.body.getReader(), dec = new TextDecoder(), buf = '', done = null, failed = null;
        function handle(block) {
          var ev = 'message', data = '';
          block.split('\n').forEach(function (line) {
            if (line.indexOf('event:') === 0) ev = line.slice(6).trim();
            else if (line.indexOf('data:') === 0) data += line.slice(5).trim();
          });
          if (!data) return;
          var j; try { j = JSON.parse(data); } catch (e) { return; }
          if (ev === 'text') onDelta(j.t || '');
          else if (ev === 'done') done = j.message;
          else if (ev === 'error') failed = j;
        }
        function pump() {
          return reader.read().then(function (x) {
            if (x.value) {
              buf += dec.decode(x.value, { stream: true });
              var i; while ((i = buf.indexOf('\n\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 2); }
            }
            if (!x.done) return pump();
            if (buf.trim()) handle(buf);
            if (failed) throw { code: failed.code || 'upstream_error', message: failed.message || 'Claude did not answer.' };
            if (!done) throw { code: 'upstream_error', message: 'The answer broke off. Try again.' };
            return done;
          });
        }
        return pump();
      });
  }

  function sample(input, opts) {
    opts = opts || {};
    var signal = opts.signal, tier = ['quick', 'default', 'complex'].indexOf(opts.modelTier) >= 0 ? opts.modelTier : 'default';
    var messages = (typeof input === 'string' ? [{ role: 'user', content: input }] : (input || []).map(function (m) {
      return { role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content };
    })).filter(function (m) { return typeof m.content === 'string' ? m.content.trim() !== '' : Array.isArray(m.content) && m.content.length; });
    if (!messages.length || messages[messages.length - 1].role !== 'user') return Promise.reject({ code: 'invalid_request', message: 'The conversation must end with a user message.' });
    var toolDefs = [], exec = {};
    (opts.webSearch ? [] : (opts.tools || [])).forEach(function (t) {
      if (!t || !t.name) return;
      toolDefs.push({ name: t.name, description: t.description || '', input_schema: t.inputSchema || { type: 'object', properties: {} } });
      exec[t.name] = t.execute;
    });
    var all = '', sources = [], container = null, modelApplied = null;

    var prep = Promise.resolve();
    if (opts.images && opts.images.length) {
      prep = Promise.all(Array.prototype.slice.call(opts.images, 0, 5).map(blobToJpeg)).then(function (list) {
        var last = messages[messages.length - 1];
        var text = typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : last.content;
        last.content = list.map(function (b64) { return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }; }).concat(text);
      });
    }

    function step(n) {
      if (signal && signal.aborted) throw abortErr(all);
      var before = all ? all + '\n\n' : '', roundText = '';
      return round({ messages: messages, tools: toolDefs, tier: tier, webSearch: !!opts.webSearch, noMoreTools: n === MAX_ROUNDS - 1, container: container }, signal, function (d) {
        if (!d) return;
        roundText += d;
        if (opts.onText) try { opts.onText({ text: before + roundText, delta: d }); } catch (e) { console.error(e); }
      }).then(function (msg) {
        modelApplied = msg.model || modelApplied;
        if (msg.container) container = msg.container;
        messages.push({ role: 'assistant', content: msg.content });
        var t = textOf(msg.content);
        if (t.trim()) all = before + t;
        sourcesOf(msg.content, sources);
        if (msg.stop_reason === 'refusal') throw { code: 'refused', message: 'Claude declined to answer this one.', text: all };
        if (msg.stop_reason === 'pause_turn' && n < MAX_ROUNDS - 1) return step(n + 1);
        if (msg.stop_reason === 'tool_use' && n < MAX_ROUNDS - 1) {
          var calls = msg.content.filter(function (b) { return b.type === 'tool_use'; });
          return calls.reduce(function (p, call) {
            return p.then(function (results) {
              if (signal && signal.aborted) throw abortErr(all);
              var f = exec[call.name];
              return Promise.resolve().then(function () {
                if (!f) throw new Error('Unknown tool ' + call.name);
                return f(call.input || {}, { signal: signal });
              }).then(function (v) {
                var s = typeof v === 'string' ? v : JSON.stringify(v === undefined ? null : v);
                if (s.length > RESULT_MAX) s = s.slice(0, RESULT_MAX) + ' …[cut: result too long]';
                results.push({ type: 'tool_result', tool_use_id: call.id, content: s });
                return results;
              }, function (e) {
                if (signal && signal.aborted) throw abortErr(all);
                results.push({ type: 'tool_result', tool_use_id: call.id, content: 'Error: ' + ((e && e.message) || String(e)), is_error: true });
                return results;
              });
            });
          }, Promise.resolve([])).then(function (results) {
            messages.push({ role: 'user', content: results });
            return step(n + 1);
          });
        }
        return { text: all, truncated: msg.stop_reason === 'max_tokens', modelTierApplied: tier, modelApplied: modelApplied, sources: sources.slice(0, 8) };
      });
    }

    return gate.then(function () { return prep; }).then(function () { return step(0); }).catch(function (e) {
      if ((e && e.name === 'AbortError') || (signal && signal.aborted)) throw abortErr(all);
      if (e && e.code) { if (e.text == null) e.text = all; throw e; }
      throw { code: 'upstream_error', message: (e && e.message) || 'No connection. Try again.', text: all };
    });
  }
  sample.limits = function () {
    return Promise.resolve({ maxPromptBytes: 4000000, images: { maxCount: 5, maxMegapixels: 1.2 }, tools: { maxCount: 16 }, modelTiers: ['default', 'complex', 'quick'], webSearch: true });
  };

  /* ---------- voice notes (Safari / Chrome speech recognition) ---------- */
  function dictation() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    var rec = null, on = false, stopWait = null, cb = { p: [], f: [], s: [] };
    function emit(k, x) { cb[k].forEach(function (f) { try { f(x); } catch (e) { console.error(e); } }); }
    function langNow() {
      var l = null; try { l = JSON.parse(localStorage.getItem('jv.lang')); } catch (e) {}
      return (l || document.documentElement.lang) === 'de' ? 'de-DE' : 'en-US';
    }
    return {
      start: function (o) {
        return new Promise(function (res, rej) {
          var ok = false, reason = '', text = '';
          try { rec = new SR(); rec.lang = (o && o.language) ? (o.language === 'de' ? 'de-DE' : o.language === 'en' ? 'en-US' : o.language) : langNow(); rec.continuous = true; rec.interimResults = true; }
          catch (e) { rej({ code: 'unavailable' }); return; }
          var to = setTimeout(function () { if (!ok) { try { rec.abort(); } catch (e) {} rej({ code: 'unavailable' }); } }, 6000);
          rec.onstart = function () { ok = true; on = true; clearTimeout(to); emit('s', { state: 'listening' }); res(); };
          // Safari can resend earlier pieces, so the whole text is rebuilt from all results each time;
          // the page gets it as live partial text, and once as final text when recording ends.
          rec.onresult = function (e) {
            var t = '';
            for (var i = 0; i < e.results.length; i++) {
              var s = String(e.results[i][0].transcript || '').replace(/\s+/g, ' ').trim(), lt = t.toLowerCase(), ls = s.toLowerCase();
              if (!s) continue;
              if (t && ls.indexOf(lt) === 0) t = s;                       // a piece that repeats everything so far
              else if (t && lt.slice(-ls.length) === ls) continue;        // a piece we already have
              else t = t ? t + ' ' + s : s;
            }
            text = t;
            if (text) emit('p', { text: text });
          };
          rec.onerror = function (e) {
            reason = /not-allowed|service-not-allowed/.test(e.error) ? 'not_granted' : e.error === 'aborted' ? 'stopped' : e.error;
            if (!ok) { clearTimeout(to); rej({ code: reason }); }
          };
          rec.onend = function () {
            var was = on; on = false;
            if (was) { if (text) emit('f', { text: text }); emit('s', { state: 'idle', reason: reason || 'stopped' }); }
            if (stopWait) { stopWait(); stopWait = null; }
          };
          try { rec.start(); } catch (e) { clearTimeout(to); rej({ code: 'unavailable' }); }
        });
      },
      stop: function () { return new Promise(function (res) { if (!rec || !on) return res(); stopWait = res; try { rec.stop(); } catch (e) { res(); } setTimeout(function () { if (stopWait) { stopWait(); stopWait = null; } }, 3000); }); },
      active: function () { return on; },
      onPartial: function (f) { cb.p.push(f); }, onFinal: function (f) { cb.f.push(f); }, onState: function (f) { cb.s.push(f); }
    };
  }

  /* ---------- downloads ---------- */
  var downloads = {
    save: function (o) {
      var name = String((o && o.filename) || 'Alfred.txt').replace(/[\\/:*?"<>|]+/g, '-');
      var type = /\.json$/i.test(name) ? 'application/json' : /\.html?$/i.test(name) ? 'text/html' : /\.csv$/i.test(name) ? 'text/csv' : /\.svg$/i.test(name) ? 'image/svg+xml' : 'text/plain';
      var blob = o && o.data instanceof Blob ? o.data : new Blob([o && o.data != null ? o.data : ''], { type: type + ';charset=utf-8' });
      var anchor = function () {
        var url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        return { saved: true };
      };
      // On the iPhone the share sheet ("Save to Files") is the reliable way to keep a file.
      if (isIOS && navigator.canShare) {
        try {
          var file = new File([blob], name, { type: blob.type || type });
          if (navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).then(function () { return { saved: true }; }, function (e) {
            if (e && e.name === 'AbortError') return { saved: false };
            return anchor();
          });
        } catch (e) {}
      }
      return Promise.resolve(anchor());
    }
  };

  /* ---------- what the page asks for ---------- */
  var made = {};
  var makers = {
    db: function () { return db; },
    sample: function () { return sample; },
    dictation: dictation,
    downloads: function () { return downloads; }
  };
  window.claude = {
    standalone: true,
    use: function (name) {
      return gate.then(function () {
        if (!makers[name]) return null;
        if (!(name in made)) made[name] = makers[name]();
        return made[name];
      });
    }
  };
})();
