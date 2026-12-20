// الملعب — API + واجهة على Cloudflare Worker، والبيانات في D1

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type',
      'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS'
    }
  });

const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const toInt = (v, min, max) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
};

const STANDINGS_SQL = `
WITH played AS (
  SELECT home_id AS team, home_goals AS gf, away_goals AS ga FROM matches
  UNION ALL
  SELECT away_id AS team, away_goals AS gf, home_goals AS ga FROM matches
)
SELECT
  t.id,
  t.name,
  COUNT(p.team) AS played,
  COALESCE(SUM(CASE WHEN p.gf > p.ga THEN 1 ELSE 0 END), 0) AS won,
  COALESCE(SUM(CASE WHEN p.gf = p.ga THEN 1 ELSE 0 END), 0) AS drawn,
  COALESCE(SUM(CASE WHEN p.gf < p.ga THEN 1 ELSE 0 END), 0) AS lost,
  COALESCE(SUM(p.gf), 0) AS goals_for,
  COALESCE(SUM(p.ga), 0) AS goals_against,
  COALESCE(SUM(p.gf - p.ga), 0) AS goal_diff,
  COALESCE(SUM(CASE WHEN p.gf > p.ga THEN 3 WHEN p.gf = p.ga THEN 1 ELSE 0 END), 0) AS points
FROM teams t
LEFT JOIN played p ON p.team = t.id
GROUP BY t.id, t.name
ORDER BY points DESC, goal_diff DESC, goals_for DESC, t.name ASC`;

async function api(request, env, url) {
  const path = url.pathname.replace(/\/+$/, '');
  const db = env.DB;

  if (request.method === 'OPTIONS') return json({ ok: true });

  if (path === '/api/teams' && request.method === 'GET') {
    const { results } = await db.prepare('SELECT id, name FROM teams ORDER BY name').all();
    return json({ teams: results });
  }

  if (path === '/api/standings' && request.method === 'GET') {
    const { results } = await db.prepare(STANDINGS_SQL).all();
    return json({ table: results });
  }

  if (path === '/api/matches' && request.method === 'GET') {
    const { results } = await db
      .prepare(
        `SELECT m.id, m.played_on, m.home_goals, m.away_goals,
                h.name AS home_name, a.name AS away_name
         FROM matches m
         JOIN teams h ON h.id = m.home_id
         JOIN teams a ON a.id = m.away_id
         ORDER BY m.id DESC LIMIT 8`
      )
      .all();
    const total = await db.prepare('SELECT COUNT(*) AS c FROM matches').first();
    return json({ matches: results, total: total.c });
  }

  if (path === '/api/matches' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const homeId = toInt(body.home_id, 1, 9999);
    const awayId = toInt(body.away_id, 1, 9999);
    const homeGoals = toInt(body.home_goals, 0, 99);
    const awayGoals = toInt(body.away_goals, 0, 99);

    if (!homeId || !awayId) return json({ error: 'teams_required' }, 400);
    if (homeId === awayId) return json({ error: 'same_team' }, 400);
    if (homeGoals === null || awayGoals === null) return json({ error: 'bad_score' }, 400);

    const info = await db
      .prepare('INSERT INTO matches (home_id, away_id, home_goals, away_goals) VALUES (?, ?, ?, ?)')
      .bind(homeId, awayId, homeGoals, awayGoals)
      .run();

    const match = await db
      .prepare(
        `SELECT m.id, m.played_on, m.home_goals, m.away_goals,
                h.name AS home_name, a.name AS away_name
         FROM matches m
         JOIN teams h ON h.id = m.home_id
         JOIN teams a ON a.id = m.away_id
         WHERE m.id = ?`
      )
      .bind(info.meta.last_row_id)
      .first();
    return json(match, 201);
  }

  if (path.startsWith('/api/matches/') && request.method === 'DELETE') {
    const id = toInt(path.split('/').pop(), 1, Number.MAX_SAFE_INTEGER);
    if (!id) return json({ error: 'bad_id' }, 400);
    await db.prepare('DELETE FROM matches WHERE id = ?').bind(id).run();
    return json({ ok: true, id });
  }

  return json({ error: 'not_found' }, 404);
}

const PAGE = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="description" content="ديمو لدوري كرة قدم وهمي: نتائج بتتسجل على السيرفر وجدول ترتيب بيتحسب من قاعدة البيانات.">
<title>الملعب — ديمو دوري (بيانات وهمية)</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap" rel="stylesheet">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='8' fill='%230A0A0B'/%3E%3Ccircle cx='32' cy='32' r='16' fill='none' stroke='%23D9FF3D' stroke-width='4'/%3E%3Ccircle cx='32' cy='32' r='5' fill='%23D9FF3D'/%3E%3C/svg%3E">
<style>
  :root{
    --ink:#0A0A0B; --panel:#111114; --panel-2:#16161A; --line:#26262C;
    --text:#F2EFE6; --dim:#8C8C93; --acid:#D9FF3D; --acid-dim:#9FBF1F;
  }
  *{box-sizing:border-box}
  html,body{margin:0;background:var(--ink);color:var(--text);
    font-family:"IBM Plex Sans Arabic",system-ui,Tahoma,sans-serif;font-size:15px}
  body{padding-bottom:40px}
  .demo-tag{position:fixed;inset-inline-start:14px;bottom:14px;z-index:60;
    background:var(--acid);color:#0A0A0B;font-weight:700;font-size:12px;
    padding:8px 12px;border-radius:3px;letter-spacing:.2px;box-shadow:0 8px 24px rgba(0,0,0,.5)}
  .wrap{max-width:1120px;margin:0 auto;padding:22px 18px 0}

  header.board{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;
    border-bottom:2px solid var(--line);padding-bottom:16px;margin-bottom:22px;flex-wrap:wrap}
  .brand{display:flex;align-items:baseline;gap:12px}
  .brand b{font-size:34px;font-weight:700;letter-spacing:-1px;line-height:1}
  .brand .dot{color:var(--acid);font-size:34px;line-height:1}
  .brand span.en{font-family:"IBM Plex Mono",monospace;font-size:12px;color:var(--dim);letter-spacing:2px;text-transform:uppercase}
  .board .meta{font-size:12.5px;color:var(--dim);line-height:1.9;text-align:end}
  .board .meta b{color:var(--acid);font-family:"IBM Plex Mono",monospace;font-weight:600}

  .grid{display:grid;grid-template-columns:1.55fr .95fr;gap:18px;align-items:start}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:4px}
  .card h2{margin:0;padding:14px 16px;font-size:13px;font-weight:600;letter-spacing:.6px;
    color:var(--dim);text-transform:uppercase;border-bottom:1px solid var(--line);
    display:flex;justify-content:space-between;align-items:center}
  .card h2 em{font-style:normal;font-family:"IBM Plex Mono",monospace;color:var(--acid);font-size:12px}

  table{width:100%;border-collapse:collapse;font-size:14px}
  thead th{font-size:11px;font-weight:600;color:var(--dim);text-transform:uppercase;letter-spacing:.5px;
    padding:10px 8px;text-align:center;border-bottom:1px solid var(--line);white-space:nowrap}
  thead th.name{text-align:start;padding-inline-start:16px}
  tbody td{padding:11px 8px;text-align:center;border-bottom:1px solid #1D1D22;
    font-family:"IBM Plex Mono",monospace;font-size:13.5px;color:#D9D6CC}
  tbody td.name{text-align:start;padding-inline-start:16px;font-family:inherit;font-size:14px;color:var(--text)}
  tbody tr:last-child td{border-bottom:0}
  tbody tr:hover td{background:#17171C}
  tbody td.pos{width:46px;color:var(--dim);position:relative}
  tbody tr.top td.pos:before{content:"";position:absolute;inset-inline-start:0;top:6px;bottom:6px;width:3px;background:var(--acid)}
  tbody tr.top td.pos{color:var(--acid);font-weight:600}
  td.pts{color:var(--acid);font-weight:600}
  td.gd{color:var(--dim)}

  .form{padding:14px 16px 16px;display:flex;flex-direction:column;gap:10px}
  .row{display:flex;gap:10px}
  .row > *{flex:1;min-width:0}
  label{display:flex;flex-direction:column;gap:5px;font-size:11.5px;color:var(--dim);letter-spacing:.3px}
  select,input[type=number]{background:var(--panel-2);border:1px solid var(--line);border-radius:3px;
    color:var(--text);font-family:inherit;font-size:14px;padding:9px 10px;outline:none;width:100%}
  select:focus,input:focus{border-color:var(--acid-dim)}
  input[type=number]{font-family:"IBM Plex Mono",monospace;text-align:center}
  button{font-family:inherit;font-size:14px;font-weight:600;border:0;border-radius:3px;padding:11px 14px;cursor:pointer}
  .btn-add{background:var(--acid);color:#0A0A0B}
  .btn-add:disabled{opacity:.5;cursor:default}
  .err{color:#FF6B5A;font-size:12.5px;min-height:16px}

  .results{list-style:none;margin:0;padding:0}
  .results li{display:flex;align-items:center;gap:10px;padding:11px 14px;border-bottom:1px solid #1D1D22}
  .results li:last-child{border-bottom:0}
  .score{font-family:"IBM Plex Mono",monospace;font-size:15px;font-weight:600;color:var(--acid);
    direction:ltr;unicode-bidi:isolate;
    background:#1A1A20;border:1px solid var(--line);border-radius:3px;padding:4px 9px;white-space:nowrap}
  .teams{flex:1;min-width:0;font-size:13px;line-height:1.7}
  .teams span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .teams span.lost{color:var(--dim)}
  .del{background:transparent;color:#5C5C64;font-size:16px;padding:2px 6px;line-height:1}
  .del:hover{color:#FF6B5A}
  .empty{padding:18px 16px;color:var(--dim);font-size:13px}
  footer{margin-top:22px;color:#5C5C64;font-size:12px;text-align:center;line-height:1.9}
  @media (max-width:860px){
    .grid{grid-template-columns:1fr}
    .brand b,.brand .dot{font-size:26px}
    thead th.hide-sm,tbody td.hide-sm{display:none}
  }
</style>
</head>
<body>
<div class="demo-tag">ديمو · بيانات وهمية</div>
<div class="wrap">
  <header class="board">
    <div class="brand">
      <b>الملعب</b><span class="dot">/</span><span class="en">El Mal3ab</span>
    </div>
    <div class="meta">
      دوري وهمي للعرض · 8 فرق<br>
      النتائج بتتسجل على السيرفر والترتيب بيتحسب من <b>D1</b>
    </div>
  </header>

  <div class="grid">
    <section class="card">
      <h2>جدول الترتيب <em id="round"></em></h2>
      <table>
        <thead>
          <tr>
            <th class="pos">#</th>
            <th class="name">الفريق</th>
            <th>لعب</th>
            <th>ف</th>
            <th>ت</th>
            <th>خ</th>
            <th class="hide-sm">له</th>
            <th class="hide-sm">عليه</th>
            <th>+/-</th>
            <th>نقاط</th>
          </tr>
        </thead>
        <tbody id="table">
          <tr><td colspan="10" class="empty">جاري التحميل…</td></tr>
        </tbody>
      </table>
    </section>

    <div style="display:flex;flex-direction:column;gap:18px">
      <section class="card">
        <h2>سجّل نتيجة</h2>
        <div class="form">
          <div class="row">
            <label>الفريق الأول
              <select id="home"></select>
            </label>
            <label>الأهداف
              <input id="homeGoals" type="number" min="0" max="99" value="0">
            </label>
          </div>
          <div class="row">
            <label>الفريق التاني
              <select id="away"></select>
            </label>
            <label>الأهداف
              <input id="awayGoals" type="number" min="0" max="99" value="0">
            </label>
          </div>
          <div class="err" id="err"></div>
          <button class="btn-add" id="add">أضف النتيجة</button>
        </div>
      </section>

      <section class="card">
        <h2>آخر النتائج <em id="total"></em></h2>
        <ul class="results" id="recent"></ul>
      </section>
    </div>
  </div>

  <footer>
    ديمو للعرض بس · مفيش بيانات حقيقية ولا لاعبين · البيانات محفوظة في قاعدة D1<br>
    HTML + CSS + JavaScript عادي · Cloudflare Worker + D1
  </footer>
</div>

<script>
const $ = (id) => document.getElementById(id);
const el = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };

async function getJSON(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'request_failed');
  return data;
}

function fillSelect(select, teams, selectedId) {
  select.innerHTML = '';
  teams.forEach((t) => {
    const opt = el('option');
    opt.value = t.id;
    opt.textContent = t.name;
    if (String(t.id) === String(selectedId)) opt.selected = true;
    select.appendChild(opt);
  });
}

function renderTable(rows) {
  const body = $('table');
  body.innerHTML = '';
  if (!rows.length) {
    const tr = el('tr');
    const td = el('td', 'empty');
    td.colSpan = 10;
    td.textContent = 'مفيش فرق لسه';
    tr.appendChild(td);
    body.appendChild(tr);
    return;
  }
  rows.forEach((r, i) => {
    const tr = el('tr');
    if (i < 3) tr.className = 'top';
    const cells = [
      [i + 1, 'pos'],
      [r.name, 'name'],
      [r.played, ''],
      [r.won, ''],
      [r.drawn, ''],
      [r.lost, ''],
      [r.goals_for, 'hide-sm'],
      [r.goals_against, 'hide-sm'],
      [r.goal_diff > 0 ? '+' + r.goal_diff : String(r.goal_diff), 'gd'],
      [r.points, 'pts']
    ];
    cells.forEach(([value, cls]) => {
      const td = el('td', cls);
      td.textContent = value;
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

function renderRecent(matches, total) {
  const list = $('recent');
  list.innerHTML = '';
  $('total').textContent = total + ' مباراة';
  if (!matches.length) {
    const li = el('li', 'empty');
    li.textContent = 'مفيش نتائج مسجلة';
    list.appendChild(li);
    return;
  }
  matches.forEach((m) => {
    const li = el('li');
    const score = el('div', 'score');
    score.textContent = m.home_goals + ' - ' + m.away_goals;
    const teams = el('div', 'teams');
    const home = el('span');
    home.textContent = m.home_name;
    if (m.home_goals < m.away_goals) home.className = 'lost';
    const away = el('span');
    away.textContent = m.away_name;
    if (m.away_goals < m.home_goals) away.className = 'lost';
    teams.appendChild(home);
    teams.appendChild(away);
    const del = el('button', 'del');
    del.textContent = '×';
    del.title = 'امسح النتيجة';
    del.addEventListener('click', () => removeMatch(m.id));
    li.appendChild(score);
    li.appendChild(teams);
    li.appendChild(del);
    list.appendChild(li);
  });
}

let teams = [];

async function loadAll() {
  const [t, s, m] = await Promise.all([
    getJSON('/api/teams'),
    getJSON('/api/standings'),
    getJSON('/api/matches')
  ]);
  teams = t.teams;
  fillSelect($('home'), teams, $('home').value || (teams[0] && teams[0].id));
  fillSelect($('away'), teams, $('away').value || (teams[1] && teams[1].id));
  renderTable(s.table);
  renderRecent(m.matches, m.total);
  const played = s.table.reduce((sum, r) => sum + Number(r.played || 0), 0) / 2;
  $('round').textContent = played ? Math.round(played) + ' مباراة' : 'لسه فاضي';
}

async function addMatch() {
  const btn = $('add');
  $('err').textContent = '';
  btn.disabled = true;
  try {
    await getJSON('/api/matches', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        home_id: Number($('home').value),
        away_id: Number($('away').value),
        home_goals: Number($('homeGoals').value),
        away_goals: Number($('awayGoals').value)
      })
    });
    await loadAll();
    $('homeGoals').value = 0;
    $('awayGoals').value = 0;
  } catch (e) {
    const map = {
      same_team: 'اختار فريقين مختلفين',
      bad_score: 'النتيجة لازم تكون رقم من 0 لـ 99',
      teams_required: 'اختار الفريقين'
    };
    $('err').textContent = map[e.message] || 'حصلت مشكلة، جرب تاني';
  } finally {
    btn.disabled = false;
  }
}

async function removeMatch(id) {
  await fetch('/api/matches/' + id, { method: 'DELETE' });
  await loadAll();
}

$('add').addEventListener('click', addMatch);
loadAll().catch(() => {
  $('table').innerHTML = '<tr><td colspan="10" class="empty">مشكلة في تحميل البيانات</td></tr>';
});
</script>
</body>
</html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(request, env, url);
      if (url.pathname === '/' || url.pathname === '/index.html') {
        return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      return new Response('Not found', { status: 404 });
    } catch (err) {
      return json({ error: String(err) }, 500);
    }
  }
};
