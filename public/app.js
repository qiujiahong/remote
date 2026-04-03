(() => {
  const state = {
    activeSessionId: null,
    configDialogResolver: null,
    fileBrowser: {
      currentPath: '',
      entries: [],
      loading: false,
      parentPath: null,
      statusMessage: '',
      uploadBusy: false,
    },
    me: null,
    runtime: null,
    sessions: [],
    tabs: new Map(),
    workspaceMode: 'terminal',
  };

  const elements = {
    changePasswordButton: document.querySelector('#change-password-button'),
    configCwd: document.querySelector('#config-cwd'),
    configDisplayName: document.querySelector('#config-display-name'),
    configShell: document.querySelector('#config-shell'),
    configStartupCommand: document.querySelector('#config-startup-command'),
    connectionStatus: document.querySelector('#connection-status'),
    fileBrowserPanel: document.querySelector('#file-browser-panel'),
    fileBrowserStatus: document.querySelector('#file-browser-status'),
    fileList: document.querySelector('#file-list'),
    fileModeButton: document.querySelector('#file-mode-button'),
    filePathForm: document.querySelector('#file-path-form'),
    filePathInput: document.querySelector('#file-path-input'),
    fileRefreshButton: document.querySelector('#file-refresh-button'),
    fileUpButton: document.querySelector('#file-up-button'),
    fileUploadButton: document.querySelector('#file-upload-button'),
    fileUploadInput: document.querySelector('#file-upload-input'),
    loginError: document.querySelector('#login-error'),
    loginForm: document.querySelector('#login-form'),
    loginView: document.querySelector('#login-view'),
    logoutButton: document.querySelector('#logout-button'),
    newSessionButton: document.querySelector('#new-session-button'),
    passwordCancel: document.querySelector('#password-cancel'),
    passwordCancelTop: document.querySelector('#password-cancel-top'),
    passwordConfirm: document.querySelector('#password-confirm'),
    passwordCurrent: document.querySelector('#password-current'),
    passwordError: document.querySelector('#password-error'),
    passwordForm: document.querySelector('#password-form'),
    passwordModal: document.querySelector('#password-modal'),
    passwordNext: document.querySelector('#password-next'),
    refreshSessionsButton: document.querySelector('#refresh-sessions-button'),
    runtimeStatus: document.querySelector('#runtime-status'),
    sessionConfigCancel: document.querySelector('#session-config-cancel'),
    sessionConfigCancelTop: document.querySelector('#session-config-cancel-top'),
    sessionConfigForm: document.querySelector('#session-config-form'),
    sessionConfigModal: document.querySelector('#session-config-modal'),
    sessionConfigTitle: document.querySelector('#session-config-title'),
    sessionList: document.querySelector('#session-list'),
    tabBar: document.querySelector('#tab-bar'),
    terminalHost: document.querySelector('#terminal-host'),
    terminalModeButton: document.querySelector('#terminal-mode-button'),
    workspaceView: document.querySelector('#workspace-view'),
  };

  const { Terminal } = window;
  const { FitAddon } = window.FitAddon;

  elements.loginForm.addEventListener('submit', handleLogin);
  elements.changePasswordButton.addEventListener('click', openPasswordModal);
  elements.logoutButton.addEventListener('click', handleLogout);
  elements.newSessionButton.addEventListener('click', handleCreateSession);
  elements.refreshSessionsButton.addEventListener('click', loadSessions);
  elements.terminalModeButton.addEventListener('click', () => setWorkspaceMode('terminal'));
  elements.fileModeButton.addEventListener('click', () => {
    openFileMode().catch((error) => window.alert(error.message));
  });
  elements.filePathForm.addEventListener('submit', handleFilePathSubmit);
  elements.fileRefreshButton.addEventListener('click', () => {
    refreshFileBrowser().catch((error) => window.alert(error.message));
  });
  elements.fileUpButton.addEventListener('click', () => {
    navigateToParentDirectory().catch((error) => window.alert(error.message));
  });
  elements.fileUploadButton.addEventListener('click', triggerFileUpload);
  elements.fileUploadInput.addEventListener('change', (event) => {
    handleFileUploadSelected(event).catch((error) => {
      window.alert(error.message);
    });
  });
  elements.passwordCancel.addEventListener('click', closePasswordModal);
  elements.passwordCancelTop.addEventListener('click', closePasswordModal);
  elements.passwordForm.addEventListener('submit', (event) => {
    submitPasswordForm(event).catch((error) => {
      elements.passwordError.textContent = error.message;
    });
  });
  elements.passwordModal.addEventListener('cancel', (event) => {
    event.preventDefault();
    closePasswordModal();
  });
  elements.sessionConfigCancel.addEventListener('click', closeSessionConfigModal);
  elements.sessionConfigCancelTop.addEventListener('click', closeSessionConfigModal);
  elements.sessionConfigForm.addEventListener('submit', submitSessionConfigModal);
  elements.sessionConfigModal.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeSessionConfigModal();
  });
  window.addEventListener('resize', () => {
    const tab = getActiveTab();
    if (tab && state.workspaceMode === 'terminal') {
      fitTerminal(tab);
      resizeTerminal(tab);
    }
  });
  window.addEventListener('beforeunload', prepareForPageUnload);

  bootstrap();

  async function bootstrap() {
    try {
      const response = await api('/api/me');
      state.me = response.user;
      state.runtime = response.runtime;
      showWorkspace();
      await loadSessions();
      await restoreWorkspace();
      renderWorkspaceMode();
      renderFileBrowser();
    } catch (error) {
      showLogin(error.message === 'Login required' ? '' : error.message);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    elements.loginError.textContent = '';

    const formData = new FormData(elements.loginForm);
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: formData.get('username'),
          password: formData.get('password'),
        }),
      });
      await bootstrap();
    } catch (error) {
      elements.loginError.textContent = error.message;
    }
  }

  async function handleLogout() {
    for (const tab of state.tabs.values()) {
      closeTab(tab.sessionId, { preserveSession: true });
    }

    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearWorkspaceState();
    state.activeSessionId = null;
    state.fileBrowser = {
      currentPath: '',
      entries: [],
      loading: false,
      parentPath: null,
      statusMessage: '',
      uploadBusy: false,
    };
    state.me = null;
    state.runtime = null;
    state.sessions = [];
    state.workspaceMode = 'terminal';
    renderSessions();
    renderTabs();
    renderWorkspaceMode();
    renderFileBrowser();
    showLogin();
  }

  async function handleCreateSession() {
    const config = await openSessionConfigModal({
      title: '新建终端',
      displayName: '',
      cwd: state.runtime?.defaultWorkdir || '',
      shell: state.runtime?.defaultShell || '',
      startupCommand: '',
    });
    if (!config) {
      return;
    }

    try {
      const response = await api('/api/sessions', {
        method: 'POST',
        body: JSON.stringify(config),
      });

      await loadSessions();
      await openSession(response.session.id);
    } catch (error) {
      window.alert(error.message);
    }
  }

  function openPasswordModal() {
    elements.passwordError.textContent = '';
    elements.passwordForm.reset();
    elements.passwordModal.showModal();
    window.setTimeout(() => elements.passwordCurrent.focus(), 0);
  }

  async function submitPasswordForm(event) {
    event.preventDefault();
    elements.passwordError.textContent = '';

    const currentPassword = elements.passwordCurrent.value;
    const nextPassword = elements.passwordNext.value;
    const confirmPassword = elements.passwordConfirm.value;

    if (nextPassword !== confirmPassword) {
      elements.passwordError.textContent = '两次输入的新密码不一致';
      elements.passwordConfirm.focus();
      return;
    }

    await api('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword,
        nextPassword,
      }),
    });

    closePasswordModal();
    window.alert('密码已更新');
  }

  function closePasswordModal() {
    elements.passwordError.textContent = '';
    elements.passwordModal.close();
  }

  async function loadSessions() {
    const response = await api('/api/sessions');
    state.sessions = response.sessions;
    renderRuntimeStatus();
    renderSessions();

    if (state.activeSessionId && !state.sessions.find((session) => session.id === state.activeSessionId)) {
      state.activeSessionId = null;
      persistWorkspaceState();
    }
  }

  function showLogin(errorMessage = '') {
    elements.loginView.classList.remove('hidden');
    elements.workspaceView.classList.add('hidden');
    elements.loginError.textContent = errorMessage;
  }

  function showWorkspace() {
    elements.loginView.classList.add('hidden');
    elements.workspaceView.classList.remove('hidden');
  }

  function renderRuntimeStatus() {
    if (!state.runtime) {
      elements.runtimeStatus.textContent = '';
      return;
    }

    elements.runtimeStatus.textContent = state.runtime.tmuxAvailable
      ? `tmux 已可用，默认目录 ${state.runtime.defaultWorkdir}`
      : 'tmux 当前不可用';
  }

  function renderSessions() {
    elements.sessionList.innerHTML = '';
    if (state.sessions.length === 0) {
      elements.sessionList.innerHTML = '<p class="session-meta">还没有终端会话。</p>';
      return;
    }

    for (const session of state.sessions) {
      const card = document.createElement('article');
      card.className = 'session-card';

      const header = document.createElement('header');
      header.innerHTML = `
        <h3>${escapeHtml(session.displayName)}</h3>
        <span class="session-status">${escapeHtml(session.status)}</span>
      `;

      const cwd = document.createElement('div');
      cwd.className = 'session-cwd';
      cwd.title = session.cwd;
      cwd.textContent = session.cwd;

      const meta = document.createElement('div');
      meta.className = 'session-meta';
      meta.innerHTML = `
        <div class="session-meta-line" title="${escapeHtml(session.shell)}">${escapeHtml(session.shell)}</div>
        ${session.startupCommand
          ? `<div class="session-meta-line" title="${escapeHtml(session.startupCommand)}">${escapeHtml(session.startupCommand)}</div>`
          : ''}
      `;

      const actions = document.createElement('div');
      actions.className = 'session-actions';

      const openButton = document.createElement('button');
      openButton.textContent = getOpenButtonLabel(session.id);
      openButton.addEventListener('click', () => {
        openSession(session.id).catch((error) => window.alert(error.message));
      });
      actions.append(openButton);

      const editButton = document.createElement('button');
      editButton.className = 'secondary';
      editButton.textContent = '配置';
      editButton.addEventListener('click', () => {
        editSessionConfig(session.id).catch((error) => window.alert(error.message));
      });
      actions.append(editButton);

      if (!['EXITED', 'ERROR'].includes(session.status)) {
        const closeButton = document.createElement('button');
        closeButton.className = 'secondary';
        closeButton.textContent = '结束';
        closeButton.addEventListener('click', async () => {
          if (!window.confirm(`确定结束终端 ${session.displayName} 吗？`)) {
            return;
          }

          try {
            await api(`/api/sessions/${session.id}/close`, { method: 'POST' });
            closeTab(session.id, { preserveSession: false });
            await loadSessions();
          } catch (error) {
            window.alert(error.message);
          }
        });
        actions.append(closeButton);
      }

      if (['EXITED', 'ERROR'].includes(session.status)) {
        const deleteButton = document.createElement('button');
        deleteButton.className = 'secondary danger';
        deleteButton.textContent = '删除';
        deleteButton.addEventListener('click', async () => {
          if (!window.confirm(`确定删除终端 ${session.displayName} 吗？`)) {
            return;
          }

          try {
            await api(`/api/sessions/${session.id}`, { method: 'DELETE' });
            closeTab(session.id, { preserveSession: false });
            await loadSessions();
          } catch (error) {
            window.alert(error.message);
          }
        });
        actions.append(deleteButton);
      }

      card.append(header, cwd, meta, actions);
      elements.sessionList.append(card);
    }
  }

  function renderTabs() {
    elements.tabBar.innerHTML = '';
    if (state.tabs.size === 0) {
      elements.terminalHost.innerHTML = `
        <div class="empty-state">
          <div>
            <h3>还没有打开终端</h3>
            <p>从左侧创建或打开一个终端会话。</p>
          </div>
        </div>
      `;
      updateActiveStatus();
      return;
    }

    elements.terminalHost.innerHTML = '';
    for (const tab of state.tabs.values()) {
      const button = document.createElement('button');
      button.className = `tab-button${tab.sessionId === state.activeSessionId ? ' active' : ''}`;
      button.textContent = tab.title;
      button.addEventListener('click', () => activateTab(tab.sessionId));
      elements.tabBar.append(button);

      elements.terminalHost.append(tab.panel);
      tab.panel.classList.toggle('terminal-hidden', tab.sessionId !== state.activeSessionId);
    }

    updateActiveStatus();
  }

  async function openSession(sessionId) {
    const existing = state.tabs.get(sessionId);
    if (existing) {
      activateTab(sessionId);
      if (!existing.ws && !existing.reconnectTimer) {
        await connectTab(existing);
      }
      return;
    }

    let session = state.sessions.find((item) => item.id === sessionId);
    if (!session) {
      throw new Error('终端会话不存在');
    }

    if (['EXITED', 'ERROR'].includes(session.status)) {
      const response = await api(`/api/sessions/${sessionId}/restart`, { method: 'POST' });
      await loadSessions();
      session = response.session;
    }

    const panel = document.createElement('section');
    panel.className = 'terminal-panel';
    panel.innerHTML = `
      <div class="terminal-toolbar">
        <strong>${escapeHtml(session.displayName)}</strong>
        <span>${escapeHtml(session.cwd)}</span>
      </div>
      <div class="terminal-surface"></div>
    `;

    const terminalSurface = panel.querySelector('.terminal-surface');
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: '"SF Mono", Menlo, Consolas, monospace',
      fontSize: 14,
      theme: {
        background: '#101312',
        foreground: '#f4efe2',
        cursor: '#f0c56c',
      },
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(terminalSurface);
    panel.addEventListener('click', () => terminal.focus());

    const tab = {
      closedByUser: false,
      connectAttempts: 0,
      fitAddon,
      panel,
      reconnectTimer: null,
      sessionId,
      shellStatus: session.status,
      terminal,
      title: session.displayName,
      ws: null,
    };
    terminal.onData((data) => {
      sendTerminalInput(tab, data);
    });

    state.tabs.set(sessionId, tab);
    activateTab(sessionId);
    await connectTab(tab);
  }

  function activateTab(sessionId) {
    state.activeSessionId = sessionId;
    state.workspaceMode = 'terminal';
    persistWorkspaceState();
    renderTabs();
    renderSessions();
    renderWorkspaceMode();
    const tab = getActiveTab();
    if (tab) {
      fitTerminal(tab);
      resizeTerminal(tab);
      tab.terminal.focus();
    }
  }

  function closeTab(sessionId, { preserveSession }) {
    const tab = state.tabs.get(sessionId);
    if (!tab) {
      return;
    }

    tab.closedByUser = true;
    if (tab.reconnectTimer) {
      clearTimeout(tab.reconnectTimer);
    }
    if (tab.ws) {
      tab.ws.close();
      tab.ws = null;
    }
    tab.terminal.dispose();

    state.tabs.delete(sessionId);
    if (state.activeSessionId === sessionId) {
      state.activeSessionId = state.tabs.keys().next().value || null;
    }

    if (!preserveSession) {
      state.sessions = state.sessions.filter((session) => session.id !== sessionId);
      renderSessions();
    }

    persistWorkspaceState();
    renderTabs();
    renderSessions();
  }

  async function connectTab(tab) {
    const session = state.sessions.find((item) => item.id === tab.sessionId);
    if (!session) {
      return;
    }

    if (tab.reconnectTimer) {
      clearTimeout(tab.reconnectTimer);
      tab.reconnectTimer = null;
    }

    if (tab.connectAttempts > 0) {
      tab.terminal.reset();
    }

    tab.shellStatus = '连接中';
    updateActiveStatus();
    fitTerminal(tab);

    try {
      const tokenResponse = await api(`/api/sessions/${tab.sessionId}/attach-token`, {
        method: 'POST',
      });

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/terminal`);
      tab.ws = ws;

      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({
          type: 'attach.init',
          attachToken: tokenResponse.attachToken,
          cols: getTerminalCols(tab),
          rows: getTerminalRows(tab),
          sessionId: tab.sessionId,
        }));
      });

      ws.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (message.type === 'attach.ready') {
          tab.connectAttempts += 1;
          tab.shellStatus = message.state;
          updateActiveStatus();
          renderSessions();
          return;
        }

        if (message.type === 'terminal.output') {
          tab.terminal.write(message.data);
          return;
        }

        if (message.type === 'session.exit') {
          tab.shellStatus = 'EXITED';
          updateActiveStatus();
          loadSessions().catch(() => {});
          persistWorkspaceState();
          return;
        }

        if (message.type === 'error') {
          tab.terminal.writeln(`\r\n[error] ${message.message}`);
        }
      });

      ws.addEventListener('close', () => {
        tab.ws = null;
        updateActiveStatus();
        renderSessions();
        if (tab.closedByUser || tab.shellStatus === 'EXITED') {
          return;
        }

        tab.reconnectTimer = window.setTimeout(() => {
          connectTab(tab).catch(() => {});
        }, 2000);
        updateActiveStatus();
      });

      ws.addEventListener('error', () => {
        tab.shellStatus = '连接异常';
        updateActiveStatus();
      });
    } catch (error) {
      tab.shellStatus = error.message;
      updateActiveStatus();
      renderSessions();
    }
  }

  function fitTerminal(tab) {
    if (tab.fitAddon) {
      tab.fitAddon.fit();
    }
  }

  function resizeTerminal(tab) {
    if (tab.ws && tab.ws.readyState === WebSocket.OPEN) {
      tab.ws.send(JSON.stringify({
        type: 'terminal.resize',
        cols: getTerminalCols(tab),
        rows: getTerminalRows(tab),
      }));
    }
  }

  function getTerminalCols(tab) {
    return Math.max(40, tab.terminal.cols || 80);
  }

  function getTerminalRows(tab) {
    return Math.max(10, tab.terminal.rows || 24);
  }

  function getActiveTab() {
    return state.activeSessionId ? state.tabs.get(state.activeSessionId) : null;
  }

  async function restoreWorkspace() {
    const workspaceState = readWorkspaceState();
    const openSessionIds = workspaceState?.openSessionIds || [];
    const restorableIds = openSessionIds.filter((sessionId) => {
      const session = state.sessions.find((item) => item.id === sessionId);
      return session && !['EXITED', 'ERROR'].includes(session.status);
    });

    for (const sessionId of restorableIds) {
      // Recreate browser-side tabs after refresh while keeping server-side tmux alive.
      await openSession(sessionId);
    }

    const targetSessionId = restorableIds.includes(workspaceState?.activeSessionId)
      ? workspaceState.activeSessionId
      : restorableIds[0];

    if (targetSessionId) {
      state.activeSessionId = targetSessionId;
      renderTabs();
      renderSessions();
    }

    if (workspaceState?.workspaceMode === 'files') {
      await openFileMode(workspaceState.filePath || getPreferredFilePath(), { persist: false });
      return;
    }

    state.workspaceMode = 'terminal';
    renderWorkspaceMode();
  }

  function prepareForPageUnload() {
    for (const tab of state.tabs.values()) {
      tab.closedByUser = true;
      if (tab.reconnectTimer) {
        clearTimeout(tab.reconnectTimer);
        tab.reconnectTimer = null;
      }
      if (tab.ws) {
        tab.ws.close();
        tab.ws = null;
      }
    }
  }

  function persistWorkspaceState() {
    if (!state.me) {
      return;
    }

    window.localStorage.setItem(getWorkspaceStorageKey(), JSON.stringify({
      activeSessionId: state.activeSessionId,
      filePath: state.fileBrowser.currentPath,
      openSessionIds: [...state.tabs.keys()],
      workspaceMode: state.workspaceMode,
    }));
  }

  function readWorkspaceState() {
    if (!state.me) {
      return null;
    }

    try {
      return JSON.parse(window.localStorage.getItem(getWorkspaceStorageKey()) || 'null');
    } catch (error) {
      return null;
    }
  }

  function clearWorkspaceState() {
    if (!state.me) {
      return;
    }
    window.localStorage.removeItem(getWorkspaceStorageKey());
  }

  function getWorkspaceStorageKey() {
    return `rda.workspace.${state.me.id}`;
  }

  function getOpenButtonLabel(sessionId) {
    const session = state.sessions.find((item) => item.id === sessionId);
    const tab = state.tabs.get(sessionId);
    if (session && ['EXITED', 'ERROR'].includes(session.status)) {
      return '重开';
    }
    if (!tab) {
      return '打开';
    }

    if (tab.ws && tab.ws.readyState === WebSocket.OPEN) {
      return '切换';
    }

    if (tab.reconnectTimer) {
      return '重连中';
    }

    return '重新连接';
  }

  function setConnectionStatus(label) {
    elements.connectionStatus.textContent = label;
  }

  function sendTerminalInput(tab, data) {
    if (!data) {
      return;
    }

    if (tab.ws && tab.ws.readyState === WebSocket.OPEN) {
      tab.ws.send(JSON.stringify({ type: 'terminal.input', data }));
    }
  }

  function updateActiveStatus() {
    const activeTab = getActiveTab();
    if (!activeTab) {
      setConnectionStatus(state.workspaceMode === 'files' ? '文件模式' : '未连接');
      return;
    }

    if (activeTab.ws && activeTab.ws.readyState === WebSocket.OPEN) {
      setConnectionStatus(`已连接 · ${activeTab.shellStatus}`);
      return;
    }

    if (activeTab.reconnectTimer) {
      setConnectionStatus('重连中');
      return;
    }

    setConnectionStatus(activeTab.shellStatus || '未连接');
  }

  function setWorkspaceMode(mode, { persist = true } = {}) {
    state.workspaceMode = mode;
    renderWorkspaceMode();
    if (persist) {
      persistWorkspaceState();
    }

    if (mode === 'terminal') {
      const tab = getActiveTab();
      if (tab) {
        fitTerminal(tab);
        resizeTerminal(tab);
        tab.terminal.focus();
      }
      updateActiveStatus();
    }
  }

  async function openFileMode(targetPath = getPreferredFilePath(), { persist = true } = {}) {
    setWorkspaceMode('files', { persist: false });
    await loadFileBrowser(targetPath);
    if (persist) {
      persistWorkspaceState();
    }
  }

  function renderWorkspaceMode() {
    elements.terminalModeButton.classList.toggle('active', state.workspaceMode === 'terminal');
    elements.fileModeButton.classList.toggle('active', state.workspaceMode === 'files');
    elements.terminalHost.classList.toggle('hidden', state.workspaceMode !== 'terminal');
    elements.fileBrowserPanel.classList.toggle('hidden', state.workspaceMode !== 'files');
    updateActiveStatus();
  }

  async function handleFilePathSubmit(event) {
    event.preventDefault();
    const nextPath = elements.filePathInput.value.trim();
    await loadFileBrowser(nextPath || getPreferredFilePath());
  }

  async function refreshFileBrowser() {
    await loadFileBrowser(state.fileBrowser.currentPath || getPreferredFilePath());
  }

  async function navigateToParentDirectory() {
    if (!state.fileBrowser.parentPath) {
      return;
    }
    await loadFileBrowser(state.fileBrowser.parentPath);
  }

  async function loadFileBrowser(targetPath) {
    state.fileBrowser.loading = true;
    state.fileBrowser.statusMessage = '正在加载目录...';
    if (targetPath) {
      state.fileBrowser.currentPath = targetPath;
    }
    renderFileBrowser();

    try {
      const params = new URLSearchParams({
        path: targetPath || getPreferredFilePath(),
      });
      const response = await api(`/api/files?${params.toString()}`);
      state.fileBrowser.currentPath = response.currentPath;
      state.fileBrowser.parentPath = response.parentPath;
      state.fileBrowser.entries = response.entries || [];
      state.fileBrowser.loading = false;
      state.fileBrowser.statusMessage = '';
      renderFileBrowser();
      persistWorkspaceState();
    } catch (error) {
      state.fileBrowser.loading = false;
      state.fileBrowser.entries = [];
      state.fileBrowser.parentPath = null;
      state.fileBrowser.statusMessage = error.message;
      renderFileBrowser();
      throw error;
    }
  }

  function renderFileBrowser() {
    elements.filePathInput.value = state.fileBrowser.currentPath || '';
    if (state.fileBrowser.loading) {
      elements.fileBrowserStatus.textContent = '正在加载目录...';
    } else if (state.fileBrowser.uploadBusy) {
      elements.fileBrowserStatus.textContent = state.fileBrowser.statusMessage || '正在上传文件...';
    } else if (state.fileBrowser.statusMessage) {
      elements.fileBrowserStatus.textContent = state.fileBrowser.statusMessage;
    } else if (state.fileBrowser.currentPath) {
      elements.fileBrowserStatus.textContent = `${state.fileBrowser.currentPath} · ${state.fileBrowser.entries.length} 项`;
    } else {
      elements.fileBrowserStatus.textContent = '文件模式未打开。';
    }

    elements.fileList.innerHTML = '';
    if (state.fileBrowser.loading) {
      elements.fileList.innerHTML = '<div class="empty-state"><p>正在读取目录...</p></div>';
      return;
    }

    if (state.fileBrowser.entries.length === 0) {
      elements.fileList.innerHTML = '<div class="empty-state"><p>当前目录没有可显示的文件。</p></div>';
      return;
    }

    for (const entry of state.fileBrowser.entries) {
      const row = document.createElement('article');
      row.className = 'file-row';

      const nameBlock = document.createElement(entry.type === 'directory' ? 'button' : 'div');
      if (entry.type === 'directory') {
        nameBlock.type = 'button';
        nameBlock.className = 'file-name-button';
        nameBlock.addEventListener('click', () => {
          loadFileBrowser(entry.path).catch((error) => window.alert(error.message));
        });
      } else {
        nameBlock.className = 'file-name-block';
      }
      nameBlock.innerHTML = `
        <span class="file-name">${escapeHtml(entry.name)}</span>
        <span class="file-kind">${entry.type === 'directory' ? '目录' : '文件'}</span>
      `;

      const meta = document.createElement('div');
      meta.className = 'file-meta';
      meta.textContent = entry.type === 'directory'
        ? (entry.modifiedAt ? `更新于 ${formatDateTime(entry.modifiedAt)}` : '目录')
        : `${formatBytes(entry.size)} · ${entry.modifiedAt ? formatDateTime(entry.modifiedAt) : '未知时间'}`;

      const actions = document.createElement('div');
      actions.className = 'file-actions';
      if (entry.type === 'directory') {
        const openButton = document.createElement('button');
        openButton.type = 'button';
        openButton.className = 'secondary';
        openButton.textContent = '打开';
        openButton.addEventListener('click', () => {
          loadFileBrowser(entry.path).catch((error) => window.alert(error.message));
        });
        actions.append(openButton);
      } else {
        const downloadLink = document.createElement('a');
        downloadLink.className = 'file-action-link';
        downloadLink.href = `/api/files/download?${new URLSearchParams({ path: entry.path }).toString()}`;
        downloadLink.textContent = '下载';
        downloadLink.setAttribute('download', '');
        actions.append(downloadLink);
      }

      row.append(nameBlock, meta, actions);
      elements.fileList.append(row);
    }
  }

  function triggerFileUpload() {
    elements.fileUploadInput.click();
  }

  async function handleFileUploadSelected(event) {
    const files = [...(event.target.files || [])];
    if (files.length === 0) {
      return;
    }

    const targetDirectory = state.fileBrowser.currentPath || getPreferredFilePath();
    state.fileBrowser.uploadBusy = true;
    state.fileBrowser.statusMessage = `正在上传 ${files.length} 个文件...`;
    renderFileBrowser();

    try {
      for (const file of files) {
        await uploadFile(targetDirectory, file);
      }
      state.fileBrowser.statusMessage = `已上传 ${files.length} 个文件`;
      await loadFileBrowser(targetDirectory);
    } catch (error) {
      state.fileBrowser.statusMessage = error.message;
      throw error;
    } finally {
      state.fileBrowser.uploadBusy = false;
      elements.fileUploadInput.value = '';
      renderFileBrowser();
    }
  }

  async function uploadFile(directoryPath, file) {
    const params = new URLSearchParams({
      name: file.name,
      path: directoryPath,
    });
    const response = await fetch(`/api/files/upload?${params.toString()}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
      },
      body: file,
    });

    let payload = {};
    try {
      payload = await response.json();
    } catch (error) {
      payload = {};
    }

    if (!response.ok) {
      throw new Error(payload.message || payload.error || `上传 ${file.name} 失败`);
    }

    return payload;
  }

  function getPreferredFilePath() {
    const activeSession = state.sessions.find((session) => session.id === state.activeSessionId);
    return activeSession?.cwd || state.fileBrowser.currentPath || state.runtime?.defaultWorkdir || '/';
  }

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });

    let payload = {};
    try {
      payload = await response.json();
    } catch (error) {
      payload = {};
    }

    if (!response.ok) {
      throw new Error(payload.message || payload.error || 'Request failed');
    }

    return payload;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function formatBytes(size) {
    if (!Number.isFinite(size) || size < 0) {
      return '0 B';
    }

    const units = ['B', 'KB', 'MB', 'GB'];
    let value = size;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
      value /= 1024;
      unitIndex += 1;
    }
    return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
  }

  function formatDateTime(value) {
    try {
      return new Date(value).toLocaleString('zh-CN', {
        hour12: false,
      });
    } catch (error) {
      return value;
    }
  }

  async function editSessionConfig(sessionId) {
    const session = state.sessions.find((item) => item.id === sessionId);
    if (!session) {
      throw new Error('终端会话不存在');
    }

    const config = await openSessionConfigModal({
      title: '编辑终端配置',
      ...session,
    });
    if (!config) {
      return;
    }

    await api(`/api/sessions/${sessionId}/config`, {
      method: 'PATCH',
      body: JSON.stringify(config),
    });

    await loadSessions();
    const tab = state.tabs.get(sessionId);
    if (tab) {
      const nextSession = state.sessions.find((item) => item.id === sessionId);
      tab.title = nextSession?.displayName || config.displayName || tab.title;
      const toolbar = tab.panel.querySelector('.terminal-toolbar');
      if (toolbar && nextSession) {
        toolbar.innerHTML = `
          <strong>${escapeHtml(nextSession.displayName)}</strong>
          <span>${escapeHtml(nextSession.cwd)}</span>
        `;
      }
      renderTabs();
    }
  }

  function openSessionConfigModal(session) {
    elements.sessionConfigTitle.textContent = session.title || '终端配置';
    elements.configDisplayName.value = session.displayName || '';
    elements.configCwd.value = session.cwd || state.runtime?.defaultWorkdir || '';
    elements.configShell.value = session.shell || state.runtime?.defaultShell || '';
    elements.configStartupCommand.value = session.startupCommand || '';
    elements.sessionConfigModal.showModal();
    window.setTimeout(() => elements.configDisplayName.focus(), 0);

    return new Promise((resolve) => {
      state.configDialogResolver = resolve;
    });
  }

  function submitSessionConfigModal(event) {
    event.preventDefault();
    const payload = {
      displayName: elements.configDisplayName.value.trim(),
      cwd: elements.configCwd.value.trim(),
      shell: elements.configShell.value.trim(),
      startupCommand: elements.configStartupCommand.value,
    };

    const resolve = state.configDialogResolver;
    state.configDialogResolver = null;
    elements.sessionConfigModal.close();
    resolve?.(payload);
  }

  function closeSessionConfigModal() {
    const resolve = state.configDialogResolver;
    state.configDialogResolver = null;
    elements.sessionConfigModal.close();
    resolve?.(null);
  }
})();
