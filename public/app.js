(() => {
  const APP_BASE_PATH = inferBasePath(window.location.pathname);
  const STARTUP_PRESETS = {
    blank: () => '',
    'codex-dev': ({ displayName }) => ({
      startupCommand: `echo "${escapeShellDoubleQuotes(displayName || '终端名称')}"\ncodex -a never -s danger-full-access`,
    }),
  };
  const USER_PAGE_SIZE = 10;

  const state = {
    activeSessionId: null,
    configDialogResolver: null,
    contextMenu: {
      items: [],
      visible: false,
      x: 0,
      y: 0,
    },
    dialogResolver: null,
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
    lastTerminalSessionId: null,
    pendingUploadRequest: null,
    runtime: null,
    sessionOrder: [],
    sessionSearchQuery: '',
    sessions: [],
    settings: {
      activeTab: 'overview',
      auditLogs: [],
      auditQuery: '',
      auditStatusMessage: '',
      auditLoading: false,
      configBundleReview: null,
      configTransferStatus: '',
      exportSessionIds: [],
      forceProfileUpdate: false,
      loadingUsers: false,
      permissionStatusMessage: '',
      roleStatusMessage: '',
      roles: [],
      rolesLoaded: false,
      selectedPermissionUserIds: [],
      selectedRoleKey: '',
      selectedUserId: '',
      systemStatusMessage: '',
      terminalAccessLoadedUserId: '',
      terminalAccessLoading: false,
      terminalAccessSessions: [],
      permissionUserQuery: '',
      userPage: 1,
      userSearchQuery: '',
      userStatusMessage: '',
      users: [],
      usersLoaded: false,
    },
    sidebarCollapsed: false,
    tabs: new Map(),
    workspaceMode: 'terminal',
  };

  const elements = {
    appDialogCancel: document.querySelector('#app-dialog-cancel'),
    appDialogConfirm: document.querySelector('#app-dialog-confirm'),
    appDialogError: document.querySelector('#app-dialog-error'),
    appDialogForm: document.querySelector('#app-dialog-form'),
    appDialogInput: document.querySelector('#app-dialog-input'),
    appDialogInputLabel: document.querySelector('#app-dialog-input-label'),
    appDialogInputShell: document.querySelector('#app-dialog-input-shell'),
    appDialogKicker: document.querySelector('#app-dialog-kicker'),
    appDialogMessage: document.querySelector('#app-dialog-message'),
    appDialogModal: document.querySelector('#app-dialog-modal'),
    appDialogTitle: document.querySelector('#app-dialog-title'),
    auditLogList: document.querySelector('#audit-log-list'),
    auditLogStatus: document.querySelector('#audit-log-status'),
    auditSearchInput: document.querySelector('#audit-search-input'),
    configExportButton: document.querySelector('#config-export-button'),
    configExportSessionList: document.querySelector('#config-export-session-list'),
    configCwd: document.querySelector('#config-cwd'),
    configDisplayName: document.querySelector('#config-display-name'),
    configImportApply: document.querySelector('#config-import-apply'),
    configImportCancel: document.querySelector('#config-import-cancel'),
    configImportInput: document.querySelector('#config-import-input'),
    configImportPick: document.querySelector('#config-import-pick'),
    configImportReview: document.querySelector('#config-import-review'),
    configImportReviewRoles: document.querySelector('#config-import-review-roles'),
    configImportReviewSessions: document.querySelector('#config-import-review-sessions'),
    configImportReviewSettings: document.querySelector('#config-import-review-settings'),
    configRuntimeMode: document.querySelector('#config-runtime-mode'),
    configShell: document.querySelector('#config-shell'),
    configStartupCommand: document.querySelector('#config-startup-command'),
    configTransferStatus: document.querySelector('#config-transfer-status'),
    connectionStatus: document.querySelector('#connection-status'),
    contextMenu: document.querySelector('#context-menu'),
    configProxyPath: document.querySelector('#config-proxy-path'),
    configProxyPort: document.querySelector('#config-proxy-port'),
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
    permissionForm: document.querySelector('#permission-form'),
    permissionGrid: document.querySelector('#permission-grid'),
    permissionManagementStatus: document.querySelector('#permission-management-status'),
    permissionSave: document.querySelector('#permission-save'),
    permissionsUserChipList: document.querySelector('#permissions-user-chip-list'),
    permissionsUserResults: document.querySelector('#permissions-user-results'),
    permissionsUserSearch: document.querySelector('#permissions-user-search'),
    proxyUrlLink: document.querySelector('#proxy-url-link'),
    openWorkspaceEditorButton: document.querySelector('#open-workspace-editor-button'),
    profileConfirmPassword: document.querySelector('#profile-confirm-password'),
    profileCurrentPassword: document.querySelector('#profile-current-password'),
    profileError: document.querySelector('#profile-error'),
    profileForm: document.querySelector('#profile-form'),
    profileNextPassword: document.querySelector('#profile-next-password'),
    profileUsername: document.querySelector('#profile-username'),
    sessionSearchInput: document.querySelector('#session-search-input'),
    sessionConfigCancel: document.querySelector('#session-config-cancel'),
    sessionConfigCancelTop: document.querySelector('#session-config-cancel-top'),
    sessionConfigForm: document.querySelector('#session-config-form'),
    sessionConfigModal: document.querySelector('#session-config-modal'),
    sessionConfigTitle: document.querySelector('#session-config-title'),
    sessionList: document.querySelector('#session-list'),
    sidebar: document.querySelector('#sidebar'),
    sidebarToggleButton: document.querySelector('#sidebar-toggle-button'),
    startupPresetButtons: [...document.querySelectorAll('[data-startup-preset]')],
    settingsClose: document.querySelector('#settings-close'),
    settingsCloseTop: document.querySelector('#settings-close-top'),
    settingsModal: document.querySelector('#settings-modal'),
    settingsOverviewCapabilities: document.querySelector('#settings-overview-capabilities'),
    settingsOverviewRuntime: document.querySelector('#settings-overview-runtime'),
    roleCreateButton: document.querySelector('#role-create-button'),
    roleEditorCancel: document.querySelector('#role-editor-cancel'),
    roleEditorCancelTop: document.querySelector('#role-editor-cancel-top'),
    roleEditorDelete: document.querySelector('#role-editor-delete'),
    roleEditorForm: document.querySelector('#role-editor-form'),
    roleEditorKey: document.querySelector('#role-editor-key'),
    roleEditorKeyCurrent: document.querySelector('#role-editor-key-current'),
    roleEditorLabel: document.querySelector('#role-editor-label'),
    roleEditorModal: document.querySelector('#role-editor-modal'),
    roleEditorMode: document.querySelector('#role-editor-mode'),
    roleEditorPermissionGrid: document.querySelector('#role-editor-permission-grid'),
    roleEditorStatus: document.querySelector('#role-editor-status'),
    roleEditorSubmit: document.querySelector('#role-editor-submit'),
    roleEditorTitle: document.querySelector('#role-editor-title'),
    roleList: document.querySelector('#role-list'),
    roleManagementStatus: document.querySelector('#role-management-status'),
    systemPublicUrlPrefix: document.querySelector('#system-public-url-prefix'),
    systemSettingsForm: document.querySelector('#system-settings-form'),
    systemSettingsStatus: document.querySelector('#system-settings-status'),
    systemSettingsSubmit: document.querySelector('#system-settings-submit'),
    systemWorkdirRoot: document.querySelector('#system-workdir-root'),
    settingsPages: {
      audit: document.querySelector('#settings-page-audit'),
      overview: document.querySelector('#settings-page-overview'),
      profile: document.querySelector('#settings-page-profile'),
      permissions: document.querySelector('#settings-page-permissions'),
      roles: document.querySelector('#settings-page-roles'),
      system: document.querySelector('#settings-page-system'),
      users: document.querySelector('#settings-page-users'),
    },
    settingsTabs: [...document.querySelectorAll('[data-settings-tab]')],
    systemSettingsButton: document.querySelector('#system-settings-button'),
    tabBar: document.querySelector('#tab-bar'),
    terminalAccessGrid: document.querySelector('#terminal-access-grid'),
    terminalStage: document.querySelector('#terminal-stage'),
    terminalHost: document.querySelector('#terminal-host'),
    terminalModeButton: document.querySelector('#terminal-mode-button'),
    userCreateButton: document.querySelector('#user-create-button'),
    userEditorCancel: document.querySelector('#user-editor-cancel'),
    userEditorCancelTop: document.querySelector('#user-editor-cancel-top'),
    userEditorDelete: document.querySelector('#user-editor-delete'),
    userEditorForm: document.querySelector('#user-editor-form'),
    userEditorId: document.querySelector('#user-editor-id'),
    userEditorModal: document.querySelector('#user-editor-modal'),
    userEditorMode: document.querySelector('#user-editor-mode'),
    userEditorPassword: document.querySelector('#user-editor-password'),
    userEditorRole: document.querySelector('#user-editor-role'),
    userEditorStatus: document.querySelector('#user-editor-status'),
    userEditorSubmit: document.querySelector('#user-editor-submit'),
    userEditorTitle: document.querySelector('#user-editor-title'),
    userEditorUsername: document.querySelector('#user-editor-username'),
    userList: document.querySelector('#user-list'),
    userManagementStatus: document.querySelector('#user-management-status'),
    userPageNext: document.querySelector('#user-page-next'),
    userPagePrev: document.querySelector('#user-page-prev'),
    userPageStatus: document.querySelector('#user-page-status'),
    userSearchInput: document.querySelector('#user-search-input'),
    workspaceFileStage: document.querySelector('#file-mode-shell'),
    workspaceContent: document.querySelector('#workspace-content'),
    workspaceView: document.querySelector('#workspace-view'),
  };

  const { Terminal } = window;
  const { FitAddon } = window.FitAddon;

  elements.loginForm.addEventListener('submit', handleLogin);
  elements.logoutButton.addEventListener('click', handleLogout);
  elements.newSessionButton.addEventListener('click', handleCreateSession);
  elements.appDialogCancel.addEventListener('click', () => resolveAppDialog(null));
  elements.appDialogForm.addEventListener('submit', submitAppDialogForm);
  elements.appDialogModal.addEventListener('cancel', (event) => {
    event.preventDefault();
    resolveAppDialog(null);
  });
  elements.permissionForm.addEventListener('submit', (event) => {
    submitPermissionForm(event).catch((error) => {
      state.settings.permissionStatusMessage = error.message;
      renderSettingsModal();
    });
  });
  elements.settingsClose.addEventListener('click', closeSettingsModal);
  elements.settingsCloseTop.addEventListener('click', closeSettingsModal);
  elements.settingsModal.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeSettingsModal();
  });
  for (const button of elements.settingsTabs) {
    button.addEventListener('click', () => {
      switchSettingsTab(button.dataset.settingsTab).catch((error) => showAlert(error.message));
    });
  }
  elements.systemSettingsButton.addEventListener('click', () => {
    openSettingsModal().catch((error) => showAlert(error.message));
  });
  elements.openWorkspaceEditorButton?.addEventListener('click', () => {
    openCurrentWorkspaceInEditor().catch((error) => showAlert(error.message));
  });
  elements.terminalModeButton.addEventListener('click', () => setWorkspaceMode('terminal'));
  elements.fileModeButton.addEventListener('click', () => {
    openFileMode().catch((error) => showAlert(error.message));
  });
  elements.fileUploadInput.addEventListener('change', (event) => {
    handleFileUploadSelected(event).catch((error) => showAlert(error.message));
  });
  elements.fileList.addEventListener('contextmenu', handleFileListContextMenu);
  elements.fileBrowserPanel.addEventListener('contextmenu', handleFilePanelContextMenu);
  elements.profileForm.addEventListener('submit', (event) => {
    submitProfileForm(event).catch((error) => {
      elements.profileError.textContent = error.message;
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
  elements.sessionSearchInput.addEventListener('input', () => {
    state.sessionSearchQuery = elements.sessionSearchInput.value.trim().toLowerCase();
    renderSessions();
  });
  elements.userSearchInput?.addEventListener('input', () => {
    state.settings.userSearchQuery = elements.userSearchInput.value.trim().toLowerCase();
    state.settings.userPage = 1;
    renderUserManagement();
  });
  elements.permissionsUserSearch?.addEventListener('input', () => {
    state.settings.permissionUserQuery = elements.permissionsUserSearch.value.trim().toLowerCase();
    renderPermissionManagement();
  });
  elements.auditSearchInput?.addEventListener('input', () => {
    state.settings.auditQuery = elements.auditSearchInput.value.trim().toLowerCase();
    renderAuditLogs();
  });
  elements.systemSettingsForm?.addEventListener('submit', (event) => {
    submitSystemSettingsForm(event).catch((error) => {
      state.settings.systemStatusMessage = error.message;
      renderSettingsModal();
    });
  });
  elements.configExportButton?.addEventListener('click', () => {
    exportConfigBundle().catch((error) => {
      state.settings.configTransferStatus = error.message;
      renderSettingsModal();
    });
  });
  elements.configImportPick?.addEventListener('click', () => {
    elements.configImportInput?.click();
  });
  elements.configImportInput?.addEventListener('change', (event) => {
    analyzeConfigBundleImport(event).catch((error) => {
      state.settings.configTransferStatus = error.message;
      renderSettingsModal();
    });
  });
  elements.configImportCancel?.addEventListener('click', cancelConfigBundleImport);
  elements.configImportApply?.addEventListener('click', () => {
    applyConfigBundleImport().catch((error) => {
      state.settings.configTransferStatus = error.message;
      renderSettingsModal();
    });
  });
  elements.userCreateButton?.addEventListener('click', () => {
    openUserEditorModal({ mode: 'create' });
  });
  elements.roleCreateButton?.addEventListener('click', () => {
    openRoleEditorModal({ mode: 'create' });
  });
  elements.userPagePrev?.addEventListener('click', () => {
    state.settings.userPage = Math.max(1, Number(state.settings.userPage || 1) - 1);
    renderUserManagement();
  });
  elements.userPageNext?.addEventListener('click', () => {
    state.settings.userPage = Number(state.settings.userPage || 1) + 1;
    renderUserManagement();
  });
  elements.userEditorCancel?.addEventListener('click', closeUserEditorModal);
  elements.userEditorCancelTop?.addEventListener('click', closeUserEditorModal);
  elements.userEditorForm?.addEventListener('submit', (event) => {
    submitUserEditorForm(event).catch((error) => {
      elements.userEditorStatus.textContent = error.message;
    });
  });
  elements.userEditorDelete?.addEventListener('click', () => {
    deleteUserFromEditorModal().catch((error) => {
      elements.userEditorStatus.textContent = error.message;
    });
  });
  elements.userEditorModal?.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeUserEditorModal();
  });
  elements.roleEditorCancel?.addEventListener('click', closeRoleEditorModal);
  elements.roleEditorCancelTop?.addEventListener('click', closeRoleEditorModal);
  elements.roleEditorForm?.addEventListener('submit', (event) => {
    submitRoleEditorForm(event).catch((error) => {
      elements.roleEditorStatus.textContent = error.message;
    });
  });
  elements.roleEditorDelete?.addEventListener('click', () => {
    deleteRoleFromEditorModal().catch((error) => {
      elements.roleEditorStatus.textContent = error.message;
    });
  });
  elements.roleEditorModal?.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeRoleEditorModal();
  });
  for (const button of elements.startupPresetButtons) {
    button.addEventListener('click', () => {
      applyStartupPreset(button.dataset.startupPreset);
    });
  }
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
    sanitizeBrowserLocation();
    try {
      const response = await api('/api/me');
      state.me = response.user;
      state.runtime = response.runtime;
      state.settings.forceProfileUpdate = Boolean(state.me?.mustChangePassword);
      hydrateWorkspacePrefs();
      showWorkspace();
      renderWorkspaceCapabilities();
      renderRuntimeStatus();
      renderSessions();
      renderTabs();
      if (!state.settings.forceProfileUpdate) {
        await loadSessions();
        await restoreWorkspace();
      }
      renderWorkspaceMode();
      renderFileBrowser();
      renderSidebarState();
      if (state.settings.forceProfileUpdate) {
        await openSettingsModal('profile');
        elements.profileError.textContent = '首次登录必须先修改密码，完成后才能继续使用工作台。';
      }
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
      sanitizeBrowserLocation();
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
    closeUserEditorModal();
    resetFileBrowser();
    state.activeSessionId = null;
    state.me = null;
    state.lastTerminalSessionId = null;
    state.pendingUploadRequest = null;
    state.runtime = null;
    state.sessions = [];
    state.settings.forceProfileUpdate = false;
    state.settings.loadingUsers = false;
    state.settings.permissionStatusMessage = '';
    state.settings.selectedPermissionUserIds = [];
    state.settings.selectedUserId = '';
    state.settings.systemStatusMessage = '';
    state.settings.terminalAccessLoadedUserId = '';
    state.settings.terminalAccessLoading = false;
    state.settings.terminalAccessSessions = [];
    state.settings.permissionUserQuery = '';
    state.settings.userPage = 1;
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
      cwd: state.runtime?.systemWorkdirRoot || state.runtime?.defaultWorkdir || '',
      runtimeMode: 'tooling',
      shell: state.runtime?.defaultShell || '',
      proxyPath: '',
      proxyPort: '',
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
      await showAlert(error.message);
    }
  }

  async function submitProfileForm(event) {
    event.preventDefault();
    elements.profileError.textContent = '';

    const username = elements.profileUsername.value.trim();
    const currentPassword = elements.profileCurrentPassword.value;
    const nextPassword = elements.profileNextPassword.value;
    const confirmPassword = elements.profileConfirmPassword.value;
    const wantsPasswordChange = Boolean(currentPassword || nextPassword || confirmPassword || state.me?.mustChangePassword);

    if (!username) {
      elements.profileError.textContent = '用户名不能为空';
      elements.profileUsername.focus();
      return;
    }

    if (wantsPasswordChange && nextPassword !== confirmPassword) {
      elements.profileError.textContent = '两次输入的新密码不一致';
      elements.profileConfirmPassword.focus();
      return;
    }

    const previousMustChangePassword = Boolean(state.me?.mustChangePassword);
    const response = await api('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        currentPassword,
        nextPassword,
        username,
      }),
    });

    state.me = response.user;
    state.settings.forceProfileUpdate = Boolean(state.me?.mustChangePassword);
    elements.profileCurrentPassword.value = '';
    elements.profileNextPassword.value = '';
    elements.profileConfirmPassword.value = '';
    elements.profileError.textContent = '';
    renderRuntimeStatus();
    renderWorkspaceCapabilities();
    renderSettingsModal();

    if (previousMustChangePassword && !state.settings.forceProfileUpdate) {
      await loadSessions();
      await restoreWorkspace();
      closeSettingsModal();
      await showAlert('密码已更新，工作台已解锁。', { title: '密码已更新' });
      return;
    }

    await showAlert('我的信息已更新', { title: '保存成功' });
  }

  async function loadSessions() {
    const response = await api('/api/sessions');
    state.sessions = response.sessions;
    reconcileSessionOrder();
    const visibleSessionIds = new Set(state.sessions.map((session) => session.id));
    for (const sessionId of [...state.tabs.keys()]) {
      if (!visibleSessionIds.has(sessionId)) {
        closeTab(sessionId, { preserveSession: false });
      }
    }
    if (state.activeSessionId && !state.sessions.find((session) => session.id === state.activeSessionId)) {
      state.activeSessionId = null;
      persistWorkspaceState();
    }

    syncFileBrowserAfterSessionChange();
    renderRuntimeStatus();
    renderWorkspaceCapabilities();
    renderSessions();
  }

  function showLogin(errorMessage = '') {
    elements.loginView.classList.remove('hidden');
    elements.workspaceView.classList.add('hidden');
    elements.loginError.textContent = errorMessage;
    elements.profileError.textContent = '';
  }

  function showWorkspace() {
    elements.loginView.classList.add('hidden');
    elements.workspaceView.classList.remove('hidden');
  }

  function renderWorkspaceCapabilities() {
    const canCreateTerminal = hasClientPermission('terminal.create');
    const workspaceSession = getWorkspaceContextSession();
    const canViewFiles = hasSessionPermission(workspaceSession, 'files.view');
    const canOpenEditor = canUseEditor(workspaceSession);
    const locked = Boolean(state.me?.mustChangePassword);

    elements.newSessionButton.disabled = locked || !canCreateTerminal;
    elements.fileModeButton.disabled = locked || !canViewFiles;
    elements.openWorkspaceEditorButton.disabled = locked || !canOpenEditor;
    elements.terminalModeButton.disabled = locked && state.workspaceMode !== 'terminal';

    if (!canViewFiles) {
      resetFileBrowser({ preserveMessage: false });
      state.workspaceMode = 'terminal';
      renderWorkspaceMode();
    }
  }

  function renderRuntimeStatus() {
    const workspaceSession = getWorkspaceContextSession();
    const proxyUrl = buildSessionProxyUrl(workspaceSession);
    if (elements.proxyUrlLink) {
      if (proxyUrl) {
        elements.proxyUrlLink.classList.remove('hidden');
        elements.proxyUrlLink.href = proxyUrl;
        elements.proxyUrlLink.textContent = proxyUrl;
        elements.proxyUrlLink.title = proxyUrl;
      } else {
        elements.proxyUrlLink.classList.add('hidden');
        elements.proxyUrlLink.href = '#';
        elements.proxyUrlLink.textContent = '';
        elements.proxyUrlLink.title = '';
      }
    }
  }

  function renderSessions() {
    elements.sessionList.innerHTML = '';
    const sessions = getVisibleSessions();
    if (sessions.length === 0) {
      elements.sessionList.innerHTML = state.me?.mustChangePassword
        ? '<p class="session-meta">修改密码后才能加载终端会话。</p>'
        : state.sessionSearchQuery
          ? '<p class="session-meta">没有匹配的终端会话。</p>'
          : '<p class="session-meta">还没有终端会话。</p>';
      return;
    }

    for (const session of sessions) {
      const card = document.createElement('article');
      card.className = [
        'session-card',
        state.activeSessionId === session.id ? 'active' : '',
      ].filter(Boolean).join(' ');
      card.draggable = true;
      card.dataset.sessionId = session.id;
      card.title = `${session.displayName} · 双击打开，右键操作`;
      card.setAttribute('aria-label', `${session.displayName}，${getSessionStatusLabel(session)}`);

      const header = document.createElement('header');
      header.innerHTML = `
        <div class="session-heading">
          ${buildSessionStatusIcon(session)}
          <div class="session-title-stack">
            <h3>${escapeHtml(session.displayName)}</h3>
          </div>
        </div>
      `;

      const cwd = document.createElement('div');
      cwd.className = 'session-cwd';
      cwd.title = session.cwd;
      cwd.textContent = session.cwd;

      card.addEventListener('click', () => {
        state.activeSessionId = session.id;
        persistWorkspaceState();
        renderWorkspaceCapabilities();
        renderRuntimeStatus();
        renderSessions();
      });
      card.addEventListener('dblclick', () => {
        openSession(session.id).catch((error) => showAlert(error.message));
      });
      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        state.activeSessionId = session.id;
        persistWorkspaceState();
        renderWorkspaceCapabilities();
        renderRuntimeStatus();
        renderSessions();
        showContextMenu(event.clientX, event.clientY, buildSessionContextMenuItems(session));
      });
      card.addEventListener('dragstart', (event) => handleSessionDragStart(event, session.id));
      card.addEventListener('dragend', handleSessionDragEnd);
      card.addEventListener('dragover', handleSessionDragOver);
      card.addEventListener('drop', (event) => handleSessionDrop(event, session.id));

      card.append(header, cwd);
      elements.sessionList.append(card);
    }
  }

  function reconcileSessionOrder() {
    const existingIds = new Set(state.sessions.map((session) => session.id));
    state.sessionOrder = state.sessionOrder.filter((sessionId) => existingIds.has(sessionId));
    for (const session of state.sessions) {
      if (!state.sessionOrder.includes(session.id)) {
        state.sessionOrder.push(session.id);
      }
    }
  }

  function getVisibleSessions() {
    const orderIndex = new Map(state.sessionOrder.map((sessionId, index) => [sessionId, index]));
    const filtered = state.sessions.filter((session) => matchesSessionSearch(session, state.sessionSearchQuery));
    return filtered
      .map((session) => ({
        ...session,
        requiresRestart: Boolean(session.requiresRestart),
      }))
      .sort((left, right) => {
        const rankDelta = getSessionSortRank(left) - getSessionSortRank(right);
        if (rankDelta !== 0) {
          return rankDelta;
        }
        const leftIndex = orderIndex.get(left.id);
        const rightIndex = orderIndex.get(right.id);
        return (leftIndex ?? Number.MAX_SAFE_INTEGER) - (rightIndex ?? Number.MAX_SAFE_INTEGER);
      });
  }

  function getSessionSortRank(session) {
    const tab = state.tabs.get(session.id);
    if (tab?.ws && tab.ws.readyState === WebSocket.OPEN) {
      return 0;
    }
    if (tab) {
      return 1;
    }
    if (session.status === 'RUNNING') {
      return 2;
    }
    if (['CREATING', 'CLOSING'].includes(session.status)) {
      return 3;
    }
    return 4;
  }

  function matchesSessionSearch(session, query) {
    if (!query) {
      return true;
    }
    const haystack = [session.displayName, session.cwd, session.status].join(' ').toLowerCase();
    return haystack.includes(query);
  }

  function buildSessionStatusIcon(session) {
    const palette = getSessionStatusPalette(session);
    return `
      <span class="session-status-icon" aria-hidden="true" title="${escapeHtml(getSessionStatusLabel(session))}">
        <svg viewBox="0 0 20 20" role="presentation">
          <defs>
            <linearGradient id="status-gradient-${escapeHtml(session.id)}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="${palette.start}"></stop>
              <stop offset="100%" stop-color="${palette.end}"></stop>
            </linearGradient>
          </defs>
          <circle cx="10" cy="10" r="8" fill="url(#status-gradient-${escapeHtml(session.id)})" opacity="0.18"></circle>
          <circle cx="10" cy="10" r="4.4" fill="url(#status-gradient-${escapeHtml(session.id)})"></circle>
        </svg>
      </span>
    `;
  }

  function getSessionStatusPalette(session) {
    const tab = state.tabs.get(session.id);
    if ((tab?.ws && tab.ws.readyState === WebSocket.OPEN) || session.status === 'RUNNING') {
      return { start: '#22c55e', end: '#16a34a' };
    }
    if (['DETACHED', 'EXITED', 'ERROR'].includes(session.status)) {
      return { start: '#94a3b8', end: '#64748b' };
    }
    return { start: '#f59e0b', end: '#d97706' };
  }

  function getSessionStatusLabel(session) {
    const tab = state.tabs.get(session.id);
    if (tab?.ws && tab.ws.readyState === WebSocket.OPEN) {
      return '已连接';
    }
    const labels = {
      RUNNING: '运行中',
      DETACHED: '已分离',
      EXITED: '已结束',
      ERROR: '异常',
      CREATING: '创建中',
      CLOSING: '结束中',
    };
    return labels[session.status] || session.status;
  }

  function buildSessionContextMenuItems(session) {
    return [
      {
        label: getOpenButtonLabel(session.id),
        disabled: !canOpenSession(session),
        action: () => openSession(session.id).catch((error) => showAlert(error.message)),
      },
      {
        label: '配置',
        disabled: !hasSessionPermission(session, 'terminal.configure'),
        action: () => editSessionConfig(session.id).catch((error) => showAlert(error.message)),
      },
      {
        label: '结束',
        disabled: ['EXITED', 'ERROR'].includes(session.status) || !hasSessionPermission(session, 'terminal.close'),
        action: () => closeSessionFromMenu(session).catch((error) => showAlert(error.message)),
      },
      {
        label: '删除',
        disabled: !['EXITED', 'ERROR'].includes(session.status) || !hasSessionPermission(session, 'terminal.delete'),
        action: () => deleteSessionFromMenu(session).catch((error) => showAlert(error.message)),
      },
    ];
  }

  async function closeSessionFromMenu(session) {
    await api(`/api/sessions/${session.id}/close`, { method: 'POST' });
    handleSessionEnded(session.id);
    closeTab(session.id, { preserveSession: false });
    await loadSessions();
  }

  async function deleteSessionFromMenu(session) {
    if (!await showConfirm(`确定删除终端 ${session.displayName} 吗？`, {
      confirmLabel: '删除',
      title: '删除终端',
    })) {
      return;
    }

    handleSessionEnded(session.id);
    await api(`/api/sessions/${session.id}`, { method: 'DELETE' });
    closeTab(session.id, { preserveSession: false });
    await loadSessions();
  }

  function handleSessionDragStart(event, sessionId) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', sessionId);
    event.currentTarget?.classList.add('dragging');
  }

  function handleSessionDragOver(event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }

  function handleSessionDragEnd(event) {
    event.currentTarget?.classList.remove('dragging');
  }

  function handleSessionDrop(event, targetSessionId) {
    event.preventDefault();
    const sourceSessionId = event.dataTransfer.getData('text/plain');
    if (!sourceSessionId || sourceSessionId === targetSessionId) {
      return;
    }
    const nextOrder = [...state.sessionOrder];
    const sourceIndex = nextOrder.indexOf(sourceSessionId);
    const targetIndex = nextOrder.indexOf(targetSessionId);
    if (sourceIndex === -1 || targetIndex === -1) {
      return;
    }
    nextOrder.splice(sourceIndex, 1);
    const insertIndex = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex;
    nextOrder.splice(insertIndex, 0, sourceSessionId);
    state.sessionOrder = nextOrder;
    persistWorkspaceState();
    renderSessions();
  }

  function renderTabs() {
    elements.tabBar.innerHTML = '';
    if (state.tabs.size === 0) {
      state.lastTerminalSessionId = null;
      elements.terminalHost.innerHTML = `
        <div class="empty-state">
          <div>
            <h3>还没有打开终端</h3>
            <p>从左侧创建或打开一个终端会话。</p>
          </div>
        </div>
      `;
      renderWorkspaceCapabilities();
      updateActiveStatus();
      renderRuntimeStatus();
      return;
    }

    const activeTab = getActiveTab();
    if (activeTab) {
      state.lastTerminalSessionId = activeTab.sessionId;
    } else if (!state.lastTerminalSessionId || !state.tabs.has(state.lastTerminalSessionId)) {
      state.lastTerminalSessionId = state.tabs.keys().next().value || null;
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

    renderWorkspaceCapabilities();
    updateActiveStatus();
    renderRuntimeStatus();
  }

  async function openSession(sessionId) {
    promoteSessionOrder(sessionId);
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
      commandBuffer: '',
      commandHistory: [],
      historyDraft: '',
      historyIndex: 0,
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

    terminal.attachCustomKeyEventHandler((event) => handleTerminalKeyEvent(tab, event));
    terminal.onData((data) => {
      sendTerminalInput(tab, data).catch((error) => {
        showAlert(error.message);
      });
    });

    state.tabs.set(sessionId, tab);
    activateTab(sessionId);
    await connectTab(tab);
  }

  function activateTab(sessionId) {
    promoteSessionOrder(sessionId);
    state.activeSessionId = sessionId;
    state.lastTerminalSessionId = sessionId;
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
    state.lastTerminalSessionId = state.activeSessionId || null;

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
      const socketUrl = new URL(appPath('/ws/terminal'), window.location.origin);
      socketUrl.protocol = protocol;
      const ws = new WebSocket(socketUrl);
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
      state.sessionOrder = Array.isArray(workspaceState.sessionOrder) ? workspaceState.sessionOrder.map(String) : [];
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
        navigator.sendBeacon(appPath(`/api/editor/sessions/${sessionId}/close`), new Blob([], { type: 'application/json' }));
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
      sessionOrder: state.sessionOrder,
      sidebarCollapsed: state.sidebarCollapsed,
      workspaceMode: state.workspaceMode,
    }));
  }

  function promoteSessionOrder(sessionId) {
    if (!sessionId) {
      return;
    }
    const nextOrder = state.sessionOrder.filter((candidateId) => candidateId !== sessionId);
    nextOrder.unshift(sessionId);
    state.sessionOrder = nextOrder;
    persistWorkspaceState();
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
    state.sessionOrder = Array.isArray(workspaceState?.sessionOrder) ? workspaceState.sessionOrder.map(String) : [];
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

  function handleTerminalKeyEvent(tab, event) {
    return true;
  }

  async function sendTerminalInput(tab, data, { track = true, skipIntercept = false } = {}) {
    if (!data) {
      return;
    }
    const chars = [...String(data)];
    let outbound = '';
    let segment = '';

    for (const char of chars) {
      if (char === '\r' || char === '\n') {
        if (track && segment) {
          trackTerminalInput(tab, segment);
        }

        if (!skipIntercept) {
          const intercepted = await handleTerminalCommandShortcut(tab);
          if (intercepted) {
            segment = '';
            continue;
          }
        }

        if (track) {
          trackTerminalInput(tab, char);
        }
        outbound += `${segment}${char}`;
        segment = '';
        continue;
      }

      segment += char;
    }

    if (segment) {
      if (track) {
        trackTerminalInput(tab, segment);
      }
      outbound += segment;
    }

    if (outbound && tab.ws && tab.ws.readyState === WebSocket.OPEN) {
      tab.ws.send(JSON.stringify({ type: 'terminal.input', data: outbound }));
    }
  }

  function trackTerminalInput(tab, data) {
    if (!tab) {
      return;
    }

    const trackedData = stripTrackedControlSequences(String(data));
    if (!trackedData) {
      return;
    }

    for (const char of [...trackedData]) {
      if (char === '\r' || char === '\n') {
        commitCommandHistory(tab, tab.commandBuffer);
        tab.commandBuffer = '';
        tab.historyDraft = '';
        tab.historyIndex = tab.commandHistory.length;
        continue;
      }

      if (char === '\u007f' || char === '\b') {
        tab.commandBuffer = tab.commandBuffer.slice(0, -1);
        tab.historyIndex = tab.commandHistory.length;
        continue;
      }

      if (char === '\u0015') {
        tab.commandBuffer = '';
        tab.historyIndex = tab.commandHistory.length;
        continue;
      }

      if (char === '\u001b' || char < ' ') {
        continue;
      }

      tab.commandBuffer += char;
      tab.historyIndex = tab.commandHistory.length;
    }
  }

  function stripTrackedControlSequences(data) {
    return String(data || '')
      .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
      .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
      .replace(/\u001b[@-Z\\-_]/g, '');
  }

  function commitCommandHistory(tab, command) {
    const normalized = String(command || '').trimEnd();
    if (!normalized.trim()) {
      return;
    }
    if (tab.commandHistory.at(-1) !== normalized) {
      tab.commandHistory.push(normalized);
      if (tab.commandHistory.length > 200) {
        tab.commandHistory.shift();
      }
    }
  }

  async function handleTerminalCommandShortcut(tab) {
    const rawCommand = String(tab.commandBuffer || '');
    const command = rawCommand.trim();
    if (!command) {
      return false;
    }

    if (command === 'u') {
      requireSessionPermission(getSessionById(tab.sessionId), 'files.upload', '当前账号没有上传文件的权限');
      const { currentPath } = await getCurrentSessionDirectory(tab.sessionId, { fallbackToWorkdir: true });
      commitCommandHistory(tab, rawCommand);
      tab.commandBuffer = '';
      tab.historyDraft = '';
      tab.historyIndex = tab.commandHistory.length;
      sendTerminalControlInput(tab, '\u0015');
      triggerFileUpload({
        directoryPath: currentPath,
        mode: 'terminal',
        sessionId: tab.sessionId,
      });
      return true;
    }

    if (command.startsWith('d ')) {
      requireSessionPermission(getSessionById(tab.sessionId), 'files.download', '当前账号没有下载文件的权限');
      const requestedPath = command.slice(2).trim();
      if (!requestedPath) {
        throw new Error('请输入要下载的文件或目录路径');
      }
      const { currentPath } = await getCurrentSessionDirectory(tab.sessionId, { fallbackToWorkdir: true });
      commitCommandHistory(tab, rawCommand);
      tab.commandBuffer = '';
      tab.historyDraft = '';
      tab.historyIndex = tab.commandHistory.length;
      sendTerminalControlInput(tab, '\u0015');
      downloadWorkspacePath({
        fileName: inferDownloadName(requestedPath),
        path: resolveClientWorkspacePath(currentPath, requestedPath),
        sessionId: tab.sessionId,
      });
      return true;
    }

    return false;
  }

  function sendTerminalControlInput(tab, data) {
    if (!data) {
      return;
    }
    if (tab.ws && tab.ws.readyState === WebSocket.OPEN) {
      tab.ws.send(JSON.stringify({ type: 'terminal.input', data }));
    }
  }

  function updateActiveStatus() {
    if (state.me?.mustChangePassword) {
      setConnectionStatus('需先修改密码');
      return;
    }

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
    if (state.me?.mustChangePassword) {
      mode = 'terminal';
    }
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
    const sessionId = requireFileModeSessionId();
    const session = getSessionById(sessionId);
    requireSessionPermission(session, 'files.view', '当前账号没有文件浏览权限');
    await bindFileBrowserToSession(sessionId, targetPath || getSessionWorkdir(sessionId));
    state.activeSessionId = sessionId;
    state.workspaceMode = 'files';
    renderSessions();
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
    const locked = Boolean(state.me?.mustChangePassword);
    const isFileMode = !locked && state.workspaceMode === 'files';
    const canViewFiles = hasActiveSessionPermission('files.view');
    const showFilePanel = canViewFiles && isFileMode;

    elements.terminalModeButton.classList.toggle('active', !isFileMode);
    elements.fileModeButton.classList.toggle('active', isFileMode);
    elements.terminalStage.classList.toggle('hidden', isFileMode);
    elements.workspaceFileStage.classList.toggle('hidden', !showFilePanel);
    updateActiveStatus();
    renderRuntimeStatus();
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    renderSidebarState();
    persistWorkspaceState();
  }

  function renderSidebarState() {
    elements.workspaceView.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
    elements.sidebarToggleButton.innerHTML = state.sidebarCollapsed
      ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 4.5 12.5 10l-6 5.5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></svg>'
      : '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 6.5 10l6 5.5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/></svg>';
    elements.sidebarToggleButton.title = state.sidebarCollapsed ? '展开会话列表' : '收起会话列表';
    elements.sidebarToggleButton.setAttribute('aria-label', elements.sidebarToggleButton.title);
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
        handleEntryOpen(entry).catch((error) => showAlert(error.message));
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
        action: () => refreshFileBrowser().catch((error) => showAlert(error.message)),
      },
      {
        label: '打开上一级',
        disabled: !state.fileBrowser.parentPath,
        action: () => navigateToParentDirectory().catch((error) => showAlert(error.message)),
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
        }).catch((error) => showAlert(error.message)),
      },
      {
        label: '关闭 VS Code',
        disabled: !canUseEditor(boundSession) || !boundSession?.editorOpen,
        action: () => closeEditorForCurrentSession().catch((error) => showAlert(error.message)),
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
          action: () => handleEntryOpen(entry).catch((error) => showAlert(error.message)),
        },
        {
          label: 'VS Code 打开',
          disabled: !entry.path || !canUseEditor(getBoundFileSession()),
          action: () => openInEditor({
            path: entry.path,
            targetType: 'directory',
          }).catch((error) => showAlert(error.message)),
        },
        { separator: true },
        {
          label: '刷新文件夹',
          action: () => refreshFileBrowser().catch((error) => showAlert(error.message)),
        },
      ];
    }

    const items = [];
    if (entry.type === 'directory') {
      items.push({
        label: '打开文件夹',
        action: () => handleEntryOpen(entry).catch((error) => showAlert(error.message)),
      });
      items.push({
        label: '下载文件夹',
        disabled: !hasBoundFileSessionPermission('files.download'),
        action: () => downloadWorkspacePath({
          fileName: `${entry.name}.tar.gz`,
          path: entry.path,
          sessionId: requireBoundFileSessionId(),
        }),
      });
      items.push({
        label: 'VS Code 打开',
        disabled: !canUseEditor(getBoundFileSession()),
        action: () => openInEditor({
          path: entry.path,
          targetType: 'directory',
        }).catch((error) => showAlert(error.message)),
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
        }).catch((error) => showAlert(error.message)),
      });
    }

    items.push(
      { separator: true },
      {
        label: '修改文件名',
        disabled: !hasBoundFileSessionPermission('files.rename'),
        action: () => renameEntry(entry).catch((error) => showAlert(error.message)),
      },
      {
        label: '删除',
        disabled: !hasBoundFileSessionPermission('files.delete'),
        action: () => deleteEntry(entry).catch((error) => showAlert(error.message)),
      },
      { separator: true },
      {
        label: '刷新文件夹',
        action: () => refreshFileBrowser().catch((error) => showAlert(error.message)),
      },
      {
        label: '打开上一级',
        disabled: !state.fileBrowser.parentPath,
        action: () => navigateToParentDirectory().catch((error) => showAlert(error.message)),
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

  function triggerFileUpload({ directoryPath, mode = 'files', sessionId } = {}) {
    const effectiveSessionId = sessionId || state.fileBrowser.sessionId;
    const session = getSessionById(effectiveSessionId);
    if (!effectiveSessionId || !session || !hasSessionPermission(session, 'files.upload')) {
      showAlert('当前账号没有上传文件的权限');
      return;
    }
    state.pendingUploadRequest = {
      directoryPath: directoryPath || state.fileBrowser.currentPath || getPreferredFilePath(effectiveSessionId),
      mode,
      sessionId: effectiveSessionId,
    };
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
    const files = [...(event.target.files || [])];
    if (files.length === 0) {
      state.pendingUploadRequest = null;
      return;
    }

    const pendingUpload = state.pendingUploadRequest || {
      directoryPath: state.fileBrowser.currentPath || getPreferredFilePath(requireBoundFileSessionId()),
      mode: 'files',
      sessionId: requireBoundFileSessionId(),
    };
    const sessionId = pendingUpload.sessionId;
    const targetDirectory = pendingUpload.directoryPath || getPreferredFilePath(sessionId);
    requireSessionPermission(getSessionById(sessionId), 'files.upload', '当前账号没有上传文件的权限');

    state.fileBrowser.uploadBusy = pendingUpload.mode === 'files';
    state.fileBrowser.statusMessage = `正在上传 ${files.length} 个文件...`;
    renderFileBrowser();

    try {
      for (const file of files) {
        await uploadFile(targetDirectory, file, sessionId);
      }
      state.fileBrowser.statusMessage = `已上传 ${files.length} 个文件`;
      if (pendingUpload.mode === 'files' && state.fileBrowser.sessionId === sessionId) {
        await loadFileBrowser(targetDirectory, { sessionId });
      } else {
        await showAlert(`已上传 ${files.length} 个文件到当前终端目录`, {
          title: '上传完成',
        });
      }
    } catch (error) {
      state.fileBrowser.statusMessage = error.message;
      throw error;
    } finally {
      state.fileBrowser.uploadBusy = false;
      state.pendingUploadRequest = null;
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
    const response = await fetch(appPath(`/api/files/upload?${params.toString()}`), {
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
    const nextName = await showPrompt('输入新的文件名', {
      defaultValue: entry.name,
      inputLabel: '新文件名',
      title: '修改文件名',
    });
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
    if (!await showConfirm(`确定删除 ${entry.name} 吗？`, {
      confirmLabel: '删除',
      title: '删除文件',
    })) {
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
    downloadWorkspacePath({
      fileName: entry.name,
      path: entry.path,
      sessionId: requireBoundFileSessionId(),
    });
  }

  function downloadWorkspacePath({ fileName, path: targetPath, sessionId }) {
    const params = new URLSearchParams({
      path: targetPath,
      sessionId,
    });
    const link = document.createElement('a');
    link.href = appPath(`/api/files/download?${params.toString()}`);
    link.setAttribute('download', fileName ? '' : '');
    document.body.append(link);
    link.click();
    link.remove();
  }

  async function openInEditor({ path: targetPath, targetType }) {
    const sessionId = requireBoundFileSessionId();
    requireSessionPermission(getSessionById(sessionId), 'terminal.editor', '当前账号没有使用 VS Code 的权限');
    await openEditorTarget({
      path: targetPath,
      sessionId,
      targetType,
    });
  }

  async function openCurrentWorkspaceInEditor() {
    const session = getWorkspaceContextSession();
    if (!session) {
      throw new Error('请先打开终端会话');
    }
    requireSessionPermission(session, 'terminal.editor', '当前账号没有使用 VS Code 的权限');
    const directory = await getCurrentSessionDirectory(session.id, { fallbackToWorkdir: true });
    await openEditorTarget({
      path: directory.currentPath,
      sessionId: session.id,
      targetType: 'directory',
    });
  }

  async function openEditorTarget({ sessionId, path: targetPath, targetType }) {
    const result = await api(`/api/editor/sessions/${sessionId}/open`, {
      method: 'POST',
      body: JSON.stringify({
        path: targetPath,
        targetType,
      }),
    });

    const editorWindow = openEditorWindow(sessionId, result.url);
    if (!editorWindow) {
      await showAlert(`VS Code 无法自动打开。\n请手动访问：${result.url}`, {
        title: 'VS Code 未自动打开',
      });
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
      await showAlert('VS Code 会话已关闭', { title: 'VS Code' });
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

  function requireFileModeSessionId() {
    const sessionId = getFileModeSessionId();
    if (!sessionId) {
      throw new Error('请先打开终端会话');
    }
    return sessionId;
  }

  function getFileModeSessionId() {
    if (state.lastTerminalSessionId && state.tabs.has(state.lastTerminalSessionId)) {
      return state.lastTerminalSessionId;
    }
    return state.activeSessionId;
  }

  function getWorkspaceContextSession() {
    if (state.fileBrowser.sessionId && state.workspaceMode === 'files') {
      return getSessionById(state.fileBrowser.sessionId);
    }
    if (state.activeSessionId) {
      return getSessionById(state.activeSessionId);
    }
    if (state.lastTerminalSessionId) {
      return getSessionById(state.lastTerminalSessionId);
    }
    return null;
  }

  function getPreferredFilePath(sessionId = state.activeSessionId) {
    return getSessionWorkdir(sessionId);
  }

  function getSessionWorkdir(sessionId) {
    const session = getSessionById(sessionId);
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

  async function getCurrentSessionDirectory(sessionId, { fallbackToWorkdir = false } = {}) {
    try {
      return await api(`/api/sessions/${sessionId}/current-directory`);
    } catch (error) {
      if (!fallbackToWorkdir) {
        throw error;
      }
      const fallbackPath = getSessionWorkdir(sessionId);
      return {
        currentPath: fallbackPath,
        rootPath: getSessionWorkdir(sessionId),
        sessionId,
      };
    }
  }

  function resolveClientWorkspacePath(basePath, targetPath) {
    const rawTarget = String(targetPath || '').trim();
    if (!rawTarget) {
      return basePath;
    }
    if (rawTarget.startsWith('/')) {
      return rawTarget;
    }
    return `${String(basePath || '').replace(/\/+$/, '')}/${rawTarget}`;
  }

  function inferDownloadName(targetPath) {
    const normalized = String(targetPath || '').replace(/\/+$/, '');
    const parts = normalized.split('/').filter(Boolean);
    return parts.at(-1) || 'download';
  }

  function buildSessionProxyUrl(session) {
    if (!session?.proxyPath || !state.runtime?.publicUrlPrefix) {
      return '';
    }
    const prefix = String(state.runtime?.publicUrlPrefix || '').replace(/\/+$/, '');
    return prefix ? `${prefix}${session.proxyPath}` : session.proxyPath;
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
    const previousMustChangePassword = Boolean(state.me?.mustChangePassword);
    state.me = response.user;
    state.runtime = response.runtime;
    state.settings.forceProfileUpdate = Boolean(state.me?.mustChangePassword);
    renderWorkspaceCapabilities();
    renderRuntimeStatus();
    renderWorkspaceMode();
    renderSessions();
    if (settingsTabNeedsRoleLoad(state.settings.activeTab) && canManagePermissions()) {
      await ensureSettingsRolesLoaded({ force: true });
    }
    if (state.settings.activeTab === 'permissions' && canManagePermissions()) {
      await ensureTerminalAccessLoaded({ force: true });
    }
    if (state.settings.activeTab === 'audit' && canViewAudit()) {
      await ensureAuditLogsLoaded({ force: true });
    }
    if (previousMustChangePassword && !state.settings.forceProfileUpdate) {
      await loadSessions();
      await restoreWorkspace();
    }
  }

  async function api(url, options = {}) {
    const targetUrl = normalizeClientUrl(url);
    const response = await fetch(targetUrl, {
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
      const requestError = new Error(payload.message || payload.error || 'Request failed');
      requestError.code = payload.error || 'REQUEST_FAILED';
      requestError.status = response.status;
      if (requestError.code === 'PASSWORD_CHANGE_REQUIRED') {
        markPasswordChangeRequired(requestError.message);
      }
      throw requestError;
    }

    return payload;
  }

  function normalizeClientUrl(url) {
    if (typeof url !== 'string') {
      return url;
    }
    if (/^https?:\/\//.test(url) || /^wss?:\/\//.test(url)) {
      return url;
    }
    return appPath(url);
  }

  function appPath(targetPath = '/') {
    const normalizedTarget = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
    const basePath = normalizeBasePath(state.runtime?.basePath || APP_BASE_PATH);
    return basePath ? `${basePath}${normalizedTarget}` : normalizedTarget;
  }

  function normalizeBasePath(value) {
    const raw = String(value || '').trim();
    if (!raw || raw === '/') {
      return '';
    }
    return raw.startsWith('/') ? raw.replace(/\/+$/, '') : `/${raw.replace(/\/+$/, '')}`;
  }

  function inferBasePath(pathname) {
    const normalized = String(pathname || '/').replace(/\/+$/, '') || '/';
    if (normalized === '/' || normalized === '/index.html') {
      return '';
    }
    if (normalized.endsWith('/index.html')) {
      return normalized.slice(0, -'/index.html'.length);
    }
    return normalized;
  }

  function sanitizeBrowserLocation() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('username') && !url.searchParams.has('password')) {
      return;
    }
    url.searchParams.delete('username');
    url.searchParams.delete('password');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function markPasswordChangeRequired(message) {
    if (!state.me) {
      return;
    }
    state.me.mustChangePassword = true;
    state.settings.forceProfileUpdate = true;
    renderRuntimeStatus();
    renderWorkspaceCapabilities();
    renderWorkspaceMode();
    openSettingsModal('profile').catch(() => {});
    if (message) {
      elements.profileError.textContent = message;
    }
  }

  async function showAlert(message, { confirmLabel = '知道了', kicker = 'System Dialog', title = '提示' } = {}) {
    await showAppDialog({
      confirmLabel,
      kicker,
      message,
      mode: 'alert',
      title,
    });
  }

  async function showConfirm(message, { cancelLabel = '取消', confirmLabel = '确定', kicker = 'Please Confirm', title = '确认操作' } = {}) {
    return Boolean(await showAppDialog({
      cancelLabel,
      confirmLabel,
      kicker,
      message,
      mode: 'confirm',
      title,
    }));
  }

  async function showPrompt(message, {
    cancelLabel = '取消',
    confirmLabel = '保存',
    defaultValue = '',
    inputLabel = '输入内容',
    kicker = 'Input Required',
    placeholder = '',
    title = '请输入',
  } = {}) {
    return showAppDialog({
      cancelLabel,
      confirmLabel,
      defaultValue,
      inputLabel,
      kicker,
      message,
      mode: 'prompt',
      placeholder,
      title,
    });
  }

  function showAppDialog({
    cancelLabel = '取消',
    confirmLabel = '确定',
    defaultValue = '',
    inputLabel = '输入内容',
    kicker = 'System Dialog',
    message = '',
    mode = 'alert',
    placeholder = '',
    title = '提示',
  }) {
    const requiresInput = mode === 'prompt';
    const isAlert = mode === 'alert';
    elements.appDialogKicker.textContent = kicker;
    elements.appDialogTitle.textContent = title;
    elements.appDialogMessage.textContent = message;
    elements.appDialogInputLabel.textContent = inputLabel;
    elements.appDialogInput.value = requiresInput ? defaultValue : '';
    elements.appDialogInput.placeholder = placeholder;
    elements.appDialogInputShell.classList.toggle('hidden', !requiresInput);
    elements.appDialogInputShell.hidden = !requiresInput;
    elements.appDialogError.textContent = '';
    elements.appDialogCancel.textContent = cancelLabel;
    elements.appDialogCancel.classList.toggle('hidden', isAlert);
    elements.appDialogConfirm.textContent = confirmLabel;
    if (!elements.appDialogModal.open) {
      elements.appDialogModal.showModal();
    }

    return new Promise((resolve) => {
      state.dialogResolver = { mode, resolve };
      window.setTimeout(() => {
        if (requiresInput) {
          elements.appDialogInput.focus();
          elements.appDialogInput.select();
          return;
        }
        elements.appDialogConfirm.focus();
      }, 0);
    });
  }

  function submitAppDialogForm(event) {
    event.preventDefault();
    if (!state.dialogResolver) {
      return;
    }
    if (state.dialogResolver.mode === 'prompt') {
      resolveAppDialog(elements.appDialogInput.value);
      return;
    }
    resolveAppDialog(true);
  }

  function resolveAppDialog(value) {
    const resolver = state.dialogResolver;
    state.dialogResolver = null;
    elements.appDialogError.textContent = '';
    if (elements.appDialogModal.open) {
      elements.appDialogModal.close();
    }
    resolver?.resolve(value);
  }

  function escapeShellDoubleQuotes(value) {
    return String(value || '').replaceAll('\\', '\\\\').replaceAll('"', '\\"');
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
    const nextSession = state.sessions.find((item) => item.id === sessionId);
    const tab = state.tabs.get(sessionId);
    if (tab) {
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
    elements.configCwd.value = session.cwd || state.runtime?.systemWorkdirRoot || state.runtime?.defaultWorkdir || '';
    elements.configRuntimeMode.value = 'tooling';
    elements.configShell.value = session.shell || state.runtime?.defaultShell || '';
    elements.configProxyPath.value = session.proxyPath || '';
    elements.configProxyPort.value = session.proxyPort || '';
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
      proxyPath: elements.configProxyPath.value.trim(),
      proxyPort: elements.configProxyPort.value.trim(),
      runtimeMode: 'tooling',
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

  function applyStartupPreset(presetKey) {
    const preset = STARTUP_PRESETS[presetKey];
    if (!preset) {
      return;
    }
    const resolvedPreset = typeof preset === 'function' ? preset({
      displayName: elements.configDisplayName.value.trim(),
    }) : preset;
    elements.configStartupCommand.value = resolvedPreset.startupCommand || '';
    elements.configStartupCommand.focus();
  }

  async function openSettingsModal(initialTab = state.settings.activeTab || 'overview') {
    const nextTab = state.settings.forceProfileUpdate && initialTab !== 'overview' ? 'profile' : initialTab;
    state.settings.activeTab = nextTab;
    elements.profileError.textContent = '';
    elements.profileUsername.value = state.me?.username || '';
    if (!state.settings.forceProfileUpdate) {
      elements.profileCurrentPassword.value = '';
      elements.profileNextPassword.value = '';
      elements.profileConfirmPassword.value = '';
    }
    renderSettingsModal();
    if (!elements.settingsModal.open) {
      elements.settingsModal.showModal();
    }
    if (settingsTabNeedsUserLoad(nextTab)) {
      await ensureSettingsUsersLoaded();
    }
    if (settingsTabNeedsRoleLoad(nextTab)) {
      await ensureSettingsRolesLoaded();
    }
    if (nextTab === 'audit') {
      await ensureAuditLogsLoaded();
    }
    focusSettingsTab(nextTab);
  }

  function closeSettingsModal() {
    if (state.settings.forceProfileUpdate) {
      elements.profileError.textContent = '首次登录必须先修改密码，完成后才能继续使用工作台。';
      return;
    }
    elements.profileError.textContent = '';
    if (elements.settingsModal.open) {
      elements.settingsModal.close();
    }
  }

  async function switchSettingsTab(tab) {
    if (state.settings.forceProfileUpdate && ['system', 'users', 'roles', 'permissions', 'audit'].includes(tab)) {
      return;
    }
    state.settings.activeTab = tab;
    renderSettingsModal();
    if (settingsTabNeedsUserLoad(tab)) {
      await ensureSettingsUsersLoaded();
    }
    if (settingsTabNeedsRoleLoad(tab)) {
      await ensureSettingsRolesLoaded();
    }
    if (tab === 'audit') {
      await ensureAuditLogsLoaded();
    }
    focusSettingsTab(tab);
  }

  function focusSettingsTab(tab) {
    if (tab === 'overview') {
      window.setTimeout(() => elements.settingsCloseTop.focus(), 0);
      return;
    }
    if (tab === 'system') {
      window.setTimeout(() => elements.systemPublicUrlPrefix?.focus(), 0);
      return;
    }
    if (tab === 'profile') {
      window.setTimeout(() => {
        (state.me?.mustChangePassword ? elements.profileCurrentPassword : elements.profileUsername).focus();
      }, 0);
      return;
    }
    if (tab === 'users') {
      window.setTimeout(() => elements.userCreateButton?.focus(), 0);
      return;
    }
    if (tab === 'roles') {
      window.setTimeout(() => elements.roleCreateButton?.focus(), 0);
      return;
    }
    if (tab === 'audit') {
      window.setTimeout(() => elements.auditSearchInput?.focus(), 0);
      return;
    }
    window.setTimeout(() => elements.permissionsUserSearch?.focus(), 0);
  }

  function settingsTabNeedsUserLoad(tab) {
    if (state.settings.forceProfileUpdate) {
      return false;
    }
    return tab === 'users' || tab === 'permissions';
  }

  function settingsTabNeedsRoleLoad(tab) {
    if (state.settings.forceProfileUpdate) {
      return false;
    }
    return tab === 'users' || tab === 'roles' || tab === 'permissions';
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
        state.settings.selectedUserId = String(
          state.settings.users.find((user) => user.role !== 'admin')?.id ||
          state.settings.users.find((user) => user.id === state.me?.id)?.id ||
          state.settings.users[0]?.id ||
          '',
        );
      }
      const selectedPermissionUserIds = (state.settings.selectedPermissionUserIds || [])
        .filter((userId) => state.settings.users.some((user) => String(user.id) === String(userId) && user.role !== 'admin'));
      if (selectedPermissionUserIds.length === 0) {
        const firstConfigurableUser = state.settings.users.find((user) => user.role !== 'admin');
        state.settings.selectedPermissionUserIds = firstConfigurableUser ? [String(firstConfigurableUser.id)] : [];
      } else {
        state.settings.selectedPermissionUserIds = selectedPermissionUserIds;
      }
    } finally {
      state.settings.loadingUsers = false;
      renderSettingsModal();
    }

    if (state.settings.activeTab === 'permissions') {
      await ensureTerminalAccessLoaded({ force: true });
    }
  }

  async function ensureSettingsRolesLoaded({ force = false } = {}) {
    if (!canManagePermissions()) {
      renderSettingsModal();
      return;
    }
    if (!force && state.settings.rolesLoaded) {
      renderSettingsModal();
      return;
    }

    const response = await api('/api/admin/roles');
    state.settings.roles = response.roles || [];
    state.settings.rolesLoaded = true;
    if (!state.settings.roles.some((role) => role.key === state.settings.selectedRoleKey)) {
      state.settings.selectedRoleKey = state.settings.roles.find((role) => role.key !== 'admin')?.key || state.settings.roles[0]?.key || '';
    }
    renderSettingsModal();
  }

  async function ensureAuditLogsLoaded({ force = false } = {}) {
    if (!canViewAudit()) {
      state.settings.auditLogs = [];
      state.settings.auditStatusMessage = '当前账号没有审计查看权限';
      renderSettingsModal();
      return;
    }
    if (!force && state.settings.auditLoading === false && state.settings.auditLogs.length > 0) {
      renderSettingsModal();
      return;
    }

    state.settings.auditLoading = true;
    state.settings.auditStatusMessage = '';
    renderSettingsModal();
    try {
      const response = await api('/api/admin/audit-logs?limit=200');
      state.settings.auditLogs = response.logs || [];
      state.settings.auditStatusMessage = '';
    } catch (error) {
      state.settings.auditLogs = [];
      state.settings.auditStatusMessage = error.message;
    } finally {
      state.settings.auditLoading = false;
      renderSettingsModal();
    }
  }

  async function ensureTerminalAccessLoaded({ force = false } = {}) {
    if (state.settings.activeTab !== 'permissions' || !canManagePermissions()) {
      state.settings.terminalAccessSessions = [];
      state.settings.terminalAccessLoadedUserId = '';
      renderSettingsModal();
      return;
    }

    const targetUserId = String((state.settings.selectedPermissionUserIds || [])[0] || '');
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
    const locked = Boolean(state.settings.forceProfileUpdate);
    for (const button of elements.settingsTabs) {
      button.classList.toggle('active', button.dataset.settingsTab === state.settings.activeTab);
      button.disabled = locked && ['system', 'users', 'roles', 'permissions', 'audit'].includes(button.dataset.settingsTab);
    }

    elements.settingsClose.disabled = locked;
    elements.settingsCloseTop.disabled = locked;
    elements.profileUsername.disabled = false;
    elements.profileCurrentPassword.required = Boolean(state.me?.mustChangePassword);
    elements.profileNextPassword.required = Boolean(state.me?.mustChangePassword);
    elements.profileConfirmPassword.required = Boolean(state.me?.mustChangePassword);

    for (const [tab, page] of Object.entries(elements.settingsPages)) {
      page.classList.toggle('hidden', tab !== state.settings.activeTab);
    }

    renderSettingsOverview();
    renderSystemSettings();
    renderUserManagement();
    renderRoleManagement();
    renderPermissionManagement();
    renderAuditLogs();
  }

  function renderSettingsOverview() {
    const runtimeCards = [
      {
        title: '当前账号',
        description: `${state.me?.username || '—'} · ${getRoleLabel(state.me?.role || '—')} · ${state.me?.mustChangePassword ? '首次登录待改密' : `${Object.values(state.me?.permissions || {}).filter(Boolean).length} 项权限启用`}`,
      },
      {
        title: '工作目录边界',
        description: `系统工作目录根为 ${state.runtime?.systemWorkdirRoot || state.runtime?.defaultWorkdir || '—'}。终端、文件模式和 VS Code 都被限制在当前会话工作目录根内。`,
      },
      {
        title: '终端服务',
        description: state.runtime?.tmuxAvailable
          ? `默认 Shell 为 ${state.runtime.defaultShell || '—'}，终端会话可正常创建与附着。`
          : '当前宿主机缺少终端会话运行依赖。',
      },
      {
        title: '对外代理入口',
        description: state.runtime?.publicUrlPrefix
          ? `当前对外服务前缀为 ${state.runtime.publicUrlPrefix}。`
          : '当前未显式配置对外服务 URL 前缀，因此顶部代理地址不会展示。',
      },
      {
        title: '编辑器集成',
        description: state.runtime?.editor?.available
          ? '远程编辑器已接通，直接复用工作台登录态。'
          : `远程编辑器当前不可用：${state.runtime?.editor?.reason || '当前宿主机不可用'}`,
      },
    ];

    const capabilityCards = [
      '浏览器终端支持中文输入、断线重连和多终端标签页。',
      '文件模式支持类 Finder 列表浏览、右键下载、删除、重命名和 VS Code 打开。',
      '系统配置集中承载修改密码、用户配置和权限配置。',
      'macOS 下终端会拦截越过工作目录根的 `cd`、`pushd` 和 `popd` 操作。',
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

  function renderSystemSettings() {
    const canConfigureSystem = state.me?.role === 'admin';
    if (elements.systemPublicUrlPrefix) {
      elements.systemPublicUrlPrefix.value = state.runtime?.publicUrlPrefix || '';
      elements.systemPublicUrlPrefix.disabled = !canConfigureSystem;
    }
    if (elements.systemWorkdirRoot) {
      elements.systemWorkdirRoot.value = state.runtime?.systemWorkdirRoot || state.runtime?.defaultWorkdir || '';
      elements.systemWorkdirRoot.disabled = !canConfigureSystem;
    }
    if (elements.systemSettingsSubmit) {
      elements.systemSettingsSubmit.disabled = !canConfigureSystem;
    }
    if (elements.systemSettingsStatus) {
      elements.systemSettingsStatus.textContent = canConfigureSystem
        ? (state.settings.systemStatusMessage || '系统配置会立即影响新建终端、代理地址展示和默认工作目录。')
        : '只有管理员可以修改系统配置。';
    }
    if (elements.configExportButton) {
      elements.configExportButton.disabled = !canConfigureSystem || state.sessions.length === 0;
    }
    if (elements.configImportPick) {
      elements.configImportPick.disabled = !canConfigureSystem;
    }
    if (elements.configTransferStatus) {
      elements.configTransferStatus.textContent = state.settings.configTransferStatus
        || (canConfigureSystem ? '导入时默认保留当前机器的地址和根目录，可按项切换为导入值。' : '只有管理员可以执行导入导出。');
    }
    renderConfigExportSessionList();
    renderConfigBundleReview();
  }

  function renderUserManagement() {
    const canEditUsers = canManageUsers();
    const allUsers = state.settings.users;
    const filteredUsers = allUsers.filter((user) => matchesSettingsSearch(user.username, state.settings.userSearchQuery));
    const totalPages = Math.max(1, Math.ceil(filteredUsers.length / USER_PAGE_SIZE));
    const currentPage = Math.max(1, Math.min(totalPages, Number(state.settings.userPage || 1)));
    const startIndex = (currentPage - 1) * USER_PAGE_SIZE;
    const users = filteredUsers.slice(startIndex, startIndex + USER_PAGE_SIZE);
    state.settings.userPage = currentPage;

    if (elements.userSearchInput) {
      elements.userSearchInput.value = state.settings.userSearchQuery || '';
    }
    elements.userCreateButton.disabled = !canEditUsers;
    elements.userPagePrev.disabled = !canEditUsers || currentPage <= 1;
    elements.userPageNext.disabled = !canEditUsers || currentPage >= totalPages;
    elements.userPageStatus.textContent = filteredUsers.length === 0
      ? '第 0 页 / 共 0 条'
      : `第 ${currentPage} 页 / 共 ${totalPages} 页 · ${filteredUsers.length} 条`;

    if (!canEditUsers) {
      elements.userManagementStatus.textContent = '当前账号没有用户配置权限';
    } else if (state.settings.loadingUsers) {
      elements.userManagementStatus.textContent = '正在加载用户...';
    } else if (state.settings.userStatusMessage) {
      elements.userManagementStatus.textContent = state.settings.userStatusMessage;
    } else {
      elements.userManagementStatus.textContent = state.settings.userSearchQuery
        ? `共 ${allUsers.length} 个用户，当前命中 ${users.length} 个`
        : `共 ${allUsers.length} 个用户`;
    }

    elements.userList.innerHTML = '';
    if (users.length === 0) {
      elements.userList.innerHTML = state.settings.userSearchQuery
        ? '<p class="session-meta">没有匹配的用户。</p>'
        : '<p class="session-meta">当前没有可配置用户。</p>';
    } else {
      for (const user of users) {
        const row = document.createElement('article');
        row.className = `settings-user-row${String(user.id) === String(state.settings.selectedUserId) ? ' active' : ''}`;
        row.innerHTML = `
          <div class="settings-user-copy">
            <div class="settings-user-heading">
              <strong>${escapeHtml(user.username)}</strong>
              <span class="settings-role-pill ${escapeHtml(user.role)}">${escapeHtml(getRoleLabel(user.role))}</span>
            </div>
            <div class="settings-user-meta">
              <span class="settings-user-meta-pill ${user.mustChangePassword ? 'warning' : 'success'}">${escapeHtml(user.mustChangePassword ? '首次登录待改密' : '已激活')}</span>
              <span>${escapeHtml(describeUserPermissions(user))}</span>
            </div>
          </div>
        `;
        const actions = document.createElement('div');
        actions.className = 'settings-user-row-actions';
        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.className = 'secondary';
        editButton.textContent = '编辑';
        editButton.disabled = !canEditUsers || user.role === 'admin';
        editButton.addEventListener('click', (event) => {
          event.stopPropagation();
          state.settings.selectedUserId = String(user.id);
          openUserEditorModal({ mode: 'edit', user });
        });
        const permissionButton = document.createElement('button');
        permissionButton.type = 'button';
        permissionButton.className = 'secondary';
        permissionButton.textContent = '权限配置';
        permissionButton.disabled = !canManagePermissions() || user.role === 'admin';
        permissionButton.addEventListener('click', (event) => {
          event.stopPropagation();
          openPermissionsForUser(user.id).catch((error) => showAlert(error.message));
        });
        actions.append(editButton, permissionButton);
        row.addEventListener('click', () => {
          state.settings.selectedUserId = String(user.id);
          state.settings.userStatusMessage = '';
          renderUserManagement();
        });
        row.append(actions);
        elements.userList.append(row);
      }
    }
  }

  function renderRoleManagement() {
    if (!elements.roleList || !elements.roleManagementStatus) {
      return;
    }

    const canEditRoles = canManagePermissions();
    const roles = state.settings.roles || [];
    elements.roleCreateButton.disabled = !canEditRoles;
    elements.roleList.innerHTML = '';

    if (!canEditRoles) {
      elements.roleManagementStatus.textContent = '当前账号没有角色配置权限';
      elements.roleList.innerHTML = '<p class="session-meta">当前账号无法查看角色配置。</p>';
      return;
    }

    elements.roleManagementStatus.textContent = state.settings.roleStatusMessage || `共 ${roles.length} 个角色`;
    if (roles.length === 0) {
      elements.roleList.innerHTML = '<p class="session-meta">当前没有可展示角色。</p>';
      return;
    }

    for (const role of roles) {
      const row = document.createElement('article');
      row.className = `settings-user-row${role.key === state.settings.selectedRoleKey ? ' active' : ''}`;
      row.innerHTML = `
        <div class="settings-user-copy">
          <div class="settings-user-heading">
            <strong>${escapeHtml(role.label)}</strong>
            <span class="settings-role-pill ${escapeHtml(role.key)}">${escapeHtml(role.key)}</span>
          </div>
          <div class="settings-user-meta">
            <span class="settings-user-meta-pill ${role.systemRole ? 'warning' : 'success'}">${escapeHtml(role.systemRole ? '系统角色' : '自定义角色')}</span>
            <span>${escapeHtml(`${Object.values(role.permissions || {}).filter(Boolean).length} 项权限启用 · ${role.assignedUserCount || 0} 个用户`)}</span>
          </div>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'settings-user-row-actions';
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'secondary';
      editButton.textContent = '编辑';
      editButton.disabled = !canEditRoles;
      editButton.addEventListener('click', (event) => {
        event.stopPropagation();
        state.settings.selectedRoleKey = role.key;
        openRoleEditorModal({ mode: 'edit', role });
      });
      actions.append(editButton);
      row.append(actions);
      row.addEventListener('click', () => {
        state.settings.selectedRoleKey = role.key;
        state.settings.roleStatusMessage = '';
        renderRoleManagement();
      });
      elements.roleList.append(row);
    }
  }

  function renderAuditLogs() {
    if (!elements.auditLogList || !elements.auditLogStatus) {
      return;
    }
    const canAudit = canViewAudit();
    if (elements.auditSearchInput) {
      elements.auditSearchInput.value = state.settings.auditQuery || '';
      elements.auditSearchInput.disabled = !canAudit;
    }

    if (!canAudit) {
      elements.auditLogStatus.textContent = '当前账号没有审计查看权限';
      elements.auditLogList.innerHTML = '<p class="session-meta">没有可展示的审计记录。</p>';
      return;
    }

    if (state.settings.auditLoading) {
      elements.auditLogStatus.textContent = '正在加载审计记录...';
      elements.auditLogList.innerHTML = '<p class="session-meta">正在加载审计记录...</p>';
      return;
    }

    const logs = (state.settings.auditLogs || []).filter((log) => matchesAuditLog(log, state.settings.auditQuery));
    elements.auditLogStatus.textContent = state.settings.auditStatusMessage
      || (state.settings.auditQuery
        ? `最近 ${state.settings.auditLogs.length} 条审计事件，当前命中 ${logs.length} 条`
        : `最近 ${logs.length} 条审计事件`);
    if (logs.length === 0) {
      elements.auditLogList.innerHTML = state.settings.auditQuery
        ? '<p class="session-meta">没有匹配的审计记录。</p>'
        : '<p class="session-meta">当前没有审计记录。</p>';
      return;
    }

    elements.auditLogList.innerHTML = logs.map((log) => {
      const metadata = formatAuditMetadata(log.metadata);
      return `
        <article class="audit-log-row">
          <div class="audit-log-main">
            <div class="audit-log-line">
              <strong>${escapeHtml(log.eventType)}</strong>
              <span class="audit-log-badge ${log.result === 'success' ? 'success' : 'failed'}">${escapeHtml(log.result)}</span>
            </div>
            <div class="audit-log-meta">
              <span>${escapeHtml(formatDateTime(log.createdAt))}</span>
              <span>${escapeHtml(log.username || 'system')}</span>
              <span>${escapeHtml(log.targetType || '—')}</span>
              <span>${escapeHtml(log.targetId || '—')}</span>
              <span>${escapeHtml(log.ipAddress || '—')}</span>
            </div>
            ${metadata ? `<p class="audit-log-message">${escapeHtml(metadata)}</p>` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  async function openPermissionsForUser(userId) {
    const targetId = String(userId);
    state.settings.selectedUserId = targetId;
    state.settings.selectedPermissionUserIds = [targetId];
    state.settings.permissionUserQuery = '';
    state.settings.permissionStatusMessage = '';
    state.settings.terminalAccessLoadedUserId = '';
    await openSettingsModal('permissions');
    await ensureTerminalAccessLoaded({ force: true });
    renderSettingsModal();
  }

  function renderPermissionManagement() {
    const canEditPermissions = canManagePermissions();
    const allUsers = state.settings.users.filter((user) => user.role !== 'admin');
    const selectedUserIds = new Set((state.settings.selectedPermissionUserIds || []).map(String));
    const users = allUsers.filter((user) => (
      matchesSettingsSearch(user.username, state.settings.permissionUserQuery) || selectedUserIds.has(String(user.id))
    ));

    if (elements.permissionsUserSearch) {
      elements.permissionsUserSearch.value = state.settings.permissionUserQuery || '';
      elements.permissionsUserSearch.disabled = !canEditPermissions || allUsers.length === 0;
    }
    elements.permissionSave.disabled = !canEditPermissions || allUsers.length === 0 || selectedUserIds.size === 0;
    elements.permissionGrid.innerHTML = '';
    elements.terminalAccessGrid.innerHTML = '';
    renderPermissionUserPicker(users, selectedUserIds, canEditPermissions);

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
      : (state.settings.permissionStatusMessage
        || (state.settings.permissionUserQuery
          ? `共 ${allUsers.length} 个可配置用户，当前命中 ${users.length} 个`
          : `共 ${allUsers.length} 个可配置用户`));

    const selectedUser = allUsers.find((user) => String(user.id) === String((state.settings.selectedPermissionUserIds || [])[0] || ''));
    if (!selectedUser) {
      elements.permissionGrid.innerHTML = allUsers.length === 0
        ? '<p class="session-meta">当前只有管理员账号，管理员权限固定为全量，不在这里配置。</p>'
        : '<p class="session-meta">请选择一个或多个用户。</p>';
      return;
    }
    const role = state.settings.roles.find((item) => item.key === selectedUser.role);
    elements.permissionGrid.innerHTML = `
      <section class="permission-group permission-summary-card">
        <h4>角色权限来源</h4>
        <div class="permission-list">
          <div class="permission-row permission-row-static">
            <div>
              <strong>${escapeHtml(selectedUser.username)}</strong>
              <span>当前角色：${escapeHtml(role?.label || getRoleLabel(selectedUser.role))} · ${escapeHtml(selectedUser.role)}</span>
            </div>
          </div>
          <div class="permission-row permission-row-static">
            <div>
              <strong>权限模板</strong>
              <span>全局权限按角色统一下发。这里仅配置终端访问范围和终端/文件明细权限。</span>
            </div>
          </div>
        </div>
      </section>
    `;

    renderTerminalAccessGrid(selectedUser);
  }

  function renderPermissionUserPicker(users, selectedUserIds, canEditPermissions) {
    if (elements.permissionsUserChipList) {
      elements.permissionsUserChipList.innerHTML = '';
      for (const userId of state.settings.selectedPermissionUserIds || []) {
        const user = state.settings.users.find((candidate) => String(candidate.id) === String(userId));
        if (!user) {
          continue;
        }
        const chip = document.createElement('span');
        chip.className = 'user-chip';
        chip.innerHTML = `<span>${escapeHtml(user.username)}</span>`;
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.textContent = '×';
        removeButton.disabled = !canEditPermissions;
        removeButton.addEventListener('click', () => {
          togglePermissionUserSelection(user.id, false);
        });
        chip.append(removeButton);
        elements.permissionsUserChipList.append(chip);
      }
    }

    if (!elements.permissionsUserResults) {
      return;
    }
    elements.permissionsUserResults.innerHTML = '';
    if (!canEditPermissions) {
      return;
    }
    if (users.length === 0) {
      elements.permissionsUserResults.innerHTML = '<p class="session-meta">没有匹配的用户。</p>';
      return;
    }

    for (const user of users.slice(0, 12)) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `user-search-result${selectedUserIds.has(String(user.id)) ? ' active' : ''}`;
      row.innerHTML = `
        <strong>${escapeHtml(user.username)}</strong>
        <span>${selectedUserIds.has(String(user.id)) ? '已选中' : '点击选择'}</span>
      `;
      row.addEventListener('click', () => {
        togglePermissionUserSelection(user.id, !selectedUserIds.has(String(user.id)));
      });
      elements.permissionsUserResults.append(row);
    }
  }

  function togglePermissionUserSelection(userId, checked) {
    const nextSelected = new Set((state.settings.selectedPermissionUserIds || []).map(String));
    if (checked) {
      nextSelected.add(String(userId));
    } else {
      nextSelected.delete(String(userId));
    }
    state.settings.selectedPermissionUserIds = [...nextSelected];
    state.settings.permissionStatusMessage = '';
    state.settings.terminalAccessLoadedUserId = '';
    ensureTerminalAccessLoaded({ force: true }).catch((error) => {
      state.settings.permissionStatusMessage = error.message;
      renderSettingsModal();
    });
    renderSettingsModal();
  }

  function renderTerminalAccessGrid(selectedUser) {
    const sessions = state.settings.terminalAccessSessions || [];
    const accessCatalog = state.runtime?.terminalAccessCatalog || [];
    elements.terminalAccessGrid.innerHTML = '';

    const intro = document.createElement('p');
    intro.className = 'session-meta';
    const selectedCount = (state.settings.selectedPermissionUserIds || []).length;
    intro.textContent = selectedCount > 1
      ? `当前以 ${selectedUser.username} 为模板，保存时会把同一套终端访问授权批量应用到已选中的 ${selectedCount} 个用户。`
      : '终端共享按终端逐项授权。角色权限决定功能上限，这里的终端级权限决定该用户能操作哪些终端与文件。';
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

    const bulkActions = document.createElement('div');
    bulkActions.className = 'terminal-access-actions';
    const selectAllButton = document.createElement('button');
    selectAllButton.type = 'button';
    selectAllButton.className = 'secondary';
    selectAllButton.textContent = '全部会话全选';
    selectAllButton.addEventListener('click', () => setAllTerminalAccess(true));
    const clearAllButton = document.createElement('button');
    clearAllButton.type = 'button';
    clearAllButton.className = 'secondary';
    clearAllButton.textContent = '全部会话清空';
    clearAllButton.addEventListener('click', () => setAllTerminalAccess(false));
    bulkActions.append(selectAllButton, clearAllButton);
    elements.terminalAccessGrid.append(bulkActions);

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
      const headerActions = document.createElement('div');
      headerActions.className = 'terminal-access-header-actions';
      if (!session.access?.isOwner) {
        const selectSessionButton = document.createElement('button');
        selectSessionButton.type = 'button';
        selectSessionButton.className = 'secondary';
        selectSessionButton.textContent = '全选此会话';
        selectSessionButton.addEventListener('click', () => setSessionTerminalAccess(session.id, true));
        headerActions.append(selectSessionButton);
      }
      header.append(headerActions);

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

  function setAllTerminalAccess(checked) {
    for (const session of state.settings.terminalAccessSessions || []) {
      if (session.access?.isOwner) {
        continue;
      }
      setSessionTerminalAccess(session.id, checked);
    }
  }

  function setSessionTerminalAccess(sessionId, checked) {
    for (const definition of state.runtime?.terminalAccessCatalog || []) {
      const field = elements.permissionForm.elements[terminalAccessFieldName(sessionId, definition.key)];
      if (field) {
        field.checked = checked;
      }
    }
  }

  function openUserEditorModal({ mode = 'create', user = null } = {}) {
    const canEditUsers = canManageUsers();
    const isEdit = mode === 'edit' && user;
    const immutable = isEdit && user.role === 'admin';
    const roleOptions = state.settings.roles.length > 0
      ? state.settings.roles
      : [{ key: 'member', label: '成员' }, { key: 'admin', label: '管理员' }];
    elements.userEditorMode.value = isEdit ? 'edit' : 'create';
    elements.userEditorId.value = isEdit ? String(user.id) : '';
    elements.userEditorTitle.textContent = isEdit ? `编辑用户` : '新增用户';
    elements.userEditorUsername.value = isEdit ? user.username : '';
    elements.userEditorRole.innerHTML = roleOptions.map((role) => `
      <option value="${escapeHtml(role.key)}">${escapeHtml(`${role.label} · ${role.key}`)}</option>
    `).join('');
    elements.userEditorRole.value = isEdit ? user.role : 'member';
    elements.userEditorPassword.value = '';
    elements.userEditorDelete.classList.toggle('hidden', !isEdit || immutable);
    elements.userEditorDelete.disabled = !canEditUsers || !isEdit || immutable;
    elements.userEditorUsername.disabled = !canEditUsers || immutable;
    elements.userEditorRole.disabled = !canEditUsers || immutable;
    elements.userEditorPassword.disabled = !canEditUsers || immutable;
    elements.userEditorSubmit.disabled = !canEditUsers || immutable;
    elements.userEditorSubmit.textContent = isEdit ? '保存用户' : '创建用户';
    elements.userEditorStatus.textContent = immutable
      ? '管理员账号固定拥有全量权限，不可编辑或删除。'
      : isEdit
        ? '支持修改用户名、角色或重置密码。'
        : '新增用户默认自动生成复杂随机密码，首次登录必须先修改密码。';
    elements.userEditorModal.showModal();
    window.setTimeout(() => elements.userEditorUsername.focus(), 0);
  }

  function closeUserEditorModal() {
    elements.userEditorStatus.textContent = '';
    if (elements.userEditorModal.open) {
      elements.userEditorModal.close();
    }
  }

  async function submitUserEditorForm(event) {
    event.preventDefault();
    requireClientPermission('system.manageUsers', '当前账号没有用户配置权限');
    const mode = elements.userEditorMode.value === 'edit' ? 'edit' : 'create';
    const targetId = elements.userEditorId.value;
    const username = elements.userEditorUsername.value.trim();
    const role = elements.userEditorRole.value;
    const password = elements.userEditorPassword.value.trim();
    const targetUser = targetId
      ? state.settings.users.find((user) => String(user.id) === String(targetId))
      : null;

    if (targetUser?.role === 'admin') {
      throw new Error('管理员账号不可编辑');
    }

    if (mode === 'create') {
      const response = await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ password, role, username }),
      });
      state.settings.userStatusMessage = `已添加用户 ${response.user.username}`;
      state.settings.selectedUserId = String(response.user.id);
      if (response.user.role !== 'admin') {
        state.settings.selectedPermissionUserIds = [String(response.user.id)];
      }
      if (response.generatedPassword) {
        await showAlert(`用户 ${response.user.username} 已创建。\n初始随机密码：${response.generatedPassword}\n首次登录必须修改密码。`, {
          title: '随机密码已生成',
        });
      }
    } else {
      await api(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ password, role, username }),
      });
      state.settings.userStatusMessage = `已更新用户 ${username}`;
      state.settings.selectedUserId = String(targetId);
    }

    closeUserEditorModal();
    await ensureSettingsUsersLoaded({ force: true });
    await refreshCurrentUser();
    renderSettingsModal();
  }

  function openRoleEditorModal({ mode = 'create', role = null } = {}) {
    const canEditRoles = canManagePermissions();
    const isEdit = mode === 'edit' && role;
    const immutable = Boolean(role?.immutable);
    const undeletable = Boolean(role?.immutable || role?.key === 'member');
    elements.roleEditorMode.value = isEdit ? 'edit' : 'create';
    elements.roleEditorKeyCurrent.value = isEdit ? role.key : '';
    elements.roleEditorTitle.textContent = isEdit ? '编辑角色' : '新增角色';
    elements.roleEditorKey.value = isEdit ? role.key : '';
    elements.roleEditorLabel.value = isEdit ? role.label : '';
    elements.roleEditorKey.disabled = !canEditRoles || isEdit;
    elements.roleEditorLabel.disabled = !canEditRoles || (immutable && role.key === 'admin');
    elements.roleEditorDelete.classList.toggle('hidden', !isEdit || undeletable);
    elements.roleEditorDelete.disabled = !canEditRoles || !isEdit || undeletable;
    elements.roleEditorSubmit.disabled = !canEditRoles || immutable;
    elements.roleEditorStatus.textContent = immutable
      ? '管理员角色固定全量权限，不可修改或删除。'
      : undeletable
        ? '成员角色默认提供基础能力，可编辑权限但不可删除。'
      : isEdit
        ? '角色权限会同步应用到绑定该角色的用户。'
        : '新角色创建后可直接分配给用户。';
    renderRoleEditorPermissionGrid(role || {
      key: 'member',
      permissions: defaultRolePermissionsForEditor(),
    }, { disabled: !canEditRoles || immutable });
    elements.roleEditorModal.showModal();
    window.setTimeout(() => (isEdit ? elements.roleEditorLabel : elements.roleEditorKey)?.focus(), 0);
  }

  function renderRoleEditorPermissionGrid(role, { disabled = false } = {}) {
    elements.roleEditorPermissionGrid.innerHTML = '';
    const catalog = state.runtime?.permissionCatalog || [];
    for (const category of ['terminal', 'files', 'system']) {
      const group = document.createElement('section');
      group.className = 'permission-group';
      group.innerHTML = `<h4>${escapeHtml(category === 'terminal' ? '终端权限' : category === 'files' ? '文件权限' : '系统权限')}</h4>`;
      const list = document.createElement('div');
      list.className = 'permission-list';
      for (const definition of catalog.filter((item) => item.category === category)) {
        const row = document.createElement('label');
        row.className = 'permission-row';
        row.innerHTML = `
          <input type="checkbox" name="${escapeHtml(roleEditorPermissionFieldName(definition.key))}" ${role.permissions?.[definition.key] ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
          <div>
            <strong>${escapeHtml(definition.label)}</strong>
            <span>${escapeHtml(definition.description)}</span>
          </div>
        `;
        list.append(row);
      }
      group.append(list);
      elements.roleEditorPermissionGrid.append(group);
    }
  }

  function closeRoleEditorModal() {
    elements.roleEditorStatus.textContent = '';
    if (elements.roleEditorModal.open) {
      elements.roleEditorModal.close();
    }
  }

  async function submitRoleEditorForm(event) {
    event.preventDefault();
    requireClientPermission('system.managePermissions', '当前账号没有角色配置权限');
    const mode = elements.roleEditorMode.value === 'edit' ? 'edit' : 'create';
    const roleKey = mode === 'edit' ? elements.roleEditorKeyCurrent.value : elements.roleEditorKey.value.trim().toLowerCase();
    const label = elements.roleEditorLabel.value.trim();
    const permissions = readRoleEditorPermissions();

    if (mode === 'create') {
      const response = await api('/api/admin/roles', {
        method: 'POST',
        body: JSON.stringify({ key: roleKey, label, permissions }),
      });
      state.settings.roleStatusMessage = `已创建角色 ${response.role.label}`;
      state.settings.selectedRoleKey = response.role.key;
    } else {
      const response = await api(`/api/admin/roles/${encodeURIComponent(roleKey)}`, {
        method: 'PATCH',
        body: JSON.stringify({ label }),
      });
      await api(`/api/admin/roles/${encodeURIComponent(roleKey)}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions }),
      });
      state.settings.roleStatusMessage = `已更新角色 ${response.role.label}`;
      state.settings.selectedRoleKey = roleKey;
    }

    closeRoleEditorModal();
    await ensureSettingsRolesLoaded({ force: true });
    await ensureSettingsUsersLoaded({ force: true });
    await refreshCurrentUser();
    renderSettingsModal();
  }

  async function deleteRoleFromEditorModal() {
    requireClientPermission('system.managePermissions', '当前账号没有角色配置权限');
    const roleKey = elements.roleEditorKeyCurrent.value;
    const targetRole = state.settings.roles.find((role) => role.key === roleKey);
    if (!targetRole) {
      throw new Error('请选择一个角色');
    }
    if (targetRole.immutable) {
      throw new Error('系统角色不可删除');
    }
    if (!await showConfirm(`确定删除角色 ${targetRole.label} 吗？`, {
      confirmLabel: '删除',
      title: '删除角色',
    })) {
      return;
    }

    await api(`/api/admin/roles/${encodeURIComponent(roleKey)}`, { method: 'DELETE' });
    state.settings.roleStatusMessage = `已删除角色 ${targetRole.label}`;
    state.settings.selectedRoleKey = '';
    closeRoleEditorModal();
    await ensureSettingsRolesLoaded({ force: true });
    await ensureSettingsUsersLoaded({ force: true });
    renderSettingsModal();
  }

  async function deleteUserFromEditorModal() {
    requireClientPermission('system.manageUsers', '当前账号没有用户配置权限');
    const targetId = elements.userEditorId.value;
    const targetUser = state.settings.users.find((user) => String(user.id) === String(targetId));
    if (!targetUser) {
      throw new Error('请选择一个用户');
    }
    if (targetUser.role === 'admin') {
      throw new Error('管理员账号不可删除');
    }
    if (!await showConfirm(`确定删除用户 ${targetUser.username} 吗？`, {
      confirmLabel: '删除',
      title: '删除用户',
    })) {
      return;
    }

    await api(`/api/admin/users/${targetId}`, { method: 'DELETE' });
    state.settings.userStatusMessage = `已删除用户 ${targetUser.username}`;
    state.settings.selectedUserId = '';
    state.settings.selectedPermissionUserIds = (state.settings.selectedPermissionUserIds || [])
      .filter((userId) => String(userId) !== String(targetId));
    closeUserEditorModal();
    await ensureSettingsUsersLoaded({ force: true });
    await refreshCurrentUser();
    renderSettingsModal();
  }

  async function submitPermissionForm(event) {
    event.preventDefault();
    requireClientPermission('system.managePermissions', '当前账号没有权限配置权限');
    const targetIds = [...new Set((state.settings.selectedPermissionUserIds || []).map(String))];
    if (targetIds.length === 0) {
      state.settings.permissionStatusMessage = '请选择一个或多个用户';
      renderSettingsModal();
      return;
    }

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

    for (const targetId of targetIds) {
      await api(`/api/admin/users/${targetId}/terminal-access`, {
        method: 'PATCH',
        body: JSON.stringify({ grants }),
      });
    }
    state.settings.permissionStatusMessage = targetIds.length > 1
      ? `已批量更新 ${targetIds.length} 个用户的终端访问授权`
      : '终端访问授权已更新';
    await ensureSettingsUsersLoaded({ force: true });
    await ensureTerminalAccessLoaded({ force: true });
    await refreshCurrentUser();
  }

  async function submitSystemSettingsForm(event) {
    event.preventDefault();
    if (state.me?.role !== 'admin') {
      throw new Error('只有管理员可以修改系统配置');
    }
    const response = await api('/api/admin/system-settings', {
      method: 'PATCH',
      body: JSON.stringify({
        publicUrlPrefix: elements.systemPublicUrlPrefix?.value.trim(),
        systemWorkdirRoot: elements.systemWorkdirRoot?.value.trim(),
      }),
    });
    state.settings.systemStatusMessage = '系统配置已保存';
    state.runtime = {
      ...(state.runtime || {}),
      publicUrlPrefix: response.settings.publicUrlPrefix,
      systemWorkdirRoot: response.settings.systemWorkdirRoot,
      defaultWorkdir: response.settings.systemWorkdirRoot,
    };
    await refreshCurrentUser();
    renderSettingsModal();
  }

  function renderConfigExportSessionList() {
    if (!elements.configExportSessionList) {
      return;
    }
    const sessions = state.sessions || [];
    const validIds = new Set(sessions.map((session) => session.id));
    state.settings.exportSessionIds = (state.settings.exportSessionIds || []).filter((sessionId) => validIds.has(sessionId));
    if (state.settings.exportSessionIds.length === 0) {
      state.settings.exportSessionIds = sessions.map((session) => session.id);
    }

    if (sessions.length === 0) {
      elements.configExportSessionList.innerHTML = '<p class="session-meta">当前没有可导出的终端会话。</p>';
      return;
    }

    elements.configExportSessionList.innerHTML = '';
    for (const session of sessions) {
      const row = document.createElement('label');
      row.className = 'settings-export-session-row';
      row.innerHTML = `
        <input type="checkbox" ${state.settings.exportSessionIds.includes(session.id) ? 'checked' : ''}>
        <div>
          <strong>${escapeHtml(session.displayName)}</strong>
          <span>${escapeHtml(session.cwd)}</span>
        </div>
      `;
      const checkbox = row.querySelector('input');
      checkbox.addEventListener('change', () => {
        toggleExportSessionSelection(session.id, checkbox.checked);
      });
      elements.configExportSessionList.append(row);
    }
  }

  function toggleExportSessionSelection(sessionId, checked) {
    const nextSelected = new Set(state.settings.exportSessionIds || []);
    if (checked) {
      nextSelected.add(sessionId);
    } else {
      nextSelected.delete(sessionId);
    }
    state.settings.exportSessionIds = [...nextSelected];
    renderSystemSettings();
  }

  async function exportConfigBundle() {
    if (state.me?.role !== 'admin') {
      throw new Error('只有管理员可以导出配置');
    }
    const sessionIds = state.settings.exportSessionIds || [];
    const response = await api('/api/admin/config-bundles/export', {
      method: 'POST',
      body: JSON.stringify({ sessionIds }),
    });
    downloadJsonFile(response.bundle, `rda-config-${formatDateStamp(new Date())}.json`);
    state.settings.configTransferStatus = `已导出 ${response.bundle.sessions?.length || 0} 个终端会话`;
    renderSettingsModal();
  }

  async function analyzeConfigBundleImport(event) {
    if (state.me?.role !== 'admin') {
      throw new Error('只有管理员可以导入配置');
    }
    const file = event?.target?.files?.[0];
    if (!file) {
      return;
    }
    const bundle = JSON.parse(await file.text());
    const response = await api('/api/admin/config-bundles/import/analyze', {
      method: 'POST',
      body: JSON.stringify({ bundle }),
    });
    state.settings.configBundleReview = {
      analysis: response.analysis,
      bundle: response.bundle,
      decisions: buildDefaultImportDecisions(response.analysis),
    };
    state.settings.configTransferStatus = `已载入导入配置，待确认 ${response.analysis.sessions.length} 个终端与 ${response.analysis.roles.length} 个角色`;
    if (elements.configImportInput) {
      elements.configImportInput.value = '';
    }
    renderSettingsModal();
  }

  function cancelConfigBundleImport() {
    state.settings.configBundleReview = null;
    state.settings.configTransferStatus = '已取消本次导入预览';
    if (elements.configImportInput) {
      elements.configImportInput.value = '';
    }
    renderSettingsModal();
  }

  function renderConfigBundleReview() {
    const review = state.settings.configBundleReview;
    if (!elements.configImportReview) {
      return;
    }
    elements.configImportReview.classList.toggle('hidden', !review);
    if (!review) {
      return;
    }

    elements.configImportReviewSettings.innerHTML = renderImportSettingCards(review);
    elements.configImportReviewRoles.innerHTML = renderImportRoleCards(review);
    elements.configImportReviewSessions.innerHTML = renderImportSessionCards(review);

    bindImportReviewControls();
  }

  async function applyConfigBundleImport() {
    const review = state.settings.configBundleReview;
    if (!review) {
      throw new Error('请先选择配置文件');
    }

    const response = await api('/api/admin/config-bundles/import/apply', {
      method: 'POST',
      body: JSON.stringify({
        bundle: review.bundle,
        decisions: review.decisions,
      }),
    });
    state.settings.configBundleReview = null;
    state.settings.configTransferStatus = `导入完成：${response.sessions.length} 个终端处理，${response.roles.length} 个角色处理`;
    await ensureSettingsRolesLoaded({ force: true });
    await ensureSettingsUsersLoaded({ force: true });
    await loadSessions();
    renderSettingsModal();
  }

  function buildDefaultImportDecisions(analysis) {
    return {
      roles: Object.fromEntries((analysis?.roles || [])
        .filter((role) => role.requiresChoice)
        .map((role) => [role.key, 'skip'])),
      sessions: Object.fromEntries((analysis?.sessions || [])
        .filter((session) => session.requiresChoice)
        .map((session) => [session.importId, 'skip'])),
      settings: Object.fromEntries((analysis?.settings || []).map((setting) => [setting.key, setting.recommended || 'current'])),
    };
  }

  function renderImportSettingCards(review) {
    return `
      <div class="import-review-section">
        <div class="settings-block-header">
          <h4>系统配置差异</h4>
          <p class="session-meta">默认保留当前机器值，避免把旧环境地址和根目录直接覆盖到新机器。</p>
        </div>
        ${(review.analysis?.settings || []).map((setting) => `
          <article class="import-review-card">
            <div class="import-review-copy">
              <strong>${escapeHtml(setting.label)}</strong>
              <span>当前：${escapeHtml(setting.currentValue || '空')}</span>
              <span>导入：${escapeHtml(setting.importedValue || '空')}</span>
            </div>
            <div class="import-review-actions">
              <label><input type="radio" name="import-setting:${escapeHtml(setting.key)}" value="current" ${review.decisions.settings?.[setting.key] !== 'import' ? 'checked' : ''}> 保留当前</label>
              <label><input type="radio" name="import-setting:${escapeHtml(setting.key)}" value="import" ${review.decisions.settings?.[setting.key] === 'import' ? 'checked' : ''}> 使用导入值</label>
            </div>
          </article>
        `).join('')}
      </div>
    `;
  }

  function renderImportRoleCards(review) {
    return `
      <div class="import-review-section">
        <div class="settings-block-header">
          <h4>角色导入</h4>
          <p class="session-meta">重名角色默认跳过；如果要把导入权限模板覆盖当前角色，可切换为替换。</p>
        </div>
        ${(review.analysis?.roles || []).map((role) => `
          <article class="import-review-card">
            <div class="import-review-copy">
              <strong>${escapeHtml(role.label)}</strong>
              <span>${escapeHtml(role.key)}</span>
            </div>
            <div class="import-review-actions">
              ${role.requiresChoice ? `
                <label><input type="radio" name="import-role:${escapeHtml(role.key)}" value="skip" ${review.decisions.roles?.[role.key] !== 'replace' ? 'checked' : ''}> 跳过</label>
                <label><input type="radio" name="import-role:${escapeHtml(role.key)}" value="replace" ${review.decisions.roles?.[role.key] === 'replace' ? 'checked' : ''}> 替换</label>
              ` : `<span class="settings-user-selection">${escapeHtml(role.identical ? '已一致，自动忽略' : role.action === 'create' ? '将创建' : '系统角色自动忽略')}</span>`}
            </div>
          </article>
        `).join('')}
      </div>
    `;
  }

  function renderImportSessionCards(review) {
    return `
      <div class="import-review-section">
        <div class="settings-block-header">
          <h4>终端导入</h4>
          <p class="session-meta">如果导入目录位于旧工作目录根内，系统会自动映射到当前根目录下对应相对路径。</p>
        </div>
        ${(review.analysis?.sessions || []).map((session) => `
          <article class="import-review-card">
            <div class="import-review-copy">
              <strong>${escapeHtml(session.displayName)}</strong>
              <span>目标目录：${escapeHtml(session.projectedCwd || '—')}</span>
              ${session.proxyPath ? `<span>代理路径：${escapeHtml(session.proxyPath)}</span>` : ''}
              ${session.existingDisplayName ? `<span>当前已存在同名终端：${escapeHtml(session.existingDisplayName)}</span>` : ''}
              ${session.existingProxyPath ? `<span>当前已存在同代理路径：${escapeHtml(session.existingProxyPath)}</span>` : ''}
            </div>
            <div class="import-review-actions">
              ${session.requiresChoice ? `
                <label><input type="radio" name="import-session:${escapeHtml(session.importId)}" value="skip" ${review.decisions.sessions?.[session.importId] !== 'copy' ? 'checked' : ''}> 跳过</label>
                <label><input type="radio" name="import-session:${escapeHtml(session.importId)}" value="copy" ${review.decisions.sessions?.[session.importId] === 'copy' ? 'checked' : ''}> 创建副本</label>
              ` : `<span class="settings-user-selection">${escapeHtml(session.identical ? '已一致，自动忽略' : session.action === 'create' ? '将创建' : '将跳过')}</span>`}
            </div>
          </article>
        `).join('')}
      </div>
    `;
  }

  function bindImportReviewControls() {
    for (const input of document.querySelectorAll('input[name^="import-setting:"]')) {
      input.addEventListener('change', () => {
        const key = input.name.split(':')[1];
        state.settings.configBundleReview.decisions.settings[key] = input.value;
      });
    }
    for (const input of document.querySelectorAll('input[name^="import-role:"]')) {
      input.addEventListener('change', () => {
        const key = input.name.split(':')[1];
        state.settings.configBundleReview.decisions.roles[key] = input.value;
      });
    }
    for (const input of document.querySelectorAll('input[name^="import-session:"]')) {
      input.addEventListener('change', () => {
        const key = input.name.split(':')[1];
        state.settings.configBundleReview.decisions.sessions[key] = input.value;
      });
    }
  }

  function downloadJsonFile(payload, fileName) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function formatDateStamp(value) {
    const date = value instanceof Date ? value : new Date(value);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}${month}${day}`;
  }

  function readRoleEditorPermissions() {
    const permissions = {};
    for (const definition of state.runtime?.permissionCatalog || []) {
      permissions[definition.key] = Boolean(elements.roleEditorForm.elements[roleEditorPermissionFieldName(definition.key)]?.checked);
    }
    return permissions;
  }

  function roleEditorPermissionFieldName(permissionKey) {
    return `role:${permissionKey}`;
  }

  function defaultRolePermissionsForEditor() {
    return Object.fromEntries((state.runtime?.permissionCatalog || []).map((definition) => [definition.key, false]));
  }

  function canManageUsers() {
    return hasClientPermission('system.manageUsers');
  }

  function canManagePermissions() {
    return hasClientPermission('system.managePermissions');
  }

  function canViewAudit() {
    return hasClientPermission('system.viewAudit');
  }

  function matchesSettingsSearch(value, query) {
    if (!query) {
      return true;
    }
    return String(value || '').toLowerCase().includes(query);
  }

  function getRoleLabel(role) {
    return state.settings.roles.find((item) => item.key === role)?.label
      || (role === 'admin' ? '管理员' : role === 'member' ? '成员' : role);
  }

  function describeUserPermissions(user) {
    const enabledCount = Object.values(user?.permissions || {}).filter(Boolean).length;
    return `${enabledCount} 项权限启用`;
  }

  function matchesAuditLog(log, query) {
    if (!query) {
      return true;
    }
    const haystack = [
      log.eventType,
      log.result,
      log.username,
      log.targetType,
      log.targetId,
      log.ipAddress,
      formatAuditMetadata(log.metadata),
    ].join(' ').toLowerCase();
    return haystack.includes(query);
  }

  function formatAuditMetadata(metadata) {
    if (!metadata || typeof metadata !== 'object') {
      return '';
    }
    return Object.entries(metadata)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .slice(0, 4)
      .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
      .join(' · ');
  }
})();
