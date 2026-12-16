(() => {
  const STORAGE_KEY = 'ytdlp_api_key';

  const state = {
    limit: 20,
    offset: 0,
    total: 0,
    autoRefreshTimer: null
  };

  const els = {
    tabBtns: document.querySelectorAll('.tab-btn'),
    tabPanels: document.querySelectorAll('.tab-panel'),
    keyBtn: document.getElementById('keyBtn'),
    changeKeyBtn: document.getElementById('changeKeyBtn'),
    keyModal: document.getElementById('keyModal'),
    keyInput: document.getElementById('keyInput'),
    keySubmit: document.getElementById('keySubmit'),
    keyError: document.getElementById('keyError'),
    searchInput: document.getElementById('searchInput'),
    statusFilter: document.getElementById('statusFilter'),
    typeFilter: document.getElementById('typeFilter'),
    autoRefresh: document.getElementById('autoRefresh'),
    refreshBtn: document.getElementById('refreshBtn'),
    tasksBody: document.getElementById('tasksBody'),
    prevPage: document.getElementById('prevPage'),
    nextPage: document.getElementById('nextPage'),
    pageInfo: document.getElementById('pageInfo'),
    taskModal: document.getElementById('taskModal'),
    taskModalClose: document.getElementById('taskModalClose'),
    taskModalBody: document.getElementById('taskModalBody'),
    currentVersion: document.getElementById('currentVersion'),
    latestVersion: document.getElementById('latestVersion'),
    updateBadge: document.getElementById('updateBadge'),
    checkVersionBtn: document.getElementById('checkVersionBtn'),
    updateBtn: document.getElementById('updateBtn'),
    updateOutput: document.getElementById('updateOutput'),
    downloadForm: document.getElementById('downloadForm'),
    dlUrl: document.getElementById('dlUrl'),
    dlType: document.getElementById('dlType'),
    dlQuality: document.getElementById('dlQuality'),
    dlSubmit: document.getElementById('dlSubmit'),
    dlResult: document.getElementById('dlResult')
  };

  const STATUS_LABEL = {
    waiting: 'Aguardando',
    processing: 'Processando',
    completed: 'Concluído',
    failed: 'Falhou'
  };

  const TYPE_LABEL = {
    get_video: 'Vídeo',
    get_audio: 'Áudio',
    get_live_video: 'Live (vídeo)',
    get_live_audio: 'Live (áudio)',
    get_info: 'Info'
  };

  function getApiKey() {
    return localStorage.getItem(STORAGE_KEY) || '';
  }

  function setApiKey(key) {
    localStorage.setItem(STORAGE_KEY, key);
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      headers: {
        'X-API-Key': getApiKey(),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });

    if (res.status === 401) {
      openKeyModal(true);
      throw new Error('unauthorized');
    }

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Erro ${res.status}`);
    }

    return res.json();
  }

  // ---------- Tabs ----------
  els.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.tabBtns.forEach((b) => b.classList.remove('is-active'));
      els.tabPanels.forEach((p) => p.classList.remove('is-active'));
      btn.classList.add('is-active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('is-active');
      if (btn.dataset.tab === 'settings') loadVersion();
    });
  });

  // ---------- API key modal ----------
  function openKeyModal(isError = false) {
    els.keyModal.classList.remove('is-hidden');
    els.keyError.classList.toggle('is-hidden', !isError);
    els.keyInput.value = '';
    els.keyInput.focus();
  }

  function closeKeyModal() {
    els.keyModal.classList.add('is-hidden');
  }

  els.keyBtn.addEventListener('click', () => openKeyModal(false));
  els.changeKeyBtn.addEventListener('click', () => openKeyModal(false));

  els.keySubmit.addEventListener('click', async () => {
    const value = els.keyInput.value.trim();
    if (!value) return;
    setApiKey(value);
    closeKeyModal();
    loadTasks();
    loadVersion();
  });

  els.keyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') els.keySubmit.click();
  });

  // ---------- New download ----------
  function downloadLink(file, label) {
    return `<a href="${escapeHtml(file)}?raw=true" download>${label}</a>`;
  }

  function player(file) {
    const src = escapeHtml(file);
    if (/\.(mp4|webm|mov|m4v|mkv)$/i.test(file)) {
      return `<video class="player" src="${src}" controls playsinline preload="metadata"></video>`;
    }
    if (/\.(mp3|m4a|opus|ogg|wav|aac|flac)$/i.test(file)) {
      return `<audio class="player" src="${src}" controls preload="metadata"></audio>`;
    }
    return '';
  }

  function showResult(html) {
    els.dlResult.classList.remove('is-hidden');
    els.dlResult.innerHTML = html;
  }

  // Acompanha a tarefa até terminar e então oferece o arquivo
  async function followTask(taskId) {
    try {
      const task = await api(`/api/tasks/${taskId}`);
      // Um envio mais novo substitui este acompanhamento
      if (state.followingId !== taskId) return;

      if (task.status === 'completed') {
        showResult(`Pronto! ${downloadLink(task.file, 'Salvar arquivo')}${player(task.file)}`);
        loadTasks();
        return;
      }
      if (task.status === 'failed') {
        showResult(`<span class="error-text">Falhou: ${escapeHtml(task.error)}</span>`);
        loadTasks();
        return;
      }
      showResult(`${STATUS_LABEL[task.status] || escapeHtml(task.status)}…`);
      setTimeout(() => followTask(taskId), 2000);
    } catch (err) {
      if (err.message !== 'unauthorized' && state.followingId === taskId) {
        showResult(`<span class="error-text">Erro ao consultar: ${escapeHtml(err.message)}. Veja o histórico.</span>`);
      }
    }
  }

  els.dlType.addEventListener('change', () => {
    els.dlQuality.classList.toggle('is-hidden', els.dlType.value === 'audio');
  });

  els.downloadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!getApiKey()) { openKeyModal(false); return; }

    const isAudio = els.dlType.value === 'audio';
    const body = { url: els.dlUrl.value.trim() };
    if (!isAudio && els.dlQuality.value) {
      body.video_format = `bestvideo[height<=${els.dlQuality.value}]`;
    }

    els.dlSubmit.disabled = true;
    state.followingId = null;
    showResult('Enviando…');
    try {
      const data = await api(isAudio ? '/get_audio' : '/get_video', {
        method: 'POST',
        body: JSON.stringify(body)
      });
      els.dlUrl.value = '';
      state.followingId = data.task_id;
      state.offset = 0;
      loadTasks();
      followTask(data.task_id);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        showResult(`<span class="error-text">Erro: ${escapeHtml(err.message)}</span>`);
      }
    } finally {
      els.dlSubmit.disabled = false;
    }
  });

  // ---------- History ----------
  function statusPill(status) {
    const label = STATUS_LABEL[status] || status;
    return `<span class="status-pill status-${status}">${label}</span>`;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('pt-BR');
  }

  function renderTasks(tasks) {
    if (!tasks.length) {
      els.tasksBody.innerHTML = '<tr><td colspan="6" class="empty-state">Nenhuma solicitação encontrada.</td></tr>';
      return;
    }

    els.tasksBody.innerHTML = tasks.map((t) => `
      <tr data-task-id="${t.task_id}">
        <td class="status-cell">${statusPill(t.status)}</td>
        <td class="type-cell">${TYPE_LABEL[t.task_type] || t.task_type}</td>
        <td class="url-cell" title="${escapeHtml(t.url)}">${escapeHtml(t.url)}</td>
        <td class="created-cell">${formatDate(t.created_at)}</td>
        <td class="completed-cell">${formatDate(t.completed_time)}</td>
        <td class="actions-cell">${t.status === 'completed' && t.file ? `${downloadLink(t.file, 'Baixar')} · ` : ''}Ver detalhes</td>
      </tr>
    `).join('');

    els.tasksBody.querySelectorAll('tr[data-task-id]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (!e.target.closest('a')) openTaskModal(row.dataset.taskId);
      });
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
  }

  function buildQuery() {
    const params = new URLSearchParams();
    params.set('limit', state.limit);
    params.set('offset', state.offset);
    if (els.statusFilter.value) params.set('status', els.statusFilter.value);
    if (els.typeFilter.value) params.set('task_type', els.typeFilter.value);
    if (els.searchInput.value.trim()) params.set('search', els.searchInput.value.trim());
    return params.toString();
  }

  async function loadTasks() {
    if (!getApiKey()) { openKeyModal(false); return; }
    try {
      const data = await api(`/api/tasks?${buildQuery()}`);
      state.total = data.total;
      renderTasks(data.tasks);
      updatePagination();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        els.tasksBody.innerHTML = `<tr><td colspan="6" class="empty-state">Erro ao carregar: ${escapeHtml(err.message)}</td></tr>`;
      }
    }
  }

  function updatePagination() {
    const page = Math.floor(state.offset / state.limit) + 1;
    const totalPages = Math.max(Math.ceil(state.total / state.limit), 1);
    els.pageInfo.textContent = `Página ${page} de ${totalPages} (${state.total} no total)`;
    els.prevPage.disabled = state.offset === 0;
    els.nextPage.disabled = state.offset + state.limit >= state.total;
  }

  els.refreshBtn.addEventListener('click', () => { state.offset = 0; loadTasks(); });
  els.searchInput.addEventListener('input', debounce(() => { state.offset = 0; loadTasks(); }, 350));
  els.statusFilter.addEventListener('change', () => { state.offset = 0; loadTasks(); });
  els.typeFilter.addEventListener('change', () => { state.offset = 0; loadTasks(); });

  els.prevPage.addEventListener('click', () => {
    state.offset = Math.max(state.offset - state.limit, 0);
    loadTasks();
  });
  els.nextPage.addEventListener('click', () => {
    if (state.offset + state.limit < state.total) {
      state.offset += state.limit;
      loadTasks();
    }
  });

  function debounce(fn, wait) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), wait);
    };
  }

  function setupAutoRefresh() {
    clearInterval(state.autoRefreshTimer);
    if (els.autoRefresh.checked) {
      state.autoRefreshTimer = setInterval(() => {
        const historyActive = document.getElementById('tab-history').classList.contains('is-active');
        if (historyActive) loadTasks();
      }, 5000);
    }
  }
  els.autoRefresh.addEventListener('change', setupAutoRefresh);

  // ---------- Task detail modal ----------
  const FIELD_LABEL = {
    task_id: 'ID', status: 'Status', task_type: 'Tipo', url: 'URL',
    video_format: 'Formato de vídeo', audio_format: 'Formato de áudio',
    output_format: 'Formato de saída', start_time: 'Início do corte',
    end_time: 'Fim do corte', force_keyframes: 'Keyframes forçados',
    duration: 'Duração', file: 'Arquivo', error: 'Erro',
    created_at: 'Criado em', completed_time: 'Concluído em'
  };

  async function openTaskModal(taskId) {
    els.taskModal.classList.remove('is-hidden');
    els.taskModalBody.innerHTML = '<p class="muted">Carregando…</p>';
    try {
      const task = await api(`/api/tasks/${taskId}`);
      renderTaskDetail(task);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        els.taskModalBody.innerHTML = `<p class="error-text">Erro ao carregar detalhes: ${escapeHtml(err.message)}</p>`;
      }
    }
  }

  function renderTaskDetail(task) {
    const rows = Object.entries(FIELD_LABEL)
      .filter(([key]) => task[key] !== null && task[key] !== undefined && task[key] !== '')
      .map(([key, label]) => {
        let value = task[key];
        if (key === 'status') value = STATUS_LABEL[value] || value;
        if (key === 'task_type') value = TYPE_LABEL[value] || value;
        if (key === 'file') value = `<a href="${escapeHtml(value)}" target="_blank" rel="noopener">${escapeHtml(value)}</a>`;
        else value = escapeHtml(String(value));
        return `<dt>${label}</dt><dd>${value}</dd>`;
      }).join('');

    const log = task.log
      ? `<h3 style="font-size:13px;color:var(--text-muted);margin:0 0 8px;">Log</h3><pre class="log-box">${escapeHtml(task.log)}</pre>`
      : '';

    const media = task.status === 'completed' && task.file ? player(task.file) : '';

    els.taskModalBody.innerHTML = `${media}<dl class="detail-grid">${rows}</dl>${log}`;
  }

  // Esvaziar o corpo interrompe a reprodução ao fechar
  function closeTaskModal() {
    els.taskModal.classList.add('is-hidden');
    els.taskModalBody.innerHTML = '';
  }

  els.taskModalClose.addEventListener('click', closeTaskModal);
  els.taskModal.addEventListener('click', (e) => {
    if (e.target === els.taskModal) closeTaskModal();
  });

  // ---------- Settings / yt-dlp version ----------
  async function loadVersion() {
    if (!getApiKey()) return;
    els.currentVersion.textContent = '…';
    els.latestVersion.textContent = '…';
    els.updateBadge.classList.add('is-hidden');
    try {
      const data = await api('/api/ytdlp/version');
      els.currentVersion.textContent = data.current || '—';
      els.latestVersion.textContent = data.latest || 'não foi possível verificar';
      els.updateBadge.classList.toggle('is-hidden', !data.updateAvailable);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        els.currentVersion.textContent = 'erro';
        els.latestVersion.textContent = err.message;
      }
    }
  }

  els.checkVersionBtn.addEventListener('click', loadVersion);

  els.updateBtn.addEventListener('click', async () => {
    els.updateBtn.disabled = true;
    els.updateBtn.textContent = 'Atualizando…';
    els.updateOutput.classList.remove('is-hidden');
    els.updateOutput.textContent = 'Executando yt-dlp -U…';
    try {
      const data = await api('/api/ytdlp/update', { method: 'POST' });
      els.updateOutput.textContent = data.output || '(sem saída)';
      await loadVersion();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        els.updateOutput.textContent = `Erro: ${err.message}`;
      }
    } finally {
      els.updateBtn.disabled = false;
      els.updateBtn.textContent = 'Atualizar agora';
    }
  });

  // ---------- Init ----------
  function init() {
    if (!getApiKey()) {
      openKeyModal(false);
    } else {
      loadTasks();
    }
    setupAutoRefresh();
  }

  init();
})();
