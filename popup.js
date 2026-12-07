const statusEl = document.getElementById('status');
const listEl = document.getElementById('list');

function setStatus(text) {
  statusEl.textContent = text;
}

async function refreshList() {
  const { annotations } = await chrome.runtime.sendMessage({ type: 'GET_ANNOTATIONS' });
  listEl.innerHTML = '';
  setStatus(`${annotations.length} annotation${annotations.length === 1 ? '' : 's'} saved`);
  annotations.forEach((a, i) => {
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = `
      ${a.screenshotDataUrl ? `<img src="${a.screenshotDataUrl}" />` : ''}
      <div class="meta">
        <div class="path" title="${a.path}">${a.path}</div>
        <div class="note" title="${a.note || ''}">${a.note || '(no note)'}</div>
      </div>
      <button class="del" data-index="${i}">✕</button>
    `;
    listEl.appendChild(row);
  });
  listEl.querySelectorAll('.del').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const index = Number(e.target.dataset.index);
      await chrome.runtime.sendMessage({ type: 'DELETE_ANNOTATION', index });
      refreshList();
    });
  });
}

const startBtn = document.getElementById('start');

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function refreshStartButton() {
  const tab = await getActiveTab();
  if (!tab || !tab.id) return;
  const { active } = await chrome.runtime.sendMessage({ type: 'GET_TAB_STATE', tabId: tab.id });
  startBtn.textContent = active ? 'Stop annotating this page' : 'Start annotating this page';
}

startBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab) return;
  const res = await chrome.runtime.sendMessage({ type: 'START_ANNOTATE', tabId: tab.id });
  if (res && res.ok) {
    setStatus(
      res.active
        ? 'Annotate mode ON — click an element to annotate, Esc or the hotkey to stop.'
        : 'Annotate mode OFF.'
    );
    window.close();
  } else {
    setStatus('Could not start on this page (try a normal http/https tab).');
  }
});

const folderInput = document.getElementById('folder');
document.getElementById('saveFolder').addEventListener('click', async () => {
  const { settings } = await chrome.runtime.sendMessage({
    type: 'SET_SETTINGS',
    patch: { folder: folderInput.value.trim() || 'claude-ui-annotations' },
  });
  folderInput.value = settings.folder;
  setStatus(`Output folder set to Downloads/${settings.folder}`);
});

(async () => {
  const { settings } = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  folderInput.value = settings.folder;
})();

document.getElementById('shortcuts').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  window.close();
});

refreshStartButton();

document.getElementById('export').addEventListener('click', async () => {
  setStatus('Exporting…');
  const res = await chrome.runtime.sendMessage({ type: 'EXPORT_ANNOTATIONS' });
  if (res.ok) {
    setStatus(`Exported to Downloads/${res.folder} (report.md, prompt.txt, screenshots/)`);
  } else {
    setStatus(res.error || 'Nothing to export.');
  }
});

document.getElementById('clear').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'CLEAR_ANNOTATIONS' });
  refreshList();
});

refreshList();
