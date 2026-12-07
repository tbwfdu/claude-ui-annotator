// background.js — service worker

function textToDataUrl(text, mime) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return `data:${mime};base64,${btoa(binary)}`;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function batchFolderName() {
  const d = new Date();
  return `export-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(
    d.getHours()
  )}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

async function getAnnotations() {
  const { annotations = [] } = await chrome.storage.local.get('annotations');
  return annotations;
}

async function setAnnotations(annotations) {
  await chrome.storage.local.set({ annotations });
}

const DEFAULT_FOLDER = 'claude-ui-annotations';

async function getSettings() {
  const { settings = {} } = await chrome.storage.local.get('settings');
  return { folder: DEFAULT_FOLDER, ...settings };
}

async function setSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

function sanitizeFolder(folder) {
  // Downloads API only allows relative paths inside the Downloads folder —
  // strip leading slashes/drive letters and ".." segments for safety.
  return (folder || DEFAULT_FOLDER)
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '..')
    .join('/') || DEFAULT_FOLDER;
}

function buildMarkdown(annotations) {
  const lines = [];
  lines.push(`# Claude UI Annotations`);
  lines.push(``);
  lines.push(`Generated: ${new Date().toString()}`);
  lines.push(`Total annotations: ${annotations.length}`);
  lines.push(``);
  lines.push(`---`);
  lines.push(``);

  annotations.forEach((a, i) => {
    const n = i + 1;
    lines.push(`## Annotation ${n}`);
    lines.push(``);
    lines.push(`- **Page title:** ${a.title || '(untitled)'}`);
    lines.push(`- **URL:** ${a.url}`);
    lines.push(`- **Path:** \`${a.path}\``);
    lines.push(`- **CSS selector:** \`${a.selector}\``);
    lines.push(`- **Captured:** ${a.timestamp}`);
    lines.push(``);
    lines.push(`**Note:**`);
    lines.push(``);
    lines.push(a.note && a.note.trim() ? a.note.trim() : '_(no note provided)_');
    lines.push(``);
    lines.push(`**Element HTML (truncated):**`);
    lines.push(``);
    lines.push('```html');
    lines.push(a.outerHTML);
    lines.push('```');
    lines.push(``);
    lines.push(`![Screenshot of annotation ${n}](screenshots/annotation-${n}.png)`);
    lines.push(``);
    lines.push(`---`);
    lines.push(``);
  });

  return lines.join('\n');
}

function buildPrompt(folder) {
  return [
    `I've attached a UI feedback report from "${folder}/":`,
    `- report.md — one section per issue, with the page URL/path, CSS selector,`,
    `  outer HTML, my note, and a screenshot reference`,
    `- screenshots/annotation-N.png — cropped screenshot for each issue`,
    ``,
    `Please go through report.md annotation by annotation:`,
    ``,
    `1. Use the URL/path to find the corresponding page/component in this codebase`,
    `2. Use the CSS selector and outer HTML snippet to locate the exact element`,
    `3. Look at the matching screenshot to understand the visual issue`,
    `4. Read my note and make the fix`,
    ``,
    `Work through them in order. For each one, tell me which file(s) you changed`,
    `before moving to the next. If an annotation is ambiguous or you can't find`,
    `the matching element in the codebase, stop and ask rather than guessing.`,
  ].join('\n');
}

async function exportAnnotations() {
  const annotations = await getAnnotations();
  if (annotations.length === 0) {
    return { ok: false, error: 'No annotations to export.' };
  }

  const settings = await getSettings();
  const folder = `${sanitizeFolder(settings.folder)}/${batchFolderName()}`;
  const markdown = buildMarkdown(annotations);
  const mdUrl = textToDataUrl(markdown, 'text/markdown');
  const promptUrl = textToDataUrl(buildPrompt(folder), 'text/plain');

  await chrome.downloads.download({
    url: mdUrl,
    filename: `${folder}/report.md`,
    saveAs: false,
  });

  await chrome.downloads.download({
    url: promptUrl,
    filename: `${folder}/prompt.txt`,
    saveAs: false,
  });

  for (let i = 0; i < annotations.length; i++) {
    const a = annotations[i];
    if (a.screenshotDataUrl) {
      await chrome.downloads.download({
        url: a.screenshotDataUrl,
        filename: `${folder}/screenshots/annotation-${i + 1}.png`,
        saveAs: false,
      });
    }
  }

  return { ok: true, folder };
}

async function ensureInjected(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  });
}

async function toggleAnnotateOnTab(tabId) {
  await ensureInjected(tabId);
  const res = await chrome.tabs.sendMessage(tabId, { type: 'ACTIVATE' });
  updateBadge(tabId, res && res.active);
  return res;
}

function updateBadge(tabId, active) {
  chrome.action.setBadgeText({ tabId, text: active ? 'ON' : '' });
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#d97757' });
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-annotate') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  try {
    await toggleAnnotateOnTab(tab.id);
  } catch (e) {
    // likely an unsupported page (chrome://, web store, etc.) — ignore
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case 'CAPTURE_TAB': {
        chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' }, (dataUrl) => {
          sendResponse(dataUrl);
        });
        break;
      }
      case 'ADD_ANNOTATION': {
        const annotations = await getAnnotations();
        annotations.push(msg.annotation);
        await setAnnotations(annotations);
        sendResponse({ ok: true, count: annotations.length });
        break;
      }
      case 'GET_ANNOTATIONS': {
        const annotations = await getAnnotations();
        sendResponse({ annotations });
        break;
      }
      case 'DELETE_ANNOTATION': {
        const annotations = await getAnnotations();
        annotations.splice(msg.index, 1);
        await setAnnotations(annotations);
        sendResponse({ ok: true, annotations });
        break;
      }
      case 'CLEAR_ANNOTATIONS': {
        await setAnnotations([]);
        sendResponse({ ok: true });
        break;
      }
      case 'EXPORT_ANNOTATIONS': {
        const result = await exportAnnotations();
        sendResponse(result);
        break;
      }
      case 'START_ANNOTATE': {
        try {
          const res = await toggleAnnotateOnTab(msg.tabId);
          sendResponse({ ok: true, active: res && res.active });
        } catch (e) {
          sendResponse({ ok: false, error: String(e) });
        }
        break;
      }
      case 'GET_TAB_STATE': {
        try {
          const res = await chrome.tabs.sendMessage(msg.tabId, { type: 'GET_STATE' });
          sendResponse({ active: res && res.active });
        } catch (e) {
          sendResponse({ active: false });
        }
        break;
      }
      case 'STATE_CHANGED': {
        if (sender.tab && sender.tab.id != null) {
          updateBadge(sender.tab.id, msg.active);
        }
        sendResponse({ ok: true });
        break;
      }
      case 'GET_SETTINGS': {
        const settings = await getSettings();
        sendResponse({ settings });
        break;
      }
      case 'SET_SETTINGS': {
        const settings = await setSettings(msg.patch || {});
        sendResponse({ settings });
        break;
      }
      default:
        sendResponse({ ok: false, error: 'unknown message type' });
    }
  })();
  return true; // keep the message channel open for async sendResponse
});
