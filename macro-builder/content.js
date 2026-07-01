// content.js — работает на каждой странице.
// Отвечает за: (1) режим "пипетки" — выбор элемента кликом,
// (2) выполнение шагов макроса (клик / пауза / ожидание элемента).

(() => {
  if (window.__macroBuilderInjected) return; // защита от повторной инъекции
  window.__macroBuilderInjected = true;

  const HIGHLIGHT_CLASS = '__macro-builder-highlight';
  const style = document.createElement('style');
  style.textContent = `
    .${HIGHLIGHT_CLASS} {
      outline: 2px solid #ff8c42 !important;
      outline-offset: 2px !important;
      background-color: rgba(255, 140, 66, 0.12) !important;
      cursor: crosshair !important;
    }
    .__macro-builder-toast {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      background: #1e2028;
      color: #f4f1ea;
      padding: 8px 16px;
      border-radius: 8px;
      font: 13px/1.4 system-ui, sans-serif;
      z-index: 2147483647;
      box-shadow: 0 4px 16px rgba(0,0,0,0.3);
      border: 1px solid #ff8c42;
      pointer-events: none;
    }
  `;
  document.documentElement.appendChild(style);

  let picking = false;
  let hoveredEl = null;
  let macroRunning = false;
  let macroAborted = false;

  let multiPicking = false;
  let multiSelections = []; // { el, selector, label, color }
  const RANDOM_PALETTE = ['#ff8c42', '#5ec98d', '#8fb5ff', '#e85ce8', '#ffd166', '#42d1ff', '#ff6b6b', '#a78bfa'];

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function showToast(text) {
    const el = document.createElement('div');
    el.className = '__macro-builder-toast';
    el.textContent = text;
    document.documentElement.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // Строит устойчивый CSS-селектор для элемента: id -> путь nth-of-type от body.
  function buildSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;

    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.body) {
      if (node.id) {
        parts.unshift(`#${CSS.escape(node.id)}`);
        break;
      }
      let tag = node.tagName.toLowerCase();
      let sibling = node;
      let nth = 1;
      while (sibling.previousElementSibling) {
        sibling = sibling.previousElementSibling;
        if (sibling.tagName === node.tagName) nth++;
      }
      parts.unshift(`${tag}:nth-of-type(${nth})`);
      node = node.parentElement;
    }
    return parts.join(' > ');
  }

  function shortLabel(el) {
    const text = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
    if (text) return text.slice(0, 40);
    return el.tagName.toLowerCase();
  }

  function clearHighlight() {
    if (hoveredEl) {
      hoveredEl.classList.remove(HIGHLIGHT_CLASS);
      hoveredEl = null;
    }
  }

  function onMouseOver(e) {
    if (!picking) return;
    clearHighlight();
    hoveredEl = e.target;
    hoveredEl.classList.add(HIGHLIGHT_CLASS);
  }

  function onClickCapture(e) {
    if (!picking) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const el = e.target;
    const selector = buildSelector(el);
    const label = shortLabel(el);

    stopPicking();
    chrome.runtime.sendMessage({ type: 'ELEMENT_PICKED', selector, label });
  }

  function onKeyDown(e) {
    if (picking && e.key === 'Escape') {
      stopPicking();
      chrome.runtime.sendMessage({ type: 'PICK_CANCELLED' });
    }
  }

  function startPicking() {
    picking = true;
    showToast('Выберите элемент на странице (Esc — отмена)');
    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('keydown', onKeyDown, true);
  }

  function stopPicking() {
    picking = false;
    clearHighlight();
    document.removeEventListener('mouseover', onMouseOver, true);
    document.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('keydown', onKeyDown, true);
  }

  // ---- Режим множественного выбора для группы "Рандом" ----

  function onMouseOverMulti(e) {
    if (!multiPicking) return;
    const el = e.target;
    if (multiSelections.some((s) => s.el === el)) return; // уже выбран — не перекрываем цвет
    clearHighlight();
    hoveredEl = el;
    hoveredEl.classList.add(HIGHLIGHT_CLASS);
  }

  function onClickMultiCapture(e) {
    if (!multiPicking) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const el = e.target;
    const existingIndex = multiSelections.findIndex((s) => s.el === el);

    if (existingIndex >= 0) {
      // повторный клик по уже выбранному варианту — снимаем выбор
      const removed = multiSelections.splice(existingIndex, 1)[0];
      removed.el.style.outline = '';
      removed.el.style.outlineOffset = '';
      removed.el.style.backgroundColor = '';
      chrome.runtime.sendMessage({ type: 'RANDOM_OPTION_REMOVED', selector: removed.selector });
      return;
    }

    clearHighlight();
    const color = RANDOM_PALETTE[multiSelections.length % RANDOM_PALETTE.length];
    el.style.outline = `2px solid ${color}`;
    el.style.outlineOffset = '2px';
    el.style.backgroundColor = hexToRgba(color, 0.15);

    const selector = buildSelector(el);
    const label = shortLabel(el);
    multiSelections.push({ el, selector, label, color });
    chrome.runtime.sendMessage({ type: 'RANDOM_OPTION_PICKED', selector, label, color });
  }

  function onKeyDownMulti(e) {
    if (multiPicking && e.key === 'Escape') {
      stopMultiPicking(true);
      chrome.runtime.sendMessage({ type: 'RANDOM_GROUP_CANCELLED' });
    }
  }

  function hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function startMultiPicking() {
    multiPicking = true;
    multiSelections = [];
    showToast('Кликните по всем вариантам группы «Рандом» (Esc — отмена)');
    document.addEventListener('mouseover', onMouseOverMulti, true);
    document.addEventListener('click', onClickMultiCapture, true);
    document.addEventListener('keydown', onKeyDownMulti, true);
  }

  function stopMultiPicking(clearAllHighlights) {
    multiPicking = false;
    clearHighlight();
    document.removeEventListener('mouseover', onMouseOverMulti, true);
    document.removeEventListener('click', onClickMultiCapture, true);
    document.removeEventListener('keydown', onKeyDownMulti, true);
    if (clearAllHighlights) {
      multiSelections.forEach((s) => {
        s.el.style.outline = '';
        s.el.style.outlineOffset = '';
        s.el.style.backgroundColor = '';
      });
    }
    multiSelections = [];
  }

  async function runMacro(steps) {
    macroRunning = true;
    macroAborted = false;

    for (let i = 0; i < steps.length; i++) {
      if (macroAborted) break;
      const step = steps[i];
      chrome.runtime.sendMessage({ type: 'MACRO_PROGRESS', index: i, status: 'running' });

      try {
        if (step.type === 'click') {
          const el = document.querySelector(step.selector);
          if (!el) throw new Error(`Элемент не найден: ${step.selector}`);
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          await sleep(150);
          el.click();
        } else if (step.type === 'pause') {
          await sleep(step.ms);
        } else if (step.type === 'random') {
          if (!step.options || !step.options.length) {
            throw new Error('В группе «Рандом» нет вариантов');
          }
          const choice = step.options[Math.floor(Math.random() * step.options.length)];
          const el = document.querySelector(choice.selector);
          if (!el) throw new Error(`Элемент не найден: ${choice.selector}`);
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          await sleep(150);
          el.click();
          chrome.runtime.sendMessage({ type: 'MACRO_RANDOM_PICKED', index: i, label: choice.label });
        } else if (step.type === 'waitFor') {
          const start = Date.now();
          const timeout = step.timeoutMs || 10000;
          while (!document.querySelector(step.selector)) {
            if (macroAborted) break;
            if (Date.now() - start > timeout) {
              throw new Error(`Элемент не появился за ${timeout} мс: ${step.selector}`);
            }
            await sleep(100);
          }
        }
        chrome.runtime.sendMessage({ type: 'MACRO_PROGRESS', index: i, status: 'done' });
      } catch (err) {
        chrome.runtime.sendMessage({ type: 'MACRO_ERROR', index: i, message: err.message });
        macroRunning = false;
        return;
      }
    }

    macroRunning = false;
    chrome.runtime.sendMessage({ type: 'MACRO_DONE', aborted: macroAborted });
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'START_PICK') {
      startPicking();
      sendResponse({ ok: true });
    } else if (msg.type === 'STOP_PICK') {
      stopPicking();
      sendResponse({ ok: true });
    } else if (msg.type === 'START_PICK_RANDOM') {
      startMultiPicking();
      sendResponse({ ok: true });
    } else if (msg.type === 'FINISH_PICK_RANDOM') {
      stopMultiPicking(true);
      sendResponse({ ok: true });
    } else if (msg.type === 'CANCEL_PICK_RANDOM') {
      stopMultiPicking(true);
      sendResponse({ ok: true });
    } else if (msg.type === 'RUN_MACRO') {
      if (macroRunning) {
        sendResponse({ ok: false, error: 'Макрос уже выполняется' });
        return;
      }
      runMacro(msg.steps);
      sendResponse({ ok: true });
    } else if (msg.type === 'STOP_MACRO') {
      macroAborted = true;
      sendResponse({ ok: true });
    } else if (msg.type === 'CHECK_SELECTOR') {
      const found = !!document.querySelector(msg.selector);
      sendResponse({ found });
    }
    return true;
  });
})();
