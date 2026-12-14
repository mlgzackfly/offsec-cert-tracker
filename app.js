const numberFormat = new Intl.NumberFormat('zh-TW');
const dayMs = 24 * 60 * 60 * 1000;
let snapshots = [];
let latest = {};
let chartDay = null;
let chartLayout = null;

function setAtLeast(element, value, unit = '') {
  const prefix = document.createElement('span');
  prefix.className = 'minimum-prefix';
  prefix.textContent = '至少';
  element.replaceChildren(prefix, document.createTextNode(` ${value}${unit}`));
}

async function init() {
  try {
    const response = await fetch('./data/snapshots.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const history = await response.json();
    snapshots = history.snapshots || [];
    if (!snapshots.length) throw new Error('目前沒有統計快照');
    latest = snapshots[snapshots.length - 1];
    render();
  } catch (error) {
    document.querySelector('#snapshot-date').textContent = '資料讀取失敗';
    document.querySelector('#snapshot-count').textContent = error.message;
  }
}

function render() {
  const counts = latest.certificates || {};
  const certs = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
  const certificateBadges = latest.certificate_badges || {};

  document.querySelector('#snapshot-date').textContent = latest.date || '—';
  document.querySelector('#snapshot-count').textContent = `已累積 ${numberFormat.format(snapshots.length)} 日快照`;
  setAtLeast(document.querySelector('#total-count'), numberFormat.format(latest.total_accounts || 0));
  setAtLeast(document.querySelector('#credentialed-count'), numberFormat.format(latest.accounts_with_credentials || 0));
  renderMetricDeltas();
  const share = latest.total_accounts
    ? ((latest.accounts_with_credentials / latest.total_accounts) * 100).toFixed(1)
    : '0.0';
  document.querySelector('#credentialed-share').textContent = `${share}%`;
  document.querySelector('#cert-type-count').textContent = numberFormat.format(certs.length);

  const select = document.querySelector('#chart-cert');
  select.replaceChildren(...certs.map(cert => new Option(cert, cert)));
  renderPodium(latest.top_holders || []);
  renderCertificateCards(certs, certificateBadges, snapshots.at(-2));
  if (certs.length) initializeChart();
  initializeCertificateSearch();
}

function formatDelta(value) {
  return `${value > 0 ? '+' : ''}${numberFormat.format(value)}`;
}

function formatStockDelta(value) {
  if (value > 0) return `▲ +${numberFormat.format(value)}`;
  if (value < 0) return `▼ −${numberFormat.format(Math.abs(value))}`;
  return '— 0';
}

function renderMetricDeltas() {
  const previous = snapshots.at(-2);
  const accountDelta = document.querySelector('#delta-accounts');
  const credentialedDelta = document.querySelector('#delta-credentialed');

  if (!previous) {
    accountDelta.textContent = '—';
    credentialedDelta.textContent = '—';
    document.querySelector('#cert-compare-period').textContent = '累積第二日資料後顯示';
    return;
  }

  const comparisonPeriod = `${previous.date} → ${latest.date}`;
  const accountChange = (latest.total_accounts || 0) - (previous.total_accounts || 0);
  const credentialedChange = (latest.accounts_with_credentials || 0) - (previous.accounts_with_credentials || 0);
  accountDelta.textContent = formatStockDelta(accountChange);
  credentialedDelta.textContent = formatStockDelta(credentialedChange);
  accountDelta.title = comparisonPeriod;
  credentialedDelta.title = comparisonPeriod;
  accountDelta.setAttribute('aria-label', `較前一日 ${formatDelta(accountChange)}`);
  credentialedDelta.setAttribute('aria-label', `較前一日 ${formatDelta(credentialedChange)}`);
  document.querySelector('#cert-compare-period').textContent = comparisonPeriod;
}

function makeBadge(cert, url, className = 'badge-frame') {
  const frame = document.createElement('div');
  frame.className = className;
  const image = document.createElement('img');
  image.src = url || fallbackBadgeUrl(cert);
  image.alt = `${cert} Badge`;
  image.loading = 'lazy';
  const fallback = document.createElement('span');
  fallback.className = 'badge-fallback';
  fallback.textContent = cert.slice(0, 1);
  image.addEventListener('error', () => {
    image.hidden = true;
    fallback.style.display = 'grid';
  }, { once: true });
  frame.append(image, fallback);
  return frame;
}

function makeAvatar(holder) {
  const frame = document.createElement('div');
  frame.className = 'avatar-frame';
  const fallback = document.createElement('span');
  fallback.className = 'avatar-fallback';
  fallback.textContent = (holder.username || 'OS').slice(0, 2).toUpperCase();
  const url = holder.profile_image || '';
  if (url.startsWith('https://')) {
    const image = document.createElement('img');
    image.src = url;
    image.alt = `${holder.username} 的公開頭像`;
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => {
      image.hidden = true;
      fallback.style.display = 'grid';
    }, { once: true });
    frame.append(image);
  } else {
    fallback.style.display = 'grid';
  }
  frame.append(fallback);
  return frame;
}

function renderPodium(holders) {
  const podium = document.querySelector('#podium');
  podium.replaceChildren();
  const displayOrder = [holders[1], holders[0], holders[2]].filter(Boolean);
  displayOrder.forEach((holder, index) => {
    const rank = holder.rank || [2, 1, 3][index];
    const card = document.createElement('article');
    card.className = `podium-card rank-${rank}`;
    const place = document.createElement('div');
    place.className = 'podium-place';
    const medal = document.createElement('span');
    medal.className = 'podium-medal';
    medal.textContent = String(rank);
    const placeText = document.createElement('span');
    placeText.textContent = ['冠軍', '亞軍', '季軍'][rank - 1];
    place.append(medal, placeText);

    const info = document.createElement('div');
    info.className = 'podium-info';
    const title = document.createElement('h3');
    title.textContent = holder.username || 'OffSec 使用者';
    const count = document.createElement('div');
    count.className = 'podium-count';
    const value = document.createElement('strong');
    value.textContent = numberFormat.format(holder.certificate_count || 0);
    const unit = document.createElement('span');
    unit.textContent = '張證照';
    count.append(value, unit);
    const credentials = document.createElement('div');
    credentials.className = 'holder-certs';
    (holder.certificates || []).forEach(cert => {
      const tag = document.createElement('span');
      tag.className = 'holder-cert';
      tag.textContent = cert;
      credentials.append(tag);
    });
    info.append(title, count, credentials);

    const step = document.createElement('div');
    step.className = 'podium-step';
    step.textContent = `NO. 0${rank}`;
    card.append(place, makeAvatar(holder), info, step);
    podium.append(card);
  });
}

function renderCertificateCards(certs, badges, previous) {
  const grid = document.querySelector('#cert-grid');
  grid.replaceChildren();

  certs.forEach(cert => {
    const card = document.createElement('article');
    card.className = 'cert-card';

    const badgeFrame = makeBadge(cert, badges[cert]);

    const info = document.createElement('div');
    info.className = 'cert-info';
    const title = document.createElement('h3');
    const action = document.createElement('a');
    action.className = 'cert-action';
    action.href = '#trend-title';
    action.dataset.certificate = cert;
    action.textContent = cert;
    action.setAttribute('aria-label', `查看 ${cert} 趨勢`);
    title.append(action);
    const count = document.createElement('div');
    count.className = 'cert-count';
    const value = document.createElement('strong');
    setAtLeast(value, numberFormat.format(latest.certificates[cert]));
    const label = document.createElement('span');
    label.textContent = '人';
    count.append(value, label);
    if (previous) {
      const previousCount = (previous.certificates || {})[cert] || 0;
      const delta = latest.certificates[cert] - previousCount;
      if (delta !== 0) {
        const change = document.createElement('span');
        change.className = 'cert-count-delta';
        change.textContent = formatStockDelta(delta);
        change.title = `${previous.date} → ${latest.date}`;
        change.setAttribute('aria-label', `較前一日 ${formatDelta(delta)}`);
        count.append(change);
      }
    }
    info.append(title, count);
    card.append(badgeFrame, info);
    grid.append(card);
  });
}

function initializeCertificateSearch() {
  const search = document.querySelector('#cert-search');
  const grid = document.querySelector('#cert-grid');
  const status = document.querySelector('#cert-search-status');
  search.disabled = false;
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const action of grid.querySelectorAll('.cert-action')) {
      const visible = action.dataset.certificate.toLowerCase().includes(query);
      action.closest('.cert-card').hidden = !visible;
      if (visible) matches += 1;
    }
    status.textContent = !query ? '' : matches ? `找到 ${matches} 種證照` : '找不到符合的證照';
  });
  grid.addEventListener('click', event => {
    const action = event.target.closest('.cert-action');
    if (!action || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const select = document.querySelector('#chart-cert');
    select.value = action.dataset.certificate;
    chartDay = null;
    drawChart();
    select.focus({ preventScroll: true });
    document.querySelector('#trend-title').scrollIntoView({ block: 'start' });
  });
}

function fallbackBadgeUrl(cert) {
  const slugs = {
    'OSCP+': 'OSCP%2B', 'OSCC-SEC': 'OSCC', 'OSCC-SJD': 'OSCC_SJD-100',
    'OSAI+': 'OSAI%2B'
  };
  const slug = slugs[cert] || cert;
  return `https://static.offsec.com/media/lms/credentials/${slug}_Acclaim_Badge.svg`;
}

function initializeChart() {
  const select = document.querySelector('#chart-cert');
  const range = document.querySelector('#chart-range');
  const svg = document.querySelector('#trend-chart');
  select.disabled = false;
  range.disabled = false;
  for (const control of [select, range]) {
    control.addEventListener('change', () => {
      chartDay = null;
      drawChart();
    });
  }
  svg.addEventListener('click', event => {
    const bounds = svg.getBoundingClientRect();
    const fraction = (event.clientX - bounds.left - chartLayout.left) / chartLayout.plotWidth;
    inspectChartDay(Math.round(chartLayout.firstDay + fraction * (chartLayout.lastDay - chartLayout.firstDay)));
  });
  svg.addEventListener('keydown', event => {
    const targets = {
      ArrowLeft: chartDay - 1, ArrowRight: chartDay + 1,
      Home: chartLayout.firstDay, End: chartLayout.lastDay
    };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    inspectChartDay(targets[event.key]);
  });
  new ResizeObserver(drawChart).observe(svg);
  drawChart();
}

function inspectChartDay(day) {
  const { firstDay, lastDay, counts, x, y, top, bottom } = chartLayout;
  chartDay = Math.max(firstDay, Math.min(lastDay, day));
  const date = new Date(chartDay * dayMs).toISOString().slice(0, 10);
  const count = counts.get(chartDay);
  const output = document.querySelector('#chart-current');
  const label = count === undefined
    ? `${date} · 無快照`
    : `${date} · 至少 ${numberFormat.format(count)} 人`;
  if (output.textContent !== label) output.textContent = label;

  const marker = document.querySelector('#chart-marker');
  const position = x(chartDay);
  marker.innerHTML = `<line class="chart-guide" x1="${position}" x2="${position}" y1="${top}" y2="${bottom}"/>`
    + (count === undefined ? '' : `<circle class="chart-dot" cx="${position}" cy="${y(count)}" r="4"/>`);
}

function drawChart() {
  const cert = document.querySelector('#chart-cert').value;
  const svg = document.querySelector('#trend-chart');
  const width = svg.clientWidth;
  const height = svg.clientHeight;
  if (!width || !height) return;
  const lastDay = Date.parse(snapshots.at(-1).date) / dayMs;
  const earliest = Date.parse(snapshots[0].date) / dayMs;
  const range = Number(document.querySelector('#chart-range :checked').value);
  const firstDay = range ? Math.max(earliest, lastDay - range + 1) : earliest;
  const counts = new Map();
  for (const snapshot of snapshots) {
    const day = Date.parse(snapshot.date) / dayMs;
    if (day >= firstDay) counts.set(day, Number(snapshot.certificates?.[cert] || 0));
  }

  const values = [...counts.values()];
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const rawStep = Math.max(1, (maximum - minimum) / 3);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = ([1, 2, 5, 10].find(size => size * magnitude >= rawStep)) * magnitude;
  const lower = Math.max(0, Math.floor((minimum - step / 2) / step) * step);
  const upper = Math.ceil((maximum + step / 2) / step) * step;

  const left = width < 360 ? 43 : 53;
  const right = width - 12;
  const top = 13;
  const bottom = height - 32;
  const plotWidth = right - left;
  const span = lastDay - firstDay;
  const x = day => left + (span ? (day - firstDay) / span : 0.5) * plotWidth;
  const y = count => bottom - (count - lower) / (upper - lower) * (bottom - top);
  chartLayout = { firstDay, lastDay, counts, left, plotWidth, top, bottom, x, y };
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  let markup = '';
  for (let count = lower; count <= upper; count += step) {
    const lineY = y(count);
    markup += `<line class="gridline" x1="${left}" x2="${right}" y1="${lineY}" y2="${lineY}"/>`
      + `<text class="axis-label" x="${left - 7}" y="${lineY + 4}" text-anchor="end">${numberFormat.format(count)}</text>`;
  }

  const tickCount = Math.min(Math.floor(plotWidth / 75), span);
  for (let index = 0; index <= tickCount; index += 1) {
    const day = tickCount ? firstDay + Math.round(index * span / tickCount) : firstDay;
    const date = new Date(day * dayMs).toISOString().slice(5, 10);
    const anchor = index === 0 ? 'start' : index === tickCount ? 'end' : 'middle';
    markup += `<text class="axis-date-label" x="${x(day)}" y="${height - 7}" text-anchor="${anchor}">${date}</text>`;
  }

  let lastObservedDay = firstDay - 1;
  let segment = [];
  const segments = [];
  for (const [day, count] of counts) {
    if (day - lastObservedDay > 1) {
      if (segment.length) segments.push(segment);
      segment = [];
      const gapStart = lastObservedDay + 1;
      const startX = Math.max(left, x(gapStart - 0.5));
      const endX = x(day - 0.5);
      markup += `<rect class="chart-gap" x="${startX}" y="${top}" width="${endX - startX}" height="${bottom - top}"/>`;
    }
    segment.push([x(day), y(count)]);
    lastObservedDay = day;
  }
  segments.push(segment);
  for (const points of segments) {
    if (points.length === 1) {
      const [[pointX, pointY]] = points;
      markup += `<circle class="chart-point" cx="${pointX}" cy="${pointY}" r="3"/>`;
    } else {
      markup += `<polyline class="chart-line" points="${points.map(point => point.join(',')).join(' ')}"/>`;
    }
  }

  svg.innerHTML = markup + '<g id="chart-marker" aria-hidden="true"></g>';
  inspectChartDay(chartDay ?? lastDay);
}

init();
