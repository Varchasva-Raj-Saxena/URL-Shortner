const form = document.querySelector('#shorten-form');
const message = document.querySelector('#form-message');
const resultCard = document.querySelector('#result-card');
const resultLink = document.querySelector('#result-link');
const copyButton = document.querySelector('#copy-button');
const submitButton = document.querySelector('#submit-button');
const aliasPrefix = document.querySelector('#alias-prefix');
aliasPrefix.textContent = `${location.host}/`;

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  message.textContent = '';
  resultCard.hidden = true;
  submitButton.disabled = true;
  submitButton.textContent = 'Shortening…';
  const payload = {
    url: form.elements.url.value.trim(),
    alias: form.elements.alias.value.trim() || undefined,
    expiresAt: form.elements.expiresAt.value ? new Date(form.elements.expiresAt.value).toISOString() : undefined
  };
  try {
    const response = await fetch('/api/urls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not shorten this URL.');
    resultLink.href = data.shortUrl;
    resultLink.textContent = data.shortUrl;
    try { localStorage.setItem(`shortline:stats:${data.alias}`, data.statsToken); } catch {}
    document.querySelector('#stats-link').href = `/stats/${encodeURIComponent(data.alias)}`;
    resultCard.hidden = false;
  } catch (error) {
    message.textContent = error.message;
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Shorten it <span>→</span>';
  }
});

copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(resultLink.href);
    copyButton.textContent = 'Copied!';
    setTimeout(() => { copyButton.textContent = 'Copy link'; }, 1500);
  } catch { copyButton.textContent = 'Copy unavailable'; }
});

async function showStats(alias) {
  const section = document.querySelector('#stats-section');
  const rows = document.querySelector('#click-rows');
  section.hidden = false;
  section.scrollIntoView({ behavior: 'smooth', block: 'center' });
  rows.replaceChildren();
  try {
    const token = localStorage.getItem(`shortline:stats:${alias}`);
    const response = await fetch(`/api/stats/${encodeURIComponent(alias)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load stats.');
    document.querySelector('#click-count').textContent = data.clicks;
    document.querySelector('#stats-destination').textContent = `${data.alias} → ${data.long_url}`;
    document.querySelector('#no-clicks').hidden = data.recentClicks.length > 0;
    for (const click of data.recentClicks) {
      const row = document.createElement('tr');
      const values = [new Date(click.clickedAt).toLocaleString(), click.ip || 'Unavailable', click.userAgent || 'Unavailable'];
      for (const value of values) { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); }
      rows.append(row);
    }
  } catch (error) {
    document.querySelector('#stats-destination').textContent = error.message;
    document.querySelector('#click-count').textContent = '—';
    document.querySelector('#no-clicks').hidden = false;
  }
}

document.querySelector('#stats-link').addEventListener('click', (event) => {
  event.preventDefault();
  const alias = new URL(event.currentTarget.href).pathname.split('/').pop();
  history.replaceState(null, '', `/stats/${encodeURIComponent(alias)}`);
  showStats(alias);
});
document.querySelector('#close-stats').addEventListener('click', () => {
  document.querySelector('#stats-section').hidden = true;
  history.replaceState(null, '', '/');
});

const statsMatch = location.pathname.match(/^\/stats\/([A-Za-z0-9]{1,8})$/);
if (statsMatch) showStats(statsMatch[1]);
