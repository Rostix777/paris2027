/* ai-superapp dashboard — React 18 + htm + FF Token System (window.FFDS) */
(function () {
  'use strict';
  var React = window.React;
  var html = window.htm.bind(React.createElement);
  var F = window.FFDS;
  var CFG = window.SUPERAPP_CONFIG || {};
  var useState = React.useState, useEffect = React.useEffect, useMemo = React.useMemo, useRef = React.useRef;

  var MOCK = /[?&]mock=1/.test(location.search);
  var AUTH_KEY = 'sa-auth', NAME_KEY = 'sa-name';

  // ---------- справочники ----------
  var BUCKETS = [
    { key: 'done', label: 'Готово', color: 'var(--baseGreen)' },
    { key: 'test', label: 'Можно тестировать', hint: 'на RC или PROD, задача не закрыта', color: 'var(--baseBlue)' },
    { key: 'dev', label: 'В разработке', hint: 'есть MR или рабочий лейбл', color: 'var(--baseYellow)' },
    { key: 'todo', label: 'Не начато', color: 'var(--textTertiary)' },
    { key: 'blocked', label: 'Blocked', color: 'var(--baseRed)' }
  ];
  var STATUS = { done: ['done', 'success'], todo: ['todo', 'neutral'], blocked: ['blocked', 'danger'] };
  var TYPE = { 'навык': 'brandNeutral', 'ядро': 'systemNeutral', 'баг': 'dangerNeutral', 'дизайн': 'alertNeutral' };
  var ENV = { PROD: 'success', RC: 'system', Dev: 'alertNeutral' };
  var TEST = { 'протестировано': 'successNeutral', testing: 'systemNeutral', skip_qa: 'neutral' };
  var CHECKS = [['ios', 'iOS'], ['android', 'Android'], ['web', 'Web'], ['mobweb', 'MobWeb']];
  var PLATFORM_ORDER = ['Бэкенд', 'TN (бэк + веб)', 'Веб', 'Мобильный веб', 'iOS', 'Android', 'Приложение', 'Дизайн', 'Прочее'];

  // ---------- API ----------
  function api(action, payload, auth) {
    if (MOCK) return mockApi(action, payload);
    if (!CFG.api) return Promise.reject(new Error('not_configured'));
    var body = Object.assign({ action: action }, auth || {}, payload || {});
    return fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) throw new Error(j.error || 'error'); return j; });
  }
  var mockState = null;
  function mockApi(action, p) {
    if (action === 'login') return Promise.resolve({ ok: true });
    if (action === 'data') {
      if (mockState) return Promise.resolve(mockState);
      return fetch('mock/tasks.json').then(function (r) { return r.json(); }).then(function (d) {
        var tasks = d.rows.map(function (r) { return Object.assign({ ios: false, android: false, web: false, mobweb: false, widget: r.widgetAuto }, r); });
        var past = JSON.parse(JSON.stringify(d.snapshot));
        Object.keys(past).forEach(function (k) { if (past[k].done) past[k].done = Math.max(0, past[k].done - 9); });
        mockState = { ok: true, tasks: tasks, comments: [{ time: new Date().toISOString(), key: tasks[0].key, author: 'Мок', text: 'Тестовый комментарий' }],
          history: [{ date: '2026-12-04', data: past }, { date: '2026-12-11', data: d.snapshot }],
          meta: { last_sync: new Date().toISOString(), root_epic: 451, epics: JSON.stringify(d.epics), total: tasks.length } };
        return mockState;
      });
    }
    if (action === 'comment') return Promise.resolve({ ok: true, comment: { time: new Date().toISOString(), key: p.key, author: p.author, text: p.text } });
    return Promise.resolve({ ok: true });
  }

  // ---------- утилиты ----------
  function pct(a, b) { return b ? Math.round(a * 100 / b) : 0; }
  function fmtDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleString('ru-RU', { timeZone: 'Asia/Nicosia', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function fmtShort(s) { var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '.' + p[1] : s; }
  function isTrue(v) { return v === true || v === 'TRUE' || v === 'true'; }
  function count(rows) {
    var c = { total: rows.length };
    BUCKETS.forEach(function (b) { c[b.key] = 0; });
    rows.forEach(function (r) { c[r.bucket] = (c[r.bucket] || 0) + 1; });
    return c;
  }
  function sumSnap(s) { var t = 0; Object.keys(s || {}).forEach(function (k) { t += s[k]; }); return t; }

  // Снимок для сравнения: самый свежий, сделанный ≥ 6 дней назад (иначе самый ранний)
  function baseline(history) {
    if (!history || history.length < 2) return null;
    var now = Date.now(), pick = null;
    history.forEach(function (h) { if (now - new Date(h.date).getTime() >= 6 * 864e5) pick = h; });
    return pick || (history[0].date !== history[history.length - 1].date ? history[0] : null);
  }

  // ---------- мелкие компоненты ----------
  function StackBar(props) {
    var c = props.c, total = c.total || 1;
    return html`<div class="sa-bar ${props.thin ? 'sa-bar--thin' : ''}" role="img"
      aria-label=${BUCKETS.map(function (b) { return b.label + ' ' + (c[b.key] || 0); }).join(', ')}>
      ${BUCKETS.map(function (b) {
        var v = c[b.key] || 0;
        return v ? html`<span key=${b.key} style=${{ width: (v * 100 / total) + '%', background: b.color }} title=${b.label + ': ' + v}></span>` : null;
      })}
    </div>`;
  }

  function Delta(props) {
    if (props.d == null || props.d === 0) return null;
    return html`<span class="sa-delta">${props.d > 0 ? '+' + props.d : props.d}</span>`;
  }

  function Legend() {
    return html`<div class="sa-legend">${BUCKETS.map(function (b) {
      return html`<span key=${b.key} class="sa-legend__item" title=${b.hint || ''}><i style=${{ background: b.color }}></i>${b.label}</span>`;
    })}</div>`;
  }

  // ---------- логин ----------
  function Login(props) {
    var _l = useState(''), login = _l[0], setLogin = _l[1];
    var _p = useState(''), pass = _p[0], setPass = _p[1];
    var _e = useState(''), err = _e[0], setErr = _e[1];
    var _b = useState(false), busy = _b[0], setBusy = _b[1];
    function submit(e) {
      e.preventDefault();
      setBusy(true); setErr('');
      var auth = { login: login.trim(), password: pass };
      api('login', null, auth).then(function () {
        localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
        props.onAuth(auth);
      }).catch(function (x) {
        setErr(x.message === 'auth' ? 'Неверный логин или пароль' : x.message === 'not_configured' ? 'Сайт ещё не подключён к таблице (config.js → api)' : 'Сервер недоступен: ' + x.message);
      }).then(function () { setBusy(false); });
    }
    return html`<div class="sa-login">
      <form class="sa-card sa-login__card" onSubmit=${submit}>
        <div class="sa-eyebrow">AI SUPERAPP</div>
        <h1 class="h2 sa-login__title">Дашборд разработки</h1>
        <p class="footnote sa-muted">Для разработки, QA, руководителей и продукта. Вход по общему логину.</p>
        <label class="sa-field"><span class="captionSm sa-muted">Логин</span>
          <${F.Input} size="lg" value=${login} onChange=${function (e) { setLogin(e.target.value); }} autoComplete="username" autoFocus />
        </label>
        <label class="sa-field"><span class="captionSm sa-muted">Пароль</span>
          <${F.Input} size="lg" type="password" value=${pass} onChange=${function (e) { setPass(e.target.value); }} autoComplete="current-password" error=${!!err} />
        </label>
        ${err ? html`<${F.InlineNotification} type="danger" size="sm">${err}</${F.InlineNotification}>` : null}
        <${F.Button} type=${busy || !login || !pass ? 'disabled' : 'primary'} size="lg" htmlType="submit" fullWidth disabled=${busy || !login || !pass}>${busy ? 'Проверяю…' : 'Войти'}</${F.Button}>
      </form>
    </div>`;
  }

  // ---------- шапка-статус ----------
  function Overview(props) {
    var tasks = props.tasks, base = props.base, meta = props.meta;
    var c = count(tasks);
    var bc = base && base.data && base.data['Всего'];
    var paris = tasks.filter(function (t) { return isTrue(t.paris); });
    var pc = count(paris);
    var bugs = tasks.filter(function (t) { return t.type === 'баг' && t.status !== 'done'; }).length;
    var epics = [];
    try { epics = JSON.parse(meta.epics || '[]'); } catch (e) { /* ignore */ }

    var platforms = useMemo(function () {
      var by = {};
      tasks.forEach(function (t) { (by[t.platform] = by[t.platform] || []).push(t); });
      var keys = Object.keys(by).sort(function (a, b) {
        var ia = PLATFORM_ORDER.indexOf(a), ib = PLATFORM_ORDER.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
      var rows = keys.map(function (k) { return Object.assign({ id: k, name: k }, count(by[k])); });
      rows.push(Object.assign({ id: '__total', name: 'Всего', total_: true }, c));
      return rows;
    }, [tasks]);

    function d(name, key) {
      if (!base || !base.data) return null;
      var s = base.data[name === 'Всего' ? 'Всего' : name];
      if (!s) return null;
      var cur = platforms.filter(function (p) { return p.name === name; })[0];
      if (!cur) return null;
      return key === 'total' ? cur.total - sumSnap(s) : (cur[key] || 0) - (s[key] || 0);
    }
    function num(key, cls) {
      return function (row) {
        return html`<span class=${'sa-num ' + (cls || '') + (row.total_ ? ' sa-strong' : '')}>${row[key] || 0}<${Delta} d=${d(row.name, key)} /></span>`;
      };
    }
    var cols = [
      { key: 'name', title: 'Платформа', render: function (r) { return html`<span class=${r.total_ ? 'sa-strong' : ''}>${r.name}</span>`; } },
      { key: 'total', title: 'Задач', align: 'right', render: num('total') },
      { key: 'done', title: 'Готово', align: 'right', render: num('done', 'sa-c-done') },
      { key: 'test', title: 'Тестировать', align: 'right', render: num('test', 'sa-c-test') },
      { key: 'dev', title: 'В работе', align: 'right', render: num('dev', 'sa-c-dev') },
      { key: 'todo', title: 'Не начато', align: 'right', render: num('todo', 'sa-c-todo') },
      { key: 'blocked', title: 'Blocked', align: 'right', render: num('blocked', 'sa-c-blocked') },
      { key: 'bar', title: '', width: '34%', render: function (r) { return html`<div class="sa-barcell"><${StackBar} c=${r} thin /></div>`; } }
    ];
    var canTest = tasks.filter(function (t) { return t.bucket === 'test' && t.test !== 'протестировано' && t.test !== 'skip_qa'; }).length;

    return html`<section class="sa-overview">
      <div class="sa-eyebrow">AI SUPERAPP · ЭПИК <a href=${CFG.rootEpicUrl} target="_blank" rel="noopener">TN&451</a>${epics.length > 1 ? ' С ' + (epics.length - 1) + ' ПОДЭПИКАМИ' : ''} · ${fmtDate(meta.last_sync)} (КИПР)</div>
      <h1 class="h1 sa-title">Статус разработки: ${pct(c.done, c.total)}% задач готово</h1>
      <p class="body sa-lead">В эпике <b>${c.total}</b> задач:
        ${' '}<span class="sa-c-done sa-strong">${c.done} готово</span> (${pct(c.done, c.total)}%),
        ${' '}<span class="sa-c-test sa-strong">${c.test} можно тестировать</span> (${pct(c.test, c.total)}%),
        ${' '}<span class="sa-c-dev sa-strong">${c.dev} в разработке</span> (${pct(c.dev, c.total)}%),
        ${' '}<span class="sa-c-todo sa-strong">${c.todo} не начато</span> (${pct(c.todo, c.total)}%)${c.blocked ? html`, <span class="sa-c-blocked sa-strong">${c.blocked} blocked</span>` : ''}.
        ${bc ? html` ${fmtShort(base.date)} было ${sumSnap(bc)} задач и ${pct(bc.done || 0, sumSnap(bc))}% готово.` : null}
      </p>
      <${StackBar} c=${c} />
      <${Legend} />

      <div class="sa-kpis">
        <button class="sa-card sa-kpi" onClick=${function () { props.onQuick('test'); }}>
          <span class="captionSm sa-muted">Можно тестировать сейчас</span>
          <span class="h2 sa-c-test">${canTest}</span>
          <span class="captionSm sa-muted">на RC / PROD, тест ещё не пройден</span>
        </button>
        <button class="sa-card sa-kpi" onClick=${function () { props.onQuick('paris'); }}>
          <span class="captionSm sa-muted">PARIS 2027 · MVP запуска</span>
          <span class="h2">${pc.done}<span class="sa-muted"> / ${pc.total}</span></span>
          <${F.ProgressBar} value=${pct(pc.done, pc.total)} size="sm" aria-label="Готовность PARIS2027" />
        </button>
        <button class="sa-card sa-kpi" onClick=${function () { props.onQuick('blocked'); }}>
          <span class="captionSm sa-muted">Blocked</span>
          <span class="h2 sa-c-blocked">${c.blocked}</span>
          <span class="captionSm sa-muted">лейбл Blocked</span>
        </button>
        <button class="sa-card sa-kpi" onClick=${function () { props.onQuick('bugs'); }}>
          <span class="captionSm sa-muted">Открытые баги</span>
          <span class="h2">${bugs}</span>
          <span class="captionSm sa-muted">лейблы bug, bug_on_prod</span>
        </button>
      </div>

      <div class="sa-card sa-platforms">
        <h2 class="h4">По платформам</h2>
        <${F.Table} columns=${cols} rows=${platforms} hover=${false} aria-label="Статус по платформам" />
        <p class="captionSm sa-muted sa-note">${base ? 'Мелкие цифры — изменение с ' + fmtShort(base.date) + '. ' : ''}Платформа — из заголовка задачи и лейблов; «TN (бэк + веб)» — задачи tradernet без платформы в заголовке. «Можно тестировать» — лейбл now on RC / now on PROD у незакрытой задачи.</p>
      </div>
    </section>`;
  }

  // ---------- комментарии ----------
  function CommentsModal(props) {
    var t = props.task;
    var _n = useState(localStorage.getItem(NAME_KEY) || ''), name = _n[0], setName = _n[1];
    var _t = useState(''), text = _t[0], setText = _t[1];
    var _b = useState(false), busy = _b[0], setBusy = _b[1];
    var _e = useState(''), err = _e[0], setErr = _e[1];
    var list = props.comments.filter(function (c) { return c.key === t.key; });
    function send() {
      if (!text.trim() || !name.trim()) return;
      setBusy(true); setErr('');
      localStorage.setItem(NAME_KEY, name.trim());
      props.onSend({ key: t.key, author: name.trim(), text: text.trim() }).then(function () { setText(''); })
        .catch(function (x) { setErr('Не сохранилось: ' + x.message); })
        .then(function () { setBusy(false); });
    }
    return html`<${F.ModalDesk} open size="md" title=${t.key} onClose=${props.onClose}>
      <div class="sa-modal">
        <div class="captionSm sa-muted">${t.key} · ${t.platform} · ${t.epic}</div>
        <h3 class="h4"><a href=${t.url} target="_blank" rel="noopener" class="sa-link">${t.title}</a></h3>
        <div class="sa-comments">
          ${list.length ? list.map(function (c, i) {
            return html`<div key=${i} class="sa-comment">
              <div class="captionSm sa-muted"><b class="sa-strong-text">${c.author}</b> · ${fmtDate(c.time)}</div>
              <div class="footnote sa-pre">${c.text}</div>
            </div>`;
          }) : html`<div class="footnote sa-muted">Комментариев пока нет.</div>`}
        </div>
        <label class="sa-field"><span class="captionSm sa-muted">Ваше имя</span>
          <${F.Input} size="md" value=${name} placeholder="Как подписать комментарий" onChange=${function (e) { setName(e.target.value); }} />
        </label>
        <label class="sa-field"><span class="captionSm sa-muted">Комментарий</span>
          <${F.TextArea} size="md" rows=${4} value=${text} placeholder="Что важно знать по задаче" onChange=${function (e) { setText(e.target.value); }} />
        </label>
        ${err ? html`<${F.InlineNotification} type="danger" size="sm">${err}</${F.InlineNotification}>` : null}
        <div class="sa-row-end">
          <${F.Button} type="neutral" size="md" onClick=${props.onClose}>Закрыть</${F.Button}>
          <${F.Button} type=${busy || !text.trim() || !name.trim() ? 'disabled' : 'primary'} size="md" disabled=${busy || !text.trim() || !name.trim()} onClick=${send}>${busy ? 'Сохраняю…' : 'Добавить комментарий'}</${F.Button}>
        </div>
      </div>
    </${F.ModalDesk}>`;
  }

  // ---------- таблица задач ----------
  var ALL = 'Все';
  function opts(list) { return [ALL].concat(list); }
  function uniq(tasks, key) {
    var s = {};
    tasks.forEach(function (t) { if (t[key]) s[t[key]] = 1; });
    return Object.keys(s).sort();
  }

  function Tasks(props) {
    var tasks = props.tasks, f = props.filters, setF = props.setFilters;
    var _p = useState(1), page = _p[0], setPage = _p[1];
    var _rp = useState(50), perPage = _rp[0], setPerPage = _rp[1];
    var _s = useState({ key: 'key', dir: 'desc' }), sort = _s[0], setSort = _s[1];
    var commentsBy = useMemo(function () {
      var m = {};
      props.comments.forEach(function (c) { m[c.key] = (m[c.key] || 0) + 1; });
      return m;
    }, [props.comments]);

    var filtered = useMemo(function () {
      var q = f.q.trim().toLowerCase();
      var out = tasks.filter(function (t) {
        if (q && (t.key + ' ' + t.title + ' ' + t.author + ' ' + t.labels).toLowerCase().indexOf(q) < 0) return false;
        if (f.status !== ALL && t.status !== f.status) return false;
        if (f.type !== ALL && t.type !== f.type) return false;
        if (f.platform !== ALL && t.platform !== f.platform) return false;
        if (f.env !== ALL && (t.env || '—') !== f.env) return false;
        if (f.test !== ALL && (t.test || '—') !== f.test) return false;
        if (f.epic !== ALL && t.epic !== f.epic) return false;
        if (f.bucket && t.bucket !== f.bucket) return false;
        if (f.paris && !isTrue(t.paris)) return false;
        if (f.canTest && !(t.bucket === 'test' && t.test !== 'протестировано' && t.test !== 'skip_qa')) return false;
        if (f.hideDone && t.status === 'done') return false;
        return true;
      });
      var dir = sort.dir === 'asc' ? 1 : -1;
      out.sort(function (a, b) {
        if (sort.key === 'key') {
          var pa = a.key.split('#'), pb = b.key.split('#');
          return pa[0] === pb[0] ? dir * (pa[1] - pb[1]) : pa[0] < pb[0] ? -1 : 1;
        }
        var va = String(a[sort.key] || ''), vb = String(b[sort.key] || '');
        return dir * va.localeCompare(vb, 'ru');
      });
      return out;
    }, [tasks, f, sort]);

    useEffect(function () { setPage(1); }, [f, perPage]);
    var pageCount = Math.max(1, Math.ceil(filtered.length / perPage));
    var rows = filtered.slice((page - 1) * perPage, page * perPage).map(function (t) { return Object.assign({ id: t.key }, t); });

    function sorter(key) {
      return {
        header: 'sort', sort: sort.key === key ? sort.dir : null,
        onSort: function () { setSort({ key: key, dir: sort.key === key && sort.dir === 'desc' ? 'asc' : 'desc' }); }
      };
    }
    function badge(map, v, label) {
      if (!v) return html`<span class="sa-empty">—</span>`;
      return html`<${F.Badge} size="sm" type=${map[v] || 'neutral'}>${label || v}</${F.Badge}>`;
    }
    var cols = [
      Object.assign({ key: 'key', title: '№', width: 110, render: function (t) {
        return html`<a class="sa-link sa-mono" href=${t.url} target="_blank" rel="noopener">${t.key}</a>`;
      } }, sorter('key')),
      Object.assign({ key: 'status', title: 'Статус', width: 96, render: function (t) { var s = STATUS[t.status] || [t.status, 'neutral']; return badge({ x: s[1] }, 'x', s[0]); } }, sorter('status')),
      Object.assign({ key: 'title', title: 'Задача', width: 340, render: function (t) {
        return html`<div class="sa-titlecell">
          <a class="sa-link footnote" href=${t.url} target="_blank" rel="noopener">${t.title}</a>
          <div class="captionSm sa-muted">${t.platform}${t.stage ? ' · ' + t.stage : ''} · ${t.epic}</div>
        </div>`;
      } }, sorter('title')),
      Object.assign({ key: 'type', title: 'Тип', width: 90, render: function (t) { return badge(TYPE, t.type); } }, sorter('type')),
      { key: 'widget', title: 'Виджет', width: 86, render: function (t) { return t.widget ? html`<span class="captionSm">${t.widget}</span>` : html`<span class="sa-empty">—</span>`; } },
      Object.assign({ key: 'env', title: 'Где', width: 72, render: function (t) { return badge(ENV, t.env); } }, sorter('env')),
      Object.assign({ key: 'author', title: 'Автор', width: 120, render: function (t) { return html`<span class="captionSm">${t.author}</span>`; } }, sorter('author')),
      Object.assign({ key: 'test', title: 'Тест', width: 120, render: function (t) { return badge(TEST, t.test); } }, sorter('test')),
      { key: 'checks', title: 'Протестировано', width: 170, render: function (t) {
        return html`<div class="sa-checks">${CHECKS.map(function (c) {
          return html`<${F.Checkbox} key=${c[0]} checked=${isTrue(t[c[0]])} onChange=${function (v) { props.onCheck(t, c[0], v); }}>${c[1]}</${F.Checkbox}>`;
        })}</div>`;
      } },
      { key: 'paris', title: 'PARIS', width: 86, render: function (t) { return isTrue(t.paris) ? html`<${F.Badge} size="sm" type="brand">PARIS2027</${F.Badge}>` : html`<span class="sa-empty">—</span>`; } },
      { key: 'comments', title: '', width: 124, render: function (t) {
        var n = commentsBy[t.key] || 0;
        return html`<${F.Button} type=${n ? 'secondary' : 'neutral'} size="xs" onClick=${function () { props.onOpen(t); }}>${n ? 'Комменты · ' + n : '+ коммент'}</${F.Button}>`;
      } }
    ];

    function sel(key, label, list) {
      return html`<label class="sa-filter"><span class="captionSm sa-muted">${label}</span>
        <${F.Select} size="sm" options=${opts(list)} value=${f[key]} onChange=${function (v) { setF(Object.assign({}, f, (function () { var o = {}; o[key] = v; o.bucket = ''; return o; })())); }} aria-label=${label} />
      </label>`;
    }
    function chip(key, label) {
      return html`<${F.Chip} active=${!!f[key]} onClick=${function () { var o = Object.assign({}, f); o[key] = !f[key]; setF(o); }}>${label}</${F.Chip}>`;
    }
    var bucketLabel = f.bucket ? (BUCKETS.filter(function (b) { return b.key === f.bucket; })[0] || {}).label : '';

    return html`<section class="sa-card sa-tasks" id="tasks">
      <div class="sa-tasks__head">
        <h2 class="h4">Задачи <span class="sa-muted">${filtered.length} из ${tasks.length}</span></h2>
        <div class="sa-search"><${F.Input} size="sm" iconLeft="search" placeholder="Номер, название, автор, лейбл" value=${f.q} onChange=${function (e) { setF(Object.assign({}, f, { q: e.target.value })); }} /></div>
      </div>
      <div class="sa-filters">
        ${sel('status', 'Статус', ['done', 'todo', 'blocked'])}
        ${sel('type', 'Тип', uniq(tasks, 'type'))}
        ${sel('platform', 'Платформа', uniq(tasks, 'platform'))}
        ${sel('env', 'Где', ['Dev', 'RC', 'PROD', '—'])}
        ${sel('test', 'Тест', ['skip_qa', 'testing', 'протестировано', '—'])}
        ${sel('epic', 'Эпик', uniq(tasks, 'epic'))}
      </div>
      <div class="sa-chips">
        ${chip('canTest', 'Можно тестировать')}
        ${chip('paris', 'PARIS2027')}
        ${chip('hideDone', 'Скрыть готовые')}
        ${bucketLabel ? html`<${F.Chip} active iconRight="close" onClick=${function () { setF(Object.assign({}, f, { bucket: '' })); }}>${bucketLabel}</${F.Chip}>` : null}
        <${F.ButtonText} size="sm" onClick=${props.onReset}>Сбросить фильтры</${F.ButtonText}>
      </div>
      <div class="sa-tablewrap">
        <${F.Table} columns=${cols} rows=${rows} zebra stickyFirstColumn aria-label="Задачи ai-superapp" />
      </div>
      ${filtered.length > perPage || perPage !== 50 ? html`<${F.Pagination} page=${page} pageCount=${pageCount} onPageChange=${setPage}
        total=${filtered.length} rowsPerPage=${perPage} rowsPerPageOptions=${[25, 50, 100, 200]} onRowsPerPageChange=${setPerPage}
        showRowsPerPage showCounter labels=${{ rowsPerPage: 'Строк на странице', of: 'из', prev: 'Назад', next: 'Вперёд' }} />` : null}
    </section>`;
  }

  // ---------- приложение ----------
  var EMPTY_F = { q: '', status: ALL, type: ALL, platform: ALL, env: ALL, test: ALL, epic: ALL, bucket: '', paris: false, canTest: false, hideDone: false };

  function App() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { /* ignore */ }
    var _a = useState(saved), auth = _a[0], setAuth = _a[1];
    var _d = useState(null), data = _d[0], setData = _d[1];
    var _e = useState(''), err = _e[0], setErr = _e[1];
    var _l = useState(false), loading = _l[0], setLoading = _l[1];
    var _f = useState(EMPTY_F), filters = _f[0], setFilters = _f[1];
    var _o = useState(null), open = _o[0], setOpen = _o[1];
    var _t = useState(document.documentElement.getAttribute('data-theme') === 'dark'), dark = _t[0], setDark = _t[1];
    var _n = useState(null), toast = _n[0], setToast = _n[1];
    var tasksRef = useRef(null);

    function load() {
      if (!auth) return;
      setLoading(true);
      api('data', null, auth).then(function (j) { setData(j); setErr(''); })
        .catch(function (x) {
          if (x.message === 'auth') { localStorage.removeItem(AUTH_KEY); setAuth(null); return; }
          setErr('Не удалось загрузить данные: ' + x.message);
        })
        .then(function () { setLoading(false); });
    }
    useEffect(load, [auth]);
    useEffect(function () {
      if (!auth) return;
      var id = setInterval(load, 5 * 60 * 1000);
      return function () { clearInterval(id); };
    }, [auth]);
    useEffect(function () {
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      localStorage.setItem('sa-theme', dark ? 'dark' : 'light');
    }, [dark]);
    useEffect(function () {
      if (!toast) return;
      var id = setTimeout(function () { setToast(null); }, 3500);
      return function () { clearTimeout(id); };
    }, [toast]);

    if (!auth) return html`<${Login} onAuth=${setAuth} />`;

    function logout() { localStorage.removeItem(AUTH_KEY); setAuth(null); setData(null); }
    function quick(kind) {
      var f = Object.assign({}, EMPTY_F);
      if (kind === 'test') f.canTest = true;
      if (kind === 'paris') f.paris = true;
      if (kind === 'blocked') f.status = 'blocked';
      if (kind === 'bugs') { f.type = 'баг'; f.hideDone = true; }
      setFilters(f);
      setTimeout(function () { var el = document.getElementById('tasks'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }, 30);
    }
    function onCheck(t, k, v) {
      setData(function (d) {
        return Object.assign({}, d, { tasks: d.tasks.map(function (x) { if (x.key !== t.key) return x; var y = Object.assign({}, x); y[k] = v; return y; }) });
      });
      api('check', { key: t.key, platform: k, value: v }, auth).catch(function (x) {
        setToast({ type: 'danger', text: 'Чекбокс не сохранился: ' + x.message });
        setData(function (d) {
          return Object.assign({}, d, { tasks: d.tasks.map(function (y) { if (y.key !== t.key) return y; var z = Object.assign({}, y); z[k] = !v; return z; }) });
        });
      });
    }
    function sendComment(c) {
      return api('comment', c, auth).then(function (j) {
        setData(function (d) { return Object.assign({}, d, { comments: d.comments.concat([j.comment]) }); });
        setToast({ type: 'success', text: 'Комментарий сохранён в таблицу' });
      });
    }

    var base = data ? baseline(data.history) : null;
    return html`<div class="sa-app">
      <header class="sa-top">
        <div class="sa-top__brand"><span class="sa-dot"></span><span class="footnoteSemibold">ai-superapp</span><span class="footnote sa-muted">дашборд разработки</span></div>
        <div class="sa-top__actions">
          ${MOCK ? html`<${F.Badge} size="sm" type="alertNeutral">мок-данные</${F.Badge}>` : null}
          <${F.Toggle} checked=${dark} onChange=${setDark}>Тёмная тема</${F.Toggle}>
          <${F.Button} type="neutral" size="sm" onClick=${load} disabled=${loading}>${loading ? 'Обновляю…' : 'Обновить'}</${F.Button}>
          ${CFG.sheetUrl ? html`<${F.Button} type="neutral" size="sm" onClick=${function () { window.open(CFG.sheetUrl, '_blank', 'noopener'); }}>Google Sheet</${F.Button}>` : null}
          <${F.ButtonText} size="sm" onClick=${logout}>Выйти</${F.ButtonText}>
        </div>
      </header>
      <main class="sa-main">
        ${err ? html`<${F.InlineNotification} type="danger">${err}</${F.InlineNotification}>` : null}
        ${!data ? html`<div class="sa-loading"><${F.Spinner} size=${32} /><span class="footnote sa-muted">Загружаю данные из таблицы…</span></div>` : html`
          ${!data.tasks.length ? html`<${F.InlineNotification} type="alert" title="Таблица пустая">Бот ещё не выгружал задачи из GitLab.</${F.InlineNotification}>` : null}
          <${Overview} tasks=${data.tasks} base=${base} meta=${data.meta || {}} onQuick=${quick} />
          <${Tasks} tasks=${data.tasks} comments=${data.comments} filters=${filters} setFilters=${setFilters}
            onReset=${function () { setFilters(EMPTY_F); }} onOpen=${setOpen} onCheck=${onCheck} />
        `}
      </main>
      <footer class="sa-footer captionSm sa-muted">Данные: GitLab → бот → Google Sheet. Статусы считаются по лейблам задач. Комментарии и чекбоксы «Протестировано» пишутся в таблицу.</footer>
      ${open ? html`<${CommentsModal} task=${open} comments=${data.comments} onClose=${function () { setOpen(null); }} onSend=${sendComment} />` : null}
      ${toast ? html`<div class="sa-toast"><${F.Notification} platform="web" type=${toast.type} title=${toast.text} onClose=${function () { setToast(null); }} /></div>` : null}
    </div>`;
  }

  ReactDOM.createRoot(document.getElementById('root')).render(html`<${App} />`);
})();
