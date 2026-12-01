// DisasterLens frontend (vanilla JS, no build step).

// ============================================================
// PUBLIC BROWSER CONFIGURATION - paste your Supabase values here.
// The anon key is meant to be public. It is only safe because
// Row Level Security (RLS) is enabled in supabase.sql.
// NEVER put the Gemini key here. Gemini is called by /api/ai.
// ============================================================
const SUPABASE_URL = 'https://eqafaajoogjboozitdhy.supabase.co'; // e.g. https://abcdxyz.supabase.co
const SUPABASE_ANON_KEY = 'sb_publishable_MWbQPc0GjAShQjZm4oeItA_1-nsE7lo'; // Project Settings > API > anon public

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_SIDE = 1280;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// ---------- fallback demo data (used only if Supabase is not configured) ----------
const FALLBACK_SAMPLES = [
  { id: 's1', title: 'Riverside flooding, residential block', disaster_type: 'flood', severity: 'high', confidence: 0.82, summary: 'Sample record: floodwater covering streets with several houses partly submerged.', people: 6, buildings: 14, vehicles: 3, access_reported: true, latitude: 13.0827, longitude: 80.2707, priority_score: 66, priority_level: 'High', priority_reasons: ['High severity', '6 people visible', 'Access reported disrupted'], is_sample: true, created_at: '2026-11-28T08:30:00Z' },
  { id: 's2', title: 'Low-lying market area waterlogged', disaster_type: 'flood', severity: 'moderate', confidence: 0.74, summary: 'Sample record: standing water around market stalls, vehicles partly stuck.', people: 2, buildings: 5, vehicles: 7, access_reported: false, latitude: 13.0674, longitude: 80.2376, priority_score: 28, priority_level: 'Medium', priority_reasons: ['Moderate severity', '5 affected buildings'], is_sample: true, created_at: '2026-11-28T10:10:00Z' },
  { id: 's3', title: 'Hillside landslide blocking road', disaster_type: 'landslide', severity: 'critical', confidence: 0.7, summary: 'Sample record: debris across a hill road with a damaged retaining wall.', people: 0, buildings: 2, vehicles: 1, access_reported: true, latitude: 11.4102, longitude: 76.695, priority_score: 62, priority_level: 'High', priority_reasons: ['Critical severity', 'Access reported disrupted'], is_sample: true, created_at: '2026-11-29T06:45:00Z' },
];

// ---------- state ----------
let db = null;
let incidents = [];
let selectedId = null;
let currentFile = null;
let previewUrl = '';
let currentAssessment = null;
let currentModel = '';
let lastSavedKey = null;

const $ = (id) => document.getElementById(id);

// ---------- helpers ----------
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function show(el, on) { el.hidden = !on; }

function showMsg(id, text) {
  const el = $(id);
  el.textContent = text || '';
  show(el, !!text);
}

function supabaseConfigured() {
  return SUPABASE_URL.indexOf('http') === 0 && SUPABASE_ANON_KEY.indexOf('PASTE_') !== 0 && SUPABASE_ANON_KEY.length > 20;
}

function parseCoord(raw, min, max) {
  const s = String(raw).trim();
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

function listHtml(items, emptyText) {
  if (!items || !items.length) return '<li class="none">' + esc(emptyText) + '</li>';
  return items.map((x) => '<li>' + esc(x) + '</li>').join('');
}

function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ---------- rule-based priority (transparent, not a multi-agent system) ----------
function computePriority(a, accessReported) {
  const reasons = [];
  let score = 0;
  const sev = { low: 0, moderate: 10, high: 25, critical: 40 }[a.severity] || 0;
  score += sev;
  if (sev >= 25) reasons.push(a.severity.charAt(0).toUpperCase() + a.severity.slice(1) + ' severity (+' + sev + ')');
  else if (sev > 0) reasons.push('Moderate severity (+' + sev + ')');
  if (a.counts.people > 0) {
    const p = Math.min(30, a.counts.people * 5);
    score += p;
    reasons.push(a.counts.people + ' people visible (+' + p + ')');
  }
  if (a.counts.buildings > 0) {
    const b = Math.min(15, a.counts.buildings);
    score += b;
    reasons.push(a.counts.buildings + ' affected buildings (+' + b + ')');
  }
  if (accessReported) { score += 10; reasons.push('Access reported disrupted by operator (+10)'); }
  else if (a.access_issues.length) { score += 5; reasons.push('Access obstruction visible in image (+5)'); }
  if (!reasons.length) reasons.push('No high-risk indicators found in the image');
  const level = score >= 40 ? 'High' : score >= 20 ? 'Medium' : 'Low';
  return { score, level, reasons };
}

// ---------- API ----------
async function callAI(payload) {
  let res;
  try {
    res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  } catch (e) {
    throw new Error('Network problem: could not reach the server. Check your connection and try again.');
  }
  let data = null;
  try { data = await res.json(); } catch (e) { /* not JSON */ }
  if (!data) throw new Error('The server did not return a readable answer (HTTP ' + res.status + '). If you are running locally, use "vercel dev" so /api/ai exists.');
  if (!data.ok) {
    const code = data.error && data.error.code;
    let msg = (data.error && data.error.message) || 'AI request failed.';
    if (code === 'rate_limit') msg = 'Gemini rate limit or quota reached. Wait a minute and try again.';
    throw new Error(msg);
  }
  return data;
}

// ---------- image handling ----------
function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
}

// Shrinks the image in the browser so the request stays small and fast.
async function prepareImage(file) {
  const url = await readAsDataURL(file);
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('This file could not be opened as an image.'));
    i.src = url;
  });
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL('image/jpeg', 0.85);
  return { mimeType: 'image/jpeg', data: out.split(',')[1] };
}

// ---------- Supabase ----------
function initSupabase() {
  if (!supabaseConfigured()) {
    const b = $('configBanner');
    b.textContent = 'Supabase is not configured yet, so only built-in demo records are shown and saving is disabled. Paste SUPABASE_URL and SUPABASE_ANON_KEY at the top of script.js (see README).';
    show(b, true);
    return false;
  }
  if (!window.supabase || !window.supabase.createClient) {
    showMsg('listError', 'The Supabase library failed to load. Check your internet connection and refresh.');
    return false;
  }
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return true;
}

async function loadIncidents() {
  showMsg('listError', '');
  show($('listEmpty'), false);
  show($('listLoading'), true);
  $('refreshBtn').disabled = true;
  try {
    if (!db) {
      incidents = FALLBACK_SAMPLES.slice();
    } else {
      const { data, error } = await db.from('incidents').select('*').order('created_at', { ascending: false }).limit(100);
      if (error) {
        incidents = FALLBACK_SAMPLES.slice();
        showMsg('listError', 'Could not load incidents from Supabase (' + error.message + '). Showing built-in demo records instead. Did you run supabase.sql?');
      } else {
        incidents = data || [];
      }
    }
  } catch (e) {
    incidents = FALLBACK_SAMPLES.slice();
    showMsg('listError', 'Could not load incidents from Supabase. Showing built-in demo records instead.');
  } finally {
    show($('listLoading'), false);
    $('refreshBtn').disabled = false;
  }
  renderDashboard();
}

// ---------- dashboard ----------
function renderDashboard() {
  const list = $('incidentList');
  show($('listEmpty'), incidents.length === 0);

  $('statTotal').textContent = incidents.length;
  $('statHigh').textContent = incidents.filter((i) => i.priority_level === 'High').length;
  $('statPeople').textContent = incidents.reduce((s, i) => s + (Number(i.people) || 0), 0);
  $('statBuildings').textContent = incidents.reduce((s, i) => s + (Number(i.buildings) || 0), 0);

  list.innerHTML = incidents.map((i) => {
    const lvl = String(i.priority_level || 'Low');
    return '<button type="button" class="incident' + (String(i.id) === String(selectedId) ? ' active' : '') + '" aria-pressed="' + (String(i.id) === String(selectedId) ? 'true' : 'false') + '" data-id="' + esc(i.id) + '">' +
      '<div class="incident-top"><span class="incident-title">' + esc(i.title) + '</span>' +
      '<span class="chip ' + esc(lvl.toLowerCase()) + '">' + esc(lvl) + ' priority</span></div>' +
      '<div class="incident-meta"><span class="chip">' + esc(i.disaster_type) + '</span>' +
      '<span class="chip ' + esc(i.severity) + '">' + esc(i.severity) + '</span>' +
      (i.is_sample ? '<span class="chip sample">SAMPLE</span>' : '') + '</div>' +
      '<p class="incident-summary">' + esc(i.summary) + '</p>' +
      '<div class="incident-foot">' + esc(i.people) + ' people &middot; ' + esc(i.buildings) + ' buildings &middot; ' + esc(i.vehicles) + ' vehicles &middot; ' + esc(formatDate(i.created_at)) + '</div>' +
      '</button>';
  }).join('');
}

function selectIncident(id) {
  selectedId = id;
  const inc = incidents.find((i) => String(i.id) === String(id));
  for (const el of $('incidentList').querySelectorAll('.incident')) {
    const active = el.getAttribute('data-id') === String(id);
    el.classList.toggle('active', active);
    el.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  if (!inc) return;
  const lat = Number(inc.latitude);
  const lng = Number(inc.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  const q = encodeURIComponent(lat + ',' + lng);
  $('mapFrame').src = 'https://maps.google.com/maps?q=' + q + '&z=14&output=embed';
  $('mapLink').href = 'https://www.google.com/maps/search/?api=1&query=' + q;
  show($('mapEmpty'), false);
  show($('mapFrame'), true);
  show($('mapLink'), true);
}

// ---------- analyse flow ----------
function clearPreview() {
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = '';
  }
  $('previewImg').removeAttribute('src');
  show($('previewBox'), false);
}

function onFileChosen() {
  const file = $('imageInput').files[0];
  showMsg('formError', '');
  currentFile = null;
  clearPreview();
  if (!file) return;
  if (ALLOWED_TYPES.indexOf(file.type) === -1) { showMsg('formError', 'Please choose a JPG, PNG or WebP image.'); $('imageInput').value = ''; return; }
  if (file.size > MAX_FILE_BYTES) { showMsg('formError', 'That image is larger than 8 MB. Please choose a smaller one.'); $('imageInput').value = ''; return; }
  currentFile = file;
  previewUrl = URL.createObjectURL(file);
  $('previewImg').src = previewUrl;
  show($('previewBox'), true);
}

async function onAnalyze(ev) {
  ev.preventDefault();
  showMsg('formError', '');
  showMsg('resultError', '');
  showMsg('saveError', '');

  const lat = parseCoord($('latInput').value, -90, 90);
  const lng = parseCoord($('lngInput').value, -180, 180);
  if (!currentFile) return showMsg('formError', 'Please choose an image first.');
  if (lat === null) return showMsg('formError', 'Latitude must be a number between -90 and 90.');
  if (lng === null) return showMsg('formError', 'Longitude must be a number between -180 and 180.');

  currentAssessment = null;
  show($('resultEmpty'), false);
  show($('resultBody'), false);
  show($('resultLoading'), true);
  $('analyzeBtn').disabled = true;
  $('analyzeBtn').textContent = 'Analysing...';

  try {
    const image = await prepareImage(currentFile);
    const data = await callAI({ action: 'assess', image, note: $('noteInput').value.trim() });
    currentAssessment = data.result;
    currentModel = data.model || '';
    lastSavedKey = null;
    renderResult();
  } catch (e) {
    showMsg('resultError', e.message || 'Something went wrong.');
    show($('resultEmpty'), true);
  } finally {
    show($('resultLoading'), false);
    $('analyzeBtn').disabled = false;
    $('analyzeBtn').textContent = 'Analyse with Gemini';
  }
}

function renderPriority(a) {
  const p = computePriority(a, $('accessInput').checked);
  a._priority = p;
  const priChip = $('resPriority');
  priChip.textContent = p.level + ' priority (score ' + p.score + ')';
  priChip.className = 'chip ' + p.level.toLowerCase();
  $('resReasons').innerHTML = listHtml(p.reasons, '');
  return p;
}

function renderResult() {
  const a = currentAssessment;

  const typeChip = $('resType');
  typeChip.textContent = a.disaster_type;
  typeChip.className = 'chip';
  const sevChip = $('resSeverity');
  sevChip.textContent = 'Severity: ' + a.severity;
  sevChip.className = 'chip ' + a.severity;
  renderPriority(a);

  $('resSummary').textContent = a.summary;
  $('resPeople').textContent = a.counts.people;
  $('resBuildings').textContent = a.counts.buildings;
  $('resVehicles').textContent = a.counts.vehicles;
  $('resConfidence').textContent = Math.round(a.confidence * 100) + '%';
  $('resDamage').innerHTML = listHtml(a.visible_damage, 'No specific damage described.');
  $('resAccess').innerHTML = listHtml(a.access_issues, 'None visible.');
  $('resRecs').innerHTML = a.recommendations.length
    ? a.recommendations.map((r) => '<li>' + esc(r.action) + (r.reason ? '<span class="why">Why: ' + esc(r.reason) + '</span>' : '') + '</li>').join('')
    : '<li class="none">No recommendations returned.</li>';
  $('resLimits').textContent = a.limitations ? 'Limitations: ' + a.limitations : '';
  $('resModel').textContent = 'AI estimate by Google Gemini' + (currentModel ? ' (' + currentModel + ')' : '') + '. Location is operator-entered.';

  $('saveBtn').disabled = false;
  $('saveBtn').textContent = 'Save incident';
  show($('resultBody'), true);
}

async function onSave() {
  showMsg('saveError', '');
  if (!currentAssessment) return;
  if (!db) return showMsg('saveError', 'Saving is disabled because Supabase is not configured (see README).');
  const lat = parseCoord($('latInput').value, -90, 90);
  const lng = parseCoord($('lngInput').value, -180, 180);
  if (lat === null || lng === null) return showMsg('saveError', 'Please enter valid latitude and longitude above.');

  const accessReported = $('accessInput').checked;
  const key = [currentAssessment.summary, lat, lng, accessReported].join('|');
  if (key === lastSavedKey) return showMsg('saveError', 'This incident was already saved.');

  const a = currentAssessment;
  const p = computePriority(a, accessReported);
  const title = $('titleInput').value.trim() || (a.disaster_type.charAt(0).toUpperCase() + a.disaster_type.slice(1) + ' observation at ' + lat.toFixed(3) + ', ' + lng.toFixed(3));

  const row = {
    title: title.slice(0, 100),
    disaster_type: a.disaster_type,
    severity: a.severity,
    confidence: a.confidence,
    summary: a.summary,
    people: a.counts.people,
    buildings: a.counts.buildings,
    vehicles: a.counts.vehicles,
    visible_damage: a.visible_damage,
    access_issues: a.access_issues,
    access_reported: accessReported,
    recommendations: a.recommendations,
    limitations: a.limitations,
    operator_note: $('noteInput').value.trim().slice(0, 500),
    latitude: lat,
    longitude: lng,
    priority_score: p.score,
    priority_level: p.level,
    priority_reasons: p.reasons,
    ai_model: currentModel,
    is_sample: false,
  };

  $('saveBtn').disabled = true;
  $('saveBtn').textContent = 'Saving...';
  try {
    const { data, error } = await db.from('incidents').insert(row).select();
    if (error) {
      $('saveBtn').disabled = false;
      $('saveBtn').textContent = 'Save incident';
      return showMsg('saveError', 'Could not save: ' + error.message);
    }
    lastSavedKey = key;
    $('saveBtn').textContent = 'Saved';
    await loadIncidents();
    if (data && data[0]) selectIncident(data[0].id);
    $('dashboardCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    $('saveBtn').disabled = false;
    $('saveBtn').textContent = 'Save incident';
    showMsg('saveError', 'Could not save: ' + (e && e.message ? e.message : 'network error.'));
  }
}

function onReset() {
  $('analyzeForm').reset();
  currentFile = null;
  currentAssessment = null;
  lastSavedKey = null;
  clearPreview();
  show($('resultBody'), false);
  show($('resultEmpty'), true);
  showMsg('formError', '');
  showMsg('resultError', '');
  showMsg('saveError', '');
}

// ---------- Gemini briefing ----------
async function onBriefing() {
  showMsg('briefingError', '');
  show($('briefingBody'), false);
  if (!incidents.length) return showMsg('briefingError', 'There are no incidents to brief on yet.');
  show($('briefingLoading'), true);
  $('briefingBtn').disabled = true;
  try {
    const data = await callAI({ action: 'briefing', incidents: incidents.slice(0, 20) });
    const r = data.result;
    $('brHeadline').textContent = r.headline;
    $('brOverview').textContent = r.overview;
    $('brOrder').innerHTML = r.priority_order.length
      ? r.priority_order.map((x) => '<li><strong>' + esc(x.title) + '</strong><span class="why">' + esc(x.reason) + '</span></li>').join('')
      : '<li class="none">No ordering returned.</li>';
    $('brResources').innerHTML = listHtml(r.resource_considerations, 'None returned.');
    $('brGaps').innerHTML = listHtml(r.data_gaps, 'None returned.');
    show($('briefingBody'), true);
  } catch (e) {
    showMsg('briefingError', e.message || 'Could not create the briefing.');
  } finally {
    show($('briefingLoading'), false);
    $('briefingBtn').disabled = false;
  }
}

// ---------- export ----------
function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(v) {
  let s = String(v == null ? '' : v);
  if (typeof v !== 'number' && !/^-?\d+(\.\d+)?$/.test(s) && /^[=+\-@]/.test(s)) s = "'" + s; // avoid spreadsheet formula injection
  return '"' + s.replace(/"/g, '""') + '"';
}

function exportCSV() {
  if (!incidents.length) return showMsg('listError', 'Nothing to export yet.');
  const cols = ['id', 'created_at', 'title', 'disaster_type', 'severity', 'confidence', 'people', 'buildings', 'vehicles', 'latitude', 'longitude', 'coord_source', 'priority_level', 'priority_score', 'is_sample'];
  const rows = incidents.map((i) => cols.map((c) => csvCell(c === 'coord_source' ? 'operator_entered' : i[c])).join(','));
  download('disasterlens_incidents.csv', cols.join(',') + '\n' + rows.join('\n'), 'text/csv');
}

function exportGeoJSON() {
  if (!incidents.length) return showMsg('listError', 'Nothing to export yet.');
  const fc = {
    type: 'FeatureCollection',
    features: incidents.map((i) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Number(i.longitude), Number(i.latitude)] },
      properties: {
        id: i.id, timestamp: i.created_at, title: i.title, disaster_type: i.disaster_type, severity: i.severity,
        confidence: i.confidence, people: i.people, buildings: i.buildings, vehicles: i.vehicles,
        priority_level: i.priority_level, priority_score: i.priority_score,
        coordinate_source: 'operator_entered', is_sample: !!i.is_sample,
      },
    })),
  };
  download('disasterlens_incidents.geojson', JSON.stringify(fc, null, 2), 'application/geo+json');
}

// ---------- start ----------
document.addEventListener('DOMContentLoaded', () => {
  initSupabase();
  $('imageInput').addEventListener('change', onFileChosen);
  $('accessInput').addEventListener('change', () => {
    if (currentAssessment) renderPriority(currentAssessment);
  });
  $('analyzeForm').addEventListener('submit', onAnalyze);
  $('resetBtn').addEventListener('click', onReset);
  $('saveBtn').addEventListener('click', onSave);
  $('briefingBtn').addEventListener('click', onBriefing);
  $('refreshBtn').addEventListener('click', loadIncidents);
  $('csvBtn').addEventListener('click', exportCSV);
  $('geojsonBtn').addEventListener('click', exportGeoJSON);
  $('incidentList').addEventListener('click', (ev) => {
    const btn = ev.target.closest('.incident');
    if (btn) selectIncident(btn.getAttribute('data-id'));
  });
  loadIncidents();
});
