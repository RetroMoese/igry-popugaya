/* js/store.js — механический сплит из app.js, секции: Store + DB (versioned persistence + migration). Контракт: глобалы в window. */
'use strict';
/* ==================== Store ==================== */
function createStore(reducer, initial) {
  var state = initial, subs = [];
  function notify(st, action) {
    subs.forEach(function (f) { try { f(st, action); } catch (e) { Adapters.error('store subscriber', e); } });
  }
  return {
    getState: function () { return state; },
    setState: function (next) { state = next; notify(state, { type: 'state/set' }); },
    subscribe: function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; },
    dispatch: function (action) {
      var next = reducer(state, action);
      if (next !== state) { state = next; notify(state, action); }
      return state;
    }
  };
}
function cloneState(s) {
  return {
    v: 4,
    profiles: s.profiles.map(function (p) {
      return Object.assign({}, p, {
        best: Object.assign({}, p.best), achievements: p.achievements.slice(), achievementLog: p.achievementLog.slice(),
        targetSounds: p.targetSounds.slice(), gamesOpened: p.gamesOpened.slice(), listened: p.listened.slice(),
        tutorialCounts: Object.assign({}, p.tutorialCounts), streak: Object.assign({}, p.streak), gifts: p.gifts.slice()
      });
    }),
    currentPid: s.currentPid,
    sessions: s.sessions.slice(),
    schedule: s.schedule.slice(),
    goals: s.goals.slice(),
    session: s.session ? Object.assign({}, s.session, { entries: s.session.entries.slice() }) : null,
    settings: Object.assign({}, s.settings, {
      voice: Object.assign({}, s.settings.voice), mic: Object.assign({}, s.settings.mic),
      difficulty: Object.assign({}, s.settings.difficulty), specialist: Object.assign({}, s.settings.specialist),
      access: Object.assign({}, s.settings.access), journalCols: Object.assign({}, s.settings.journalCols)
    })
  };
}
function findChild(s, id) { return s.profiles.filter(function (p) { return p.id === id; })[0]; }
function reducer(state, a) {
  var s = cloneState(state), p, i;
  switch (a.type) {
    case 'settings/patch':
      Object.keys(a.payload).forEach(function (k) {
        var v = a.payload[k];
        if (v && typeof v === 'object' && !Array.isArray(v) && s.settings[k] && typeof s.settings[k] === 'object') Object.assign(s.settings[k], v);
        else s.settings[k] = v;
      });
      return s;
    case 'child/add': s.profiles.push(a.payload); s.currentPid = a.payload.id; return s;
    case 'child/update': p = findChild(s, a.payload.id); if (p) Object.assign(p, a.payload.patch); return s;
    case 'child/select': s.currentPid = a.payload; return s;
    case 'child/remove':
      s.profiles = s.profiles.filter(function (x) { return x.id !== a.payload; });
      s.sessions = s.sessions.filter(function (x) { return x.pid !== a.payload; });
      s.goals = s.goals.filter(function (x) { return x.pid !== a.payload; });
      s.schedule = s.schedule.filter(function (x) { return x.pid !== a.payload; });
      if (s.session && s.session.pid === a.payload) s.session = null;
      if (s.currentPid === a.payload) s.currentPid = s.profiles[0] ? s.profiles[0].id : null;
      return s;
    case 'child/restore':
      s.profiles.splice(Math.min(a.payload.index, s.profiles.length), 0, a.payload.profile);
      s.sessions = s.sessions.concat(a.payload.sessions);
      s.goals = s.goals.concat(a.payload.goals);
      s.schedule = s.schedule.concat(a.payload.schedule);
      if (!s.currentPid) s.currentPid = a.payload.profile.id;
      return s;
    case 'child/praise': p = findChild(s, s.currentPid); if (p) p.praises = (p.praises || 0) + 1; return s;
    case 'child/achievement':
      p = findChild(s, a.payload.pid);
      if (p && p.achievements.indexOf(a.payload.achId) < 0) {
        p.achievements.push(a.payload.achId);
        p.achievementLog.push({ id: a.payload.achId, date: new Date(Adapters.now()).toISOString(), game: a.payload.game || null, manual: !!a.payload.manual, comment: a.payload.comment || '' });
      }
      return s;
    case 'child/opened':
      p = findChild(s, a.payload.pid);
      if (p) {
        if (p.gamesOpened.indexOf(a.payload.game) < 0) p.gamesOpened.push(a.payload.game);
        p.tutorialCounts[a.payload.game] = (p.tutorialCounts[a.payload.game] || 0) + 1;
      }
      return s;
    case 'child/listened':
      p = findChild(s, a.payload.pid);
      if (p && p.listened.indexOf(a.payload.game) < 0) p.listened.push(a.payload.game);
      return s;
    case 'session/start':
      s.session = { id: uid(), pid: a.payload, start: Adapters.now(), pausedMs: 0, pausedAt: null, note: '', entries: [] };
      s.currentPid = a.payload;
      return s;
    case 'session/pause':
      if (!s.session) return state;
      if (s.session.pausedAt) { s.session.pausedMs += Adapters.now() - s.session.pausedAt; s.session.pausedAt = null; }
      else s.session.pausedAt = Adapters.now();
      return s;
    case 'session/note': if (s.session) s.session.note = a.payload; return s;
    case 'session/entry': if (s.session) s.session.entries.push(a.payload); return s;
    case 'session/finish':
      if (!s.session) return state;
      var sess = s.session;
      if (sess.pausedAt) { sess.pausedMs += Adapters.now() - sess.pausedAt; sess.pausedAt = null; }
      var mins = Math.max(1, Math.round((Adapters.now() - sess.start - sess.pausedMs) / 60000));
      s.sessions.push({ id: sess.id, pid: sess.pid, date: new Date().toISOString(), minutes: mins, entries: sess.entries, note: a.payload || sess.note || 'Без заметки' });
      p = findChild(s, sess.pid);
      if (p) {
        p.lastSessionAt = new Date().toISOString();
        p.totalMinutes = (p.totalMinutes || 0) + mins;
        p.totalStars = (p.totalStars || 0) + Core.sessionStars(sess);
      }
      s.session = null;
      return s;
    case 'session/cancel': s.session = null; return s;
    case 'sessions/add': s.sessions.push(a.payload); return s;
    case 'sessions/update':
      i = s.sessions.map(function (x) { return x.id; }).indexOf(a.payload.id);
      if (i >= 0) s.sessions[i] = Object.assign({}, s.sessions[i], a.payload.patch);
      return s;
    case 'sessions/remove': s.sessions = s.sessions.filter(function (x) { return x.id !== a.payload; }); return s;
    case 'sessions/restore': s.sessions.splice(a.payload.index, 0, a.payload.session); return s;
    case 'schedule/add': s.schedule.push(a.payload); return s;
    case 'schedule/update':
      i = s.schedule.map(function (x) { return x.id; }).indexOf(a.payload.id);
      if (i >= 0) s.schedule[i] = Object.assign({}, s.schedule[i], a.payload.patch);
      return s;
    case 'schedule/remove': s.schedule = s.schedule.filter(function (x) { return x.id !== a.payload; }); return s;
    case 'schedule/restore': s.schedule.splice(a.payload.index, 0, a.payload.item); return s;
    case 'goals/add': s.goals.push(a.payload); return s;
    case 'goals/update':
      i = s.goals.map(function (x) { return x.id; }).indexOf(a.payload.id);
      if (i >= 0) { s.goals[i] = Object.assign({}, s.goals[i], a.payload.patch); s.goals[i].done = s.goals[i].progress >= s.goals[i].target; }
      return s;
    case 'goals/remove': s.goals = s.goals.filter(function (x) { return x.id !== a.payload; }); return s;
    case 'goals/restore': s.goals.splice(a.payload.index, 0, a.payload.item); return s;
    case 'db/replace': return Core.normalize(a.payload, Adapters.now());
    default: return state;
  }
}

/* ==================== DB: versioned persistence + migration ==================== */
var DB = {
  issue: null, migratedFrom: null, pending: null,
  parse: function (raw) { try { return JSON.parse(raw); } catch (e) { return null; } },
  /* migrate(from, to) -> boolean; result lands in DB.pending, errors are logged */
  migrate: function (from, to) {
    this.pending = null;
    if (to !== 4) { Adapters.error('DB.migrate: unsupported target version', to); return false; }
    try {
      var data = (from && from.data) ? from.data : from;
      if (!data || typeof data !== 'object' || !Array.isArray(data.profiles)) { Adapters.error('DB.migrate: incompatible payload'); return false; }
      this.pending = Core.normalize(data, Adapters.now());
      return true;
    } catch (e) { Adapters.error('DB.migrate failed', e); return false; }
  },
  backup: function (key, raw) {
    var bk = key + '-backup-' + Adapters.now();
    Adapters.storage.set(bk, raw);
    return bk;
  },
  load: function () {
    var rawV4 = Adapters.storage.get(APP.key), parsed = rawV4 ? this.parse(rawV4) : null;
    if (parsed && parsed.v === 4 && parsed.data) return Core.normalize(parsed.data, Adapters.now());
    for (var i = 0; i < APP.legacy.length; i++) {
      var k = APP.legacy[i], raw = Adapters.storage.get(k);
      if (!raw) continue;
      var old = this.parse(raw);
      if (!old) continue;
      var bk = this.backup(k, raw);
      if (this.migrate(old, 4)) { this.migratedFrom = k; Adapters.log('DB migrated from', k, 'backup:', bk); return this.pending; }
    }
    if (parsed && (!parsed.v || !parsed.data)) { this.issue = parsed; return Core.seed(Adapters.now()); }
    return Core.seed(Adapters.now());
  },
  save: function (state) { Adapters.storage.set(APP.key, JSON.stringify({ v: 4, data: state })); },
  sizeKB: function (state) { try { return (JSON.stringify(state).length / 1024).toFixed(1); } catch (e) { return '0'; } },
  migrateLegacyNow: function (state) {
    var added = { profiles: 0, sessions: 0 }, next = cloneState(state), self = this;
    APP.legacy.forEach(function (k) {
      var raw = Adapters.storage.get(k);
      if (!raw) return;
      var old = self.parse(raw);
      if (!old) return;
      var data = old.data || old;
      if (!Array.isArray(data.profiles)) return;
      data.profiles.forEach(function (p) {
        if (!next.profiles.some(function (x) { return x.id === p.id; })) { next.profiles.push(Core.normalizeProfile(p, Adapters.now())); added.profiles++; }
      });
      (data.sessions || []).forEach(function (s) {
        if (!next.sessions.some(function (x) { return x.id === s.id; })) { next.sessions.push(s); added.sessions++; }
      });
    });
    return { state: Core.normalize(next, Adapters.now()), added: added };
  }
};

var Store = createStore(reducer, DB.load());
Store.subscribe(function (s) { DB.save(s); });
function S() { return Store.getState(); }
function currentChild() { var s = S(); return s.profiles.filter(function (p) { return p.id === s.currentPid; })[0] || s.profiles[0] || null; }
function childById(id) { return S().profiles.filter(function (p) { return p.id === id; })[0]; }
function cfg(game) { return Core.DIFF[game][S().settings.difficulty[game]]; }
var mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
var coarse = matchMedia('(pointer:coarse)').matches;
var finePointer = matchMedia('(hover:hover) and (pointer:fine)').matches;
function reducedMotion() { return mqReduce.matches || S().settings.motion === 'reduced'; }
function buzz(p) { if (AudioFX.muted || !coarse || !navigator.vibrate) return; try { navigator.vibrate(p); } catch (e) {} }

