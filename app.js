const root = document.documentElement;
const actionLabels = { collection: 'Collection', segregation: 'Segregation', replacement: 'Replacement' };
const sdgDetails = {
  11: { title: 'Sustainable cities', description: 'Cleaner public spaces through collection and responsible sorting.', outcome: 'Tracking neighborhood litter recovery and cleaner shared spaces.' },
  12: { title: 'Responsible consumption', description: 'Practical alternatives that reduce dependence on single-use plastics.', outcome: 'Making reuse and refill choices visible, measurable campaign actions.' },
  13: { title: 'Climate action', description: 'Less plastic produced, discarded, or left to pollute local environments.', outcome: 'Recording avoided and recovered plastic as a tangible climate contribution.' }
};

let records = [];
let metrics = null;
let chart = null;
let chartRange = 'all';
let activeSdg = '11';
let toastTimer;
let nearbyMap = null;
let nearbyMarkers = [];
let currentUser = null;

function formatNumber(value, digits = 1) {
  return new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: digits }).format(Number(value) || 0);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function showToast(message) {
  const toast = document.querySelector('#toast');
  document.querySelector('#toast-message').textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || 'The request could not be completed.');
    error.details = payload.details || {};
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function loadDashboard() {
  try {
    const session = await api('/api/auth/me');
    currentUser = session.user;
    document.querySelector('#account-role-name').textContent = currentUser.role === 'admin' ? 'Admin' : 'User';
    document.querySelector('#account-email').textContent = ` · ${currentUser.email}`;
    document.querySelector('#account-role').title = currentUser.email;
    document.querySelectorAll('.admin-only').forEach((element) => { element.hidden = currentUser.role !== 'admin'; });
    const payload = await api('/api/records');
    records = payload.records;
    metrics = payload.metrics;
    renderDashboard();
  } catch (error) {
    if (error.status === 401) {
      window.location.replace('/login.html');
      return;
    }
    showToast(`Could not load campaign data: ${error.message}`);
    document.querySelector('#history-summary').textContent = 'Campaign data could not be loaded.';
    document.querySelector('#chart-skeleton').hidden = true;
  }
}

function renderDashboard() {
  renderMetrics();
  renderChart();
  renderHistory();
  renderImpact();
}

function renderSparkline(id, type) {
  const values = records.filter((record) => type === 'reduced' || record.actionType === type)
    .slice(-8).map((record) => Number(type === 'reduced' ? record.estimatedPlasticReducedKg : record.quantityKg));
  const container = document.querySelector(`#${id}`);
  const max = Math.max(...values, 1);
  const bars = values.length ? values : [0];
  container.innerHTML = bars.map((value, index) => `<span style="height:${Math.max(14, (value / max) * 100)}%;animation-delay:${index * 25}ms"></span>`).join('');
}

function renderMetrics() {
  document.querySelector('#metric-collected').textContent = formatNumber(metrics.totalCollectedKg);
  document.querySelector('#metric-segregated').textContent = formatNumber(metrics.properlySegregatedKg);
  document.querySelector('#metric-reduced').textContent = formatNumber(metrics.totalReducedKg);
  document.querySelector('#metric-progress').textContent = formatNumber(metrics.targetProgress, 1);
  document.querySelector('#intro-target').innerHTML = `${formatNumber(metrics.baselineTargetKg)} <small>kg</small>`;
  document.querySelector('#target-input').value = metrics.baselineTargetKg;
  document.querySelector('#target-caption').textContent = `${formatNumber(metrics.totalReducedKg)} of ${formatNumber(metrics.baselineTargetKg)} kg target`;
  document.querySelector('#target-state').textContent = metrics.targetProgress >= 100 ? 'TARGET MET' : 'IN PROGRESS';
  document.querySelector('#target-state').style.color = metrics.targetProgress >= 100 ? 'var(--green)' : '';
  const progressBar = document.querySelector('#target-progress-bar');
  progressBar.style.width = `${Math.min(metrics.targetProgress, 100)}%`;
  progressBar.parentElement.setAttribute('aria-valuenow', String(Math.min(Math.round(metrics.targetProgress), 100)));
  document.querySelector('#collected-count').textContent = `${metrics.byAction.collection.actions} collection actions`;
  document.querySelector('#segregated-count').textContent = `${metrics.byAction.segregation.actions} sorting actions`;
  document.querySelector('#reduced-count').textContent = `${metrics.actionCount} actions logged`;
  document.querySelector('#chart-log-count').textContent = `${metrics.actionCount} actions recorded`;
  document.querySelectorAll('.kpi-value strong').forEach((element) => element.classList.remove('skeleton-text'));
  renderSparkline('spark-collected', 'collection');
  renderSparkline('spark-segregated', 'segregation');
  renderSparkline('spark-reduced', 'reduced');
}

function chartColors() {
  const styles = getComputedStyle(root);
  return {
    ink: styles.getPropertyValue('--muted').trim(),
    grid: styles.getPropertyValue('--line').trim(),
    collection: styles.getPropertyValue('--green').trim(),
    segregation: styles.getPropertyValue('--blue').trim(),
    replacement: styles.getPropertyValue('--lime').trim(),
    reduction: styles.getPropertyValue('--orange').trim()
  };
}

function renderChart() {
  if (!window.Chart) return;
  const now = new Date();
  const cutoff = chartRange === 'all' ? null : new Date(now.getTime() - Number(chartRange) * 24 * 60 * 60 * 1000);
  const visible = records.filter((record) => !cutoff || new Date(record.createdAt) >= cutoff);
  const days = new Map();
  visible.forEach((record) => {
    const key = new Date(record.createdAt).toISOString().slice(0, 10);
    if (!days.has(key)) days.set(key, { collection: 0, segregation: 0, replacement: 0, reduced: 0 });
    const bucket = days.get(key);
    bucket[record.actionType] += Number(record.quantityKg);
    bucket.reduced += Number(record.estimatedPlasticReducedKg);
  });
  const labels = [...days.keys()].sort();
  const colors = chartColors();
  const canvas = document.querySelector('#activity-chart');
  if (chart) chart.destroy();
  chart = new Chart(canvas, {
    data: {
      labels: labels.length ? labels.map((date) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) : ['No activity'],
      datasets: [
        { type: 'bar', label: 'Collected', data: labels.map((day) => days.get(day)?.collection || 0), backgroundColor: colors.collection, borderRadius: 3, borderSkipped: false, stack: 'actions', maxBarThickness: 26 },
        { type: 'bar', label: 'Segregated', data: labels.map((day) => days.get(day)?.segregation || 0), backgroundColor: colors.segregation, borderRadius: 3, borderSkipped: false, stack: 'actions', maxBarThickness: 26 },
        { type: 'bar', label: 'Replaced', data: labels.map((day) => days.get(day)?.replacement || 0), backgroundColor: colors.replacement, borderRadius: 3, borderSkipped: false, stack: 'actions', maxBarThickness: 26 },
        { type: 'line', label: 'Reduced', data: labels.map((day) => days.get(day)?.reduced || 0), borderColor: colors.reduction, backgroundColor: colors.reduction, borderWidth: 2, pointRadius: 3, pointHoverRadius: 5, tension: .35, yAxisID: 'y' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: { backgroundColor: getComputedStyle(root).getPropertyValue('--ink').trim(), titleFont: { family: 'DM Sans', size: 10 }, bodyFont: { family: 'DM Mono', size: 10 }, padding: 10, callbacks: { label: (context) => ` ${context.dataset.label}: ${formatNumber(context.parsed.y, 2)} kg` } }
      },
      scales: {
        x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { color: colors.ink, font: { family: 'DM Sans', size: 9 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
        y: { beginAtZero: true, stacked: true, grid: { color: colors.grid }, border: { display: false }, ticks: { color: colors.ink, font: { family: 'DM Mono', size: 9 }, maxTicksLimit: 5, callback: (value) => `${value}` } }
      }
    }
  });
  document.querySelector('#chart-wrap').classList.add('is-ready');
}

function renderHistory() {
  const query = document.querySelector('#history-search').value.trim().toLowerCase();
  const type = document.querySelector('#history-filter').value;
  const sort = document.querySelector('#sort-select').value;
  const filtered = records.filter((record) => {
    const matchesType = type === 'all' || record.actionType === type;
    const haystack = `${record.actionType} ${record.itemName} ${record.locationOrZone} ${record.notes}`.toLowerCase();
    return matchesType && (!query || haystack.includes(query));
  });
  filtered.sort((first, second) => {
    if (sort === 'oldest') return new Date(first.createdAt) - new Date(second.createdAt);
    if (sort === 'highest') return second.estimatedPlasticReducedKg - first.estimatedPlasticReducedKg;
    if (sort === 'lowest') return first.estimatedPlasticReducedKg - second.estimatedPlasticReducedKg;
    return new Date(second.createdAt) - new Date(first.createdAt);
  });
  const body = document.querySelector('#history-body');
  const empty = document.querySelector('#empty-state');
  document.querySelector('#record-count').textContent = filtered.length;
  document.querySelector('#history-summary').textContent = `Showing ${filtered.length} of ${records.length} campaign actions`;
  empty.hidden = filtered.length > 0;
  body.innerHTML = filtered.map((record) => {
    const date = new Date(record.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' });
    const deleteControl = currentUser?.role === 'admin'
      ? `<button class="delete-button" type="button" data-delete="${escapeHtml(record.id)}" aria-label="Delete ${escapeHtml(record.itemName)} action" title="Delete action"><i data-lucide="trash-2"></i></button>`
      : '';
    return `<tr><td><span class="action-type ${escapeHtml(record.actionType)}"><i></i>${escapeHtml(actionLabels[record.actionType])}</span></td><td class="item-cell"><strong title="${escapeHtml(record.itemName)}">${escapeHtml(record.itemName)}</strong><span title="${escapeHtml(record.locationOrZone)}">${escapeHtml(record.locationOrZone)}</span></td><td class="quantity-cell">${formatNumber(record.quantityKg, 2)} kg</td><td class="reduced-cell">${formatNumber(record.estimatedPlasticReducedKg, 2)} kg</td><td class="date-cell">${escapeHtml(date)}</td><td>${deleteControl}</td></tr>`;
  }).join('');
  if (window.lucide) window.lucide.createIcons();
}

function renderImpact() {
  if (!metrics) return;
  const info = sdgDetails[activeSdg];
  const stats = metrics.sdg[activeSdg];
  document.querySelectorAll('.impact-tab').forEach((tab) => {
    const active = tab.dataset.sdg === activeSdg;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  const detail = document.querySelector('#impact-detail');
  detail.setAttribute('aria-labelledby', `tab-sdg-${activeSdg}`);
  document.querySelector('#impact-number').textContent = activeSdg;
  document.querySelector('#impact-number').dataset.sdg = activeSdg;
  document.querySelector('#impact-title').textContent = info.title;
  document.querySelector('#impact-description').textContent = info.description;
  document.querySelector('#impact-actions').textContent = stats.actions;
  document.querySelector('#impact-reduced').textContent = formatNumber(stats.reducedKg);
  document.querySelector('#impact-outcome').textContent = info.outcome;
}

function estimateReduction() {
  const form = document.querySelector('#action-form');
  const actionType = form.elements.actionType.value;
  const itemName = form.elements.itemName.value.toLowerCase();
  const quantity = Number(form.elements.quantityKg.value) || 0;
  let multiplier = actionType === 'segregation' ? .8 : 1;
  if (actionType === 'replacement') multiplier = /refill|reus|cloth|metal|glass|bamboo/.test(itemName) ? 1.25 : 1.1;
  const estimate = Math.max(0, quantity * multiplier);
  document.querySelector('#estimate-value').textContent = estimate.toFixed(2);
  document.querySelector('#estimate-note').textContent = actionType === 'segregation'
    ? 'Estimate uses an 80% recovery yield for properly sorted material.'
    : actionType === 'replacement'
      ? 'Estimate reflects the single-use plastic avoided by this alternative.'
      : 'Estimate reflects the plastic weight removed from the environment.';
  return estimate;
}

function clearErrors() {
  ['actionType', 'itemName', 'quantityKg', 'estimatedPlasticReducedKg', 'locationOrZone'].forEach((key) => {
    const element = document.querySelector(`#error-${key}`);
    if (element) element.textContent = '';
  });
}

function renderFieldErrors(errors) {
  Object.entries(errors).forEach(([key, message]) => {
    const element = document.querySelector(`#error-${key}`);
    if (element) element.textContent = message;
  });
}

async function submitAction(event) {
  event.preventDefault();
  clearErrors();
  document.querySelector('#form-feedback').textContent = '';
  const form = event.currentTarget;
  const estimate = estimateReduction();
  const payload = {
    actionType: form.elements.actionType.value,
    itemName: form.elements.itemName.value.trim(),
    quantityKg: Number(form.elements.quantityKg.value),
    estimatedPlasticReducedKg: Number(estimate.toFixed(2)),
    locationOrZone: form.elements.locationOrZone.value.trim(),
    notes: form.elements.notes.value.trim()
  };
  try {
    const result = await api('/api/records', { method: 'POST', body: JSON.stringify(payload) });
    records = result.records.sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt));
    metrics = result.metrics;
    form.reset();
    document.querySelector('#estimate-value').textContent = '0.00';
    document.querySelector('#form-feedback').textContent = 'Action added to the campaign register.';
    renderDashboard();
    showToast('Campaign action logged. Impact metrics are up to date.');
  } catch (error) {
    renderFieldErrors(error.details || {});
    if (!Object.keys(error.details || {}).length) document.querySelector('#form-feedback').textContent = error.message;
  }
}

async function deleteAction(id) {
  const record = records.find((item) => item.id === id);
  if (!record || !window.confirm(`Delete the ${record.itemName} action from ${record.locationOrZone}?`)) return;
  try {
    const result = await api(`/api/records/${encodeURIComponent(id)}`, { method: 'DELETE' });
    records = result.records;
    metrics = result.metrics;
    renderDashboard();
    showToast('Action removed from the campaign register.');
  } catch (error) {
    showToast(error.message);
  }
}

function openTargetDialog() {
  document.querySelector('#target-error').textContent = '';
  document.querySelector('#target-input').value = metrics?.baselineTargetKg || 500;
  document.querySelector('#target-dialog').showModal();
}

async function saveTarget(event) {
  event.preventDefault();
  const input = document.querySelector('#target-input');
  const value = Number(input.value);
  const errorElement = document.querySelector('#target-error');
  if (!Number.isFinite(value) || value <= 0) {
    errorElement.textContent = 'Enter a target greater than 0 kg.';
    input.focus();
    return;
  }
  try {
    const result = await api('/api/target', { method: 'PATCH', body: JSON.stringify({ baselineTargetKg: value }) });
    metrics = result.metrics;
    document.querySelector('#target-dialog').close();
    renderDashboard();
    showToast('Campaign baseline target updated.');
  } catch (error) {
    errorElement.textContent = error.message;
  }
}

function exportCsv() {
  const headings = ['id', 'actionType', 'itemName', 'quantityKg', 'estimatedPlasticReducedKg', 'locationOrZone', 'notes', 'createdAt'];
  const rows = records.map((record) => headings.map((key) => `"${String(record[key] ?? '').replace(/"/g, '""')}"`).join(','));
  const csv = [headings.join(','), ...rows].join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = `plastic-campaign-actions-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
  showToast(`Exported ${records.length} campaign actions to CSV.`);
}

function setTheme(theme) {
  root.dataset.theme = theme;
  localStorage.setItem('campaign-theme', theme);
  const button = document.querySelector('#theme-toggle');
  const dark = theme === 'dark';
  button.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  button.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
  button.innerHTML = `<i data-lucide="${dark ? 'sun' : 'moon'}"></i>`;
  if (window.lucide) window.lucide.createIcons();
  if (records.length) renderChart();
}

function formatDistance(meters) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

function distanceBetween(firstLatitude, firstLongitude, secondLatitude, secondLongitude) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = radians(secondLatitude - firstLatitude);
  const longitudeDelta = radians(secondLongitude - firstLongitude);
  const arc = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(firstLatitude)) * Math.cos(radians(secondLatitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

function setNearbyStatus(message, isError = false) {
  const status = document.querySelector('#nearby-status');
  status.textContent = message;
  status.classList.toggle('is-error', isError);
}

function showNearbyResults(points, latitude, longitude, radius) {
  const results = document.querySelector('#nearby-results');
  const count = document.querySelector('#nearby-count');
  count.textContent = points.length;
  if (!points.length) {
    results.innerHTML = '';
    setNearbyStatus(`No mapped recycling points found within ${radius / 1000} km. Try a wider radius.`);
  } else {
    setNearbyStatus(`${points.length} mapped point${points.length === 1 ? '' : 's'} found. Plastic acceptance varies by site.`);
    results.innerHTML = points.map((point) => {
      const tags = point.tags || {};
      const pointName = tags.name || tags.operator || 'Recycling point';
      const plasticAccepted = ['yes', 'only'].includes(String(tags['recycling:plastic'] || '').toLowerCase());
      const materialLabel = plasticAccepted ? 'Plastic accepted' : 'Check plastic acceptance';
      const mapUrl = `https://www.openstreetmap.org/?mlat=${point.latitude}&mlon=${point.longitude}#map=17/${point.latitude}/${point.longitude}`;
      return `<li class="nearby-result"><span class="result-pin"><i data-lucide="map-pin"></i></span><div class="result-copy"><strong title="${escapeHtml(pointName)}">${escapeHtml(pointName)}</strong><span>${formatDistance(point.distance)} away · ${escapeHtml(materialLabel)}</span></div><a class="directions-link" href="${mapUrl}" target="_blank" rel="noreferrer" aria-label="Open ${escapeHtml(pointName)} in OpenStreetMap" title="Open in OpenStreetMap"><i data-lucide="arrow-up-right"></i></a></li>`;
    }).join('');
  }
  if (window.lucide) window.lucide.createIcons();
  updateNearbyMap(latitude, longitude, points);
}

function updateNearbyMap(latitude, longitude, points) {
  if (!window.L) {
    setNearbyStatus('The map library did not load. Check your connection and try again.', true);
    return;
  }
  if (!nearbyMap) {
    nearbyMap = L.map('nearby-map', { scrollWheelZoom: false }).setView([latitude, longitude], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(nearbyMap);
  }
  nearbyMap.setView([latitude, longitude], 13);
  nearbyMarkers.forEach((marker) => marker.remove());
  nearbyMarkers = [];
  nearbyMarkers.push(L.circleMarker([latitude, longitude], {
    radius: 8,
    color: '#ffffff',
    weight: 3,
    fillColor: '#0f766e',
    fillOpacity: 1
  }).bindPopup('Your search location').addTo(nearbyMap));
  points.forEach((point) => {
    const pointName = point.tags.name || point.tags.operator || 'Recycling point';
    const marker = L.circleMarker([point.latitude, point.longitude], {
      radius: 7,
      color: '#ffffff',
      weight: 2,
      fillColor: '#e77a52',
      fillOpacity: .95
    }).bindPopup(`<strong>${escapeHtml(pointName)}</strong><br>${formatDistance(point.distance)} away`);
    nearbyMarkers.push(marker.addTo(nearbyMap));
  });
  const bounds = L.latLngBounds(nearbyMarkers.map((marker) => marker.getLatLng()));
  if (points.length && bounds.isValid()) nearbyMap.fitBounds(bounds.pad(.15), { maxZoom: 15 });
  else nearbyMap.setView([latitude, longitude], 14);
  document.querySelector('#map-placeholder').hidden = true;
  requestAnimationFrame(() => nearbyMap.invalidateSize());
}

async function findNearbyPoints(latitude, longitude, radius) {
  const query = `[out:json][timeout:25];(nwr["amenity"="recycling"](around:${radius},${latitude},${longitude}););out center tags;`;
  const endpoint = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(endpoint, { signal: controller.signal });
    if (!response.ok) throw new Error('The nearby map service is temporarily unavailable.');
    const data = await response.json();
    if (!Array.isArray(data.elements)) throw new Error('The nearby map returned an invalid response. Please try again.');
    const seen = new Set();
    const points = data.elements.flatMap((element) => {
      const key = `${element.type}/${element.id}`;
      const pointLatitude = element.lat ?? element.center?.lat;
      const pointLongitude = element.lon ?? element.center?.lon;
      if (seen.has(key) || !Number.isFinite(pointLatitude) || !Number.isFinite(pointLongitude)) return [];
      seen.add(key);
      return [{
        id: key,
        latitude: pointLatitude,
        longitude: pointLongitude,
        distance: distanceBetween(latitude, longitude, pointLatitude, pointLongitude),
        tags: element.tags || {}
      }];
    }).sort((first, second) => first.distance - second.distance).slice(0, 20);
    showNearbyResults(points, latitude, longitude, radius);
  } finally {
    clearTimeout(timeout);
  }
}

function useCurrentLocation() {
  const button = document.querySelector('#nearby-search');
  const label = button.querySelector('span');
  if (!navigator.geolocation) {
    setNearbyStatus('Location access is not available in this browser.', true);
    return;
  }
  button.disabled = true;
  label.textContent = 'Finding nearby points…';
  setNearbyStatus('Waiting for location permission…');
  navigator.geolocation.getCurrentPosition(async (position) => {
    const { latitude, longitude } = position.coords;
    const radius = Number(document.querySelector('#nearby-radius').value);
    setNearbyStatus('Searching OpenStreetMap for nearby recycling points…');
    try {
      await findNearbyPoints(latitude, longitude, radius);
    } catch (error) {
      const message = error.name === 'AbortError'
        ? 'The map search took too long. Please try again.'
        : error.message || 'Nearby points could not be loaded. Please try again.';
      setNearbyStatus(message, true);
    } finally {
      button.disabled = false;
      label.textContent = 'Use my location';
    }
  }, (error) => {
    const messages = {
      1: 'Location permission was denied. Allow access in your browser settings to search nearby.',
      2: 'Your location could not be determined. Try again where GPS or network location is available.',
      3: 'Location lookup timed out. Please try again.'
    };
    setNearbyStatus(messages[error.code] || 'Location access failed. Please try again.', true);
    button.disabled = false;
    label.textContent = 'Use my location';
  }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
}

function init() {
  setTheme(localStorage.getItem('campaign-theme') || 'light');
  document.querySelector('#action-form').addEventListener('submit', submitAction);
  document.querySelector('#action-form').addEventListener('input', (event) => {
    if (event.target.name === 'quantityKg' || event.target.name === 'itemName') estimateReduction();
    const error = document.querySelector(`#error-${event.target.name}`);
    if (error) error.textContent = '';
  });
  document.querySelectorAll('input[name="actionType"]').forEach((input) => input.addEventListener('change', estimateReduction));
  const historySearch = document.querySelector('#history-search');
  const quickSearch = document.querySelector('#quick-search');
  historySearch.addEventListener('input', () => {
    quickSearch.value = historySearch.value;
    renderHistory();
  });
  quickSearch.addEventListener('input', () => {
    historySearch.value = quickSearch.value;
    renderHistory();
  });
  document.querySelector('#quick-search-form').addEventListener('submit', (event) => {
    event.preventDefault();
    historySearch.value = quickSearch.value;
    renderHistory();
    document.querySelector('#history-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    historySearch.focus({ preventScroll: true });
  });
  ['history-filter', 'sort-select'].forEach((id) => document.querySelector(`#${id}`).addEventListener('input', renderHistory));
  document.querySelector('#history-body').addEventListener('click', (event) => {
    const button = event.target.closest('[data-delete]');
    if (button) deleteAction(button.dataset.delete);
  });
  document.querySelectorAll('.range-tab').forEach((tab) => tab.addEventListener('click', () => {
    chartRange = tab.dataset.range;
    document.querySelectorAll('.range-tab').forEach((item) => item.classList.toggle('is-active', item === tab));
    renderChart();
  }));
  document.querySelectorAll('.impact-tab').forEach((tab) => tab.addEventListener('click', () => {
    activeSdg = tab.dataset.sdg;
    renderImpact();
  }));
  document.querySelector('#target-open').addEventListener('click', openTargetDialog);
  document.querySelector('#target-open-secondary').addEventListener('click', openTargetDialog);
  document.querySelector('#target-close').addEventListener('click', () => document.querySelector('#target-dialog').close());
  document.querySelector('#target-cancel').addEventListener('click', () => document.querySelector('#target-dialog').close());
  document.querySelector('#target-form').addEventListener('submit', saveTarget);
  document.querySelector('#target-dialog').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  document.querySelector('#theme-toggle').addEventListener('click', () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));
  document.querySelector('#export-csv').addEventListener('click', exportCsv);
  document.querySelector('#logout').addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      window.location.replace('/login.html');
    } catch (error) {
      showToast(`Could not sign out: ${error.message}`);
    }
  });
  document.querySelector('#nearby-search').addEventListener('click', useCurrentLocation);
  if (window.lucide) window.lucide.createIcons();
  loadDashboard();
}

document.addEventListener('DOMContentLoaded', init);
