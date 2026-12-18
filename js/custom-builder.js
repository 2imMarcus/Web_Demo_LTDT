/**
 * Custom Puzzle Builder, Real-Time Feasibility Analyzer & Saved Boards Library
 */

function startCustomBoardCreation(initialString = null, editId = null) {
    if (!isCustomCreationMode) {
        customBoardPreviousState = {
            variant: currentGraph.variant,
            colors: [...currentColors],
            precolored: [...precoloredMask],
            clues: [...initialClues],
            timer: timerSeconds
        };
    }

    isCustomCreationMode = true;
    customBoardEditingId = editId;
    isGameOver = false;
    setBoardLockedUI(false);
    setModalVisible('gameover-modal', false, false);
    setWorkspaceBodyClass('custom');
    createGridElements();

    const banner = document.getElementById('custom-creation-banner');
    if (banner) banner.style.display = 'block';

    cornerNotes.forEach(s => s.clear());
    centerNotes.forEach(s => s.clear());
    undoStack.length = 0;
    redoStack.length = 0;

    if (typeof initialString === 'string' && initialString.length > 0) {
        const clean = initialString.replace(/[^0-9A-Ca-c.]/g, '');
        for (let i = 0; i < currentGraph.numVertices; i++) {
            currentColors[i] = charToColor(clean[i] || '0', currentGraph.size);
            precoloredMask[i] = false;
            initialClues[i] = 0;
        }
    } else {
        currentColors.fill(0);
        precoloredMask.fill(false);
        initialClues.fill(0);
    }

    selectedVertex = 0;
    const diffTag = document.getElementById('board-diff-tag');
    if (diffTag) {
        diffTag.textContent = editId ? 'Sửa Màn Đã Lưu' : 'Tự Tạo Đề Mới';
        diffTag.className = 'status-badge badge-medium';
    }

    updateCustomCreationStats();
    renderBoard();
    updateInspector();
    logConsole('ĐÃ BẬT TRÌNH TẠO MÀN CHƠI: Nhấp ô và gõ số để đặt đề bài.', 'success');
}

function setCustomTargetDifficulty(levelKey) {
    if (!SmartDifficultyEvaluator.TIERS[levelKey]) return;
    customTargetDifficulty = levelKey;
    SoundManager.game.modeSwitch();

    document.querySelectorAll('#custom-target-diff-group .target-diff-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.diff === levelKey);
    });
    const spec = SmartDifficultyEvaluator.getTierSpec(levelKey, currentGraph.variant);
    const lbl = document.getElementById('custom-target-label');
    if (lbl) lbl.textContent = `${spec.shortLabel} (${spec.minClues}–${spec.maxClues} số)`;
    if (isCustomCreationMode) updateCustomCreationStats();
}

function analyzeCustomBoardFeasibility(graph, colors) {
    const N = graph.size;
    const total = graph.numVertices;
    const clues = colors.filter(c => c > 0).length;
    const conflicts = graph.validatePrecoloring(colors);
    const targetSpec = SmartDifficultyEvaluator.getTierSpec(customTargetDifficulty, graph.variant);

    // Tính độ đối xứng tâm 180°
    let symMatch = 0;
    for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
            const u = graph.coordsToIndex(r, c);
            const v = graph.coordsToIndex(N - 1 - r, N - 1 - c);
            if ((colors[u] > 0) === (colors[v] > 0)) symMatch++;
        }
    }
    const symmetryPct = Math.round((symMatch / total) * 100);

    const digitCounts = new Array(N + 1).fill(0);
    colors.forEach(c => { if (c > 0) digitCounts[c]++; });
    const missingDigits = [];
    for (let d = 1; d <= N; d++) if (digitCounts[d] === 0) missingDigits.push(d);

    const emptyBoxes = [];
    graph.cliques.filter(cl => cl.type === 'box').forEach((b, idx) => {
        if (!b.vertices.some(v => colors[v] > 0)) emptyBoxes.push(idx + 1);
    });

    const minRecommendedClues = SmartDifficultyEvaluator.getTierSpec('expert', graph.variant).minClues;
    const advice = [];

    if (conflicts.length > 0) {
        const [r1, c1] = graph.indexToCoords(conflicts[0].u);
        const [r2, c2] = graph.indexToCoords(conflicts[0].v);
        advice.push({ level: 'err', text: `Có ${conflicts.length} cặp số trùng. Hãy sửa ô (H${r1 + 1}, C${c1 + 1}) và (H${r2 + 1}, C${c2 + 1}) đang cùng mang số ${conflicts[0].color}.` });
        return {
            status: 'conflict', verdictClass: 'verdict-err',
            verdictTitle: '❌ Chưa khả thi: Đang bị trùng số',
            verdictDetail: 'Đề Sudoku hợp lệ không được chứa hai số giống nhau trên cùng hàng, cột hoặc khối.',
            clues, solutionsCount: 0, symmetryPct, diffText: 'Không hợp lệ',
            sync: { status: 'mismatch', badgeText: 'Lỗi trùng số', detail: 'Sửa các ô trùng số trước khi đánh giá độ khó.' },
            advice
        };
    }

    if (clues === 0) {
        advice.push({ level: 'warn', text: `Với mục tiêu "${targetSpec.shortLabel}", hãy đặt khoảng ${targetSpec.minClues}–${targetSpec.maxClues} số hoặc bấm "Cân Chỉnh Khớp Độ Khó".` });
        return {
            status: 'empty', verdictClass: '',
            verdictTitle: '✍️ Bàn cờ đang trống',
            verdictDetail: `Mục tiêu: ${targetSpec.shortLabel} (khuyến nghị ${targetSpec.minClues}–${targetSpec.maxClues} số).`,
            clues: 0, solutionsCount: null, symmetryPct: 100, diffText: '--',
            sync: { status: 'idle', badgeText: 'Chờ nhập số', detail: `Khuyến nghị ${targetSpec.minClues}–${targetSpec.maxClues} số cho mức ${targetSpec.shortLabel}.` },
            advice
        };
    }

    const deadCells = [];
    for (let v = 0; v < total; v++) {
        if (colors[v] === 0 && graph.getMRV(v, colors) === 0) deadCells.push(v);
    }
    if (deadCells.length > 0) {
        const [dr, dc] = graph.indexToCoords(deadCells[0]);
        advice.push({ level: 'err', text: `Ô (H${dr + 1}, C${dc + 1}) bị khóa hết mọi lựa chọn. Hãy xóa bớt số vừa đặt.` });
        return {
            status: 'unsolvable', verdictClass: 'verdict-err',
            verdictTitle: '🛑 Không khả thi (0 lời giải)',
            verdictDetail: `Phát hiện ${deadCells.length} ô không còn số hợp lệ nào để điền.`,
            clues, solutionsCount: 0, symmetryPct, diffText: 'Vô nghiệm',
            sync: { status: 'mismatch', badgeText: 'Vô nghiệm', detail: 'Không thể đồng bộ vì bàn cờ hiện không có lời giải.' },
            advice
        };
    }

    let sols = 2;
    if (clues >= Math.max(3, Math.floor(minRecommendedClues * 0.65))) {
        sols = countSolutions(graph, colors, 2, graph.size >= 10 ? 15000 : 45000);
    }

    if (sols === 0) {
        advice.push({ level: 'err', text: 'Tổ hợp số hiện tại tạo ra mâu thuẫn gián tiếp khiến bàn cờ vô nghiệm. Hãy xóa 1–2 số vừa thêm.' });
        return {
            status: 'unsolvable', verdictClass: 'verdict-err',
            verdictTitle: '🛑 Không khả thi (0 lời giải)',
            verdictDetail: 'Không tồn tại cách điền hợp lệ nào thỏa mãn toàn bộ số đã đặt.',
            clues, solutionsCount: 0, symmetryPct, diffText: 'Vô nghiệm',
            sync: { status: 'mismatch', badgeText: 'Vô nghiệm', detail: 'Hãy xóa bớt số gây xung đột gián tiếp.' },
            advice
        };
    }

    if (sols > 1) {
        if (clues < targetSpec.minClues) {
            advice.push({ level: 'warn', text: `Cần thêm khoảng ${targetSpec.minClues - clues}–${targetSpec.maxClues - clues} số để đạt 1 nghiệm và khớp mức "${targetSpec.shortLabel}".` });
        }
        if (missingDigits.length >= 2) {
            advice.push({ level: 'warn', text: `Thiếu ${missingDigits.length} chữ số (${missingDigits.join(', ')}) sẽ luôn gây đa nghiệm.` });
        }
        if (emptyBoxes.length > 0) {
            advice.push({ level: 'warn', text: `Khối {${emptyBoxes.join(', ')}} đang trống hoàn toàn.` });
        }
        advice.push({ level: 'ok', text: `Mẹo: Bấm "⚖️ Cân Chỉnh Khớp Độ Khó" để tự bổ sung đạt 1 nghiệm khớp mức "${targetSpec.shortLabel}".` });
        return {
            status: 'multiple', verdictClass: 'verdict-warn',
            verdictTitle: '⚠️ Khả giải nhưng Đa nghiệm (>1 lời giải)',
            verdictDetail: 'Cần thêm số ràng buộc để đạt chuẩn 1 nghiệm duy nhất.',
            clues, solutionsCount: 2, symmetryPct, diffText: 'Chưa chốt (Đa nghiệm)',
            sync: { status: 'close', badgeText: 'Chưa chốt (Đa nghiệm)', detail: `Đang có ${clues} số. Mục tiêu ${targetSpec.shortLabel} cần ${targetSpec.minClues}–${targetSpec.maxClues} số.` },
            advice
        };
    }

    // Đạt chuẩn 1 nghiệm duy nhất
    const evalRes = SmartDifficultyEvaluator.evaluate(graph, colors);
    const sync = SmartDifficultyEvaluator.compareWithTarget(evalRes, customTargetDifficulty, graph.variant);

    advice.push({
        level: sync.status === 'match' ? 'ok' : (sync.status === 'mismatch' ? 'err' : 'warn'),
        text: sync.status === 'match'
            ? `Đồng bộ hoàn hảo! Đề đạt mức ${evalRes.shortLabel} (${evalRes.score}/100, ${clues} số).`
            : sync.detail
    });
    if (emptyBoxes.length > 0) advice.push({ level: 'warn', text: `Khối {${emptyBoxes.join(', ')}} đang trống.` });
    if (symmetryPct >= 80) advice.push({ level: 'ok', text: `Bố cục đối xứng tâm đạt ${symmetryPct}% — rất hài hòa!` });

    return {
        status: 'unique',
        verdictClass: sync.status === 'mismatch' ? 'verdict-warn' : 'verdict-ok',
        verdictTitle: sync.status === 'match' ? '✔ Đạt chuẩn & Đồng bộ độ khó' : '✔ 1 nghiệm duy nhất (Cần cân chỉnh độ khó)',
        verdictDetail: sync.status === 'match'
            ? `Độ khó đánh giá (${evalRes.shortLabel} · ${evalRes.score}/100) khớp mục tiêu ${targetSpec.shortLabel}. Sẵn sàng lưu!`
            : `Đã đủ 1 nghiệm duy nhất nhưng độ khó (${evalRes.shortLabel}) đang lệch mục tiêu (${targetSpec.shortLabel}).`,
        clues, solutionsCount: 1, symmetryPct,
        diffText: `${evalRes.shortLabel} (${evalRes.score}/100)`,
        evalRes, sync, advice
    };
}

function updateCustomCreationStats() {
    if (!isCustomCreationMode) return;
    const analysis = analyzeCustomBoardFeasibility(currentGraph, currentColors);

    const badge = document.getElementById('custom-clues-count-badge');
    if (badge) {
        const badgeText = {
            conflict: 'Trùng số',
            unsolvable: `${analysis.clues} số (0 nghiệm)`,
            unique: `${analysis.clues} số · ${analysis.diffText}`,
            multiple: `${analysis.clues} số (Đa nghiệm)`,
            empty: '0 số'
        };
        badge.textContent = badgeText[analysis.status] || '0 số';
    }

    const verdictBox = document.getElementById('custom-verdict-box');
    if (verdictBox) {
        verdictBox.className = `analyzer-verdict-box ${analysis.verdictClass}`;
        verdictBox.innerHTML = `<div style="font-weight:700; margin-bottom:0.2rem;">${analysis.verdictTitle}</div><div>${analysis.verdictDetail}</div>`;
    }

    const targetSpec = SmartDifficultyEvaluator.getTierSpec(customTargetDifficulty, currentGraph.variant);
    const targetLbl = document.getElementById('custom-target-label');
    if (targetLbl) targetLbl.textContent = `${targetSpec.shortLabel} (${targetSpec.minScore}–${targetSpec.maxScore}đ)`;

    const syncPill = document.getElementById('custom-sync-pill');
    if (syncPill && analysis.sync) {
        syncPill.className = `sync-pill sync-${analysis.sync.status}`;
        syncPill.textContent = analysis.sync.badgeText;
    }

    const syncDetail = document.getElementById('custom-sync-detail');
    if (syncDetail && analysis.sync) syncDetail.textContent = analysis.sync.detail;

    const diffBar = document.getElementById('custom-diff-meter-fill');
    if (diffBar) {
        diffBar.style.width = analysis.evalRes ? `${analysis.evalRes.score}%` : '0%';
        diffBar.className = `diff-meter-fill ${analysis.evalRes ? analysis.evalRes.tierClass : targetSpec.tierClass}`;
    }

    const targetZoneEl = document.getElementById('custom-diff-target-zone');
    if (targetZoneEl) {
        targetZoneEl.style.left = `${targetSpec.zoneLeft}%`;
        targetZoneEl.style.width = '25%';
    }

    const activeKey = analysis.evalRes ? analysis.evalRes.levelKey : targetSpec.key;
    document.getElementById('custom-scale-labels')?.querySelectorAll('span[data-tier]').forEach(sp => {
        sp.classList.toggle('active-tier', sp.dataset.tier === activeKey);
    });

    const cluesEl = document.getElementById('custom-stat-clues');
    if (cluesEl) cluesEl.textContent = `${analysis.clues} / ${currentGraph.numVertices}`;

    const solsEl = document.getElementById('custom-stat-sols');
    if (solsEl) {
        solsEl.textContent = analysis.solutionsCount === null ? 'Chờ nhập'
            : (analysis.solutionsCount === 0 ? '0 nghiệm' : (analysis.solutionsCount === 1 ? '1 nghiệm ✔' : '≥ 2 nghiệm'));
    }

    const symEl = document.getElementById('custom-stat-sym');
    if (symEl) symEl.textContent = `${analysis.symmetryPct}%`;
    const diffEl = document.getElementById('custom-stat-diff');
    if (diffEl) diffEl.textContent = analysis.diffText;

    const adviceList = document.getElementById('custom-advice-list');
    if (adviceList) {
        adviceList.innerHTML = '';
        analysis.advice.forEach(item => {
            const div = document.createElement('div');
            div.className = `advice-item advice-${item.level}`;
            div.textContent = item.text;
            adviceList.appendChild(div);
        });
    }

    updateSolvabilityCheck();
}

function calibrateCustomBoardToTargetDifficulty() {
    if (!isCustomCreationMode) return;
    if (currentGraph.validatePrecoloring(currentColors).length > 0) {
        SoundManager.game.conflict();
        return alert('Bàn cờ đang có số bị trùng lặp. Vui lòng sửa trước khi cân chỉnh!');
    }

    const targetSpec = SmartDifficultyEvaluator.getTierSpec(customTargetDifficulty, currentGraph.variant);
    const solRes = solveBacktrackDSATUR(currentGraph, currentColors, false);
    if (!solRes.success || !solRes.solution) {
        SoundManager.game.conflict();
        return alert('Bàn cờ hiện tại vô nghiệm (0 lời giải). Hãy xóa bớt số gây bế tắc!');
    }

    const solved = solRes.solution;
    const working = [...currentColors];
    const minUniqueClues = SmartDifficultyEvaluator.getTierSpec('expert', currentGraph.variant).minClues;

    // Bước 1: Đảm bảo đạt 1 nghiệm duy nhất
    if (countSolutions(currentGraph, working, 2) !== 1) {
        const emptyIdx = [];
        for (let v = 0; v < currentGraph.numVertices; v++) if (working[v] === 0) emptyIdx.push(v);
        emptyIdx.sort((a, b) => currentGraph.getMRV(b, working) - currentGraph.getMRV(a, working));

        for (const v of emptyIdx) {
            working[v] = solved[v];
            if (working.filter(c => c > 0).length >= minUniqueClues && countSolutions(currentGraph, working, 2) === 1) break;
        }
    }

    // Bước 2: Điều chỉnh số gợi ý khớp vùng điểm mục tiêu
    let evalRes = SmartDifficultyEvaluator.evaluate(currentGraph, working);
    for (let safety = 0; evalRes.levelKey !== targetSpec.key && safety < 45; safety++) {
        const cmp = SmartDifficultyEvaluator.compareWithTarget(evalRes, targetSpec.key, currentGraph.variant);
        if (cmp.deltaLevels < 0) {
            const filled = [];
            for (let v = 0; v < currentGraph.numVertices; v++) if (working[v] > 0) filled.push(v);
            filled.sort((a, b) => ((currentColors[a] > 0 ? 1 : 0) - (currentColors[b] > 0 ? 1 : 0)) || (Math.random() - 0.5));

            let trimmed = false;
            for (const v of filled) {
                const backup = working[v];
                working[v] = 0;
                if (countSolutions(currentGraph, working, 2) === 1) { trimmed = true; break; }
                working[v] = backup;
            }
            if (!trimmed) break;
        } else {
            const empty = [];
            for (let v = 0; v < currentGraph.numVertices; v++) if (working[v] === 0) empty.push(v);
            if (!empty.length) break;
            empty.sort((a, b) => currentGraph.getMRV(b, working) - currentGraph.getMRV(a, working));
            working[empty[0]] = solved[empty[0]];
        }
        evalRes = SmartDifficultyEvaluator.evaluate(currentGraph, working);
    }

    currentColors = working;
    SoundManager.game.solveSuccess();
    updateCustomCreationStats();
    renderBoard();
    updateInspector();
    logConsole(`[Tạo Đề] Đã cân chỉnh về mức ${evalRes.shortLabel} (${evalRes.score}/100, ${currentColors.filter(c => c > 0).length} số).`, 'success');
}

function autoCompleteToUniqueSolution() {
    calibrateCustomBoardToTargetDifficulty();
}

function suggestClueTrim() {
    if (!isCustomCreationMode) return;
    const filled = [];
    for (let v = 0; v < currentGraph.numVertices; v++) if (currentColors[v] > 0) filled.push(v);
    if (!filled.length) return;
    if (countSolutions(currentGraph, currentColors, 2) !== 1) {
        SoundManager.game.lockedCell();
        return alert('Chức năng này dùng cho bàn cờ đã có 1 nghiệm duy nhất để thử bỏ bớt số dư thừa.');
    }

    const shuffled = [...filled].sort(() => Math.random() - 0.5);
    for (const v of shuffled) {
        const backup = currentColors[v];
        currentColors[v] = 0;
        if (countSolutions(currentGraph, currentColors, 2) === 1) {
            selectedVertex = v;
            SoundManager.game.erase();
            updateCustomCreationStats();
            renderBoard();
            updateInspector();
            const [r, c] = currentGraph.indexToCoords(v);
            logConsole(`[Tạo Đề] Đã rút gọn ô (H${r + 1}, C${c + 1}) vẫn giữ 1 nghiệm duy nhất!`, 'info');
            return;
        }
        currentColors[v] = backup;
    }
    showGenericModal('Đề Tối Giản', 'Mọi con số hiện tại đều cần thiết — không thể bỏ bớt thêm mà vẫn giữ 1 nghiệm duy nhất!');
}

function clearCustomBoard() {
    currentColors.fill(0);
    precoloredMask.fill(false);
    initialClues.fill(0);
    SoundManager.game.erase();
    updateCustomCreationStats();
    renderBoard();
    updateInspector();
    logConsole('[Tạo Đề] Đã xóa trắng bàn cờ.', 'info');
}

// --- Save Custom Board Modal ---
function promptSaveCustomBoard() {
    const clues = currentColors.filter(c => c > 0).length;
    if (clues === 0) return alert('Bàn cờ đang trống! Vui lòng đặt số đề bài trước khi lưu.');

    const conflicts = currentGraph.validatePrecoloring(currentColors);
    if (conflicts.length > 0) {
        SoundManager.game.conflict();
        const [r1, c1] = currentGraph.indexToCoords(conflicts[0].u);
        const [r2, c2] = currentGraph.indexToCoords(conflicts[0].v);
        return alert(`Bàn cờ có số ${conflicts[0].color} trùng nhau tại (H${r1 + 1}, C${c1 + 1}) và (H${r2 + 1}, C${c2 + 1})!`);
    }

    const saved = getSavedBoards();
    const existing = customBoardEditingId ? saved.find(b => b.id === customBoardEditingId) : null;
    const input = document.getElementById('save-board-name-input');
    if (input) input.value = existing ? existing.name : `Bàn cờ tự tạo #${saved.length + 1}`;

    updateActiveUserLabels();
    const sols = countSolutions(currentGraph, currentColors, 2);
    const solText = sols === 1 ? '✔ 1 nghiệm duy nhất (Chuẩn bài toán)' : (sols === 0 ? '🛑 0 nghiệm' : 'ℹ Đa nghiệm');
    const targetSpec = SmartDifficultyEvaluator.getTierSpec(customTargetDifficulty, currentGraph.variant);
    const evalRes = sols === 1 ? SmartDifficultyEvaluator.evaluate(currentGraph, currentColors) : null;
    const sync = evalRes ? SmartDifficultyEvaluator.compareWithTarget(evalRes, customTargetDifficulty, currentGraph.variant) : null;

    const sumBox = document.getElementById('save-board-summary-box');
    if (sumBox) {
        sumBox.innerHTML = `
            <div><b>Kích thước:</b> Bàn cờ ${currentGraph.variant} (${currentGraph.numVertices} đỉnh)</div>
            <div><b>Số cho sẵn:</b> ${clues} / ${currentGraph.numVertices} ô</div>
            <div><b>Tính khả giải:</b> ${solText}</div>
            <div><b>Mục tiêu:</b> ${targetSpec.shortLabel} &nbsp;|&nbsp; <b>Thực tế:</b> ${evalRes ? `${evalRes.shortLabel} (${evalRes.score}/100)` : 'Chưa chốt'}</div>
            ${sync ? `<div style="margin-top:0.2rem;"><b>Mức đồng bộ:</b> <span class="sync-pill sync-${sync.status}">${sync.badgeText}</span></div>` : ''}
        `;
    }

    setModalVisible('save-board-modal', true);
    if (input) setTimeout(() => { input.focus(); input.select(); }, 100);
}

function closeSaveBoardModal() {
    setModalVisible('save-board-modal', false);
}

function confirmSaveCustomBoard() {
    const input = document.getElementById('save-board-name-input');
    const name = (input ? input.value.trim() : '') || `Bàn cờ tự tạo ${new Date().toLocaleDateString('vi-VN')}`;
    const clues = currentColors.filter(c => c > 0).length;
    const boardStr = currentColors.map(c => colorToChar(c)).join('');
    const sols = countSolutions(currentGraph, currentColors, 2);
    const evalRes = sols === 1 ? SmartDifficultyEvaluator.evaluate(currentGraph, currentColors) : null;

    const saved = getSavedBoards();
    const record = {
        id: customBoardEditingId || ('board_' + Date.now()),
        name,
        createdAt: new Date().toISOString(),
        variant: currentGraph.variant,
        size: currentGraph.size,
        string: boardStr,
        cluesCount: clues,
        solutionsCount: sols,
        difficultyScore: evalRes ? evalRes.score : null,
        difficultyLevel: evalRes ? evalRes.levelName : null
    };

    const existingIdx = customBoardEditingId ? saved.findIndex(b => b.id === customBoardEditingId) : -1;
    if (existingIdx !== -1) {
        saved[existingIdx] = { ...saved[existingIdx], ...record, updatedAt: new Date().toISOString() };
    } else {
        saved.unshift(record);
    }

    saveSavedBoards(saved);
    setModalVisible('save-board-modal', false, false);
    SoundManager.game.saveSuccess();

    const activeUser = getActiveUser();
    logConsole(`ĐÃ LƯU BÀN CỜ: "${name}" vào kho của "${activeUser.name}"!`, 'success');
    showGenericModal('Lưu Thành Công', `Đã lưu màn chơi "${name}" vào hồ sơ "${activeUser.name}".`, true);
}

function finishCustomBoardAndPlay() {
    const clues = currentColors.filter(c => c > 0).length;
    if (clues === 0) return alert('Bàn cờ đang trống! Vui lòng nhập số làm đề bài.');
    if (currentGraph.validatePrecoloring(currentColors).length > 0) {
        SoundManager.game.conflict();
        return alert('Bàn cờ đang có số trùng lặp! Vui lòng sửa trước khi chơi.');
    }

    const sols = countSolutions(currentGraph, currentColors, 2);
    if (sols === 0 && !confirm('Cảnh báo: Bàn cờ này vô nghiệm (0 lời giải)! Bạn vẫn muốn chơi thử?')) return;
    if (sols > 1 && clues < 17 && currentGraph.variant === '9x9' && !confirm(`Đề bài có ít số (${clues}) và có đa nghiệm. Tiếp tục chơi?`)) return;

    for (let v = 0; v < currentGraph.numVertices; v++) {
        precoloredMask[v] = currentColors[v] > 0;
        initialClues[v] = currentColors[v];
    }

    currentSolution = null;
    if (sols === 1) {
        const solved = solveBacktrackDSATUR(currentGraph, initialClues, false, 60000);
        if (solved.success && solved.solution) currentSolution = solved.solution;
    }

    isCustomCreationMode = false;
    customBoardEditingId = null;
    customBoardPreviousState = null;
    isGameOver = false;
    setBoardLockedUI(false);
    setModalVisible('gameover-modal', false, false);
    const banner = document.getElementById('custom-creation-banner');
    if (banner) banner.style.display = 'none';

    setWorkspaceBodyClass('classic');
    presentationMode = 'zen';
    document.getElementById('btn-mode-zen')?.classList.add('active');
    document.getElementById('btn-mode-inspector')?.classList.remove('active');

    mistakeCount = 0;
    document.getElementById('mistake-count').textContent = '0';
    timerSeconds = 0;
    startTimer();
    undoStack.length = 0;
    redoStack.length = 0;

    const evalRes = sols === 1 ? SmartDifficultyEvaluator.evaluate(currentGraph, currentColors) : null;
    const diffTag = document.getElementById('board-diff-tag');
    if (diffTag) {
        diffTag.textContent = evalRes ? `Tự tạo · ${evalRes.shortLabel}` : 'Đề Tự Tạo';
        diffTag.className = `status-badge ${evalRes ? evalRes.levelBadgeClass : 'badge-medium'}`;
    }

    SoundManager.game.newPuzzle();
    renderBoard();
    updateInspector();
    updateDifficultyEvaluation();
    updateSolvabilityCheck();
    logConsole(`Bắt đầu chơi bàn cờ tự tạo (${clues} số cho sẵn).`, 'success');
    saveGameStateToLocalStorage();
}

// --- Saved Boards Modal ---
function openSavedBoardsModal() {
    setModalVisible('saved-boards-modal', true);
    const searchInput = document.getElementById('saved-boards-search');
    if (searchInput) searchInput.value = '';
    renderSavedBoardsList();
}

function closeSavedBoardsModal() {
    setModalVisible('saved-boards-modal', false);
}

function renderSavedBoardsList(filterText = '') {
    const container = document.getElementById('saved-boards-container');
    if (!container) return;
    container.innerHTML = '';

    const list = getSavedBoards();
    updateSavedBoardsBadge();

    const query = filterText.toLowerCase().trim();
    const filtered = query ? list.filter(b => (b.name || '').toLowerCase().includes(query)) : list;

    if (!filtered.length) {
        const activeUser = getActiveUser();
        container.innerHTML = `
            <div style="text-align:center; padding:2.5rem 1rem; color:var(--text-muted);">
                <div style="font-size:2rem; margin-bottom:0.5rem;">📂</div>
                <div style="font-weight:700; font-size:0.95rem;">User "${escapeHtml(activeUser.name)}" chưa có bàn cờ nào ${query ? 'phù hợp tìm kiếm' : 'được lưu'}</div>
                <div style="font-size:0.8rem; margin-top:0.35rem;">Bấm <b>"✍️ Tạo Màn Mới"</b> để thiết kế màn chơi riêng!</div>
            </div>
        `;
        return;
    }

    for (const b of filtered) {
        const card = document.createElement('div');
        card.className = 'saved-board-card';

        const dateStr = b.createdAt ? new Date(b.createdAt).toLocaleDateString('vi-VN', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        }) : '';

        const solBadge = b.solutionsCount === 1
            ? '<span class="saved-tag" style="background:var(--success-bg); color:var(--success);">✔ 1 nghiệm</span>'
            : (b.solutionsCount === 0
                ? '<span class="saved-tag" style="background:var(--danger-bg); color:var(--danger);">🛑 0 nghiệm</span>'
                : '<span class="saved-tag" style="background:var(--warning-bg); color:var(--warning);">ℹ Đa nghiệm</span>');

        const diffBadge = b.difficultyLevel
            ? `<span class="saved-tag" style="background:var(--bg-secondary); color:var(--text-main);">${escapeHtml(b.difficultyLevel)}</span>`
            : '';

        const infoDiv = document.createElement('div');
        infoDiv.className = 'saved-board-info';
        infoDiv.innerHTML = `
            <div class="saved-board-title">
                <span>${escapeHtml(b.name || 'Bàn cờ không tên')}</span>
                <span class="saved-tag" style="background:var(--bg-secondary); color:var(--text-muted);">${b.variant || '9x9'}</span>
            </div>
            <div class="saved-board-meta">
                <span>🎯 ${b.cluesCount || 0} số</span>
                ${solBadge}
                ${diffBadge}
                <span>📅 ${dateStr}</span>
            </div>
        `;

        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'saved-board-actions';
        actionsDiv.innerHTML = `
            <button class="btn btn-sm btn-primary" style="padding:3px 9px;" onclick="playSavedBoard('${b.id}')">▶ Chơi</button>
            <button class="btn btn-sm" style="padding:3px 8px;" onclick="editSavedBoard('${b.id}')">✏️ Sửa</button>
            <button class="btn btn-sm" style="padding:3px 7px;" onclick="copySavedBoardString('${b.id}')" title="Sao chép mã đề">📋</button>
            <button class="btn btn-sm" style="padding:3px 7px; color:var(--danger);" onclick="deleteSavedBoard('${b.id}')" title="Xóa màn chơi">🗑</button>
        `;

        card.appendChild(createMiniBoardPreview(b.string, b.variant || '9x9'));
        card.appendChild(infoDiv);
        card.appendChild(actionsDiv);
        container.appendChild(card);
    }
}

function filterSavedBoardsList() {
    renderSavedBoardsList(document.getElementById('saved-boards-search')?.value || '');
}

function startNewBoardFromSavedModal() {
    setModalVisible('saved-boards-modal', false, false);
    setModalVisible('puzzle-library-modal', false, false);
    enterCustomBuilderFromMenu();
}

function playSavedBoard(id) {
    const board = getSavedBoards().find(b => b.id === id);
    if (!board) return;

    openWorkspaceShell(true);
    isCustomCreationMode = false;
    customBoardEditingId = null;
    const banner = document.getElementById('custom-creation-banner');
    if (banner) banner.style.display = 'none';

    const variant = board.variant || '9x9';
    if (currentGraph.variant !== variant) switchVariant(variant, true);

    setWorkspaceBodyClass('classic');
    presentationMode = 'zen';
    document.getElementById('btn-mode-zen')?.classList.add('active');
    document.getElementById('btn-mode-inspector')?.classList.remove('active');

    loadPuzzleString(board.string, variant);
    const diffTag = document.getElementById('board-diff-tag');
    if (diffTag) {
        diffTag.textContent = 'Đã Lưu: ' + board.name;
        diffTag.className = 'status-badge badge-medium';
    }

    startTimer();
    setModalVisible('saved-boards-modal', false, false);
    logConsole(`Đã nạp ván cờ "${board.name}" để chơi!`, 'success');
    saveGameStateToLocalStorage();
}

function editSavedBoard(id) {
    const board = getSavedBoards().find(b => b.id === id);
    if (!board) return;

    setModalVisible('saved-boards-modal', false, false);
    openWorkspaceShell(true);
    isCustomCreationMode = true;
    const variant = board.variant || '9x9';
    if (currentGraph.variant !== variant) switchVariant(variant, true);

    startCustomBoardCreation(board.string, board.id);
    const diffTag = document.getElementById('board-diff-tag');
    if (diffTag) diffTag.textContent = 'Sửa: ' + board.name;
    logConsole(`Đang chỉnh sửa bàn cờ: "${board.name}".`, 'info');
}

function copySavedBoardString(id) {
    const board = getSavedBoards().find(b => b.id === id);
    if (!board) return;
    navigator.clipboard.writeText(board.string)
        .then(() => showGenericModal('Sao Chép Thành Công', `Đã sao chép chuỗi mã "${board.name}":\n\n${board.string}`))
        .catch(() => showGenericModal('Mã Đề', board.string));
}

function deleteSavedBoard(id) {
    const saved = getSavedBoards();
    const board = saved.find(b => b.id === id);
    if (!board || !confirm(`Xóa bàn cờ "${board.name}" khỏi danh sách đã lưu?`)) return;

    saveSavedBoards(saved.filter(b => b.id !== id));
    renderSavedBoardsList(document.getElementById('saved-boards-search')?.value || '');
    SoundManager.getContext() === 'menu' ? SoundManager.menu.click() : SoundManager.game.erase();
    logConsole(`Đã xóa bàn cờ "${board.name}".`, 'info');
}

function exportSavedBoardsJSON() {
    const list = getSavedBoards();
    const user = getActiveUser();
    downloadFile(JSON.stringify(list, null, 2), `sudoku_${user.id}_${Date.now()}.json`, 'application/json');
    SoundManager.getContext() === 'menu' ? SoundManager.menu.click() : SoundManager.game.saveSuccess();
    logConsole(`Đã xuất ${list.length} bàn cờ của "${user.name}" ra tệp JSON!`, 'success');
}

function importSavedBoardsJSON(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = e => {
        try {
            const data = JSON.parse(e.target.result);
            if (!Array.isArray(data)) return alert('Tệp JSON không hợp lệ! Dữ liệu phải là một mảng danh sách bàn cờ.');

            const currentList = getSavedBoards();
            const existingIds = new Set(currentList.map(b => b.id));
            let importedCount = 0;

            for (const item of data) {
                if (item?.string && typeof item.string === 'string') {
                    if (existingIds.has(item.id)) {
                        item.id = 'board_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                    }
                    currentList.unshift(item);
                    importedCount++;
                }
            }

            saveSavedBoards(currentList);
            renderSavedBoardsList();
            alert(`Nạp thành công ${importedCount} bàn cờ vào kho của "${getActiveUser().name}"!`);
        } catch (err) {
            alert('Lỗi khi đọc tệp JSON: ' + err.message);
        }
        event.target.value = '';
    };
    reader.readAsText(file);
}
