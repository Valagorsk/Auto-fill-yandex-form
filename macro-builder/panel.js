// panel.js — логика side panel.

let currentSteps = [];
let currentTabId = null;
let editingMacroKey = null; // ключ редактируемого сохранённого макроса

const macroSelect = document.getElementById('macroSelect');
const macroNameInput = document.getElementById('macroName');
const stepsList = document.getElementById('stepsList');
const emptyHint = document.getElementById('emptyHint');
const stepsCount = document.getElementById('stepsCount');
const tabStatus = document.getElementById('tabStatus');
const logEl = document.getElementById('log');

const addClickBtn = document.getElementById('addClickBtn');
const addPauseBtn = document.getElementById('addPauseBtn');
const addRandomBtn = document.getElementById('addRandomBtn');
const randomActiveRow = document.getElementById('randomActiveRow');
const randomCountEl = document.getElementById('randomCount');
const randomDoneBtn = document.getElementById('randomDoneBtn');
const randomCancelBtn = document.getElementById('randomCancelBtn');
const saveBtn = document.getElementById('saveBtn');
const runBtn = document.getElementById('runBtn');
const stopBtn = document.getElementById('stopBtn');
const deleteMacroBtn = document.getElementById('deleteMacroBtn');

let tempRandomGroup = []; // временный список во время сбора группы "Рандом"

function log(text, cls = 'info') {
  const line = document.createElement('div');
  line.className = `line ${cls}`;
  const time = new Date().toLocaleTimeString('ru-RU', { hour12: false });
  line.textContent = `[${time}] ${text}`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function refreshTabStatus() {
  const tab = await getActiveTab();
  if (tab) {
    currentTabId = tab.id;
    tabStatus.textContent = tab.title ? tab.title.slice(0, 28) : new URL(tab.url).hostname;
    tabStatus.title = tab.url;
  } else {
    tabStatus.textContent = 'вкладка не определена';
  }
}

chrome.tabs.onActivated.addListener(refreshTabStatus);
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (tabId === currentTabId && info.title) refreshTabStatus();
});

const STEP_ICONS = {
  click: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9l11 4-4.5 2L14 20z"/><path d="M9 9L4 4"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
  random: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/></svg>`,
};

function renderSteps() {
  stepsList.querySelectorAll('.step').forEach((n) => n.remove());
  emptyHint.style.display = currentSteps.length ? 'none' : 'block';
  stepsCount.textContent = currentSteps.length;

  currentSteps.forEach((step, i) => {
    const li = document.createElement('li');
    li.className = 'step';
    li.dataset.index = i;
    li.dataset.type = step.type;

    const rail = document.createElement('div');
    rail.className = 'step-rail';
    rail.innerHTML = `<div class="step-node">${i + 1}</div><div class="step-wire"></div>`;

    const card = document.createElement('div');
    card.className = 'step-card';

    const icon = document.createElement('div');
    icon.className = 'step-icon';
    icon.innerHTML = STEP_ICONS[step.type] || '';

    const content = document.createElement('div');
    content.className = 'step-content';

    if (step.type === 'click') {
      const title = step.label ? escapeHtml(step.label) : 'Без названия';
      content.innerHTML = `
        <div class="step-title">${title}</div>
        <div class="step-meta">Клик</div>
        <div class="step-detail">${escapeHtml(step.selector)}</div>
      `;
    } else if (step.type === 'random') {
      const options = step.options
        .map(
          (o) => `
        <div class="random-option">
          <span class="random-swatch" style="background:${o.color}"></span>
          <span>«${escapeHtml(o.label)}»</span>
        </div>`
        )
        .join('');
      content.innerHTML = `
        <div class="step-title">Рандом</div>
        <div class="step-meta">${step.options.length} вариант(ов)</div>
        <div class="random-options">${options}</div>
      `;
    } else {
      content.innerHTML = `
        <div class="step-title">Пауза</div>
        <div class="step-meta">${step.ms} мс</div>
      `;
    }

    const actions = document.createElement('div');
    actions.className = 'step-actions';
    actions.innerHTML = `
      <button data-act="up" title="Выше">↑</button>
      <button data-act="down" title="Ниже">↓</button>
      <button data-act="remove" class="remove" title="Удалить">✕</button>
    `;

    card.append(icon, content, actions);
    li.append(rail, card);
    stepsList.appendChild(li);
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

stepsList.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const li = e.target.closest('.step');
  const i = Number(li.dataset.index);
  const act = btn.dataset.act;

  if (act === 'remove') {
    currentSteps.splice(i, 1);
  } else if (act === 'up' && i > 0) {
    [currentSteps[i - 1], currentSteps[i]] = [currentSteps[i], currentSteps[i - 1]];
  } else if (act === 'down' && i < currentSteps.length - 1) {
    [currentSteps[i + 1], currentSteps[i]] = [currentSteps[i], currentSteps[i + 1]];
  }
  renderSteps();
});

addClickBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab) return log('Нет активной вкладки', 'err');

  addClickBtn.disabled = true;
  addClickBtn.textContent = 'Выберите элемент на странице…';

  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'START_PICK' });
  } catch (err) {
    log('Не удалось подключиться к странице. Обновите вкладку и попробуйте снова.', 'err');
    resetAddClickBtn();
  }
});

function resetAddClickBtn() {
  addClickBtn.disabled = false;
  addClickBtn.textContent = '＋ Клик по элементу';
}

addRandomBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab) return log('Нет активной вкладки', 'err');

  tempRandomGroup = [];
  randomCountEl.textContent = '0';
  showRandomActiveUI(true);

  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'START_PICK_RANDOM' });
  } catch (err) {
    log('Не удалось подключиться к странице. Обновите вкладку и попробуйте снова.', 'err');
    showRandomActiveUI(false);
  }
});

function showRandomActiveUI(active) {
  randomActiveRow.hidden = !active;
  addClickBtn.disabled = active;
  addPauseBtn.disabled = active;
  addRandomBtn.disabled = active;
  runBtn.disabled = active;
}

randomDoneBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (tab) await chrome.tabs.sendMessage(tab.id, { type: 'FINISH_PICK_RANDOM' });

  if (tempRandomGroup.length < 2) {
    log('Нужно выбрать минимум 2 варианта для группы «Рандом»', 'err');
  } else {
    currentSteps.push({ type: 'random', options: tempRandomGroup.slice() });
    renderSteps();
    log(`Добавлена группа «Рандом» из ${tempRandomGroup.length} вариантов`, 'ok');
  }
  tempRandomGroup = [];
  showRandomActiveUI(false);
});

randomCancelBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (tab) await chrome.tabs.sendMessage(tab.id, { type: 'CANCEL_PICK_RANDOM' });
  tempRandomGroup = [];
  showRandomActiveUI(false);
  log('Группа «Рандом» отменена');
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'ELEMENT_PICKED') {
    currentSteps.push({ type: 'click', selector: msg.selector, label: msg.label });
    renderSteps();
    log(`Добавлен клик: ${msg.selector}`, 'ok');
    resetAddClickBtn();
  } else if (msg.type === 'PICK_CANCELLED') {
    resetAddClickBtn();
  } else if (msg.type === 'RANDOM_OPTION_PICKED') {
    tempRandomGroup.push({ selector: msg.selector, label: msg.label, color: msg.color });
    randomCountEl.textContent = tempRandomGroup.length;
    log(`Вариант добавлен в группу «Рандом»: «${msg.label}»`, 'ok');
  } else if (msg.type === 'RANDOM_OPTION_REMOVED') {
    tempRandomGroup = tempRandomGroup.filter((o) => o.selector !== msg.selector);
    randomCountEl.textContent = tempRandomGroup.length;
  } else if (msg.type === 'RANDOM_GROUP_CANCELLED') {
    tempRandomGroup = [];
    showRandomActiveUI(false);
    log('Группа «Рандом» отменена (Esc на странице)');
  } else if (msg.type === 'MACRO_RANDOM_PICKED') {
    log(`Шаг ${msg.index + 1}: рандомно выбран вариант «${msg.label}»`, 'ok');
  } else if (msg.type === 'MACRO_PROGRESS') {
    setStepStatus(msg.index, msg.status === 'running' ? 'status-running' : 'status-done');
    if (msg.status === 'done') log(`Шаг ${msg.index + 1} выполнен`, 'ok');
  } else if (msg.type === 'MACRO_ERROR') {
    setStepStatus(msg.index, 'status-error');
    log(`Ошибка на шаге ${msg.index + 1}: ${msg.message}`, 'err');
    setRunningUI(false);
  } else if (msg.type === 'MACRO_DONE') {
    log(msg.aborted ? 'Макрос остановлен' : 'Макрос выполнен успешно', msg.aborted ? 'info' : 'ok');
    setRunningUI(false);
  }
});

function setStepStatus(index, cls) {
  const li = stepsList.querySelector(`.step[data-index="${index}"]`);
  if (!li) return;
  li.classList.remove('status-running', 'status-done', 'status-error');
  li.classList.add(cls);
}

function clearStepStatuses() {
  stepsList.querySelectorAll('.step').forEach((li) =>
    li.classList.remove('status-running', 'status-done', 'status-error')
  );
}

addPauseBtn.addEventListener('click', () => {
  const ms = prompt('Длительность паузы, мс:', '1000');
  if (ms === null) return;
  const value = parseInt(ms, 10);
  if (isNaN(value) || value < 0) return log('Некорректное значение паузы', 'err');
  currentSteps.push({ type: 'pause', ms: value });
  renderSteps();
  log(`Добавлена пауза: ${value} мс`, 'ok');
});

runBtn.addEventListener('click', async () => {
  if (!currentSteps.length) return log('Нет шагов для запуска', 'err');
  const tab = await getActiveTab();
  if (!tab) return log('Нет активной вкладки', 'err');

  clearStepStatuses();
  logEl.innerHTML = '';
  log(`Запуск макроса «${macroNameInput.value || 'без названия'}» (${currentSteps.length} шаг(ов))`);

  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'RUN_MACRO', steps: currentSteps });
    setRunningUI(true);
  } catch (err) {
    log('Не удалось подключиться к странице. Обновите вкладку и попробуйте снова.', 'err');
  }
});

stopBtn.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab) return;
  await chrome.tabs.sendMessage(tab.id, { type: 'STOP_MACRO' });
});

function setRunningUI(running) {
  runBtn.disabled = running;
  stopBtn.disabled = !running;
  addClickBtn.disabled = running;
  addPauseBtn.disabled = running;
  addRandomBtn.disabled = running;
}

// ---- Хранение макросов ----

async function loadMacros() {
  const { macros = {} } = await chrome.storage.local.get('macros');
  return macros;
}

async function saveMacros(macros) {
  await chrome.storage.local.set({ macros });
}

async function refreshMacroSelect() {
  const macros = await loadMacros();
  const selected = macroSelect.value;
  macroSelect.innerHTML = '<option value="">— новый макрос —</option>';
  Object.keys(macros).forEach((key) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = macros[key].name || key;
    macroSelect.appendChild(opt);
  });
  if (macros[selected]) macroSelect.value = selected;
}

macroSelect.addEventListener('change', async () => {
  const macros = await loadMacros();
  const key = macroSelect.value;
  if (!key) {
    editingMacroKey = null;
    macroNameInput.value = '';
    currentSteps = [];
    renderSteps();
    return;
  }
  const macro = macros[key];
  editingMacroKey = key;
  macroNameInput.value = macro.name;
  currentSteps = JSON.parse(JSON.stringify(macro.steps));
  renderSteps();
  log(`Загружен макрос «${macro.name}»`);
});

saveBtn.addEventListener('click', async () => {
  const name = macroNameInput.value.trim();
  if (!name) return log('Введите название макроса', 'err');
  if (!currentSteps.length) return log('Нет шагов для сохранения', 'err');

  const macros = await loadMacros();
  const key = editingMacroKey || `macro_${Date.now()}`;
  macros[key] = { name, steps: currentSteps };
  await saveMacros(macros);
  editingMacroKey = key;
  await refreshMacroSelect();
  macroSelect.value = key;
  log(`Макрос «${name}» сохранён`, 'ok');
});

deleteMacroBtn.addEventListener('click', async () => {
  if (!editingMacroKey) return;
  const macros = await loadMacros();
  const name = macros[editingMacroKey]?.name || '';
  delete macros[editingMacroKey];
  await saveMacros(macros);
  editingMacroKey = null;
  macroNameInput.value = '';
  currentSteps = [];
  renderSteps();
  await refreshMacroSelect();
  log(`Макрос «${name}» удалён`);
});

// ---- Экспорт / импорт ----

const exportBtn = document.getElementById('exportBtn');
const importBtn = document.getElementById('importBtn');
const importFile = document.getElementById('importFile');

exportBtn.addEventListener('click', async () => {
  const macros = await loadMacros();
  if (!Object.keys(macros).length) return log('Нет сохранённых макросов для экспорта', 'err');

  const blob = new Blob([JSON.stringify(macros, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `macros-backup-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
  log(`Экспортировано макросов: ${Object.keys(macros).length}`, 'ok');
});

importBtn.addEventListener('click', () => importFile.click());

importFile.addEventListener('change', async () => {
  const file = importFile.files[0];
  importFile.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const imported = JSON.parse(text);
    if (typeof imported !== 'object' || Array.isArray(imported)) {
      throw new Error('Неверный формат файла');
    }
    const macros = await loadMacros();
    let addedCount = 0;
    for (const [key, macro] of Object.entries(imported)) {
      if (!macro || typeof macro.name !== 'string' || !Array.isArray(macro.steps)) continue;
      // Чтобы не затирать текущие макросы при совпадении ключей, генерируем новый ключ на импорте.
      const newKey = macros[key] ? `macro_${Date.now()}_${addedCount}` : key;
      macros[newKey] = macro;
      addedCount++;
    }
    await saveMacros(macros);
    await refreshMacroSelect();
    log(`Импортировано макросов: ${addedCount}`, 'ok');
  } catch (err) {
    log(`Не удалось импортировать файл: ${err.message}`, 'err');
  }
});

// ---- Экспорт / импорт одного макроса ----

const exportOneBtn = document.getElementById('exportOneBtn');
const importOneBtn = document.getElementById('importOneBtn');
const importOneFile = document.getElementById('importOneFile');

exportOneBtn.addEventListener('click', () => {
  const name = macroNameInput.value.trim();
  if (!name) return log('Введите название макроса перед экспортом', 'err');
  if (!currentSteps.length) return log('Нет шагов для экспорта', 'err');

  const payload = { name, steps: currentSteps };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60);
  a.href = url;
  a.download = `${safeName || 'macro'}.json`;
  a.click();
  URL.revokeObjectURL(url);
  log(`Макрос «${name}» экспортирован в файл`, 'ok');
});

importOneBtn.addEventListener('click', () => importOneFile.click());

importOneFile.addEventListener('change', async () => {
  const file = importOneFile.files[0];
  importOneFile.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);

    if (!parsed || typeof parsed.name !== 'string' || !Array.isArray(parsed.steps)) {
      throw new Error('Файл должен содержать один макрос ({ name, steps })');
    }

    const macros = await loadMacros();
    const key = `macro_${Date.now()}`;
    macros[key] = { name: parsed.name, steps: parsed.steps };
    await saveMacros(macros);
    await refreshMacroSelect();

    editingMacroKey = key;
    macroSelect.value = key;
    macroNameInput.value = parsed.name;
    currentSteps = JSON.parse(JSON.stringify(parsed.steps));
    renderSteps();

    log(`Макрос «${parsed.name}» импортирован и загружен`, 'ok');
  } catch (err) {
    log(`Не удалось импортировать макрос: ${err.message}`, 'err');
  }
});

// ---- Инициализация ----

(async function init() {
  await refreshTabStatus();
  await refreshMacroSelect();
  renderSteps();
})();
