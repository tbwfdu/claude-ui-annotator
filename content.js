// content.js — injected on demand

if (!window.__claudeAnnotatorLoaded) {
  window.__claudeAnnotatorLoaded = true;

  const STATE = { active: false };

  const overlay = document.createElement('div');
  overlay.style.cssText = `
    position: fixed; pointer-events: none; z-index: 2147483646;
    border: 2px solid #d97757; background: rgba(217,119,87,0.12);
    display: none; box-sizing: border-box; border-radius: 3px;
  `;
  document.documentElement.appendChild(overlay);

  let noteBox = null;

  const pill = document.createElement('div');
  pill.textContent = 'Annotate: ON  (Esc or Ctrl/Cmd+Shift+U to stop)';
  pill.style.cssText = `
    position: fixed; top: 10px; right: 10px; z-index: 2147483647;
    background: #d97757; color: #fff; font: 600 12px sans-serif;
    padding: 6px 10px; border-radius: 999px; box-shadow: 0 2px 8px rgba(0,0,0,0.25);
    display: none; pointer-events: none;
  `;
  document.documentElement.appendChild(pill);

  function setActive(active) {
    STATE.active = active;
    pill.style.display = active ? 'block' : 'none';
    if (!active) {
      overlay.style.display = 'none';
      removeNoteBox();
    }
    chrome.runtime.sendMessage({ type: 'STATE_CHANGED', active });
  }

  function getSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const path = [];
    let node = el;
    while (node && node.nodeType === 1 && path.length < 6) {
      let selector = node.tagName.toLowerCase();
      if (typeof node.className === 'string' && node.className.trim()) {
        const cls = node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2);
        if (cls.length) selector += '.' + cls.map((c) => CSS.escape(c)).join('.');
      }
      const parent = node.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (siblings.length > 1) {
          selector += `:nth-of-type(${siblings.indexOf(node) + 1})`;
        }
      }
      path.unshift(selector);
      node = parent;
    }
    return path.join(' > ');
  }

  function truncatedOuterHTML(el, limit = 3000) {
    const html = el.outerHTML || '';
    return html.length > limit ? html.slice(0, limit) + '\n<!-- truncated -->' : html;
  }

  function onMouseOver(e) {
    if (!STATE.active) return;
    const el = e.target;
    if (el === overlay) return;
    const rect = el.getBoundingClientRect();
    overlay.style.display = 'block';
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
  }

  function clampRect(rect) {
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const width = Math.min(rect.width - (left - rect.left), window.innerWidth - left);
    const height = Math.min(rect.height - (top - rect.top), window.innerHeight - top);
    return { left, top, width: Math.max(1, width), height: Math.max(1, height) };
  }

  function cropScreenshot(dataUrl, rect) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const dpr = window.devicePixelRatio || 1;
        const c = clampRect(rect);
        const w = Math.max(1, Math.round(c.width * dpr));
        const h = Math.max(1, Math.round(c.height * dpr));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, c.left * dpr, c.top * dpr, w, h, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = dataUrl;
    });
  }

  function removeNoteBox() {
    if (noteBox) {
      noteBox.remove();
      noteBox = null;
    }
  }

  function showNoteBox(rect, onSave, onCancel) {
    removeNoteBox();
    noteBox = document.createElement('div');
    noteBox.style.cssText = `
      position: fixed; z-index: 2147483647; left: ${Math.min(rect.left, window.innerWidth - 320)}px;
      top: ${Math.min(rect.top + rect.height + 8, window.innerHeight - 160)}px;
      width: 300px; background: #fff; border: 1px solid #d97757; border-radius: 8px;
      box-shadow: 0 6px 20px rgba(0,0,0,0.25); padding: 10px; font-family: sans-serif;
    `;
    noteBox.innerHTML = `
      <textarea placeholder="What needs to change here?" style="width:100%; height:70px; box-sizing:border-box; font-size:13px; padding:6px; border:1px solid #ccc; border-radius:4px; resize:vertical;"></textarea>
      <div style="display:flex; gap:6px; margin-top:8px; justify-content:flex-end;">
        <button data-action="cancel" style="padding:5px 10px; border:1px solid #ccc; background:#fff; border-radius:4px; cursor:pointer; font-size:12px;">Cancel</button>
        <button data-action="save" style="padding:5px 10px; border:none; background:#d97757; color:#fff; border-radius:4px; cursor:pointer; font-size:12px;">Save annotation</button>
      </div>
    `;
    document.documentElement.appendChild(noteBox);
    const textarea = noteBox.querySelector('textarea');
    textarea.focus();

    const doSave = () => {
      const note = textarea.value;
      removeNoteBox();
      onSave(note);
    };

    noteBox.querySelector('[data-action="cancel"]').addEventListener('click', () => {
      removeNoteBox();
      if (onCancel) onCancel();
    });
    noteBox.querySelector('[data-action="save"]').addEventListener('click', doSave);
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        doSave();
      }
      e.stopPropagation();
    });
  }

  async function onClick(e) {
    if (!STATE.active) return;
    if (noteBox && noteBox.contains(e.target)) return;
    e.preventDefault();
    e.stopPropagation();

    const el = e.target;
    const rect = el.getBoundingClientRect();
    const selector = getSelector(el);
    const html = truncatedOuterHTML(el);

    showNoteBox(
      rect,
      async (note) => {
        overlay.style.display = 'none';
        let screenshotDataUrl = null;
        try {
          const fullDataUrl = await chrome.runtime.sendMessage({ type: 'CAPTURE_TAB' });
          if (fullDataUrl) {
            screenshotDataUrl = await cropScreenshot(fullDataUrl, rect);
          }
        } catch (err) {
          // screenshot capture failed; continue without it
        }

        const annotation = {
          url: location.href,
          path: location.pathname + location.search,
          title: document.title,
          selector,
          outerHTML: html,
          note,
          timestamp: new Date().toISOString(),
          screenshotDataUrl,
        };

        chrome.runtime.sendMessage({ type: 'ADD_ANNOTATION', annotation });
      },
      () => {}
    );
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      setActive(false);
    }
  }

  document.addEventListener('mouseover', onMouseOver, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'ACTIVATE') {
      setActive(!STATE.active);
      sendResponse({ active: STATE.active });
    } else if (msg.type === 'GET_STATE') {
      sendResponse({ active: STATE.active });
    }
  });
}
