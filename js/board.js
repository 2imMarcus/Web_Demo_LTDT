/**
 * Board Controller — Dựng lưới, render tối ưu, kiểm tra xung đột SVG, nhập số, Undo/Redo & Smart Hint
 * Toàn bộ hiệu ứng âm thanh chơi game phát qua kênh SoundManager.game.
 */

function switchVariant(variant, silent = false) {
    const normVariant = SudokuGraph.parseVariant(variant).variant;
    currentGraph = new SudokuGraph(normVariant);
    syncVariantButtons(normVariant);

    const n = currentGraph.numVertices;
    isGameOver = false;
    setBoardLockedUI(false);
    setModalVisible('gameover-modal', false, false);
    currentColors = new Array(n).fill(0);
    precoloredMask = new Array(n).fill(false);
    initialClues = new Array(n).fill(0);
    cornerNotes = Array.from({ length: n }, () => new Set());
    centerNotes = Array.from({ length: n }, () => new Set());
    conflictHeatmapData = new Array(n).fill(0);

    undoStack.length = 0;
    redoStack.length = 0;
    selectedVertex = null;
    currentHint = null;
    activeHintVertex = null;
    activeHintSecondaries = [];
    activeStepVertex = null;
    activeStepState = null;
    isXRayActive = false;
    isHeatmapActive = false;
    exitTimeTravel(true);
    stopSimulation(true);

    if (isCustomCreationMode) {
        createGridElements();
        selectedVertex = 0;
        updateCustomCreationStats();
        renderBoard();
        updateInspector();
        if (!silent) SoundManager.game.modeSwitch();
        return;
    }

    const level = currentDifficultyLevel || 'medium';
    loadRandomPuzzle(level, silent);
}

function switchPresentationMode(mode) {
    if (isCustomCreationMode) return;
    SoundManager.game.modeSwitch();
    presentationMode = mode;
    document.getElementById('btn-mode-zen')?.classList.toggle('active', mode === 'zen');
    document.getElementById('btn-mode-inspector')?.classList.toggle('active', mode === 'inspector');
    setWorkspaceBodyClass(mode === 'zen' ? 'classic' : 'algorithm');
    renderBoard();
    if (mode === 'inspector') {
        updateInspector();
        updateDifficultyEvaluation();
    }
    logConsole(`Đã chuyển sang: ${mode === 'zen' ? 'Chế độ Cơ Bản' : 'Chế độ Giải Thuật Toán'}`, 'info');
}

function setInputMode(mode, silent = false) {
    inputMode = mode;
    const isNotes = mode !== 'normal';
    document.getElementById('btn-toggle-notes')?.classList.toggle('active', isNotes);
    const notesPill = document.getElementById('notes-state-pill');
    if (notesPill) notesPill.textContent = isNotes ? 'Bật' : 'Tắt';
    if (!silent) SoundManager.game.modeSwitch();
    logConsole(`Chế độ nhập: ${isNotes ? 'Ghi chú nháp' : 'Điền số chính'}`, 'info');
}

function toggleNotesMode() {
    setInputMode(inputMode === 'normal' ? 'corner' : 'normal');
}

function toggleXRayMode() {
    isXRayActive = !isXRayActive;
    SoundManager.game.modeSwitch();
    const btn = document.getElementById('btn-toggle-xray');
    if (btn) {
        btn.textContent = isXRayActive ? `Soi số ${xrayColor}` : 'Tắt soi (X)';
        btn.className = isXRayActive ? 'btn btn-sm btn-warning' : 'btn btn-sm';
    }
    renderXRayButtons();
    renderBoard();
}

function setXRayColor(col) {
    xrayColor = col;
    isXRayActive = true;
    SoundManager.game.modeSwitch();
    const btn = document.getElementById('btn-toggle-xray');
    if (btn) {
        btn.textContent = `Soi số ${xrayColor}`;
        btn.className = 'btn btn-sm btn-warning';
    }
    renderXRayButtons();
    renderBoard();
}

function renderXRayButtons() {
    const container = document.getElementById('xray-filter-container');
    if (!container) return;
    container.innerHTML = '';
    for (let c = 1; c <= currentGraph.size; c++) {
        const btn = document.createElement('button');
        btn.className = `xray-btn ${isXRayActive && xrayColor === c ? 'active' : ''}`;
        btn.textContent = String(c);
        btn.style.backgroundColor = `var(--c${c}-bg)`;
        btn.style.color = `var(--c${c})`;
        btn.addEventListener('click', () => setXRayColor(c));
        container.appendChild(btn);
    }
}

function toggleHeatmapView() {
    isHeatmapActive = !isHeatmapActive;
    SoundManager.game.modeSwitch();
    const btn = document.getElementById('btn-toggle-heatmap');

    if (isHeatmapActive) {
        if (btn) {
            btn.classList.add('btn-danger');
            btn.textContent = 'Tắt Điểm Nghẽn';
        }
        const btRes = solveBacktrackDSATUR(currentGraph, initialClues, false);
        conflictHeatmapData = btRes.conflictCount;
        const maxVal = Math.max(...conflictHeatmapData, 0);
        const [mr, mc] = currentGraph.indexToCoords(conflictHeatmapData.indexOf(maxVal));
        logConsole(`BẬT Bản đồ điểm nghẽn: Ô (H${mr + 1}, C${mc + 1}) thử lại nhiều nhất (${maxVal} lần).`, 'warn');
    } else {
        if (btn) {
            btn.classList.remove('btn-danger');
            btn.textContent = 'Điểm Nghẽn';
        }
        logConsole('ĐÃ TẮT Bản đồ điểm nghẽn.', 'info');
    }
    renderBoard();
}

function getHeatmapColor(count, maxCount) {
    const isDark = document.body.getAttribute('data-theme') === 'dark';
    if (count === 0) return isDark ? '#1d2b24' : '#e6f0ea';
    if (maxCount === 0) return isDark ? '#1c1c20' : '#ffffff';
    const ratio = count / maxCount;
    if (ratio < 0.25) return isDark ? '#2d281c' : '#f5efe0';
    if (ratio < 0.55) return isDark ? '#38291d' : '#f6e1cc';
    if (ratio < 0.85) return isDark ? '#452922' : '#f2cbb8';
    return isDark ? '#4f2326' : '#ecc0c0';
}

function createGridElements() {
    const grid = document.getElementById('sudoku-grid');
    const N = currentGraph.size;
    const isLarge = N >= 10;

    document.getElementById('board-container')?.classList.toggle('board-large', isLarge);
    document.querySelector('.game-meta-wrap')?.classList.toggle('board-large-width', isLarge);
    document.querySelector('.board-controls')?.classList.toggle('board-large-width', isLarge);

    grid.innerHTML = '';
    grid.className = `grid-${N}x${N}`;
    grid.style.gridTemplateColumns = `repeat(${N}, 1fr)`;
    grid.style.gridTemplateRows = `repeat(${N}, 1fr)`;
    cachedCellElements = new Array(currentGraph.numVertices);

    const frag = document.createDocumentFragment();
    for (let v = 0; v < currentGraph.numVertices; v++) {
        const cell = document.createElement('div');
        const [r, c] = currentGraph.indexToCoords(v);
        let borderCls = '';
        if (currentGraph.hasBoxes) {
            if ((c + 1) % currentGraph.boxCols === 0 && c < N - 1) borderCls += ' box-border-right';
            if ((r + 1) % currentGraph.boxRows === 0 && r < N - 1) borderCls += ' box-border-bottom';
        }
        cell._borderCls = borderCls;
        cell.className = 'cell' + borderCls;
        cell.dataset.vertex = v;
        cell._renderKey = null;
        cell.addEventListener('click', () => handleCellClick(v));
        cachedCellElements[v] = cell;
        frag.appendChild(cell);
    }
    grid.appendChild(frag);

    renderNumpad();
    renderXRayButtons();
}

function renderNumpad() {
    const container = document.getElementById('numpad-container');
    if (!container) return;
    container.innerHTML = '';
    container.className = `numpad numpad-${currentGraph.size}`;
    cachedNumpadCounts = new Array(currentGraph.size + 1);
    cachedNumpadBtns = new Array(currentGraph.size + 1);

    const frag = document.createDocumentFragment();
    for (let c = 1; c <= currentGraph.size; c++) {
        const btn = document.createElement('button');
        btn.className = 'numpad-btn';
        const cnt = document.createElement('span');
        cnt.className = 'numpad-count';
        cnt.id = `np-count-${c}`;
        cnt.textContent = String(currentGraph.size);
        btn.appendChild(document.createTextNode(String(c)));
        btn.appendChild(cnt);
        btn.addEventListener('click', () => handleNumberInput(c));
        cachedNumpadCounts[c] = cnt;
        cachedNumpadBtns[c] = btn;
        frag.appendChild(btn);
    }
    container.appendChild(frag);
}

function isCellWrong(v) {
    if (isCustomCreationMode || currentColors[v] === 0 || precoloredMask[v]) return false;
    if (currentSolution && currentSolution.length === currentGraph.numVertices) {
        return currentColors[v] !== currentSolution[v];
    }
    return currentGraph.adjacencyList[v].some(nbr => currentColors[nbr] === currentColors[v]);
}

function loadPuzzleString(str, variant = currentGraph.variant, precomputedSolution = null) {
    if (currentGraph.variant !== variant) {
        switchVariant(variant);
        return;
    }

    createGridElements();
    isCustomCreationMode = false;
    customBoardEditingId = null;
    isGameOver = false;
    setBoardLockedUI(false);
    setModalVisible('gameover-modal', false, false);
    const customBanner = document.getElementById('custom-creation-banner');
    if (customBanner) customBanner.style.display = 'none';

    const n = currentGraph.numVertices;
    currentColors = new Array(n).fill(0);
    precoloredMask = new Array(n).fill(false);
    initialClues = new Array(n).fill(0);
    currentSolution = null;
    cornerNotes = Array.from({ length: n }, () => new Set());
    centerNotes = Array.from({ length: n }, () => new Set());
    conflictHeatmapData = new Array(n).fill(0);
    undoStack.length = 0;
    redoStack.length = 0;
    mistakeCount = 0;
    timerSeconds = 0;
    currentHint = null;
    activeHintVertex = null;
    activeHintSecondaries = [];
    exitTimeTravel(true);

    const timerEl = document.getElementById('game-timer');
    if (timerEl) timerEl.textContent = '00:00';
    const mistakeEl = document.getElementById('mistake-count');
    if (mistakeEl) mistakeEl.textContent = '0';

    let idx = 0;
    for (let i = 0; i < str.length && idx < n; i++) {
        const ch = str[i];
        if (ch === '0' || ch === '.') {
            idx++;
        } else {
            const val = charToColor(ch, currentGraph.size);
            if (val > 0) {
                currentColors[idx] = val;
                precoloredMask[idx] = true;
                initialClues[idx] = val;
                idx++;
            }
        }
    }

    // Lưu nghiệm duy nhất để chấm Đúng (xanh lục) / Sai (đỏ) tức thì, loại bỏ trạng thái bế tắc
    if (Array.isArray(precomputedSolution) && precomputedSolution.length === n) {
        currentSolution = [...precomputedSolution];
    } else if (currentGraph.validatePrecoloring(initialClues).length === 0) {
        const sols = countSolutions(currentGraph, initialClues, 2, currentGraph.size >= 10 ? 15000 : 45000);
        if (sols === 1) {
            const solved = solveBacktrackDSATUR(currentGraph, initialClues, false, 60000);
            if (solved.success && solved.solution) currentSolution = solved.solution;
        }
    }

    updateSolvabilityCheck();
    updateDifficultyEvaluation();
    renderBoard();
    updateInspector();
    logConsole(`Đã nạp đề Sudoku ${currentGraph.variant} (${currentColors.filter(c => c > 0).length} số cho sẵn).`, 'success');
    saveGameStateToLocalStorage();
}

function generateNewPuzzle(level, silent = false) {
    currentDifficultyLevel = level;
    const label = LEVEL_LABELS[level] || level.toUpperCase();
    const gen = PuzzleGenerator.generate(currentGraph, level);
    loadPuzzleString(gen.puzzle.map(c => colorToChar(c)).join(''), currentGraph.variant, gen.fullBoard);
    if (!silent) SoundManager.game.newPuzzle();

    const diffTag = document.getElementById('board-diff-tag');
    if (diffTag) {
        diffTag.textContent = label;
        diffTag.className = `status-badge badge-${level}`;
    }
    logConsole(`Tạo ván mới ${currentGraph.variant} (${label}) gồm ${gen.cluesCount} số cho sẵn.`, 'success');
}

function updateDifficultyEvaluation() {
    const scoreEl = document.getElementById('eval-score');
    if (!scoreEl || currentWorkspaceMode !== 'algorithm') return;

    const sourceBoard = (!isCustomCreationMode && initialClues.length === currentGraph.numVertices && initialClues.some(c => c > 0))
        ? initialClues
        : currentColors;

    const res = SmartDifficultyEvaluator.evaluate(currentGraph, sourceBoard);
    scoreEl.textContent = `${res.score} / 100`;

    const levelEl = document.getElementById('eval-level');
    if (levelEl) {
        levelEl.textContent = res.levelName;
        levelEl.className = `status-badge ${res.levelBadgeClass}`;
    }

    const cluesEl = document.getElementById('eval-clues');
    if (cluesEl) cluesEl.textContent = `${res.clueCount}/${currentGraph.numVertices}`;
    const straightEl = document.getElementById('eval-straight');
    if (straightEl) straightEl.textContent = `${res.straightPct}%`;
    const btEl = document.getElementById('eval-backtracks');
    if (btEl) btEl.textContent = String(res.backtracks);

    const fillEl = document.getElementById('diff-meter-fill');
    if (fillEl) {
        fillEl.style.width = `${res.score}%`;
        fillEl.className = `diff-meter-fill ${res.tierClass}`;
    }

    document.getElementById('eval-scale-labels')?.querySelectorAll('span[data-tier]').forEach(sp => {
        sp.classList.toggle('active-tier', sp.dataset.tier === res.levelKey);
    });
}

function updateSolvabilityCheck() {
    const conflicts = currentGraph.validatePrecoloring(currentColors);
    const bannerViol = document.getElementById('violation-banner');
    const violText = document.getElementById('violation-text');
    const statusBadge = document.getElementById('solvability-status-badge');

    if (solvabilityCheckTimer) {
        clearTimeout(solvabilityCheckTimer);
        solvabilityCheckTimer = null;
    }

    // Kiểm tra ô điền sai so với nghiệm duy nhất (chế độ chơi chỉ có Đúng / Sai, không có bế tắc)
    let firstWrongV = -1;
    if (!isCustomCreationMode) {
        for (let v = 0; v < currentGraph.numVertices; v++) {
            if (isCellWrong(v)) {
                firstWrongV = v;
                break;
            }
        }
    }

    if (conflicts.length > 0) {
        bannerViol?.classList.add('active');
        if (statusBadge) {
            statusBadge.textContent = 'Trùng số';
            statusBadge.style.color = 'var(--danger)';
        }
        return;
    }

    if (firstWrongV !== -1) {
        const [wr, wc] = currentGraph.indexToCoords(firstWrongV);
        if (violText) violText.textContent = `Số ${currentColors[firstWrongV]} tại ô (Hàng ${wr + 1}, Cột ${wc + 1}) chưa chính xác.`;
        bannerViol?.classList.add('active');
        if (statusBadge) {
            statusBadge.textContent = 'Có ô sai';
            statusBadge.style.color = 'var(--danger)';
        }
        return;
    }

    bannerViol?.classList.remove('active');

    if (isCustomCreationMode && !currentColors.some(c => c > 0)) {
        if (statusBadge) {
            statusBadge.textContent = 'Chờ nhập số...';
            statusBadge.style.color = 'var(--text-muted)';
        }
        return;
    }

    if (statusBadge) {
        statusBadge.textContent = 'Hợp lệ ✔';
        statusBadge.style.color = 'var(--success)';
    }
}

/** Render bàn cờ tối ưu bằng DOM caching & inner-content diffing */
function renderBoard() {
    const cells = cachedCellElements.length === currentGraph.numVertices
        ? cachedCellElements
        : document.querySelectorAll('.cell');
    if (cells.length !== currentGraph.numVertices) return;

    const conflictEdges = currentGraph.validatePrecoloring(currentColors);
    const conflictVertices = new Set();
    for (const edge of conflictEdges) {
        conflictVertices.add(edge.u);
        conflictVertices.add(edge.v);
    }

    // X-Ray filter sets
    const xrayValidCells = new Set();
    const xraySingleInUnit = new Set();
    if (isXRayActive) {
        for (let v = 0; v < currentGraph.numVertices; v++) {
            if (currentColors[v] === 0 && currentGraph.getAvailableColors(v, currentColors).includes(xrayColor)) {
                xrayValidCells.add(v);
            }
        }
        for (const v of xrayValidCells) {
            const [r, c] = currentGraph.indexToCoords(v);
            const box = currentGraph.getBoxIndex(r, c);
            let rowCount = 0;
            let colCount = 0;
            for (let k = 0; k < currentGraph.size; k++) {
                if (xrayValidCells.has(currentGraph.coordsToIndex(r, k))) rowCount++;
                if (xrayValidCells.has(currentGraph.coordsToIndex(k, c))) colCount++;
            }
            const cliqueBox = currentGraph.cliques.find(cl => cl.type === 'box' && cl.id === box);
            const boxCount = cliqueBox ? cliqueBox.vertices.filter(u => xrayValidCells.has(u)).length : 0;
            if (rowCount === 1 || colCount === 1 || boxCount === 1) xraySingleInUnit.add(v);
        }
    }

    // Neighbor highlight sets
    const rowNbrs = new Set();
    const colNbrs = new Set();
    const boxNbrs = new Set();
    if (selectedVertex !== null) {
        for (const nbr of currentGraph.adjacencyList[selectedVertex]) {
            const eType = currentGraph.edgeTypes[selectedVertex][nbr];
            if (eType === 'row') rowNbrs.add(nbr);
            else if (eType === 'col') colNbrs.add(nbr);
            else if (eType === 'box') boxNbrs.add(nbr);
        }
    }

    const selValue = selectedVertex !== null ? currentColors[selectedVertex] : 0;
    const digitCounts = new Array(currentGraph.size + 1).fill(0);
    let filledCount = 0;
    const maxConflictVal = Math.max(...conflictHeatmapData, 1);
    const showInspectorOverlays = presentationMode === 'inspector' && !isXRayActive && !isHeatmapActive;

    for (let v = 0; v < currentGraph.numVertices; v++) {
        const cell = cells[v];
        const val = currentColors[v];
        const wrongCell = isCellWrong(v);
        if (val > 0 && !wrongCell) {
            digitCounts[val]++;
            filledCount++;
        }

        let sat = -1;
        let avail = null;
        const heatCount = isHeatmapActive ? (conflictHeatmapData[v] || 0) : 0;
        let renderKey;

        if (val > 0) {
            renderKey = `V:${val}|H:${heatCount}`;
        } else {
            const cNotes = !isHeatmapActive && cornerNotes[v].size > 0
                ? [...cornerNotes[v]].sort((a, b) => a - b).join(',') : '';
            const mNotes = !isHeatmapActive && centerNotes[v].size > 0
                ? [...centerNotes[v]].sort((a, b) => a - b).join(',') : '';
            let domKey = '';
            if (showInspectorOverlays) {
                sat = currentGraph.getSaturationDegree(v, currentColors);
                avail = currentGraph.getAvailableColors(v, currentColors);
                if (avail.length > 0 && avail.length <= 4 && !cNotes && !mNotes) domKey = avail.join(',');
            }
            renderKey = `E|S:${sat}|D:${domKey}|C:${cNotes}|M:${mNotes}|H:${heatCount}|N:${currentGraph.size}`;
        }

        if (cell._renderKey !== renderKey) {
            cell._renderKey = renderKey;
            cell.innerHTML = '';

            if (val > 0) {
                cell.textContent = String(val);
            } else {
                if (showInspectorOverlays) {
                    const satRow = document.createElement('div');
                    satRow.className = 'cell-sat-row';
                    const satBadge = document.createElement('span');
                    satBadge.className = 'sat-badge';
                    satBadge.title = `Bậc bão hòa (DSATUR): ${sat}`;
                    satBadge.textContent = `S${sat}`;
                    satRow.appendChild(satBadge);
                    cell.appendChild(satRow);
                }

                const bodyArea = document.createElement('div');
                bodyArea.className = 'cell-body-area';
                let hasBody = false;

                if (showInspectorOverlays && avail?.length > 0 && avail.length <= 4 && cornerNotes[v].size === 0 && centerNotes[v].size === 0) {
                    const dGrid = document.createElement('div');
                    dGrid.className = `domain-grid${avail.length === 1 ? ' is-single' : ''}`;
                    for (const c of avail) {
                        const dItem = document.createElement('span');
                        dItem.className = 'domain-item';
                        dItem.textContent = String(c);
                        dGrid.appendChild(dItem);
                    }
                    bodyArea.appendChild(dGrid);
                    hasBody = true;
                }

                if (cornerNotes[v].size > 0 && !isHeatmapActive) {
                    const cGrid = document.createElement('div');
                    const colsCls = currentGraph.size <= 4 ? 'notes-cols-2' : (currentGraph.size <= 9 ? 'notes-cols-3' : 'notes-cols-4');
                    cGrid.className = `corner-notes-grid ${colsCls}`;
                    for (let c = 1; c <= currentGraph.size; c++) {
                        const dSpan = document.createElement('div');
                        dSpan.className = 'corner-note-digit';
                        if (cornerNotes[v].has(c)) dSpan.textContent = String(c);
                        cGrid.appendChild(dSpan);
                    }
                    bodyArea.appendChild(cGrid);
                    hasBody = true;
                }

                if (centerNotes[v].size > 0 && !isHeatmapActive) {
                    const cntDiv = document.createElement('div');
                    cntDiv.className = 'center-notes-text';
                    cntDiv.textContent = [...centerNotes[v]].sort((a, b) => a - b).join(currentGraph.size >= 10 ? ' ' : '');
                    bodyArea.appendChild(cntDiv);
                    hasBody = true;
                }

                if (hasBody || showInspectorOverlays) cell.appendChild(bodyArea);
            }

            if (heatCount > 0) {
                const hBadge = document.createElement('span');
                hBadge.className = 'heatmap-badge';
                hBadge.textContent = `✕${heatCount}`;
                cell.appendChild(hBadge);
            }
        }

        let cls = 'cell' + (cell._borderCls || '');
        if (val === 0 && (showInspectorOverlays || cornerNotes[v].size > 0 || centerNotes[v].size > 0)) {
            cls += ' cell-empty-layout';
        }

        if (val > 0) {
            if (isCustomCreationMode) {
                cls += ' custom-creator-clue';
            } else if (precoloredMask[v]) {
                cls += ' precolored';
            } else {
                cls += isCellWrong(v) ? ' user-wrong' : ' user-correct';
            }
            if (isHeatmapActive) cell.style.backgroundColor = getHeatmapColor(conflictHeatmapData[v], maxConflictVal);
            else if (presentationMode === 'inspector') cell.style.backgroundColor = `var(--c${val}-bg)`;
            else if (cell.style.backgroundColor) cell.style.backgroundColor = '';
            if (isXRayActive && val !== xrayColor) cls += ' xray-dimmed';
        } else {
            if (isHeatmapActive) cell.style.backgroundColor = getHeatmapColor(conflictHeatmapData[v], maxConflictVal);
            else if (cell.style.backgroundColor) cell.style.backgroundColor = '';
            if (isXRayActive) {
                if (xrayValidCells.has(v)) {
                    cls += ' xray-candidate' + (xraySingleInUnit.has(v) ? ' xray-single-valid' : '');
                } else {
                    cls += ' xray-dimmed';
                }
            }
        }

        if (v === activeStepVertex) {
            cls += ` active-${activeStepState}`;
        } else if (v === selectedVertex) {
            cls += ' selected';
        } else if (conflictVertices.has(v)) {
            cls += ' conflict';
        } else if (v === activeHintVertex) {
            cls += ' hint-target';
        } else if (activeHintSecondaries.includes(v)) {
            cls += ' hint-secondary';
        } else if (selValue > 0 && val === selValue && !isXRayActive && !isHeatmapActive) {
            cls += ' same-value';
        } else if (selectedVertex !== null && !isXRayActive && !isHeatmapActive) {
            if (rowNbrs.has(v)) cls += ' neighbor-row';
            else if (colNbrs.has(v)) cls += ' neighbor-col';
            else if (boxNbrs.has(v)) cls += ' neighbor-box';
        }

        if (cell.className !== cls) cell.className = cls;
    }

    renderConflictingEdgesSVG(conflictEdges);

    for (let c = 1; c <= currentGraph.size; c++) {
        const cntEl = cachedNumpadCounts[c] || document.getElementById(`np-count-${c}`);
        const btn = cachedNumpadBtns[c] || cntEl?.parentElement;
        const remaining = Math.max(0, currentGraph.size - digitCounts[c]);
        if (cntEl) cntEl.textContent = remaining === 0 ? '✓' : String(remaining);
        if (btn) btn.classList.toggle('is-done', remaining === 0);
    }

    updateChromaticProgress(digitCounts, filledCount);
}

function renderConflictingEdgesSVG(conflictEdges) {
    const svg = document.getElementById('edge-svg-overlay');
    if (!svg) return;
    if (conflictEdges.length === 0) {
        if (svg.childElementCount > 0) svg.innerHTML = '';
        return;
    }

    svg.innerHTML = '';
    const rect = document.getElementById('board-container').getBoundingClientRect();
    const cellW = rect.width / currentGraph.size;
    const cellH = rect.height / currentGraph.size;

    const first = conflictEdges[0];
    const [r1, c1] = currentGraph.indexToCoords(first.u);
    const typeText = first.type === 'row' ? `cùng hàng ${r1 + 1}` : (first.type === 'col' ? `cùng cột ${c1 + 1}` : 'cùng khối');
    const violEl = document.getElementById('violation-text');
    if (violEl) {
        violEl.textContent = currentWorkspaceMode === 'algorithm'
            ? `Xung đột cạnh (v${first.u}, v${first.v}): ${typeText} trùng màu ${first.color}.`
            : `Trùng số ${first.color} (${typeText}).`;
    }

    const ns = 'http://www.w3.org/2000/svg';
    for (const edge of conflictEdges) {
        const [er1, ec1] = currentGraph.indexToCoords(edge.u);
        const [er2, ec2] = currentGraph.indexToCoords(edge.v);
        const [x1, y1] = [ec1 * cellW + cellW / 2, er1 * cellH + cellH / 2];
        const [x2, y2] = [ec2 * cellW + cellW / 2, er2 * cellH + cellH / 2];

        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', x1); line.setAttribute('y1', y1);
        line.setAttribute('x2', x2); line.setAttribute('y2', y2);
        line.setAttribute('stroke', '#dc2626');
        line.setAttribute('stroke-width', '3.5');
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('stroke-dasharray', '6,4');
        svg.appendChild(line);

        [[x1, y1], [x2, y2]].forEach(([cx, cy]) => {
            const dot = document.createElementNS(ns, 'circle');
            dot.setAttribute('cx', cx); dot.setAttribute('cy', cy);
            dot.setAttribute('r', '6'); dot.setAttribute('fill', '#dc2626');
            svg.appendChild(dot);
        });
    }
}

function updateChromaticProgress(digitCounts, filledCount) {
    const bar = document.getElementById('chromatic-bar');
    const pctEl = document.getElementById('chromatic-text');
    const total = currentGraph.numVertices;
    const pct = Math.round((filledCount / total) * 100);

    if (bar) {
        if (currentWorkspaceMode === 'classic') {
            let seg = bar.firstElementChild;
            if (!seg || bar.childElementCount !== 1) {
                bar.innerHTML = '';
                seg = document.createElement('div');
                seg.className = 'chromatic-segment';
                bar.appendChild(seg);
            }
            seg.style.width = `${pct}%`;
            seg.style.backgroundColor = 'var(--accent)';
        } else {
            bar.innerHTML = '';
            for (let c = 1; c <= currentGraph.size; c++) {
                if (digitCounts[c] > 0) {
                    const seg = document.createElement('div');
                    seg.className = 'chromatic-segment';
                    seg.style.width = `${(digitCounts[c] / total) * 100}%`;
                    seg.style.backgroundColor = `var(--c${c})`;
                    bar.appendChild(seg);
                }
            }
        }
    }
    if (pctEl) pctEl.textContent = `${pct}%`;
}

function setBoardLockedUI(locked) {
    document.getElementById('board-container')?.classList.toggle('board-locked', !!locked);
    document.querySelector('.board-controls')?.classList.toggle('board-locked', !!locked);
    document.getElementById('mistake-counter')?.classList.toggle('is-maxed', !!locked);
}

function handleCellClick(v) {
    if (isGameOver && !isCustomCreationMode) return;
    selectedVertex = v;
    activeHintVertex = null;
    activeHintSecondaries = [];
    SoundManager.game.cellSelect();
    renderBoard();
    updateInspector();
}

function updateInspector() {
    if (currentWorkspaceMode !== 'algorithm') return;
    const idEl = document.getElementById('disp-vertex-id');
    const boxEl = document.getElementById('disp-box');
    const satEl = document.getElementById('disp-sat');
    const availWrap = document.getElementById('disp-available-colors');

    if (selectedVertex === null) {
        if (idEl) idEl.textContent = 'Chưa chọn';
        if (boxEl) boxEl.textContent = '--';
        if (satEl) satEl.textContent = '--';
        if (availWrap) availWrap.innerHTML = '<span style="font-size:0.74rem; color:var(--text-muted);">Nhấp chọn một ô để xem</span>';
        return;
    }

    const v = selectedVertex;
    const [r, c] = currentGraph.indexToCoords(v);
    const box = currentGraph.getBoxIndex(r, c);
    const sat = currentGraph.getSaturationDegree(v, currentColors);
    const avail = currentGraph.getAvailableColors(v, currentColors);

    if (idEl) idEl.textContent = `H${r + 1} · C${c + 1}`;
    if (boxEl) boxEl.textContent = currentGraph.hasBoxes ? `Khối ${box + 1}` : 'Hàng/Cột';
    if (satEl) satEl.textContent = `${sat} / ${currentGraph.size - 1}`;

    if (availWrap) {
        availWrap.innerHTML = '';
        if (avail.length === 0) {
            availWrap.innerHTML = '<b style="color:var(--danger); font-size:0.74rem;">Bế tắc (0 số hợp lệ)</b>';
            return;
        }
        for (const col of avail) {
            const chip = document.createElement('span');
            chip.className = 'color-chip available';
            chip.textContent = String(col);
            chip.style.backgroundColor = `var(--c${col}-bg)`;
            chip.style.color = `var(--c${col})`;
            chip.title = `Điền số ${col}`;
            chip.addEventListener('click', () => handleNumberInput(col));
            availWrap.appendChild(chip);
        }
    }
}

function handleNumberInput(val) {
    if (isGameOver && !isCustomCreationMode) return;
    if (selectedVertex === null) return;
    const v = selectedVertex;
    const [r, c] = currentGraph.indexToCoords(v);

    // Chế độ Tự tạo màn chơi
    if (isCustomCreationMode) {
        if (currentColors[v] === val) {
            currentColors[v] = 0;
            SoundManager.game.erase();
            logConsole(`[Tạo Đề] Đã xóa ô (H${r + 1}, C${c + 1}).`, 'info');
        } else {
            currentColors[v] = val;
            const conflictNbr = currentGraph.adjacencyList[v].find(nbr => currentColors[nbr] === val);
            if (conflictNbr !== undefined) {
                SoundManager.game.conflict();
                const [nr, nc] = currentGraph.indexToCoords(conflictNbr);
                logConsole(`⚠️ [Trùng Số] Số ${val} tại (H${r + 1}, C${c + 1}) trùng với (H${nr + 1}, C${nc + 1})!`, 'error');
            } else {
                SoundManager.game.placeNumber(val);
                logConsole(`[Tạo Đề] Đặt số ${val} vào ô (H${r + 1}, C${c + 1}).`, 'info');
            }
        }
        updateCustomCreationStats();
        renderBoard();
        updateInspector();
        return;
    }

    if (precoloredMask[v]) {
        SoundManager.game.lockedCell();
        logConsole(`Ô (H${r + 1}, C${c + 1}) là số đề bài cố định!`, 'warn');
        return;
    }

    // Ghi chú nháp (corner / center)
    if ((inputMode === 'corner' || inputMode === 'center') && currentColors[v] === 0) {
        saveUndoState();
        const noteSet = inputMode === 'corner' ? cornerNotes[v] : centerNotes[v];
        if (noteSet.has(val)) noteSet.delete(val);
        else noteSet.add(val);
        SoundManager.game.noteToggle();
        renderBoard();
        return;
    }

    saveUndoState();
    if (currentColors[v] === val) {
        currentColors[v] = 0;
        SoundManager.game.erase();
        logConsole(`Đã xóa số tại ô (H${r + 1}, C${c + 1}).`, 'info');
    } else {
        currentColors[v] = val;
        cornerNotes[v].clear();
        centerNotes[v].clear();

        // Chấm Đúng / Sai trực tiếp theo nghiệm duy nhất (fallback về kiểm tra trùng đỉnh kề nếu là đề tự tạo đa nghiệm)
        const hasSolution = currentSolution && currentSolution.length === currentGraph.numVertices;
        const isWrong = hasSolution
            ? (val !== currentSolution[v])
            : currentGraph.adjacencyList[v].some(nbr => currentColors[nbr] === val);

        if (isWrong) {
            mistakeCount++;
            document.getElementById('mistake-count').textContent = String(mistakeCount);
            logConsole(`SAI SỐ ${val} tại ô (H${r + 1}, C${c + 1})! (${mistakeCount}/${MAX_MISTAKES})`, 'error');

            if (mistakeCount >= MAX_MISTAKES) {
                updateSolvabilityCheck();
                renderBoard();
                updateInspector();
                triggerGameOver();
                return;
            }
            SoundManager.game.wrongNumber();
        } else {
            let clearedNotes = 0;
            for (const nbr of currentGraph.adjacencyList[v]) {
                if (cornerNotes[nbr].delete(val)) clearedNotes++;
                if (centerNotes[nbr].delete(val)) clearedNotes++;
            }
            if (clearedNotes > 0) logConsole(`Đã tự động dọn số nháp ${val} ở các ô kề.`, 'info');

            SoundManager.game.correctNumber(val);
            logConsole(`Điền đúng số ${val} vào ô (H${r + 1}, C${c + 1}).`, 'success');

            // Âm thưởng nhẹ khi hoàn thành đủ N số đúng của cùng một chữ số
            let correctDigitCount = 0;
            for (let i = 0; i < currentGraph.numVertices; i++) {
                if (currentColors[i] === val && !isCellWrong(i)) correctDigitCount++;
            }
            const boardFull = currentColors.every((x, i) => x > 0 && !isCellWrong(i));
            if (!boardFull && correctDigitCount === currentGraph.size) {
                SoundManager.game.completeDigit();
            }
        }
    }

    updateSolvabilityCheck();
    renderBoard();
    updateInspector();
    checkVictory();
    saveGameStateToLocalStorage();
}

function handleErase() {
    if (isGameOver && !isCustomCreationMode) return;
    if (selectedVertex === null) return;
    const v = selectedVertex;
    const [r, c] = currentGraph.indexToCoords(v);

    if (isCustomCreationMode) {
        if (currentColors[v] === 0) return;
        currentColors[v] = 0;
        SoundManager.game.erase();
        logConsole(`[Tạo Đề] Đã xóa ô (H${r + 1}, C${c + 1}).`, 'info');
        updateCustomCreationStats();
        renderBoard();
        updateInspector();
        return;
    }

    if (precoloredMask[v]) {
        SoundManager.game.lockedCell();
        return;
    }
    if (currentColors[v] === 0 && cornerNotes[v].size === 0 && centerNotes[v].size === 0) return;

    saveUndoState();
    currentColors[v] = 0;
    cornerNotes[v].clear();
    centerNotes[v].clear();
    SoundManager.game.erase();
    updateSolvabilityCheck();
    renderBoard();
    updateInspector();
    saveGameStateToLocalStorage();
    logConsole(`Đã xóa ô (H${r + 1}, C${c + 1}).`, 'info');
}

function saveUndoState() {
    undoStack.push({
        colors: [...currentColors],
        cornerNotes: cornerNotes.map(s => new Set(s)),
        centerNotes: centerNotes.map(s => new Set(s))
    });
    redoStack.length = 0;
}

function triggerUndo() {
    if (isGameOver || undoStack.length === 0) return;
    redoStack.push({
        colors: [...currentColors],
        cornerNotes: cornerNotes.map(s => new Set(s)),
        centerNotes: centerNotes.map(s => new Set(s))
    });
    const state = undoStack.pop();
    currentColors = state.colors;
    cornerNotes = state.cornerNotes;
    centerNotes = state.centerNotes;
    SoundManager.game.undo();
    updateSolvabilityCheck();
    renderBoard();
    updateInspector();
    saveGameStateToLocalStorage();
    logConsole('Đã hoàn tác (Undo) 1 nước đi.', 'info');
}

function triggerRedo() {
    if (isGameOver || redoStack.length === 0) return;
    undoStack.push({
        colors: [...currentColors],
        cornerNotes: cornerNotes.map(s => new Set(s)),
        centerNotes: centerNotes.map(s => new Set(s))
    });
    const state = redoStack.pop();
    currentColors = state.colors;
    cornerNotes = state.cornerNotes;
    centerNotes = state.centerNotes;
    SoundManager.game.redo();
    updateSolvabilityCheck();
    renderBoard();
    updateInspector();
    saveGameStateToLocalStorage();
    logConsole('Đã làm lại (Redo) 1 nước đi.', 'info');
}

function checkVictory() {
    if (isGameOver || currentColors.some(c => c === 0)) return;
    if (currentGraph.validatePrecoloring(currentColors).length > 0) return;
    if (currentSolution && currentColors.some((c, i) => c !== currentSolution[i])) return;

    stopTimer();
    SoundManager.game.victory();
    showGenericModal(
        '🎉 XIN CHÚC MỪNG!',
        `Bạn đã hoàn thành xuất sắc ván chơi Sudoku!\n\n` +
        `• Thời gian hoàn thành: ${formatTime(timerSeconds)}\n` +
        `• Số lỗi vi phạm: ${mistakeCount}/${MAX_MISTAKES}\n` +
        `• Tất cả hàng, cột và khối đều thỏa mãn quy tắc không trùng số.`,
        true
    );
    logConsole('XUẤT SẮC: Bạn đã giải hoàn tất toàn bộ bàn cờ!', 'success');
}

function triggerGameOver() {
    isGameOver = true;
    stopTimer();
    stopSimulation(true);
    setBoardLockedUI(true);

    // Xóa ván lỗi khỏi LocalStorage để không tiếp tục ván đã thua
    try { localStorage.removeItem(STORAGE_KEY); } catch {}

    SoundManager.game.gameOver();

    const filled = currentColors.filter(c => c > 0).length;
    const pct = Math.round((filled / currentGraph.numVertices) * 100);
    const sizeLabel = currentGraph.variant.replace('x', '×');
    const diffLabel = LEVEL_LABELS[currentDifficultyLevel] || 'Cơ bản';

    const statsEl = document.getElementById('gameover-stats');
    if (statsEl) {
        statsEl.innerHTML = `
            <div class="stat-box"><div class="stat-label">Số lỗi</div><div class="stat-value" style="color:var(--danger);">${mistakeCount} / ${MAX_MISTAKES}</div></div>
            <div class="stat-box"><div class="stat-label">Thời gian</div><div class="stat-value">${formatTime(timerSeconds)}</div></div>
            <div class="stat-box"><div class="stat-label">Kích thước</div><div class="stat-value">${sizeLabel}</div></div>
            <div class="stat-box"><div class="stat-label">Tiến độ (${diffLabel})</div><div class="stat-value">${pct}%</div></div>
        `;
    }

    setModalVisible('gameover-modal', true, false);
    logConsole(`THẤT BẠI: Bạn đã sai đủ ${MAX_MISTAKES}/${MAX_MISTAKES} lỗi! Ván chơi đã dừng lại.`, 'error');
}

function resetToNewGameAfterDefeat() {
    isGameOver = false;
    setBoardLockedUI(false);
    setModalVisible('gameover-modal', false, false);

    loadRandomPuzzle(currentDifficultyLevel || 'medium');
    startTimer();
}

function exitGameOverToMenu() {
    isGameOver = false;
    setBoardLockedUI(false);
    setModalVisible('gameover-modal', false, false);
    showMainMenu(true);
}

// --- Pedagogical Smart Hint ---
function triggerPedagogicalHint() {
    if (isGameOver) return;
    const hint = PedagogicalHintEngine.findHint(currentGraph, currentColors, currentSolution);
    if (!hint) {
        showGenericModal('Gợi Ý', 'Bàn cờ đã điền kín hoặc không tìm thấy gợi ý!');
        return;
    }

    currentHint = hint;
    selectedVertex = hint.targetVertex;
    activeHintVertex = hint.targetVertex;
    activeHintSecondaries = hint.secondaryVertices || [];
    SoundManager.game.hint();
    renderBoard();
    updateInspector();

    const levelBadges = {
        0: '<span class="hint-badge-level" style="background:#fee2e2; color:#991b1b;">❌ PHÁT HIỆN Ô ĐIỀN SAI SỐ</span>',
        1: '<span class="hint-badge-level badge-lvl1">🟢 GỢI Ý CƠ BẢN (CHỈ CÒN 1 SỐ)</span>',
        2: '<span class="hint-badge-level badge-lvl2">🟡 GỢI Ý VỪA (SỐ DUY NHẤT TRONG VÙNG)</span>',
        3: '<span class="hint-badge-level badge-lvl3">🟣 CHIẾN THUẬT NÂNG CAO (LOẠI TRỪ ỨNG VIÊN)</span>'
    };

    document.getElementById('hint-modal-body').innerHTML = `
        ${levelBadges[hint.level]}
        <h4 style="margin-bottom:0.5rem; color:var(--text-main); font-size:1rem;">${hint.title}</h4>
        <div style="background:var(--bg-secondary); padding:0.65rem; border-radius:0.4rem; border:1px solid var(--border-thin); margin-bottom:0.6rem; font-size:0.85rem; line-height:1.5;">
            <b>💡 Hướng dẫn nước đi:</b><br>${hint.explanation}
        </div>
        <div style="font-size:0.8rem; color:var(--text-muted); line-height:1.45;">
            <b>📐 Phân tích logic & đồ thị:</b><br>${hint.graphTheoryProof}
        </div>
    `;

    const btnApply = document.getElementById('btn-apply-hint');
    if (hint.actionType === 'fill') {
        btnApply.textContent = `Điền Số ${hint.targetColor} Vào Ô Này`;
        btnApply.style.display = 'inline-flex';
    } else if (hint.actionType === 'prune') {
        btnApply.textContent = 'Xóa Bớt Số Ghi Chú Thừa';
        btnApply.style.display = 'inline-flex';
    } else if (hint.actionType === 'undo') {
        btnApply.textContent = 'Hoàn Tác Nước Đi Trước (Undo)';
        btnApply.style.display = 'inline-flex';
    } else {
        btnApply.style.display = 'none';
    }

    setModalVisible('hint-modal', true, false);
    logConsole(`GỢI Ý [Cấp ${hint.level}]: ${hint.title}`, 'info');
}

function closeHintModal() {
    setModalVisible('hint-modal', false);
}

function applyCurrentHint() {
    if (!currentHint) return;
    const hint = currentHint;
    setModalVisible('hint-modal', false, false);

    if (hint.actionType === 'fill') {
        selectedVertex = hint.targetVertex;
        setInputMode('normal', true);
        handleNumberInput(hint.targetColor);
        const [r, c] = currentGraph.indexToCoords(hint.targetVertex);
        logConsole(`Đã áp dụng gợi ý: Điền số ${hint.targetColor} vào (H${r + 1}, C${c + 1}).`, 'success');
    } else if (hint.actionType === 'prune' && hint.pruneList) {
        saveUndoState();
        const toRemove = hint.pairColors || [hint.targetColor];
        hint.pruneList.forEach(u => toRemove.forEach(c => {
            cornerNotes[u].delete(c);
            centerNotes[u].delete(c);
        }));
        SoundManager.game.noteToggle();
        renderBoard();
        logConsole(`Đã loại trừ ứng viên {${toRemove.join(', ')}} khỏi ${hint.pruneList.length} ô.`, 'success');
    } else if (hint.actionType === 'undo') {
        triggerUndo();
    }
}
