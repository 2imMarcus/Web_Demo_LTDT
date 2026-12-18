/**
 * Main Menu, Mode Selection, Ambient Canvas, Puzzle Library, Theme & Sound Controls
 * Toàn bộ tương tác trong Menu phát qua kênh SoundManager.menu (tách biệt với Game).
 */

let menuAmbientRaf = null;
let menuAmbientState = null;

// --- Menu Ambient Constellation Canvas ---
function startMenuAmbientCanvas() {
    const canvas = document.getElementById('menu-bg-canvas');
    const menu = document.getElementById('main-menu-screen');
    if (!canvas || !menu || menu.classList.contains('hidden')) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
        const w = menu.clientWidth || window.innerWidth;
        const h = menu.clientHeight || window.innerHeight;
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (menuAmbientState) {
            menuAmbientState.w = w;
            menuAmbientState.h = h;
        }
    };

    if (!menuAmbientState) {
        const w = menu.clientWidth || window.innerWidth;
        const h = menu.clientHeight || window.innerHeight;
        const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
        const nodes = Array.from({ length: 26 }, (_, i) => {
            const angle = (i / 26) * Math.PI * 2;
            const speed = 0.14 + (i % 5) * 0.045;
            return {
                x: ((i * 37 + 13) % 94 + 3) / 100 * w,
                y: ((i * 53 + 19) % 92 + 4) / 100 * h,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                r: 1.8 + (i % 3) * 0.85,
                digit: i % 3 === 0 ? digits[i % 9] : null,
                phase: i * 0.7
            };
        });

        menuAmbientState = { w, h, nodes, mouseX: -9999, mouseY: -9999 };
        window.addEventListener('resize', resize, { passive: true });
        menu.addEventListener('mousemove', e => {
            const rect = menu.getBoundingClientRect();
            menuAmbientState.mouseX = e.clientX - rect.left;
            menuAmbientState.mouseY = e.clientY - rect.top;
        }, { passive: true });
        menu.addEventListener('mouseleave', () => {
            menuAmbientState.mouseX = -9999;
            menuAmbientState.mouseY = -9999;
        }, { passive: true });
    }

    resize();
    if (menuAmbientRaf) cancelAnimationFrame(menuAmbientRaf);

    const draw = ts => {
        if (menu.classList.contains('hidden')) {
            menuAmbientRaf = null;
            return;
        }
        const { w, h, nodes, mouseX, mouseY } = menuAmbientState;
        const isDark = document.body.getAttribute('data-theme') === 'dark';
        const isModeView = menu.classList.contains('is-mode-view');
        const baseRgb = isDark ? '212, 212, 220' : '45, 52, 66';
        const accentRgb = isDark ? '143, 176, 212' : '63, 88, 115';
        const connectDist = isModeView ? 170 : 145;
        const t = ts * 0.001;

        ctx.clearRect(0, 0, w, h);

        for (const n of nodes) {
            n.x += n.vx;
            n.y += n.vy;
            if (n.x < 12 || n.x > w - 12) { n.x = Math.max(12, Math.min(w - 12, n.x)); n.vx *= -1; }
            if (n.y < 12 || n.y > h - 12) { n.y = Math.max(12, Math.min(h - 12, n.y)); n.vy *= -1; }
        }

        ctx.lineWidth = 1;
        for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            for (let j = i + 1; j < nodes.length; j++) {
                const b = nodes[j];
                const distSq = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
                if (distSq < connectDist * connectDist) {
                    const alpha = (1 - Math.sqrt(distSq) / connectDist) * (isDark ? 0.14 : 0.11);
                    ctx.strokeStyle = `rgba(${baseRgb}, ${alpha.toFixed(3)})`;
                    ctx.beginPath();
                    ctx.moveTo(a.x, a.y);
                    ctx.lineTo(b.x, b.y);
                    ctx.stroke();
                }
            }

            const mDistSq = (a.x - mouseX) ** 2 + (a.y - mouseY) ** 2;
            if (mDistSq < 185 * 185) {
                const mAlpha = (1 - Math.sqrt(mDistSq) / 185) * (isDark ? 0.28 : 0.22);
                ctx.strokeStyle = `rgba(${accentRgb}, ${mAlpha.toFixed(3)})`;
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(mouseX, mouseY);
                ctx.stroke();
            }
        }

        ctx.font = "600 12px 'JetBrains Mono', monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const n of nodes) {
            const pulse = 0.5 + 0.5 * Math.sin(t * 1.4 + n.phase);
            const nearCursor = ((n.x - mouseX) ** 2 + (n.y - mouseY) ** 2) < 175 * 175;
            if (n.digit) {
                const alpha = nearCursor ? (isDark ? 0.36 : 0.28) : (isDark ? 0.12 : 0.1) + pulse * 0.05;
                ctx.fillStyle = `rgba(${nearCursor ? accentRgb : baseRgb}, ${alpha.toFixed(3)})`;
                ctx.fillText(n.digit, n.x, n.y);
            } else {
                const alpha = nearCursor ? (isDark ? 0.55 : 0.42) : (isDark ? 0.22 : 0.18) + pulse * 0.08;
                ctx.fillStyle = `rgba(${nearCursor ? accentRgb : baseRgb}, ${alpha.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(n.x, n.y, nearCursor ? n.r + 1.1 : n.r, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        menuAmbientRaf = requestAnimationFrame(draw);
    };

    menuAmbientRaf = requestAnimationFrame(draw);
}

function stopMenuAmbientCanvas() {
    if (menuAmbientRaf) {
        cancelAnimationFrame(menuAmbientRaf);
        menuAmbientRaf = null;
    }
}

// --- Menu & Workspace Navigation ---
function updateMenuResumeChip(hasSavedOverride = null) {
    const resumeChip = document.getElementById('menu-resume-chip');
    const metaEl = document.getElementById('menu-resume-meta');
    if (!resumeChip) return;

    let raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch {}
    const hasSaved = hasSavedOverride !== null ? hasSavedOverride : !!raw;
    resumeChip.classList.toggle('visible', hasSaved);

    if (hasSaved && raw && metaEl) {
        try {
            const data = JSON.parse(raw);
            const total = Array.isArray(data.currentColors) ? data.currentColors.length : 81;
            const filled = Array.isArray(data.currentColors) ? data.currentColors.filter(c => c > 0).length : 0;
            const pct = total > 0 ? Math.round((filled / total) * 100) : 0;
            metaEl.textContent = `${pct}% · ${formatTime(data.timerSeconds || 0)}`;
        } catch {
            metaEl.textContent = 'Đang lưu';
        }
    }
}

function showMainMenu(skipConfirm = false) {
    if (!skipConfirm && isCustomCreationMode) {
        const clues = currentColors.filter(c => c > 0).length;
        if (clues > 0 && !confirm('Bạn đang ở trình tự tạo màn chơi. Quay về Menu chính?')) return;
    }

    const wasInGame = SoundManager.getContext() === 'game';
    stopSimulation();
    stopTimer();
    closeSoundPopovers();
    isCustomCreationMode = false;

    document.getElementById('main-menu-screen')?.classList.remove('hidden');
    document.getElementById('app-shell')?.classList.remove('active');
    document.body.classList.remove('workspace-classic', 'workspace-algorithm', 'workspace-custom');
    hideModeSelection(true);

    // Chuyển ngữ cảnh âm thanh về Menu
    SoundManager.setContext('menu');
    syncThemeAndSoundUI();
    if (!skipConfirm && wasInGame) SoundManager.menu.back(true);

    updateMenuResumeChip();
    updateSavedBoardsBadge();
    updateActiveUserLabels();
    startMenuAmbientCanvas();
}

function showModeSelection() {
    SoundManager.menu.openSubmenu();
    document.getElementById('main-menu-screen')?.classList.add('is-mode-view');
    document.getElementById('menu-home-panel')?.classList.add('hidden');
    document.getElementById('menu-mode-select')?.classList.add('active');
    selectedClassicDifficulty = null;
    selectedClassicSize = '9x9'; // Mặc định chế độ truyền thống luôn là 9x9
    const sizeSel = document.getElementById('menu-classic-size-select');
    if (sizeSel) sizeSel.value = '9x9';
    syncClassicModeSelectionUI(false);
}

function selectClassicMenuSize(variant) {
    selectedClassicSize = SudokuGraph.parseVariant(variant).variant;
    SoundManager.menu.click();
    syncClassicModeSelectionUI(false);
}

function hideModeSelection(silent = false) {
    if (!silent) SoundManager.menu.back();
    document.getElementById('main-menu-screen')?.classList.remove('is-mode-view');
    document.getElementById('menu-home-panel')?.classList.remove('hidden');
    document.getElementById('menu-mode-select')?.classList.remove('active');
}

function selectClassicMenuDifficulty(level) {
    if (!SmartDifficultyEvaluator.TIERS[level]) return;
    selectedClassicDifficulty = level;
    SoundManager.menu.selectDifficulty(level);
    syncClassicModeSelectionUI(false);
}

function syncClassicModeSelectionUI(showError = false) {
    const row = document.getElementById('mode-classic-diff-row');
    const hint = document.getElementById('mode-classic-diff-hint');
    const btn = document.getElementById('btn-start-classic-mode');
    const label = document.getElementById('btn-start-classic-label');

    if (row) {
        row.classList.remove('needs-choice');
        row.querySelectorAll('.mode-diff-pill').forEach(pill => {
            pill.classList.toggle('selected', pill.dataset.diff === selectedClassicDifficulty);
        });
        if (showError && !selectedClassicDifficulty) {
            void row.offsetWidth;
            row.classList.add('needs-choice');
        }
    }

    if (selectedClassicDifficulty) {
        const tier = SmartDifficultyEvaluator.TIERS[selectedClassicDifficulty];
        const sizeLabel = selectedClassicSize.replace('x', '×');
        if (hint) {
            hint.textContent = `✔ Đã chọn: ${tier.shortLabel} · Lưới ${sizeLabel}`;
            hint.className = 'mode-diff-hint is-ready';
        }
        if (btn) {
            btn.classList.remove('is-locked');
            btn.setAttribute('aria-disabled', 'false');
        }
        if (label) label.textContent = `Vào chơi ngay · ${tier.shortLabel} (${sizeLabel})`;
    } else {
        if (hint) {
            hint.textContent = showError
                ? '⚠ Bạn phải chọn độ khó trước khi vào chế độ truyền thống!'
                : 'Vui lòng chọn độ khó trước khi vào chơi';
            hint.className = showError ? 'mode-diff-hint is-error' : 'mode-diff-hint';
        }
        if (btn) {
            btn.classList.add('is-locked');
            btn.setAttribute('aria-disabled', 'true');
        }
        if (label) label.textContent = 'Vào chơi ngay';
    }
}

function startClassicModeFromMenu() {
    if (!selectedClassicDifficulty) {
        SoundManager.menu.locked();
        syncClassicModeSelectionUI(true);
        return;
    }
    enterGameMode('classic', selectedClassicDifficulty, selectedClassicSize || '9x9');
}

function switchMobilePanelTab(tab = 'board', silent = false) {
    if (!['board', 'left', 'right'].includes(tab)) tab = 'board';
    document.body.setAttribute('data-mobile-tab', tab);
    if (!silent) SoundManager.game.modeSwitch();
    ['board', 'left', 'right'].forEach(t => {
        document.getElementById(`mob-tab-${t}`)?.classList.toggle('active', t === tab);
    });
}

function setWorkspaceBodyClass(mode) {
    currentWorkspaceMode = mode;
    document.body.classList.remove('workspace-classic', 'workspace-algorithm', 'workspace-custom');
    document.body.classList.add(`workspace-${mode}`);
    switchMobilePanelTab('board', true);

    const leftLbl = document.getElementById('mob-tab-left');
    const rightLbl = document.getElementById('mob-tab-right');
    if (leftLbl) leftLbl.textContent = mode === 'custom' ? 'Tạo đề' : 'Thuật toán';
    if (rightLbl) rightLbl.textContent = mode === 'custom' ? 'Phân tích' : 'Mô phỏng';

    const pillEl = document.getElementById('workspace-mode-pill');
    const labels = { classic: 'Cơ bản', custom: 'Tự tạo', algorithm: 'Thuật toán' };
    if (pillEl) pillEl.textContent = labels[mode] || 'Thuật toán';
}

function openWorkspaceShell(fromMenu = true) {
    if (fromMenu && SoundManager.getContext() === 'menu') {
        SoundManager.menu.enterGame();
    }
    closeSoundPopovers();
    stopMenuAmbientCanvas();
    document.getElementById('main-menu-screen')?.classList.add('hidden');
    document.getElementById('app-shell')?.classList.add('active');

    // Chuyển ngữ cảnh âm thanh sang Trong Game
    SoundManager.setContext('game');
    syncThemeAndSoundUI();
}

function enterGameMode(mode = 'classic', difficulty = null, variant = null) {
    isCustomCreationMode = false;
    customBoardEditingId = null;
    isGameOver = false;
    setBoardLockedUI(false);
    setModalVisible('gameover-modal', false, false);
    const customBanner = document.getElementById('custom-creation-banner');
    if (customBanner) customBanner.style.display = 'none';

    openWorkspaceShell(true);

    const isClassic = mode === 'classic';
    setWorkspaceBodyClass(isClassic ? 'classic' : 'algorithm');
    presentationMode = isClassic ? 'zen' : 'inspector';
    document.getElementById('btn-mode-zen')?.classList.toggle('active', isClassic);
    document.getElementById('btn-mode-inspector')?.classList.toggle('active', !isClassic);

    if (difficulty) {
        currentDifficultyLevel = difficulty;
        const targetVariant = variant ? SudokuGraph.parseVariant(variant).variant : (isClassic ? '9x9' : currentGraph.variant);
        if (currentGraph.variant !== targetVariant) {
            currentGraph = new SudokuGraph(targetVariant);
        }
        syncVariantButtons(currentGraph.variant);
        loadRandomPuzzle(difficulty, true);
    } else {
        syncVariantButtons(currentGraph.variant);
        renderBoard();
        updateInspector();
        updateDifficultyEvaluation();
        updateSolvabilityCheck();
    }
    startTimer();
}

function changeClassicBoardSize(variant) {
    const parsed = SudokuGraph.parseVariant(variant);
    if (parsed.variant === currentGraph.variant && !isGameOver) return;
    switchVariant(parsed.variant);
    startTimer();
}

function enterDailyFromMenu() {
    enterGameMode('classic');
    generateDailyChallenge(true);
}

function resumeSavedSessionFromMenu() {
    const restored = loadGameStateFromLocalStorage();
    enterGameMode('classic', restored ? null : 'easy');
}

function enterCustomBuilderFromMenu() {
    openWorkspaceShell(true);
    setWorkspaceBodyClass('custom');
    stopTimer();
    startCustomBoardCreation();
}

function enterCustomBuilderFromPlay() {
    SoundManager.game.modeSwitch();
    setWorkspaceBodyClass('custom');
    stopTimer();
    startCustomBoardCreation();
}

// --- New Game Picker & Custom Size Panel ---
function openNewGameModal() {
    syncVariantButtons(currentGraph.variant);
    setModalVisible('new-game-modal', true);
}

function closeNewGameModal() {
    setModalVisible('new-game-modal', false);
}

function startNewFromPicker(level) {
    closeNewGameModal();
    loadRandomPuzzle(level);
}

function switchVariantFromPicker(variant) {
    closeNewGameModal();
    switchVariant(variant);
}

function syncVariantButtons(variant) {
    const parsed = SudokuGraph.parseVariant(variant);
    const norm = parsed.variant;
    const isPreset = ['4x4', '6x6', '9x9'].includes(norm);

    ['4x4', '6x6', '9x9'].forEach(p => {
        document.getElementById(`var-${p}`)?.classList.toggle('active', norm === p);
        document.getElementById(`picker-var-${p}`)?.classList.toggle('active', norm === p);
    });

    ['var-custom', 'picker-var-custom'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
            btn.classList.toggle('active', !isPreset);
            btn.textContent = isPreset ? 'Tùy chọn' : `${parsed.size}×${parsed.size}`;
        }
    });

    ['sidebar', 'picker'].forEach(ctx => {
        const inp = document.getElementById(`${ctx}-custom-size-input`);
        if (inp) inp.value = String(parsed.size);
        document.getElementById(`${ctx}-custom-size-panel`)?.querySelectorAll('.custom-size-chip').forEach(chip => {
            chip.classList.toggle('active', parseInt(chip.dataset.size, 10) === parsed.size);
        });
        previewCustomSizeInfo(ctx);
    });

    const badgeEl = document.getElementById('board-variant-tag');
    if (badgeEl) {
        badgeEl.textContent = parsed.hasBoxes
            ? (parsed.size === 9 ? '9×9' : `${parsed.size}×${parsed.size} (${parsed.boxRows}×${parsed.boxCols})`)
            : `${parsed.size}×${parsed.size} (Hàng & Cột)`;
    }

    const rangeLbl = document.getElementById('custom-input-range-label');
    if (rangeLbl) rangeLbl.textContent = `1–${parsed.size}`;

    // Đồng bộ thanh lựa chọn độ rộng bàn cờ trong Chế độ Cơ Bản
    const classicSel = document.getElementById('classic-size-select');
    if (classicSel) classicSel.value = norm;
    document.querySelectorAll('.classic-size-pill').forEach(pill => {
        pill.classList.toggle('active', pill.dataset.variant === norm);
    });
}

function toggleCustomSizePanel(context = 'sidebar') {
    const panel = document.getElementById(`${context}-custom-size-panel`);
    if (!panel) return;
    SoundManager.game.modeSwitch();
    const willOpen = !panel.classList.contains('open');
    panel.classList.toggle('open', willOpen);
    if (willOpen) {
        const inp = document.getElementById(`${context}-custom-size-input`);
        if (inp) {
            inp.value = String(currentGraph.size);
            inp.focus();
            inp.select();
        }
        previewCustomSizeInfo(context);
    }
}

function previewCustomSizeInfo(context = 'sidebar') {
    const inp = document.getElementById(`${context}-custom-size-input`);
    const meta = document.getElementById(`${context}-custom-size-meta`);
    const err = document.getElementById(`${context}-custom-size-error`);
    if (!inp || !meta) return;

    const n = parseInt(inp.value, 10);
    if (!Number.isFinite(n) || n < MIN_BOARD_SIZE || n > MAX_BOARD_SIZE) {
        if (err) {
            err.style.display = 'block';
            err.textContent = `Chỉ hỗ trợ kích thước từ ${MIN_BOARD_SIZE}×${MIN_BOARD_SIZE} đến ${MAX_BOARD_SIZE}×${MAX_BOARD_SIZE}.`;
        }
        meta.textContent = `Giới hạn cho phép: ${MIN_BOARD_SIZE} ≤ N ≤ ${MAX_BOARD_SIZE}`;
        return;
    }

    if (err) err.style.display = 'none';
    const dim = SudokuGraph.getBoxDimensions(n);
    meta.textContent = dim.hasBoxes
        ? `Lưới ${n}×${n} · Khối con ${dim.boxRows}×${dim.boxCols} · ${n * n} ô (Giới hạn ${MIN_BOARD_SIZE}–${MAX_BOARD_SIZE})`
        : `Lưới ${n}×${n} · Ràng buộc Hàng & Cột (Latin Square) · ${n * n} ô`;
}

function applyCustomBoardSize(context = 'sidebar') {
    const inp = document.getElementById(`${context}-custom-size-input`);
    const err = document.getElementById(`${context}-custom-size-error`);
    if (!inp) return;

    const n = parseInt(inp.value, 10);
    if (!Number.isFinite(n) || n < MIN_BOARD_SIZE || n > MAX_BOARD_SIZE) {
        SoundManager.game.conflict();
        if (err) {
            err.style.display = 'block';
            err.textContent = `Vui lòng nhập kích thước từ ${MIN_BOARD_SIZE} đến ${MAX_BOARD_SIZE} (VD: 4, 6, 8, 9, 10, 12).`;
        }
        inp.focus();
        return;
    }

    if (err) err.style.display = 'none';
    document.getElementById(`${context}-custom-size-panel`)?.classList.remove('open');
    if (context === 'picker') switchVariantFromPicker(`${n}x${n}`);
    else switchVariant(`${n}x${n}`);
}

function applyCustomBoardSizePreset(size, context = 'sidebar') {
    const inp = document.getElementById(`${context}-custom-size-input`);
    if (inp) inp.value = String(size);
    applyCustomBoardSize(context);
}

// --- Curated Puzzle Library & Daily Challenge ---
function loadCuratedPuzzle(level, index, silent = false) {
    const p = CURATED_PUZZLES[level]?.[index];
    if (!p) return;
    currentDifficultyLevel = level;
    currentCuratedPointers[level] = index;

    if (currentGraph.variant !== '9x9') {
        currentGraph = new SudokuGraph('9x9');
        syncVariantButtons('9x9');
    }
    loadPuzzleString(p.string, '9x9');
    if (!silent) SoundManager.game.newPuzzle();

    const lName = LEVEL_LABELS[level] || level.toUpperCase();
    const diffTag = document.getElementById('board-diff-tag');
    if (diffTag) {
        diffTag.textContent = `${lName} #${index + 1}`;
        diffTag.className = `status-badge badge-${level}`;
    }

    logConsole(`ĐÃ NẠP BẢN ĐỒ: ${lName} #${index + 1}/10 (${p.clues} số cho sẵn).`, 'success');
    saveGameStateToLocalStorage();
}

function loadRandomPuzzle(level = 'medium', silent = false) {
    currentDifficultyLevel = level;
    if (currentGraph.variant === '9x9') {
        const list = CURATED_PUZZLES[level] || CURATED_PUZZLES.medium;
        let idx = Math.floor(Math.random() * list.length);
        if (list.length > 1 && idx === lastRandomCuratedIndex[level]) {
            idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
        }
        lastRandomCuratedIndex[level] = idx;
        currentCuratedPointers[level] = idx;

        const basePuzzle = list[idx];
        const randomizedStr = PuzzleGenerator.randomizeFromBase9x9(basePuzzle.string);
        loadPuzzleString(randomizedStr, '9x9');
        if (!silent) SoundManager.game.newPuzzle();

        const lName = LEVEL_LABELS[level] || level.toUpperCase();
        const diffTag = document.getElementById('board-diff-tag');
        if (diffTag) {
            diffTag.textContent = lName;
            diffTag.className = `status-badge badge-${level}`;
        }
        logConsole(`ĐÃ RANDOM BỘ ĐỀ MỚI (${lName} · 9×9 · ${basePuzzle.clues} số cho sẵn, 1 nghiệm duy nhất).`, 'success');
        saveGameStateToLocalStorage();
        return;
    }

    generateNewPuzzle(level, silent);
}

function loadNextCuratedPuzzle(level, silent = false) {
    loadRandomPuzzle(level, silent);
}

function generateDailyChallenge(silent = false) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const displayDate = `${dd}/${mm}/${yyyy}`;

    if (currentGraph.variant !== '9x9') switchVariant('9x9', true);

    const gen = PuzzleGenerator.generate(currentGraph, 'medium', dateStr);
    loadPuzzleString(gen.puzzle.map(c => colorToChar(c)).join(''), '9x9', gen.fullBoard);
    if (!silent) SoundManager.game.newPuzzle();

    const diffTag = document.getElementById('board-diff-tag');
    if (diffTag) {
        diffTag.textContent = `Daily ${displayDate}`;
        diffTag.className = 'status-badge badge-expert';
    }
    logConsole(`Nạp Thử Thách Hôm Nay (${displayDate}) gồm ${gen.cluesCount} số cho sẵn.`, 'success');
    saveGameStateToLocalStorage();
}

function openPuzzleLibraryModal(defaultTab = 'easy') {
    setModalVisible('puzzle-library-modal', true);
    switchLibraryTab(defaultTab, true);
}

function closePuzzleLibraryModal() {
    setModalVisible('puzzle-library-modal', false);
}

function switchLibraryTab(level, silent = false) {
    currentLibraryTab = level;
    if (!silent) SoundManager.game.modeSwitch();
    document.querySelectorAll('#puzzle-library-modal .segmented-control button').forEach(btn => {
        btn.classList.toggle('active', btn.id === `lib-tab-${level}`);
    });
    renderLibraryTab(level);
}

function renderLibraryTab(level) {
    const container = document.getElementById('library-boards-container');
    if (!container) return;
    container.innerHTML = '';

    const list = CURATED_PUZZLES[level] || [];
    const lName = LEVEL_LABELS[level] || level;

    list.forEach((p, idx) => {
        const card = document.createElement('div');
        card.className = 'saved-board-card';

        const infoDiv = document.createElement('div');
        infoDiv.className = 'saved-board-info';
        infoDiv.innerHTML = `
            <div class="saved-board-title"><span>Bản đồ ${lName} #${idx + 1} (${p.id})</span></div>
            <div class="saved-board-meta">
                <span>🎯 ${p.clues} số cho sẵn</span>
                <span class="saved-tag" style="background:var(--success-bg); color:var(--success);">✔ 1 nghiệm duy nhất</span>
                <span>Đối xứng 180°</span>
            </div>
        `;

        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'saved-board-actions';
        actionsDiv.innerHTML = `
            <button class="btn btn-sm btn-primary" style="font-weight:600; padding:3px 8px;" onclick="loadCuratedPuzzle('${level}', ${idx}); closePuzzleLibraryModal();">▶ Chơi</button>
            <button class="btn btn-sm" style="padding:3px 8px;" onclick="startCustomBoardCreation('${p.string}', null); closePuzzleLibraryModal();">✏️ Sửa</button>
            <button class="btn btn-sm" style="padding:3px 7px;" onclick="navigator.clipboard.writeText('${p.string}').then(()=>alert('Đã sao chép mã 81 số!'));" title="Sao chép mã 81 số">📋</button>
        `;

        card.appendChild(createMiniBoardPreview(p.string, '9x9'));
        card.appendChild(infoDiv);
        card.appendChild(actionsDiv);
        container.appendChild(card);
    });
}

// --- Theme & Separated Sound Control UI ---
function initThemeAndSoundUI() {
    try {
        const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
        if (savedTheme === 'dark' || savedTheme === 'light') {
            document.body.setAttribute('data-theme', savedTheme);
        }
    } catch {}
    syncThemeAndSoundUI();
}

function toggleTheme() {
    const next = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.body.setAttribute('data-theme', next);
    try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch {}
    SoundManager.playThemeToggle();
    syncThemeAndSoundUI();
}

function toggleSoundPopover(scope, event) {
    event?.stopPropagation();
    const targetId = scope === 'menu' ? 'menu-sound-popover' : 'header-sound-popover';
    const popover = document.getElementById(targetId);
    if (!popover) return;

    const willOpen = !popover.classList.contains('open');
    closeSoundPopovers();
    if (willOpen) {
        popover.classList.add('open');
        syncThemeAndSoundUI();
        SoundManager.playModalOpen();
    } else {
        SoundManager.playModalClose();
    }
}

function closeSoundPopovers() {
    document.querySelectorAll('.sound-popover.open').forEach(el => el.classList.remove('open'));
}

function toggleMenuSoundChannel(event) {
    event?.stopPropagation();
    SoundManager.toggleMenuSound();
    syncThemeAndSoundUI();
}

function toggleGameSoundChannel(event) {
    event?.stopPropagation();
    SoundManager.toggleGameSound();
    syncThemeAndSoundUI();
}

function syncThemeAndSoundUI() {
    // 1. Sync Theme Icons
    const isDark = document.body.getAttribute('data-theme') === 'dark';
    const sunPaths = '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>';
    const moonPaths = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';

    ['menu-theme-svg', 'header-theme-svg'].forEach(id => {
        const svg = document.getElementById(id);
        if (svg) svg.innerHTML = isDark ? moonPaths : sunPaths;
    });
    document.getElementById('menu-theme-btn')?.classList.toggle('is-active', isDark);

    // 2. Sync Separated Menu / Game Sound Icons & Switches
    const menuOn = SoundManager.isMenuEnabled();
    const gameOn = SoundManager.isGameEnabled();
    const ctx = SoundManager.getContext();

    const speakerOnPaths = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>';
    const speakerOffPaths = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line>';

    const menuSoundSvg = document.getElementById('menu-sound-svg');
    const menuSoundBtn = document.getElementById('menu-sound-btn');
    if (menuSoundSvg) menuSoundSvg.innerHTML = menuOn ? speakerOnPaths : speakerOffPaths;
    if (menuSoundBtn) menuSoundBtn.classList.toggle('is-muted', !menuOn);

    const headerSoundSvg = document.getElementById('header-sound-svg');
    const headerSoundBtn = document.getElementById('header-sound-btn');
    if (headerSoundSvg) headerSoundSvg.innerHTML = gameOn ? speakerOnPaths : speakerOffPaths;
    if (headerSoundBtn) headerSoundBtn.classList.toggle('is-muted', !gameOn);

    document.querySelectorAll('.js-menu-sfx-switch').forEach(btn => {
        btn.classList.toggle('is-on', menuOn);
        btn.setAttribute('aria-checked', String(menuOn));
    });
    document.querySelectorAll('.js-game-sfx-switch').forEach(btn => {
        btn.classList.toggle('is-on', gameOn);
        btn.setAttribute('aria-checked', String(gameOn));
    });
    document.querySelectorAll('.js-sound-context-pill').forEach(el => {
        el.textContent = ctx === 'menu' ? 'Kênh: Menu' : 'Kênh: Trong game';
    });
    document.querySelectorAll('.js-channel-row-menu').forEach(el => {
        el.classList.toggle('is-active-channel', ctx === 'menu');
    });
    document.querySelectorAll('.js-channel-row-game').forEach(el => {
        el.classList.toggle('is-active-channel', ctx === 'game');
    });
}
