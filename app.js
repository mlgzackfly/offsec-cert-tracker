const numberFormat = new Intl.NumberFormat('zh-TW');
const usersPerPage = 20;
let snapshots = [];
let latest = {};
let certificateTimeline;
let directoryUsers = null;
let selectedUserCertificate = '';
let matchingUsers = [];
let shownUsers = 0;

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
  renderPodium(latest.top_holders || [], certificateBadges);
  renderCertificateCards(certs, certificateBadges, snapshots.at(-2));
  if (certs.length) initializeChart();
  renderBarChart(document.querySelector('#taiwan-popular-chart'), certs.slice(0, 8).map(cert => ({
    label: cert, value: counts[cert], display: numberFormat.format(counts[cert]), link: makeCertificateHolderLink(cert)
  })));
  renderRecentCertificateChanges(counts);
  initializeUserDirectory(certs);
}

function renderRecentCertificateChanges(counts) {
  const status = document.querySelector('#taiwan-changes-status');
  const cutoff = new Date(Date.parse(latest.date) - 30 * 86400000).toISOString().slice(0, 10);
  const previous = snapshots.find(snapshot => snapshot.date >= cutoff && snapshot.date < latest.date);
  if (!previous) {
    status.textContent = '近 30 天尚無足夠的快照可比較。';
    return;
  }
  const before = previous.certificates || {};
  const changes = [...new Set([...Object.keys(counts), ...Object.keys(before)])]
    .map(cert => ({ cert, value: (counts[cert] || 0) - (before[cert] || 0) }))
    .filter(change => change.value !== 0)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.cert.localeCompare(b.cert))
    .slice(0, 8);
  const period = `${previous.date} → ${latest.date}`;
  status.textContent = changes.length ? `${period} · 持有帳號數淨變化` : `${period} · 持有帳號數無變化`;
  renderBarChart(document.querySelector('#taiwan-changes-chart'), changes.map(({ cert, value }) => ({
    label: cert, value, display: formatDelta(value), link: makeCertificateHolderLink(cert)
  })));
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
  fallback.setAttribute('role', 'img');
  fallback.setAttribute('aria-label', image.alt);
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

function renderPodium(holders, badges) {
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
      const link = makeCertificateHolderLink(cert);
      const badge = makeBadge(cert, badges[cert], 'holder-badge');
      badge.title = cert;
      link.append(badge);
      credentials.append(link);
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
    const action = makeCertificateHolderLink(cert);
    action.className = 'cert-action';
    action.textContent = cert;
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

function makeCertificateHolderLink(cert) {
  const link = document.createElement('a');
  link.href = '#user-directory-title';
  link.dataset.certificate = cert;
  link.setAttribute('aria-label', `查看 ${cert} 持有者`);
  return link;
}

async function initializeUserDirectory(catalogCertificates) {
  const search = document.querySelector('#user-search');
  const trendLink = document.querySelector('#user-cert-trend');
  const heading = document.querySelector('#user-directory-title');
  const allCertificates = '不限證照';
  const certificateOptions = [{ value: '', label: allCertificates }];
  const picker = createSuggestionPicker(
    '#user-certificate',
    () => selectedUserCertificate || allCertificates,
    query => {
      const options = matchPickerLabels(certificateOptions, query);
      return { options, message: options.length ? '' : '找不到符合的證照。' };
    },
    selectUserCertificate,
  );

  function selectUserCertificate(cert) {
    selectedUserCertificate = cert;
    picker.refresh();
    filterUserDirectory();
  }

  search.addEventListener('input', filterUserDirectory);
  trendLink.addEventListener('click', () => selectChartCertificate(selectedUserCertificate));
  document.querySelector('#user-results-more').addEventListener('click', appendMatchingUsers);
  document.querySelector('main').addEventListener('click', event => {
    const action = event.target.closest('a[data-certificate]');
    if (!action || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const cert = action.dataset.certificate;
    picker.close();
    search.value = '';
    selectUserCertificate(cert);
    selectChartCertificate(cert);
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  });
  try {
    const response = await fetch('./data/taiwan-users.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const directory = await response.json();
    const collator = new Intl.Collator('zh-TW', { numeric: true, sensitivity: 'base' });
    directoryUsers = directory.users.filter(user => user.username)
      .map(({ username, certificates }) => ({ username, certificates, searchName: normalizeUserQuery(username) }))
      .sort((a, b) => collator.compare(a.username, b.username));
    const certificates = new Set([...catalogCertificates, ...directoryUsers.flatMap(user => user.certificates)]);
    certificateOptions.push(...[...certificates].sort(collator.compare).map(cert => ({ value: cert, label: cert })));
    document.querySelector('#user-directory-date').textContent = `，更新於 ${directory.date}`;
    search.disabled = false;
    picker.enable();
    filterUserDirectory();
  } catch (_) {
    document.querySelector('#user-results-status').textContent = '目前無法載入使用者資料。';
  }
}

function normalizeUserQuery(value) {
  return value.trim().normalize('NFKC').toLowerCase();
}

function selectChartCertificate(cert) {
  const select = document.querySelector('#chart-cert');
  if (select.value === cert || ![...select.options].some(option => option.value === cert)) return;
  select.value = cert;
  drawChart();
}

function filterUserDirectory() {
  const cert = selectedUserCertificate;
  const chartOptions = document.querySelector('#chart-cert').options;
  document.querySelector('#user-cert-trend').hidden = !cert || ![...chartOptions].some(option => option.value === cert);
  if (directoryUsers === null) return;
  const query = normalizeUserQuery(document.querySelector('#user-search').value);
  document.querySelector('#user-results').replaceChildren();
  shownUsers = 0;
  matchingUsers = query || cert ? directoryUsers.filter(user => (
    (!query || user.searchName.includes(query)) &&
    (!cert || user.certificates.includes(cert))
  )) : [];
  if (query) matchingUsers.sort((a, b) => Number(b.searchName === query) - Number(a.searchName === query));
  appendMatchingUsers();
}

function appendMatchingUsers() {
  const results = document.querySelector('#user-results');
  const end = Math.min(shownUsers + usersPerPage, matchingUsers.length);
  for (const user of matchingUsers.slice(shownUsers, end)) {
    const row = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = user.username;
    const certs = document.createElement('p');
    certs.textContent = user.certificates.join(' · ') || '未列出公開證照';
    row.append(name, certs);
    results.append(row);
  }
  shownUsers = end;
  document.querySelector('#user-results-more').hidden = shownUsers >= matchingUsers.length;
  const status = document.querySelector('#user-results-status');
  const hasFilter = document.querySelector('#user-search').value.trim() || selectedUserCertificate;
  if (!hasFilter) status.textContent = '輸入 username，或選擇證照。';
  else if (!matchingUsers.length) status.textContent = '找不到符合條件的帳號。';
  else {
    const total = numberFormat.format(matchingUsers.length);
    status.textContent = shownUsers < matchingUsers.length
      ? `找到 ${total} 個帳號，已顯示 ${numberFormat.format(shownUsers)} 個。`
      : `找到 ${total} 個帳號。`;
  }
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
  certificateTimeline = createTimeline(
    document.querySelector('#trend-chart'),
    document.querySelector('#chart-current'),
    count => numberFormat.format(count),
    (date, count) => count === undefined ? `${date} · 無快照` : `${date} · 至少 ${numberFormat.format(count)} 人`,
  );
  select.disabled = false;
  range.disabled = false;
  select.addEventListener('change', drawChart);
  range.addEventListener('change', drawChart);
  drawChart();
}

function drawChart() {
  const cert = document.querySelector('#chart-cert').value;
  const range = Number(document.querySelector('#chart-range :checked').value);
  certificateTimeline.setData(snapshots.map(snapshot => [snapshot.date, snapshot.certificates?.[cert] || 0]), range);
}

init();
