/**
 * App State, Storage Persistence, User Profiles & Shared UI Helpers
 */

// --- LocalStorage Keys (giữ nguyên key để bảo toàn dữ liệu cũ của người dùng) ---
const STORAGE_KEY = 'graphcoloring_sudoku_gamestate_v1';
const SAVED_BOARDS_STORAGE_KEY = 'sudoku_saved_custom_boards_v1';
const THEME_STORAGE_KEY = 'sudoku_theme_pref_v1';
const USERS_STORAGE_KEY = 'sudoku_users_v2';
const ACTIVE_USER_STORAGE_KEY = 'sudoku_active_user_v2';
const USER_BOARDS_PREFIX = 'sudoku_user_boards_v2_';

const LEVEL_LABELS = { easy: 'Dễ', medium: 'Vừa', hard: 'Khó', expert: 'Chuyên gia' };
const MAX_MISTAKES = 3;

// --- Runtime Board & Mode State ---
let currentGraph = new SudokuGraph('9x9');
let currentColors = new Array(81).fill(0);
let precoloredMask = new Array(81).fill(false);
let initialClues = new Array(81).fill(0);
let currentSolution = null; // Nghiệm duy nhất dùng để chấm Đúng (xanh) / Sai (đỏ) ngay lập tức

let cornerNotes = Array.from({ length: 81 }, () => new Set());
let centerNotes = Array.from({ length: 81 }, () => new Set());
let inputMode = 'normal'; // 'normal' | 'corner' | 'center'

let isCustomCreationMode = false;
let customBoardEditingId = null;
let customBoardPreviousState = null;
let customTargetDifficulty = 'medium';

let currentWorkspaceMode = 'classic'; // 'classic' | 'algorithm' | 'custom'
let presentationMode = 'inspector';   // 'zen' | 'inspector'
let selectedClassicDifficulty = null;
let selectedClassicSize = '9x9';      // Mặc định chế độ truyền thống luôn là 9x9
let currentDifficultyLevel = 'medium';
let isGameOver = false;

let isXRayActive = false;
let xrayColor = 1;
let isHeatmapActive = false;
let conflictHeatmapData = new Array(81).fill(0);

let selectedVertex = null;
let currentHint = null;
let activeHintVertex = null;
let activeHintSecondaries = [];
let activeStepVertex = null;
let activeStepState = null; // 'evaluating' | 'assigned' | 'backtracked'

let isTimeTravelMode = false;
let timeTravelSavedState = null;
let lastSearchTree = [];

const undoStack = [];
const redoStack = [];

let simGenerator = null;
let simTimer = null;
let simSpeed = 120;
let isSimRunning = false;
const simStepHistory = [];

let mistakeCount = 0;
let timerSeconds = 0;
let timerInterval = null;

let currentCuratedPointers = { easy: 0, medium: 0, hard: 0, expert: 0 };
let lastRandomCuratedIndex = { easy: -1, medium: -1, hard: -1, expert: -1 };
let currentLibraryTab = 'easy';
let selectedSolvers = { wp: false, dsatur: true, bt: true };
let lastBenchmarkData = null;

let cachedCellElements = [];
let cachedNumpadCounts = [];
let cachedNumpadBtns = [];
let solvabilityCheckTimer = null;

// --- Shared Utility Helpers ---
function formatTime(totalSeconds) {
    const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const secs = String(totalSeconds % 60).padStart(2, '0');
    return `${mins}:${secs}`;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function createMiniBoardPreview(boardStr, variant = '9x9') {
    const miniGrid = document.createElement('div');
    miniGrid.className = 'mini-board-preview';
    const size = SudokuGraph.parseVariant(variant).size;
    const dotPx = size <= 4 ? 5 : (size <= 6 ? 4 : (size <= 9 ? 3 : 2));
    miniGrid.style.gridTemplateColumns = `repeat(${size}, ${dotPx}px)`;
    miniGrid.style.gridTemplateRows = `repeat(${size}, ${dotPx}px)`;

    const str = boardStr || '';
    for (let i = 0; i < size * size; i++) {
        const dot = document.createElement('div');
        dot.className = 'mini-board-dot';
        if (charToColor(str[i] || '.', size) > 0) dot.classList.add('filled');
        miniGrid.appendChild(dot);
    }
    return miniGrid;
}

function setModalVisible(id, visible, playSound = true) {
    const modal = document.getElementById(id);
    if (!modal) return;
    const wasVisible = modal.style.display === 'flex';
    modal.style.display = visible ? 'flex' : 'none';
    if (playSound && wasVisible !== visible) {
        if (visible) SoundManager.playModalOpen();
        else SoundManager.playModalClose();
    }
}

function closeAllModals() {
    const modalIds = [
        'generic-modal', 'import-modal', 'benchmark-modal', 'hint-modal',
        'tree-modal', 'saved-boards-modal', 'save-board-modal',
        'puzzle-library-modal', 'guide-modal', 'user-profile-modal', 'new-game-modal'
    ];
    let closedAny = false;
    modalIds.forEach(id => {
        const el = document.getElementById(id);
        if (el && el.style.display === 'flex') {
            el.style.display = 'none';
            closedAny = true;
        }
    });
    if (closedAny) SoundManager.playModalClose();
}

function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        timerSeconds++;
        const el = document.getElementById('game-timer');
        if (el) el.textContent = formatTime(timerSeconds);
        if (timerSeconds % 15 === 0) saveGameStateToLocalStorage();
    }, 1000);
}

function stopTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

function logConsole(msg, type = 'info') {
    const box = document.getElementById('log-console');
    if (!box) return;
    const div = document.createElement('div');
    div.className = `log-line ${type}`;
    div.textContent = `[${new Date().toTimeString().split(' ')[0]}] ${msg}`;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

function clearLogConsole() {
    const box = document.getElementById('log-console');
    if (box) box.innerHTML = '';
}

function showGenericModal(title, body, silent = false) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerText = body;
    setModalVisible('generic-modal', true, !silent);
}

function closeGenericModal() {
    setModalVisible('generic-modal', false);
}

// --- Game State LocalStorage Persistence ---
function saveGameStateToLocalStorage() {
    try {
        if (isTimeTravelMode || isSimRunning || isGameOver || mistakeCount >= MAX_MISTAKES) return;
        const state = {
            version: 1,
            timestamp: new Date().toISOString(),
            variant: currentGraph.variant,
            difficultyLevel: currentDifficultyLevel,
            currentColors,
            initialClues,
            precoloredMask,
            currentSolution,
            cornerNotes: cornerNotes.map(s => Array.from(s)),
            centerNotes: centerNotes.map(s => Array.from(s)),
            timerSeconds,
            mistakeCount,
            undoStackLength: undoStack.length
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
        console.warn('Không thể lưu LocalStorage:', e);
    }
}

function loadGameStateFromLocalStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return false;
        const data = JSON.parse(raw);
        if (!data?.variant || !Array.isArray(data.currentColors)) return false;
        if ((data.mistakeCount || 0) >= MAX_MISTAKES) {
            localStorage.removeItem(STORAGE_KEY);
            return false;
        }

        const normalizedVariant = SudokuGraph.parseVariant(data.variant).variant;
        if (currentGraph.variant !== normalizedVariant) {
            currentGraph = new SudokuGraph(normalizedVariant);
        }
        if (data.currentColors.length !== currentGraph.numVertices) return false;
        if (data.difficultyLevel && LEVEL_LABELS[data.difficultyLevel]) {
            currentDifficultyLevel = data.difficultyLevel;
        }
        syncVariantButtons(currentGraph.variant);

        createGridElements();
        isGameOver = false;
        currentColors = [...data.currentColors];
        initialClues = [...(data.initialClues || data.currentColors)];
        precoloredMask = [...(data.precoloredMask || new Array(currentGraph.numVertices).fill(false))];
        if (Array.isArray(data.currentSolution) && data.currentSolution.length === currentGraph.numVertices) {
            currentSolution = [...data.currentSolution];
        } else {
            const bt = solveBacktrackDSATUR(currentGraph, initialClues, false, 60000);
            currentSolution = bt.success ? bt.solution : null;
        }

        cornerNotes = (data.cornerNotes || []).map(arr => new Set(arr));
        while (cornerNotes.length < currentGraph.numVertices) cornerNotes.push(new Set());

        centerNotes = (data.centerNotes || []).map(arr => new Set(arr));
        while (centerNotes.length < currentGraph.numVertices) centerNotes.push(new Set());

        timerSeconds = data.timerSeconds || 0;
        mistakeCount = data.mistakeCount || 0;
        const mistakeEl = document.getElementById('mistake-count');
        if (mistakeEl) mistakeEl.textContent = String(mistakeCount);

        undoStack.length = 0;
        redoStack.length = 0;
        selectedVertex = null;
        conflictHeatmapData = new Array(currentGraph.numVertices).fill(0);

        const timerEl = document.getElementById('game-timer');
        if (timerEl) timerEl.textContent = formatTime(timerSeconds);

        updateSolvabilityCheck();
        updateDifficultyEvaluation();
        renderBoard();
        updateInspector();

        logConsole(`Đã khôi phục ván chơi gần nhất (Lưu lúc ${new Date(data.timestamp).toLocaleTimeString()}).`, 'success');
        return true;
    } catch (e) {
        console.warn('Lỗi nạp LocalStorage:', e);
        return false;
    }
}

// --- Per-User Profiles & Saved Boards Storage ---
function ensureDefaultUserSetup() {
    try {
        let users = JSON.parse(localStorage.getItem(USERS_STORAGE_KEY) || 'null');
        if (!Array.isArray(users) || users.length === 0) {
            users = [{ id: 'guest', name: 'Khách', createdAt: new Date().toISOString() }];
            localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
        }

        let activeId = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
        if (!activeId || !users.some(u => u.id === activeId)) {
            activeId = users[0].id;
            localStorage.setItem(ACTIVE_USER_STORAGE_KEY, activeId);
        }

        const guestKey = USER_BOARDS_PREFIX + users[0].id;
        if (!localStorage.getItem(guestKey)) {
            const legacyRaw = localStorage.getItem(SAVED_BOARDS_STORAGE_KEY);
            localStorage.setItem(guestKey, legacyRaw || JSON.stringify(DEFAULT_SAVED_BOARDS));
        }
    } catch (e) {
        console.warn('Lỗi khởi tạo hồ sơ user:', e);
    }
}

function getUserList() {
    try {
        const users = JSON.parse(localStorage.getItem(USERS_STORAGE_KEY) || '[]');
        return Array.isArray(users) && users.length > 0 ? users : [{ id: 'guest', name: 'Khách' }];
    } catch {
        return [{ id: 'guest', name: 'Khách' }];
    }
}

function getActiveUser() {
    const users = getUserList();
    const activeId = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
    return users.find(u => u.id === activeId) || users[0];
}

function updateActiveUserLabels() {
    const name = getActiveUser()?.name || 'Khách';
    const menuLbl = document.getElementById('menu-active-user-label');
    if (menuLbl) menuLbl.textContent = name;
    document.querySelectorAll('.header-active-user-label').forEach(el => { el.textContent = name; });
    const customBadge = document.getElementById('custom-user-pill-badge');
    if (customBadge) customBadge.textContent = `👤 ${name}`;
    const modalUserPill = document.getElementById('modal-saved-user-pill');
    if (modalUserPill) modalUserPill.textContent = `👤 ${name}`;
    const saveUserLbl = document.getElementById('save-modal-user-name');
    if (saveUserLbl) saveUserLbl.textContent = name;
}

function setActiveUser(userId) {
    const users = getUserList();
    if (!users.some(u => u.id === userId)) return;
    localStorage.setItem(ACTIVE_USER_STORAGE_KEY, userId);
    SoundManager.getContext() === 'menu' ? SoundManager.menu.click() : SoundManager.game.modeSwitch();
    updateActiveUserLabels();
    updateSavedBoardsBadge();
    renderUserProfilesList();
    if (document.getElementById('saved-boards-modal')?.style.display === 'flex') {
        renderSavedBoardsList();
    }
}

function openUserProfileModal() {
    renderUserProfilesList();
    setModalVisible('user-profile-modal', true);
    const input = document.getElementById('new-user-name-input');
    if (input) setTimeout(() => input.focus(), 80);
}

function closeUserProfileModal() {
    setModalVisible('user-profile-modal', false);
}

function renderUserProfilesList() {
    const container = document.getElementById('user-profiles-list');
    if (!container) return;
    const users = getUserList();
    const active = getActiveUser();
    container.innerHTML = '';

    users.forEach(u => {
        const count = getSavedBoardsForUser(u.id).length;
        const isActive = active && u.id === active.id;
        const row = document.createElement('div');
        row.className = `user-profile-item ${isActive ? 'active' : ''}`;
        row.innerHTML = `
            <div>
                <div style="font-weight:700; font-size:0.88rem; color:var(--text-main);">
                    👤 ${escapeHtml(u.name)} ${isActive ? '<span class="saved-tag" style="background:var(--success-bg); color:var(--success); margin-left:4px;">Đang dùng</span>' : ''}
                </div>
                <div style="font-size:0.74rem; color:var(--text-muted);">Đã lưu ${count} màn chơi</div>
            </div>
            <div style="display:flex; gap:0.35rem;">
                ${!isActive ? `<button class="btn btn-sm btn-primary" onclick="setActiveUser('${u.id}')">Chọn</button>` : ''}
                ${users.length > 1 && u.id !== 'guest' ? `<button class="btn btn-sm" style="color:var(--danger);" onclick="deleteUserProfile('${u.id}')">🗑</button>` : ''}
            </div>
        `;
        container.appendChild(row);
    });
}

function createUserProfileFromInput() {
    const input = document.getElementById('new-user-name-input');
    if (!input) return;
    const rawName = input.value.trim();
    if (!rawName) return alert('Vui lòng nhập tên người chơi.');

    const users = getUserList();
    if (users.some(u => u.name.toLowerCase() === rawName.toLowerCase())) {
        return alert('Tên người chơi này đã tồn tại!');
    }

    const newId = 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    users.push({ id: newId, name: rawName, createdAt: new Date().toISOString() });
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    localStorage.setItem(USER_BOARDS_PREFIX + newId, JSON.stringify([]));
    input.value = '';
    setActiveUser(newId);
}

function deleteUserProfile(userId) {
    let users = getUserList();
    if (users.length <= 1 || userId === 'guest') return;
    const target = users.find(u => u.id === userId);
    if (!target || !confirm(`Xóa hồ sơ "${target.name}" và toàn bộ màn chơi đã lưu của người này?`)) return;

    users = users.filter(u => u.id !== userId);
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    localStorage.removeItem(USER_BOARDS_PREFIX + userId);
    if (getActiveUser().id === userId || !users.some(u => u.id === localStorage.getItem(ACTIVE_USER_STORAGE_KEY))) {
        setActiveUser(users[0].id);
    } else {
        renderUserProfilesList();
    }
}

function getSavedBoardsForUser(userId) {
    try {
        const raw = localStorage.getItem(USER_BOARDS_PREFIX + userId);
        if (!raw) {
            if (userId === 'guest') {
                localStorage.setItem(USER_BOARDS_PREFIX + userId, JSON.stringify(DEFAULT_SAVED_BOARDS));
                return [...DEFAULT_SAVED_BOARDS];
            }
            return [];
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function getSavedBoards() {
    return getSavedBoardsForUser(getActiveUser().id);
}

function saveSavedBoards(list) {
    try {
        localStorage.setItem(USER_BOARDS_PREFIX + getActiveUser().id, JSON.stringify(list));
        updateSavedBoardsBadge();
    } catch (e) {
        console.error('Lỗi lưu bàn cờ vào LocalStorage:', e);
    }
}

function updateSavedBoardsBadge() {
    const count = getSavedBoards().length;
    document.querySelectorAll('.saved-boards-count-badge').forEach(el => {
        el.textContent = String(count);
        el.setAttribute('data-count', String(count));
    });
    const pill = document.getElementById('modal-saved-count-pill');
    if (pill) pill.textContent = `${count} bàn cờ`;
    updateActiveUserLabels();
}
