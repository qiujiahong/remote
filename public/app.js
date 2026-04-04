(() => {
  const state = {
    activeSessionId: null,
    configDialogResolver: null,
    contextMenu: {
      items: [],
      visible: false,
      x: 0,
      y: 0,
    },
    editorWindows: new Map(),
    fileBrowser: {
      currentPath: '',
      entries: [],
      loading: false,
      parentPath: null,
      rootPath: '',
      selectedEntryKey: '',
      sessionId: null,
      statusMessage: '',
      uploadBusy: false,
    },
    me: null,
    runtime: null,
    sessions: [],
    settings: {
      activeTab: 'overview',
      loadingUsers: false,
      permissionStatusMessage: '',
      selectedUserId: '',
      terminalAccessLoadedUserId: '',
      terminalAccessLoading: false,
      terminalAccessSessions: [],
      userEditStatusMessage: '',
      userStatusMessage: '',
      users: [],
      usersLoaded: false,
    },
    sidebarCollapsed: false,
    tabs: new Map(),
    workspaceMode: 'terminal',
  };

  const elements = {
    configCwd: document.querySelector('#config-cwd'),
    configDisplayName: document.querySelector('#config-display-name'),
    configShell: document.querySelector('#config-shell'),
    configStartupCommand: document.querySelector('#config-startup-command'),
    connectionStatus: document.querySelector('#connection-status'),
    contextMenu: document.querySelector('#context-menu'),
    fileBrowserPanel: document.querySelector('#file-browser-panel'),
    fileBrowserStatus: document.querySelector('#file-browser-status'),
    fileList: document.querySelector('#file-list'),
    fileModeButton: document.querySelector('#file-mode-button'),
    fileUploadInput: document.querySelector('#file-upload-input'),
    loginError: document.querySelector('#login-error'),
    loginForm: document.querySelector('#login-form'),
    loginView: document.querySelector('#login-view'),
    logoutButton: document.querySelector('#logout-button'),
    newSessionButton: document.querySelector('#new-session-button'),
    passwordConfirm: document.querySelector('#password-confirm'),
    passwordCurrent: document.querySelector('#password-current'),
    passwordError: document.querySelector('#password-error'),
    passwordForm: document.querySelector('#password-form'),
    passwordNext: document.querySelector('#password-next'),
    permissionForm: document.querySelector('#permission-form'),
    permissionGrid: document.querySelector('#permission-grid'),
    permissionManagementStatus: document.querySelector('#permission-management-status'),
    permissionSave: document.querySelector('#permission-save'),
    permissionsUserSelect: document.querySelector('#permissions-user-select'),
    refreshSessionsButton: document.querySelector('#refresh-sessions-button'),
    runtimeStatus: document.querySelector('#runtime-status'),
    sessionConfigCancel: document.querySelector('#session-config-cancel'),
    sessionConfigCancelTop: document.querySelector('#session-config-cancel-top'),
    sessionConfigForm: document.querySelector('#session-config-form'),
    sessionConfigModal: document.querySelector('#session-config-modal'),
    sessionConfigTitle: document.querySelector('#session-config-title'),
    sessionList: document.querySelector('#session-list'),
    sidebar: document.querySelector('#sidebar'),
    sidebarToggleButton: document.querySelector('#sidebar-toggle-button'),
    settingsClose: document.querySelector('#settings-close'),
    settingsCloseTop: document.querySelector('#settings-close-top'),
    settingsModal: document.querySelector('#settings-modal'),
    settingsOverviewCapabilities: document.querySelector('#settings-overview-capabilities'),
    settingsOverviewRuntime: document.querySelector('#settings-overview-runtime'),
    settingsPages: {
      overview: document.querySelector('#settings-page-overview'),
      password: document.querySelector('#settings-page-password'),
      permissions: document.querySelector('#settings-page-permissions'),
      users: document.querySelector('#settings-page-users'),
    },
    settingsTabs: [...document.querySelectorAll('[data-settings-tab]')],
    systemSettingsButton: document.querySelector('#system-settings-button'),
    tabBar: document.querySelector('#tab-bar'),
    terminalAccessGrid: document.querySelector('#terminal-access-grid'),
    terminalStage: document.querySelector('#terminal-stage'),
    terminalHost: document.querySelector('#terminal-host'),
    terminalModeButton: document.querySelector('#terminal-mode-button'),
    userCreateForm: document.querySelector('#user-create-form'),
    userCreatePassword: document.querySelector('#user-create-password'),
    userCreateRole: document.querySelector('#user-create-role'),
    userCreateSubmit: document.querySelector('#user-create-submit'),
    userCreateUsername: document.querySelector('#user-create-username'),
    userEditForm: document.querySelector('#user-edit-form'),
    userEditId: document.querySelector('#user-edit-id'),
    userEditPassword: document.querySelector('#user-edit-password'),
    userEditRole: document.querySelector('#user-edit-role'),
    userEditSubmit: document.querySelector('#user-edit-submit'),
    userEditStatus: document.querySelector('#user-edit-status'),
    userEditUsername: document.querySelector('#user-edit-username'),
    userList: document.querySelector('#user-list'),
    userManagementStatus: document.querySelector('#user-management-status'),
    workspaceFileStage: document.querySelector('#file-mode-shell'),
    workspaceContent: document.querySelector('#workspace-content'),
    workspaceView: document.querySelector('#workspace-view'),
  };

  const { Terminal } = window;
  const { FitAddon } = window.FitAddon;

  elements.loginForm.addEventListener('submit', handleLogin);
  elements.logoutButton.addEventListener('click', handleLogout);
  elements.newSessionButton.addEventListener('click', handleCreateSession);
  elements.permissionForm.addEventListener('submit', (event) => {
    submitPermissionForm(event).catch((error) => {
      state.settings.permissionStatusMessage = error.message;
      renderSettingsModal();
    });
  });
  elements.refreshSessionsButton.addEventListener('click', loadSessions);
  elements.settingsClose.addEventListener('click', closeSettingsModal);
  elements.settingsCloseTop.addEventListener('click', closeSettingsModal);
  elements.settingsModal.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeSettingsModal();
  });
  for (const button of elements.settingsTabs) {
    button.addEventListener('click', () => {
      switchSettingsTab(button.dataset.settingsTab).catch((error) => window.alert(error.message));
    });
  }
  elements.systemSettingsButton.addEventListener('click', () => {
    openSettingsModal().catch((error) => window.alert(error.message));
  });
  elements.terminalModeButton.addEventListener('click', () => setWorkspaceMode('terminal'));
  elements.fileModeButton.addEventListener('click', () => {
    openFileMode().catch((error) => window.alert(error.message));
  });
  elements.fileUploadInput.addEventListener('change', (event) => {
    handleFileUploadSelected(event).catch((error) => window.alert(error.message));
  });
  elements.fileList.addEventListener('contextmenu', handleFileListContextMenu);
  elements.fileBrowserPanel.addEventListener('contextmenu', handleFilePanelContextMenu);
  elements.passwordForm.addEventListener('submit', (event) => {
    submitPasswordForm(event).catch((error) => {
      elements.passwordError.textContent = error.message;
    });
  });
  elements.sessionConfigCancel.addEventListener('click', closeSessionConfigModal);
  elements.sessionConfigCancelTop.addEventListener('click', closeSessionConfigModal);
  elements.sessionConfigForm.addEventListener('submit', submitSessionConfigModal);
  elements.sessionConfigModal.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeSessionConfigModal();
  });
  elements.sidebarToggleButton.addEventListener('click', toggleSidebar);
  elements.userCreateForm.addEventListener('submit', (event) => {
    submitUserCreateForm(event).catch((error) => {
      state.settings.userStatusMessage = error.message;
      renderSettingsModal();
    });
  });
  elements.userEditForm.addEventListener('submit', (event) => {
    submitUserEditForm(event).catch((error) => {
      state.settings.userEditStatusMessage = error.message;
      renderSettingsModal();
    });
  });
  document.addEventListener('click', handleDocumentClick);
  window.addEventListener('keydown', handleWindowKeydown);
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
      hydrateWorkspacePrefs();
      showWorkspace();
      renderWorkspaceCapabilities();
      await loadSessions();
      await restoreWorkspace();
      renderWorkspaceMode();
      renderFileBrowser();
      renderSidebarState();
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
    for (const sessionId of [...state.editorWindows.keys()]) {
      await closeEditorForSession(sessionId, {
        closeWindow: true,
        showAlert: false,
      }).catch(() => {});
    }

    for (const tab of state.tabs.values()) {
      closeTab(tab.sessionId, { preserveSession: true });
    }

    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearWorkspaceState();
    closeSettingsModal();
    resetFileBrowser();
    state.activeSessionId = null;
    state.me = null;
    state.runtime = null;
    state.sessions = [];
    state.settings.activeTab = 'password';
    state.settings.loadingUsers = false;
    state.settings.permissionStatusMessage = '';
    state.settings.selectedUserId = '';
    state.settings.terminalAccessLoadedUserId = '';
    state.settings.terminalAccessLoading = false;
    state.settings.terminalAccessSessions = [];
    state.settings.userEditStatusMessage = '';
    state.settings.userStatusMessage = '';
    state.settings.users = [];
    state.settings.usersLoaded = false;
    state.settings.activeTab = 'overview';
    state.workspaceMode = 'terminal';
    renderSessions();
    renderTabs();
    renderWorkspaceMode();
    renderFileBrowser();
    showLogin();
  }

  async function handleCreateSession() {
    requireClientPermission('terminal.create', '当前账号没有创建终端的权限');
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

    elements.passwordForm.reset();
    window.alert('密码已更新');
  }

  async function loadSessions() {
    const response = await api('/api/sessions');
    state.sessions = response.sessions;
    const visibleSessionIds = new Set(state.sessions.map((session) => session.id));
    for (const sessionId of [...state.tabs.keys()]) {
      if (!visibleSessionIds.has(sessionId)) {
        closeTab(sessionId, { preserveSession: false });
      }
    }
    renderRuntimeStatus();
    renderWorkspaceCapabilities();
    renderSessions();

    if (state.activeSessionId && !state.sessions.find((session) => session.id === state.activeSessionId)) {
      state.activeSessionId = null;
      persistWorkspaceState();
    }

    syncFileBrowserAfterSessionChange();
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

  function renderWorkspaceCapabilities() {
    const canCreateTerminal = hasClientPermission('terminal.create');
    const canViewFiles = hasActiveSessionPermission('files.view');

    elements.newSessionButton.disabled = !canCreateTerminal;
    elements.fileModeButton.disabled = !canViewFiles;

    if (!canViewFiles) {
      resetFileBrowser({ preserveMessage: false });
      state.workspaceMode = 'terminal';
      renderWorkspaceMode();
    }
  }

  function renderRuntimeStatus() {
    if (!state.runtime) {
      elements.runtimeStatus.textContent = '';
      return;
    }

    const editorState = state.runtime.editor?.available ? 'code-server 已就绪' : 'code-server 未接通';
    elements.runtimeStatus.textContent = state.runtime.tmuxAvailable
      ? `tmux 已可用 · 工作目录 ${state.runtime.defaultWorkdir} · ${editorState}`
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

      const actions = document.createElement('div');
      actions.className = 'session-actions';

      const openButton = document.createElement('button');
      openButton.textContent = getOpenButtonLabel(session.id);
      openButton.disabled = !canOpenSession(session);
      openButton.addEventListener('click', () => {
        openSession(session.id).catch((error) => window.alert(error.message));
      });
      actions.append(openButton);

      const editButton = document.createElement('button');
      editButton.className = 'secondary';
      editButton.textContent = '配置';
      editButton.disabled = !hasSessionPermission(session, 'terminal.configure');
      editButton.addEventListener('click', () => {
        editSessionConfig(session.id).catch((error) => window.alert(error.message));
      });
      actions.append(editButton);

      if (!['EXITED', 'ERROR'].includes(session.status)) {
        const closeButton = document.createElement('button');
        closeButton.className = 'secondary';
        closeButton.textContent = '结束';
        closeButton.disabled = !hasSessionPermission(session, 'terminal.close');
        closeButton.addEventListener('click', async () => {
          if (!window.confirm(`确定结束终端 ${session.displayName} 吗？`)) {
            return;
          }

          try {
            await api(`/api/sessions/${session.id}/close`, { method: 'POST' });
            handleSessionEnded(session.id);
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
        deleteButton.disabled = !hasSessionPermission(session, 'terminal.delete');
        deleteButton.addEventListener('click', async () => {
          if (!window.confirm(`确定删除终端 ${session.displayName} 吗？`)) {
            return;
          }

          try {
            handleSessionEnded(session.id);
            await api(`/api/sessions/${session.id}`, { method: 'DELETE' });
            closeTab(session.id, { preserveSession: false });
            await loadSessions();
          } catch (error) {
            window.alert(error.message);
          }
        });
        actions.append(deleteButton);
      }

      card.append(header, cwd, actions);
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
      requireClientPermission('terminal.create', '当前账号没有重开终端的权限');
      requireSessionPermission(session, 'terminal.configure', '当前账号没有重开该终端的权限');
      const response = await api(`/api/sessions/${sessionId}/restart`, { method: 'POST' });
      await loadSessions();
      session = response.session;
    } else {
      requireSessionPermission(session, 'terminal.connect', '当前账号没有连接该终端的权限');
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
    if (state.fileBrowser.sessionId && state.fileBrowser.sessionId !== sessionId) {
      resetFileBrowser({ preserveDock: false, preserveMessage: false });
    }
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
    }

    closeBoundFileBrowser(sessionId);
    clearEditorWindowTracking(sessionId, { closeWindow: !preserveSession });
    persistWorkspaceState();
    renderTabs();
    renderSessions();
    renderWorkspaceMode();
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
          handleSessionEnded(tab.sessionId);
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
      await openSession(sessionId);
    }

    if (workspaceState) {
      state.sidebarCollapsed = Boolean(workspaceState.sidebarCollapsed);
      renderSidebarState();
    }

    const targetSessionId = restorableIds.includes(workspaceState?.activeSessionId)
      ? workspaceState.activeSessionId
      : restorableIds[0];

    if (targetSessionId) {
      state.activeSessionId = targetSessionId;
      renderTabs();
      renderSessions();
    }

    if (!targetSessionId) {
      state.workspaceMode = 'terminal';
      renderWorkspaceMode();
      return;
    }

    if (workspaceState?.fileBrowser?.sessionId === targetSessionId) {
      if (workspaceState.workspaceMode === 'files') {
        await openFileMode(workspaceState.fileBrowser.currentPath || getPreferredFilePath(), { persist: false });
        return;
      }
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

    for (const sessionId of [...state.editorWindows.keys()]) {
      try {
        navigator.sendBeacon(`/api/editor/sessions/${sessionId}/close`, new Blob([], { type: 'application/json' }));
      } catch (error) {
        // Ignore unload-time cleanup failures.
      }
      clearEditorWindowTracking(sessionId, { closeWindow: true });
    }
  }

  function persistWorkspaceState() {
    if (!state.me) {
      return;
    }

    window.localStorage.setItem(getWorkspaceStorageKey(), JSON.stringify({
      activeSessionId: state.activeSessionId,
      fileBrowser: {
        currentPath: state.fileBrowser.currentPath,
        rootPath: state.fileBrowser.rootPath,
        sessionId: state.fileBrowser.sessionId,
      },
      openSessionIds: [...state.tabs.keys()],
      sidebarCollapsed: state.sidebarCollapsed,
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

  function hydrateWorkspacePrefs() {
    if (!state.me) {
      return;
    }
    const workspaceState = readWorkspaceState();
    state.sidebarCollapsed = Boolean(workspaceState?.sidebarCollapsed);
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
    if (mode === 'terminal') {
      const tab = getActiveTab();
      if (tab) {
        fitTerminal(tab);
        resizeTerminal(tab);
        tab.terminal.focus();
      }
    }

    if (persist) {
      persistWorkspaceState();
    }
  }

  async function openFileMode(targetPath = '', { persist = true } = {}) {
    const sessionId = requireActiveSessionId();
    requireSessionPermission(getSessionById(sessionId), 'files.view', '当前账号没有文件浏览权限');
    await bindFileBrowserToSession(sessionId, targetPath || getPreferredFilePath(sessionId));
    state.workspaceMode = 'files';
    renderWorkspaceMode();
    if (persist) {
      persistWorkspaceState();
    }
  }

  async function bindFileBrowserToSession(sessionId, targetPath = '') {
    const session = state.sessions.find((item) => item.id === sessionId);
    if (!session) {
      throw new Error('请先打开终端会话');
    }

    state.fileBrowser.sessionId = sessionId;
    await loadFileBrowser(targetPath || session.cwd, { sessionId });
  }

  function renderWorkspaceMode() {
    const isFileMode = state.workspaceMode === 'files';
    const canViewFiles = hasActiveSessionPermission('files.view');
    const showFilePanel = canViewFiles && isFileMode;

    elements.terminalModeButton.classList.toggle('active', !isFileMode);
    elements.fileModeButton.classList.toggle('active', isFileMode);
    elements.terminalStage.classList.toggle('hidden', isFileMode);
    elements.workspaceFileStage.classList.toggle('hidden', !showFilePanel);
    updateActiveStatus();
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    renderSidebarState();
    persistWorkspaceState();
  }

  function renderSidebarState() {
    elements.workspaceView.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
    elements.sidebarToggleButton.textContent = state.sidebarCollapsed ? '展开' : '收起';
  }

  async function refreshFileBrowser() {
    await loadFileBrowser(state.fileBrowser.currentPath || getPreferredFilePath(requireActiveSessionId()), {
      sessionId: requireBoundFileSessionId(),
    });
  }

  async function navigateToParentDirectory() {
    if (!state.fileBrowser.parentPath) {
      return;
    }
    await loadFileBrowser(state.fileBrowser.parentPath, {
      sessionId: requireBoundFileSessionId(),
    });
  }

  async function loadFileBrowser(targetPath, { sessionId } = {}) {
    const effectiveSessionId = sessionId || requireActiveSessionId();
    state.fileBrowser.loading = true;
    state.fileBrowser.statusMessage = '正在加载目录...';
    if (targetPath) {
      state.fileBrowser.currentPath = targetPath;
    }
    renderFileBrowser();

    try {
      const params = new URLSearchParams({
        path: targetPath || getPreferredFilePath(effectiveSessionId),
        sessionId: effectiveSessionId,
      });
      const response = await api(`/api/files?${params.toString()}`);
      state.fileBrowser.currentPath = response.currentPath;
      state.fileBrowser.entries = response.entries || [];
      state.fileBrowser.loading = false;
      state.fileBrowser.parentPath = response.parentPath;
      state.fileBrowser.rootPath = response.rootPath || '';
      state.fileBrowser.selectedEntryKey = '';
      state.fileBrowser.sessionId = effectiveSessionId;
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
    if (!state.fileBrowser.sessionId) {
      elements.fileBrowserStatus.textContent = '请先打开终端，再使用文件模式。';
      elements.fileList.innerHTML = '<div class="empty-state"><p>文件模式依附于当前终端会话。</p></div>';
      return;
    }

    if (state.fileBrowser.loading) {
      elements.fileBrowserStatus.textContent = '正在加载目录...';
    } else if (state.fileBrowser.uploadBusy) {
      elements.fileBrowserStatus.textContent = state.fileBrowser.statusMessage || '正在上传文件...';
    } else if (state.fileBrowser.statusMessage) {
      elements.fileBrowserStatus.textContent = state.fileBrowser.statusMessage;
    } else {
      elements.fileBrowserStatus.textContent = `${state.fileBrowser.currentPath} · 工作目录根 ${state.fileBrowser.rootPath || '—'} · ${state.fileBrowser.entries.length} 项`;
    }

    elements.fileList.innerHTML = '';
    if (state.fileBrowser.loading) {
      elements.fileList.innerHTML = '<div class="empty-state"><p>正在读取目录...</p></div>';
      return;
    }

    for (const entry of buildDisplayEntries()) {
      const row = document.createElement('article');
      row.className = [
        'file-row',
        entry.type === 'directory' ? 'directory-row' : '',
        entry.special ? 'special-row' : '',
        entry.disabled ? 'disabled-row' : '',
        state.fileBrowser.selectedEntryKey === getEntrySelectionKey(entry) ? 'selected' : '',
      ].filter(Boolean).join(' ');
      row.dataset.path = entry.path;
      row.dataset.type = entry.type;
      row.innerHTML = `
        <div class="file-name-cell">
          <span class="file-icon">${getEntryIcon(entry)}</span>
          <div>
            <span class="file-name">${escapeHtml(entry.name)}</span>
          </div>
        </div>
        <div class="file-kind">${escapeHtml(entry.kindLabel || (entry.type === 'directory' ? '文件夹' : '文件'))}</div>
        <div class="file-meta">${entry.type === 'directory' || entry.size === null ? '—' : formatBytes(entry.size)}</div>
        <div class="file-meta">${entry.modifiedAt ? formatDateTime(entry.modifiedAt) : '—'}</div>
      `;

      row.addEventListener('click', () => {
        state.fileBrowser.selectedEntryKey = getEntrySelectionKey(entry);
        renderFileBrowser();
      });

      row.addEventListener('dblclick', () => {
        state.fileBrowser.selectedEntryKey = getEntrySelectionKey(entry);
        handleEntryOpen(entry).catch((error) => window.alert(error.message));
      });

      row.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        state.fileBrowser.selectedEntryKey = getEntrySelectionKey(entry);
        renderFileBrowser();
        showContextMenu(event.clientX, event.clientY, buildEntryContextMenuItems(entry));
      });

      elements.fileList.append(row);
    }
  }

  function handleFileListContextMenu(event) {
    if (event.target.closest('.file-row')) {
      return;
    }
    event.preventDefault();
    state.fileBrowser.selectedEntryKey = '';
    renderFileBrowser();
    showContextMenu(event.clientX, event.clientY, buildPanelContextMenuItems());
  }

  function handleFilePanelContextMenu(event) {
    if (event.target.closest('.file-row')) {
      return;
    }
    event.preventDefault();
    state.fileBrowser.selectedEntryKey = '';
    renderFileBrowser();
    showContextMenu(event.clientX, event.clientY, buildPanelContextMenuItems());
  }

  function buildPanelContextMenuItems() {
    const boundSession = getBoundFileSession();
    return [
      {
        label: '刷新文件夹',
        action: () => refreshFileBrowser().catch((error) => window.alert(error.message)),
      },
      {
        label: '打开上一级',
        disabled: !state.fileBrowser.parentPath,
        action: () => navigateToParentDirectory().catch((error) => window.alert(error.message)),
      },
      { separator: true },
      {
        label: '上传文件',
        disabled: !hasBoundFileSessionPermission('files.upload'),
        action: () => triggerFileUpload(),
      },
      {
        label: 'VS Code 打开',
        disabled: !canUseEditor(boundSession),
        action: () => openInEditor({
          path: state.fileBrowser.currentPath,
          targetType: 'directory',
        }).catch((error) => window.alert(error.message)),
      },
      {
        label: '关闭 VS Code',
        disabled: !canUseEditor(boundSession) || !boundSession?.editorOpen,
        action: () => closeEditorForCurrentSession().catch((error) => window.alert(error.message)),
      },
    ];
  }

  function buildEntryContextMenuItems(entry) {
    if (entry.special === 'current') {
      return buildPanelContextMenuItems();
    }

    if (entry.special === 'parent') {
      return [
        {
          label: '打开上一级',
          disabled: !entry.path,
          action: () => handleEntryOpen(entry).catch((error) => window.alert(error.message)),
        },
        {
          label: 'VS Code 打开',
          disabled: !entry.path || !canUseEditor(getBoundFileSession()),
          action: () => openInEditor({
            path: entry.path,
            targetType: 'directory',
          }).catch((error) => window.alert(error.message)),
        },
        { separator: true },
        {
          label: '刷新文件夹',
          action: () => refreshFileBrowser().catch((error) => window.alert(error.message)),
        },
      ];
    }

    const items = [];
    if (entry.type === 'directory') {
      items.push({
        label: '打开文件夹',
        action: () => handleEntryOpen(entry).catch((error) => window.alert(error.message)),
      });
      items.push({
        label: 'VS Code 打开',
        disabled: !canUseEditor(getBoundFileSession()),
        action: () => openInEditor({
          path: entry.path,
          targetType: 'directory',
        }).catch((error) => window.alert(error.message)),
      });
    } else {
      items.push({
        label: '下载文件',
        disabled: !hasBoundFileSessionPermission('files.download'),
        action: () => downloadFile(entry),
      });
      items.push({
        label: 'VS Code 打开',
        disabled: !canUseEditor(getBoundFileSession()),
        action: () => openInEditor({
          path: entry.path,
          targetType: 'file',
        }).catch((error) => window.alert(error.message)),
      });
    }

    items.push(
      { separator: true },
      {
        label: '修改文件名',
        disabled: !hasBoundFileSessionPermission('files.rename'),
        action: () => renameEntry(entry).catch((error) => window.alert(error.message)),
      },
      {
        label: '删除',
        disabled: !hasBoundFileSessionPermission('files.delete'),
        action: () => deleteEntry(entry).catch((error) => window.alert(error.message)),
      },
      { separator: true },
      {
        label: '刷新文件夹',
        action: () => refreshFileBrowser().catch((error) => window.alert(error.message)),
      },
      {
        label: '打开上一级',
        disabled: !state.fileBrowser.parentPath,
        action: () => navigateToParentDirectory().catch((error) => window.alert(error.message)),
      },
    );

    return items;
  }

  function showContextMenu(x, y, items) {
    state.contextMenu = {
      items,
      visible: true,
      x,
      y,
    };
    renderContextMenu();
  }

  function renderContextMenu() {
    const { items, visible, x, y } = state.contextMenu;
    if (!visible) {
      elements.contextMenu.classList.add('hidden');
      elements.contextMenu.innerHTML = '';
      return;
    }

    elements.contextMenu.innerHTML = '';
    for (const item of items) {
      if (item.separator) {
        const separator = document.createElement('div');
        separator.className = 'context-menu-separator';
        elements.contextMenu.append(separator);
        continue;
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = item.label;
      button.disabled = Boolean(item.disabled);
      button.addEventListener('click', () => {
        hideContextMenu();
        item.action?.();
      });
      elements.contextMenu.append(button);
    }

    elements.contextMenu.classList.remove('hidden');
    const menuWidth = elements.contextMenu.offsetWidth;
    const menuHeight = elements.contextMenu.offsetHeight;
    const boundedLeft = Math.max(12, Math.min(x, window.innerWidth - menuWidth - 12));
    const boundedTop = Math.max(12, Math.min(y, window.innerHeight - menuHeight - 12));
    elements.contextMenu.style.left = `${boundedLeft}px`;
    elements.contextMenu.style.top = `${boundedTop}px`;
  }

  function hideContextMenu() {
    state.contextMenu.visible = false;
    renderContextMenu();
  }

  function handleDocumentClick(event) {
    if (!state.contextMenu.visible) {
      return;
    }
    if (event.target.closest('#context-menu')) {
      return;
    }
    hideContextMenu();
  }

  function handleWindowKeydown(event) {
    if (event.key === 'Escape' && state.contextMenu.visible) {
      hideContextMenu();
    }
  }

  function triggerFileUpload() {
    if (!hasBoundFileSessionPermission('files.upload')) {
      window.alert('当前账号没有上传文件的权限');
      return;
    }
    elements.fileUploadInput.click();
  }

  function buildDisplayEntries() {
    return [
      {
        kindLabel: '当前目录',
        modifiedAt: null,
        name: '.',
        path: state.fileBrowser.currentPath,
        special: 'current',
        type: 'directory',
      },
      {
        disabled: !state.fileBrowser.parentPath,
        kindLabel: '上一级',
        modifiedAt: null,
        name: '..',
        path: state.fileBrowser.parentPath || '',
        special: 'parent',
        type: 'directory',
      },
      ...state.fileBrowser.entries,
    ];
  }

  async function handleEntryOpen(entry) {
    if (entry.special === 'current') {
      await refreshFileBrowser();
      return;
    }

    if (entry.special === 'parent') {
      if (!entry.path) {
        return;
      }
      await navigateToParentDirectory();
      return;
    }

    if (entry.type === 'directory') {
      await loadFileBrowser(entry.path, {
        sessionId: requireBoundFileSessionId(),
      });
    }
  }

  function getEntrySelectionKey(entry) {
    return entry.special ? `special:${entry.special}` : entry.path;
  }

  function getEntryIcon(entry) {
    if (entry.special === 'current') {
      return '◦';
    }
    if (entry.special === 'parent') {
      return '↰';
    }
    return entry.type === 'directory' ? '▸' : '•';
  }

  async function handleFileUploadSelected(event) {
    requireSessionPermission(getBoundFileSession(), 'files.upload', '当前账号没有上传文件的权限');
    const files = [...(event.target.files || [])];
    if (files.length === 0) {
      return;
    }

    const sessionId = requireBoundFileSessionId();
    const targetDirectory = state.fileBrowser.currentPath || getPreferredFilePath(sessionId);
    state.fileBrowser.uploadBusy = true;
    state.fileBrowser.statusMessage = `正在上传 ${files.length} 个文件...`;
    renderFileBrowser();

    try {
      for (const file of files) {
        await uploadFile(targetDirectory, file, sessionId);
      }
      state.fileBrowser.statusMessage = `已上传 ${files.length} 个文件`;
      await loadFileBrowser(targetDirectory, { sessionId });
    } catch (error) {
      state.fileBrowser.statusMessage = error.message;
      throw error;
    } finally {
      state.fileBrowser.uploadBusy = false;
      elements.fileUploadInput.value = '';
      renderFileBrowser();
    }
  }

  async function uploadFile(directoryPath, file, sessionId) {
    const params = new URLSearchParams({
      name: file.name,
      path: directoryPath,
      sessionId,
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

  async function renameEntry(entry) {
    requireSessionPermission(getBoundFileSession(), 'files.rename', '当前账号没有重命名文件的权限');
    const nextName = window.prompt('输入新的文件名', entry.name);
    if (!nextName || nextName === entry.name) {
      return;
    }

    await api('/api/files/rename', {
      method: 'PATCH',
      body: JSON.stringify({
        nextName,
        path: entry.path,
        sessionId: requireBoundFileSessionId(),
      }),
    });

    await refreshFileBrowser();
  }

  async function deleteEntry(entry) {
    requireSessionPermission(getBoundFileSession(), 'files.delete', '当前账号没有删除文件的权限');
    if (!window.confirm(`确定删除 ${entry.name} 吗？`)) {
      return;
    }

    const params = new URLSearchParams({
      path: entry.path,
      sessionId: requireBoundFileSessionId(),
    });
    await api(`/api/files?${params.toString()}`, {
      method: 'DELETE',
    });

    await refreshFileBrowser();
  }

  function downloadFile(entry) {
    requireSessionPermission(getBoundFileSession(), 'files.download', '当前账号没有下载文件的权限');
    const params = new URLSearchParams({
      path: entry.path,
      sessionId: requireBoundFileSessionId(),
    });
    const link = document.createElement('a');
    link.href = `/api/files/download?${params.toString()}`;
    link.setAttribute('download', entry.name);
    document.body.append(link);
    link.click();
    link.remove();
  }

  async function openInEditor({ path: targetPath, targetType }) {
    const sessionId = requireBoundFileSessionId();
    requireSessionPermission(getSessionById(sessionId), 'terminal.editor', '当前账号没有使用 VS Code 的权限');
    const result = await api(`/api/editor/sessions/${sessionId}/open`, {
      method: 'POST',
      body: JSON.stringify({
        path: targetPath,
        targetType,
      }),
    });

    const editorWindow = openEditorWindow(sessionId, result.url);
    if (!editorWindow) {
      window.alert(`VS Code 无法自动打开。\n请手动访问：${result.url}`);
    }
    await loadSessions();
  }

  async function closeEditorForCurrentSession() {
    const sessionId = requireBoundFileSessionId();
    await closeEditorForSession(sessionId, {
      closeWindow: true,
      showAlert: true,
    });
  }

  async function closeEditorForSession(sessionId, { closeWindow = true, showAlert = false } = {}) {
    requireSessionPermission(getSessionById(sessionId), 'terminal.editor', '当前账号没有使用 VS Code 的权限');
    await api(`/api/editor/sessions/${sessionId}/close`, {
      method: 'POST',
    });
    clearEditorWindowTracking(sessionId, { closeWindow });
    await loadSessions();
    if (showAlert) {
      window.alert('VS Code 会话已关闭');
    }
  }

  function openEditorWindow(sessionId, url) {
    const tracked = state.editorWindows.get(sessionId);
    const editorWindow = tracked?.windowRef && !tracked.windowRef.closed
      ? tracked.windowRef
      : window.open('', `rda-editor-${sessionId}`);

    if (!editorWindow) {
      return null;
    }

    try {
      editorWindow.location = url;
    } catch (error) {
      editorWindow.location.href = url;
    }

    editorWindow.focus();
    trackEditorWindow(sessionId, editorWindow);
    return editorWindow;
  }

  function trackEditorWindow(sessionId, windowRef) {
    clearEditorWindowTracking(sessionId);
    const pollTimer = window.setInterval(() => {
      if (!windowRef.closed) {
        return;
      }

      clearEditorWindowTracking(sessionId);
      api(`/api/editor/sessions/${sessionId}/close`, {
        method: 'POST',
      }).catch(() => {});
    }, 1200);

    state.editorWindows.set(sessionId, {
      pollTimer,
      windowRef,
    });
  }

  function clearEditorWindowTracking(sessionId, { closeWindow = false } = {}) {
    const tracked = state.editorWindows.get(sessionId);
    if (!tracked) {
      return;
    }

    window.clearInterval(tracked.pollTimer);
    state.editorWindows.delete(sessionId);
    if (closeWindow && tracked.windowRef && !tracked.windowRef.closed) {
      try {
        tracked.windowRef.close();
      } catch (error) {
        // Ignore window close failures for cross-origin tabs.
      }
    }
  }

  function requireActiveSessionId() {
    if (!state.activeSessionId) {
      throw new Error('请先打开终端会话');
    }
    return state.activeSessionId;
  }

  function requireBoundFileSessionId() {
    if (!state.fileBrowser.sessionId) {
      throw new Error('文件模式未绑定终端会话');
    }
    return state.fileBrowser.sessionId;
  }

  function getPreferredFilePath(sessionId = state.activeSessionId) {
    const session = state.sessions.find((item) => item.id === sessionId);
    return session?.cwd || state.runtime?.defaultWorkdir || '/';
  }

  function syncFileBrowserAfterSessionChange() {
    if (!state.fileBrowser.sessionId) {
      return;
    }

    const session = state.sessions.find((item) => item.id === state.fileBrowser.sessionId);
    if (!session || ['EXITED', 'ERROR'].includes(session.status)) {
      handleSessionEnded(state.fileBrowser.sessionId);
    }
  }

  function handleSessionEnded(sessionId) {
    closeBoundFileBrowser(sessionId);
    clearEditorWindowTracking(sessionId, { closeWindow: true });
  }

  function closeBoundFileBrowser(sessionId) {
    if (state.fileBrowser.sessionId !== sessionId) {
      return;
    }

    resetFileBrowser({ preserveMessage: false });
    state.workspaceMode = 'terminal';
    renderWorkspaceMode();
    persistWorkspaceState();
  }

  function resetFileBrowser({ preserveMessage = false } = {}) {
    state.fileBrowser.currentPath = '';
    state.fileBrowser.entries = [];
    state.fileBrowser.loading = false;
    state.fileBrowser.parentPath = null;
    state.fileBrowser.rootPath = '';
    state.fileBrowser.selectedEntryKey = '';
    state.fileBrowser.sessionId = null;
    state.fileBrowser.uploadBusy = false;
    if (!preserveMessage) {
      state.fileBrowser.statusMessage = '';
    }
    renderFileBrowser();
  }

  function getBoundFileSession() {
    return state.sessions.find((item) => item.id === state.fileBrowser.sessionId) || null;
  }

  function getSessionById(sessionId) {
    return state.sessions.find((item) => item.id === sessionId) || null;
  }

  function getActiveSessionRecord() {
    return getSessionById(state.activeSessionId);
  }

  function hasClientPermission(permissionKey) {
    return Boolean(state.me?.permissions?.[permissionKey]);
  }

  function hasSessionPermission(session, permissionKey) {
    if (!session) {
      return false;
    }
    return hasClientPermission(permissionKey) && Boolean(session.access?.permissions?.[permissionKey]);
  }

  function hasActiveSessionPermission(permissionKey) {
    return hasSessionPermission(getActiveSessionRecord(), permissionKey);
  }

  function hasBoundFileSessionPermission(permissionKey) {
    return hasSessionPermission(getBoundFileSession(), permissionKey);
  }

  function requireClientPermission(permissionKey, message) {
    if (!hasClientPermission(permissionKey)) {
      throw new Error(message || '当前账号没有执行该操作的权限');
    }
  }

  function requireSessionPermission(session, permissionKey, message) {
    requireClientPermission(permissionKey, message);
    if (hasSessionPermission(session, permissionKey)) {
      return;
    }
    throw new Error(message || '当前账号没有执行该操作的权限');
  }

  function canOpenSession(session) {
    if (!session) {
      return false;
    }
    if (['EXITED', 'ERROR'].includes(session.status)) {
      return hasClientPermission('terminal.create') && Boolean(session.access?.permissions?.['terminal.configure']);
    }
    return hasSessionPermission(session, 'terminal.connect');
  }

  function canUseEditor(session = getBoundFileSession() || getActiveSessionRecord()) {
    return Boolean(state.runtime?.editor?.available) && hasSessionPermission(session, 'terminal.editor');
  }

  function globalPermissionFieldName(permissionKey) {
    return `global:${permissionKey}`;
  }

  function terminalAccessFieldName(sessionId, permissionKey) {
    return `access:${sessionId}:${permissionKey}`;
  }

  async function refreshCurrentUser() {
    const response = await api('/api/me');
    state.me = response.user;
    state.runtime = response.runtime;
    renderWorkspaceCapabilities();
    renderWorkspaceMode();
    renderSessions();
    if (state.settings.activeTab === 'permissions' && canManagePermissions()) {
      await ensureTerminalAccessLoaded({ force: true });
    }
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
      return new Date(value).toLocaleString('zh-CN', { hour12: false });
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

  async function openSettingsModal(initialTab = state.settings.activeTab || 'overview') {
    state.settings.activeTab = initialTab;
    elements.passwordError.textContent = '';
    renderSettingsModal();
    elements.settingsModal.showModal();
    if (settingsTabNeedsUserLoad(initialTab)) {
      await ensureSettingsUsersLoaded();
    }
    focusSettingsTab(initialTab);
  }

  function closeSettingsModal() {
    elements.passwordError.textContent = '';
    if (elements.settingsModal.open) {
      elements.settingsModal.close();
    }
  }

  async function switchSettingsTab(tab) {
    state.settings.activeTab = tab;
    renderSettingsModal();
    if (settingsTabNeedsUserLoad(tab)) {
      await ensureSettingsUsersLoaded();
    }
    focusSettingsTab(tab);
  }

  function focusSettingsTab(tab) {
    if (tab === 'overview') {
      window.setTimeout(() => elements.settingsCloseTop.focus(), 0);
      return;
    }
    if (tab === 'password') {
      window.setTimeout(() => elements.passwordCurrent.focus(), 0);
      return;
    }
    if (tab === 'users') {
      window.setTimeout(() => elements.userCreateUsername.focus(), 0);
      return;
    }
    window.setTimeout(() => elements.permissionsUserSelect.focus(), 0);
  }

  function settingsTabNeedsUserLoad(tab) {
    return tab === 'users' || tab === 'permissions';
  }

  async function ensureSettingsUsersLoaded({ force = false } = {}) {
    if (!canManageUsers() && !canManagePermissions()) {
      renderSettingsModal();
      return;
    }
    if (!force && (state.settings.usersLoaded || state.settings.loadingUsers)) {
      renderSettingsModal();
      return;
    }

    state.settings.loadingUsers = true;
    renderSettingsModal();
    try {
      const response = await api('/api/admin/users');
      state.settings.users = response.users || [];
      state.settings.usersLoaded = true;
      if (!state.settings.users.some((user) => String(user.id) === String(state.settings.selectedUserId))) {
        state.settings.selectedUserId = String(state.settings.users.find((user) => user.id === state.me?.id)?.id || state.settings.users[0]?.id || '');
      }
    } finally {
      state.settings.loadingUsers = false;
      renderSettingsModal();
    }

    if (state.settings.activeTab === 'permissions') {
      await ensureTerminalAccessLoaded({ force: true });
    }
  }

  async function ensureTerminalAccessLoaded({ force = false } = {}) {
    if (state.settings.activeTab !== 'permissions' || !canManagePermissions()) {
      state.settings.terminalAccessSessions = [];
      state.settings.terminalAccessLoadedUserId = '';
      renderSettingsModal();
      return;
    }

    const targetUserId = String(state.settings.selectedUserId || '');
    if (!targetUserId) {
      state.settings.terminalAccessSessions = [];
      state.settings.terminalAccessLoadedUserId = '';
      renderSettingsModal();
      return;
    }

    if (!force && !state.settings.terminalAccessLoading && state.settings.terminalAccessLoadedUserId === targetUserId) {
      renderSettingsModal();
      return;
    }

    state.settings.terminalAccessLoading = true;
    renderSettingsModal();
    try {
      const response = await api(`/api/admin/terminal-access?userId=${encodeURIComponent(targetUserId)}`);
      state.settings.terminalAccessSessions = response.sessions || [];
      state.settings.terminalAccessLoadedUserId = targetUserId;
    } finally {
      state.settings.terminalAccessLoading = false;
      renderSettingsModal();
    }
  }

  function renderSettingsModal() {
    for (const button of elements.settingsTabs) {
      button.classList.toggle('active', button.dataset.settingsTab === state.settings.activeTab);
    }

    for (const [tab, page] of Object.entries(elements.settingsPages)) {
      page.classList.toggle('hidden', tab !== state.settings.activeTab);
    }

    renderSettingsOverview();
    renderUserManagement();
    renderPermissionManagement();
  }

  function renderSettingsOverview() {
    const runtimeCards = [
      {
        title: '当前账号',
        description: `${state.me?.username || '—'} · ${state.me?.role || '—'} · ${Object.values(state.me?.permissions || {}).filter(Boolean).length} 项权限启用`,
      },
      {
        title: '工作目录边界',
        description: `默认工作目录 ${state.runtime?.defaultWorkdir || '—'}。终端、文件模式和 VS Code 都被限制在当前会话工作目录根内。`,
      },
      {
        title: '终端运行时',
        description: state.runtime?.tmuxAvailable
          ? `tmux 已可用，默认 shell 为 ${state.runtime.defaultShell || '—'}。`
          : 'tmux 当前不可用。',
      },
      {
        title: '编辑器代理',
        description: state.runtime?.editor?.available
          ? 'code-server 已接通，并通过同端口代理复用工作台登录态。'
          : `code-server 未接通：${state.runtime?.editor?.reason || '当前宿主机不可用'}`,
      },
    ];

    const capabilityCards = [
      '浏览器终端支持中文输入、断线重连和多终端标签页。',
      '文件模式支持类 Finder 列表浏览、右键下载、删除、重命名和 VS Code 打开。',
      '系统配置集中承载修改密码、用户配置和权限配置。',
      'macOS 当前启用了工作目录沙箱，`cd ..` 超出根目录时会被立即拉回并拒绝。',
    ];

    elements.settingsOverviewRuntime.innerHTML = runtimeCards
      .map((card) => `
        <article class="overview-card">
          <strong>${escapeHtml(card.title)}</strong>
          <span>${escapeHtml(card.description)}</span>
        </article>
      `)
      .join('');

    elements.settingsOverviewCapabilities.innerHTML = capabilityCards
      .map((description, index) => `
        <article class="overview-card">
          <strong>${escapeHtml(`能力 ${index + 1}`)}</strong>
          <span>${escapeHtml(description)}</span>
        </article>
      `)
      .join('');
  }

  function renderUserManagement() {
    const canEditUsers = canManageUsers();
    const users = state.settings.users;
    const selectedUser = users.find((user) => String(user.id) === String(state.settings.selectedUserId)) || null;

    elements.userCreateUsername.disabled = !canEditUsers;
    elements.userCreateRole.disabled = !canEditUsers;
    elements.userCreatePassword.disabled = !canEditUsers;
    elements.userCreateSubmit.disabled = !canEditUsers;
    elements.userEditUsername.disabled = !canEditUsers || !selectedUser;
    elements.userEditRole.disabled = !canEditUsers || !selectedUser;
    elements.userEditPassword.disabled = !canEditUsers || !selectedUser;
    elements.userEditSubmit.disabled = !canEditUsers || !selectedUser;

    if (!canEditUsers) {
      elements.userManagementStatus.textContent = '当前账号没有用户配置权限';
    } else if (state.settings.loadingUsers) {
      elements.userManagementStatus.textContent = '正在加载用户...';
    } else {
      elements.userManagementStatus.textContent = state.settings.userStatusMessage;
    }

    elements.userList.innerHTML = '';
    if (users.length === 0) {
      elements.userList.innerHTML = '<p class="session-meta">当前没有可配置用户。</p>';
    } else {
      for (const user of users) {
        const row = document.createElement('article');
        row.className = 'settings-user-row';
        const copy = document.createElement('div');
        copy.className = 'settings-user-copy';
        copy.innerHTML = `
          <strong>${escapeHtml(user.username)}</strong>
          <span>${escapeHtml(user.role)} · ${Object.values(user.permissions || {}).filter(Boolean).length} 项权限</span>
        `;

        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'secondary';
        action.textContent = String(user.id) === String(state.settings.selectedUserId) ? '已选中' : '编辑';
        action.disabled = !canEditUsers && !canManagePermissions();
        action.addEventListener('click', () => {
          state.settings.selectedUserId = String(user.id);
          state.settings.userEditStatusMessage = '';
          state.settings.permissionStatusMessage = '';
          renderSettingsModal();
        });

        row.append(copy, action);
        elements.userList.append(row);
      }
    }

    if (selectedUser) {
      elements.userEditId.value = selectedUser.id;
      elements.userEditUsername.value = selectedUser.username;
      elements.userEditRole.value = selectedUser.role;
      if (!state.settings.userEditStatusMessage) {
        elements.userEditStatus.textContent = `正在编辑 ${selectedUser.username}`;
      } else {
        elements.userEditStatus.textContent = state.settings.userEditStatusMessage;
      }
    } else {
      elements.userEditId.value = '';
      elements.userEditUsername.value = '';
      elements.userEditRole.value = 'member';
      elements.userEditStatus.textContent = canEditUsers ? '请选择一个用户后再编辑' : '当前账号没有用户配置权限';
    }
  }

  function renderPermissionManagement() {
    const canEditPermissions = canManagePermissions();
    const users = state.settings.users;
    const catalog = state.runtime?.permissionCatalog || [];

    elements.permissionsUserSelect.disabled = !canEditPermissions || users.length === 0;
    elements.permissionSave.disabled = !canEditPermissions || users.length === 0;
    elements.permissionGrid.innerHTML = '';
    elements.terminalAccessGrid.innerHTML = '';
    elements.permissionsUserSelect.innerHTML = users
      .map((user) => `<option value="${escapeHtml(String(user.id))}">${escapeHtml(user.username)} (${escapeHtml(user.role)})</option>`)
      .join('');

    if (state.settings.selectedUserId) {
      elements.permissionsUserSelect.value = String(state.settings.selectedUserId);
    }

    elements.permissionsUserSelect.onchange = () => {
      state.settings.selectedUserId = elements.permissionsUserSelect.value;
      state.settings.permissionStatusMessage = '';
      state.settings.terminalAccessLoadedUserId = '';
      ensureTerminalAccessLoaded({ force: true }).catch((error) => {
        state.settings.permissionStatusMessage = error.message;
        renderSettingsModal();
      });
    };

    if (!canEditPermissions) {
      elements.permissionManagementStatus.textContent = '当前账号没有权限配置权限';
      return;
    }

    if (state.settings.loadingUsers) {
      elements.permissionManagementStatus.textContent = '正在加载用户...';
      return;
    }

    elements.permissionManagementStatus.textContent = state.settings.terminalAccessLoading
      ? '正在加载终端访问授权...'
      : state.settings.permissionStatusMessage;

    const selectedUser = users.find((user) => String(user.id) === String(state.settings.selectedUserId));
    if (!selectedUser) {
      elements.permissionGrid.innerHTML = '<p class="session-meta">请选择一个用户。</p>';
      return;
    }

    for (const category of ['terminal', 'files', 'system']) {
      const group = document.createElement('section');
      group.className = 'permission-group';
      const title = document.createElement('h4');
      title.textContent = category === 'terminal' ? '终端权限' : category === 'files' ? '文件权限' : '系统权限';
      const list = document.createElement('div');
      list.className = 'permission-list';

      for (const definition of catalog.filter((item) => item.category === category)) {
        const row = document.createElement('label');
        row.className = 'permission-row';
        row.innerHTML = `
          <input type="checkbox" name="${escapeHtml(globalPermissionFieldName(definition.key))}" ${selectedUser.permissions?.[definition.key] ? 'checked' : ''}>
          <div>
            <strong>${escapeHtml(definition.label)}</strong>
            <span>${escapeHtml(definition.description)}</span>
          </div>
        `;
        list.append(row);
      }

      group.append(title, list);
      elements.permissionGrid.append(group);
    }

    renderTerminalAccessGrid(selectedUser);
  }

  function renderTerminalAccessGrid(selectedUser) {
    const sessions = state.settings.terminalAccessSessions || [];
    const accessCatalog = state.runtime?.terminalAccessCatalog || [];
    elements.terminalAccessGrid.innerHTML = '';

    const intro = document.createElement('p');
    intro.className = 'session-meta';
    intro.textContent = '终端共享按终端逐项授权。全局权限决定功能上限，这里的终端级权限决定该用户能操作哪些终端与文件。';
    elements.terminalAccessGrid.append(intro);

    if (state.settings.terminalAccessLoading) {
      const loading = document.createElement('p');
      loading.className = 'session-meta';
      loading.textContent = '正在加载终端访问授权...';
      elements.terminalAccessGrid.append(loading);
      return;
    }

    if (sessions.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'session-meta';
      empty.textContent = '当前没有可配置终端。';
      elements.terminalAccessGrid.append(empty);
      return;
    }

    for (const session of sessions) {
      const card = document.createElement('article');
      card.className = 'terminal-access-card';

      const header = document.createElement('div');
      header.className = 'terminal-access-header';
      header.innerHTML = `
        <div>
          <strong>${escapeHtml(session.displayName)}</strong>
          <span>${escapeHtml(session.status)} · 所有者 ${escapeHtml(session.ownerUsername || '—')}</span>
        </div>
        <span class="terminal-access-cwd">${escapeHtml(session.cwd)}</span>
      `;

      const body = document.createElement('div');
      body.className = 'terminal-access-body';

      if (session.access?.isOwner) {
        const ownerNote = document.createElement('p');
        ownerNote.className = 'session-meta';
        ownerNote.textContent = `${selectedUser.username} 是该终端所有者，终端级明细权限默认视为全部可用。`;
        body.append(ownerNote);
      } else {
        for (const category of ['terminal', 'files']) {
          const group = document.createElement('section');
          group.className = 'terminal-access-group';
          const title = document.createElement('h4');
          title.textContent = category === 'terminal' ? '终端权限' : '文件权限';
          const list = document.createElement('div');
          list.className = 'terminal-access-list';

          for (const definition of accessCatalog.filter((item) => item.category === category)) {
            const row = document.createElement('label');
            row.className = 'terminal-access-row';
            row.innerHTML = `
              <input
                type="checkbox"
                name="${escapeHtml(terminalAccessFieldName(session.id, definition.key))}"
                ${session.access?.permissions?.[definition.key] ? 'checked' : ''}
              >
              <span>${escapeHtml(definition.label)}</span>
            `;
            list.append(row);
          }

          group.append(title, list);
          body.append(group);
        }
      }

      card.append(header, body);
      elements.terminalAccessGrid.append(card);
    }
  }

  async function submitUserCreateForm(event) {
    event.preventDefault();
    requireClientPermission('system.manageUsers', '当前账号没有用户配置权限');
    state.settings.userStatusMessage = '';
    const body = {
      password: elements.userCreatePassword.value,
      role: elements.userCreateRole.value,
      username: elements.userCreateUsername.value.trim(),
    };
    const response = await api('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    state.settings.userStatusMessage = `已添加用户 ${response.user.username}`;
    elements.userCreateForm.reset();
    elements.userCreateRole.value = 'member';
    await ensureSettingsUsersLoaded({ force: true });
  }

  async function submitUserEditForm(event) {
    event.preventDefault();
    requireClientPermission('system.manageUsers', '当前账号没有用户配置权限');
    const targetId = elements.userEditId.value;
    if (!targetId) {
      state.settings.userEditStatusMessage = '请选择一个用户';
      renderSettingsModal();
      return;
    }

    const body = {
      password: elements.userEditPassword.value.trim(),
      role: elements.userEditRole.value,
      username: elements.userEditUsername.value.trim(),
    };
    await api(`/api/admin/users/${targetId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    state.settings.userEditPassword.value = '';
    state.settings.userEditStatusMessage = '用户信息已更新';
    await ensureSettingsUsersLoaded({ force: true });
    await refreshCurrentUser();
  }

  async function submitPermissionForm(event) {
    event.preventDefault();
    requireClientPermission('system.managePermissions', '当前账号没有权限配置权限');
    const targetId = elements.permissionsUserSelect.value;
    if (!targetId) {
      state.settings.permissionStatusMessage = '请选择一个用户';
      renderSettingsModal();
      return;
    }

    const permissions = {};
    for (const definition of state.runtime?.permissionCatalog || []) {
      permissions[definition.key] = Boolean(elements.permissionForm.elements[globalPermissionFieldName(definition.key)]?.checked);
    }

    await api(`/api/admin/users/${targetId}/permissions`, {
      method: 'PATCH',
      body: JSON.stringify({ permissions }),
    });
    const grants = (state.settings.terminalAccessSessions || []).map((session) => {
      const sessionPermissions = {};
      for (const definition of state.runtime?.terminalAccessCatalog || []) {
        sessionPermissions[definition.key] = Boolean(
          elements.permissionForm.elements[terminalAccessFieldName(session.id, definition.key)]?.checked,
        );
      }
      return {
        permissions: sessionPermissions,
        sessionId: session.id,
      };
    });

    await api(`/api/admin/users/${targetId}/terminal-access`, {
      method: 'PATCH',
      body: JSON.stringify({ grants }),
    });
    state.settings.permissionStatusMessage = '全局权限和终端访问授权已更新';
    await ensureSettingsUsersLoaded({ force: true });
    await ensureTerminalAccessLoaded({ force: true });
    await refreshCurrentUser();
  }

  function canManageUsers() {
    return hasClientPermission('system.manageUsers');
  }

  function canManagePermissions() {
    return hasClientPermission('system.managePermissions');
  }
})();
