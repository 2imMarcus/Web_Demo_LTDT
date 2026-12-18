/**
 * Algorithm Lab UI — Mô phỏng từng bước, Cây quay lui Time-Travel,
 * Bộ kết hợp thuật toán (Hybrid Composer), Benchmark & Nhập/Xuất chuỗi đề.
 */

// --- 1. Step-by-Step Non-Blocking Generator ---
function* createStepGenerator() {
    const colors = [...currentColors];

    function* backtrack() {
        let bestV = -1;
        let maxSat = -1;
        let minMRV = currentGraph.size + 1;
        let bestAvail = [];

        for (let v = 0; v < currentGraph.numVertices; v++) {
            if (colors[v] !== 0) continue;
            const sat = currentGraph.getSaturationDegree(v, colors);
            const avail = currentGraph.getAvailableColors(v, colors);
            const mrv = avail.length;
            if (mrv === 0) return false;

            if (sat > maxSat || (sat === maxSat && mrv < minMRV)) {
                maxSat = sat;
                minMRV = mrv;
                bestV = v;
                bestAvail = avail;
                if (minMRV === 1) break;
            }
        }

        if (bestV === -1) {
            yield { type: 'done', vertex: null, color: null, state: 'done', msg: 'Đã tìm ra lời giải hoàn tất!' };
            return true;
        }

        const [br, bc] = currentGraph.indexToCoords(bestV);
        for (const col of bestAvail) {
            yield { type: 'evaluating', vertex: bestV, color: col, state: 'evaluating', msg: `Đang xét ô (H${br + 1}, C${bc + 1}) với số ${col}...` };

            colors[bestV] = col;
            currentColors[bestV] = col;
            yield { type: 'assign', vertex: bestV, color: col, state: 'assigned', msg: `Điền số ${col} vào ô (H${br + 1}, C${bc + 1}) - Hợp lệ.` };

            if (yield* backtrack()) return true;

            colors[bestV] = 0;
            currentColors[bestV] = 0;
            yield { type: 'backtrack', vertex: bestV, color: col, state: 'backtracked', msg: `Quay lui tại ô (H${br + 1}, C${bc + 1}): Bỏ số ${col} do gặp bế tắc!` };
        }
        return false;
    }

    yield* backtrack();
}

function stepForwardSimulation() {
    if (!simGenerator) simGenerator = createStepGenerator();
    const step = simGenerator.next();

    if (step.done || step.value.type === 'done') {
        stopSimulation(true);
        SoundManager.game.solveSuccess();
        renderBoard();
        logConsole('MÔ PHỎNG HOÀN TẤT: Bàn cờ đã được giải xong!', 'success');
        return false;
    }

    const val = step.value;
    activeStepVertex = val.vertex;
    activeStepState = val.state;
    simStepHistory.push({
        vertex: val.vertex,
        color: val.color,
        type: val.type,
        state: val.state,
        boardSnapshot: [...currentColors]
    });

    if (val.state === 'assigned') SoundManager.game.simStep(false);
    else if (val.state === 'backtracked') SoundManager.game.simStep(true);

    renderBoard();
    logConsole(`[Bước giải] ${val.msg}`, val.state === 'backtracked' ? 'warn' : (val.state === 'assigned' ? 'success' : 'info'));
    return true;
}

function stepBackwardSimulation() {
    if (simStepHistory.length <= 1) {
        logConsole('Đã lùi về bước ban đầu của mô phỏng.', 'warn');
        return;
    }
    simStepHistory.pop();
    const prev = simStepHistory[simStepHistory.length - 1];
    currentColors = [...prev.boardSnapshot];
    activeStepVertex = prev.vertex;
    activeStepState = prev.state;
    SoundManager.game.undo();
    renderBoard();
    const [pr, pc] = currentGraph.indexToCoords(prev.vertex);
    logConsole(`[Lùi bước] Trở lại ô (H${pr + 1}, C${pc + 1}).`, 'info');
}

function toggleAutoSimulation() {
    if (isSimRunning) {
        stopSimulation();
        return;
    }
    isSimRunning = true;
    SoundManager.game.modeSwitch();
    const btn = document.getElementById('btn-play-sim');
    if (btn) {
        btn.textContent = '⏸ Tạm Dừng';
        btn.className = 'btn btn-sm btn-danger';
    }
    logConsole(`Khởi động mô phỏng tự động (${simSpeed}ms/bước)...`, 'info');
    runSimLoop();
}

function runSimLoop() {
    if (!isSimRunning) return;
    if (stepForwardSimulation()) {
        simTimer = setTimeout(runSimLoop, simSpeed);
    }
}

function stopSimulation(silent = false) {
    const wasRunning = isSimRunning;
    isSimRunning = false;
    if (simTimer) {
        clearTimeout(simTimer);
        simTimer = null;
    }
    activeStepVertex = null;
    activeStepState = null;

    const btn = document.getElementById('btn-play-sim');
    if (btn) {
        btn.textContent = '▶ Chạy';
        btn.className = 'btn btn-sm btn-success';
    }
    if (!silent && wasRunning) SoundManager.game.modeSwitch();
    renderBoard();
}

function updateSimSpeed(val) {
    simSpeed = parseInt(val, 10);
    const el = document.getElementById('speed-display');
    if (el) el.textContent = `${val}ms`;
}

function resetBoardClues() {
    stopSimulation(true);
    simGenerator = null;
    simStepHistory.length = 0;
    currentColors = [...initialClues];
    cornerNotes = Array.from({ length: currentGraph.numVertices }, () => new Set());
    centerNotes = Array.from({ length: currentGraph.numVertices }, () => new Set());
    selectedVertex = null;
    activeHintVertex = null;
    activeHintSecondaries = [];
    activeStepVertex = null;
    activeStepState = null;
    exitTimeTravel(true);
    SoundManager.game.newPuzzle();
    updateSolvabilityCheck();
    renderBoard();
    updateInspector();
    logConsole('Đã đặt lại bàn cờ về đề gốc ban đầu.', 'info');
}

// --- 2. Backtracking Tree & Time-Travel ---
function openBacktrackTreeModal() {
    const container = document.getElementById('tree-container');
    const stats = document.getElementById('tree-stats-summary');
    container.innerHTML = '';

    logConsole('Đang xây dựng Cây Lịch Sử Thử - Sai (Backtracking Tree)...', 'info');
    const res = solveBacktrackDSATUR(currentGraph, initialClues, true);
    lastSearchTree = res.treeNodes;

    const deadlocks = lastSearchTree.filter(n => n.status === 'deadlock');
    const successes = lastSearchTree.filter(n => n.status === 'success');
    stats.textContent = `Tổng bước duyệt: ${lastSearchTree.length} | 🟢 Hợp lệ: ${successes.length} | 🔴 Ngõ cụt: ${deadlocks.length}`;

    if (lastSearchTree.length === 0) {
        container.innerHTML = '<div style="text-align:center; padding:2rem; color:var(--text-muted);">Đề bài giải trực tiếp không cần quay lui (0 nhánh thử-sai)!</div>';
    } else {
        const maxDepth = Math.max(...lastSearchTree.map(n => n.depth), 0);
        for (let d = 0; d <= maxDepth; d++) {
            const nodesAtDepth = lastSearchTree.filter(n => n.depth === d);
            if (!nodesAtDepth.length) continue;

            const rowDiv = document.createElement('div');
            rowDiv.className = 'tree-node-row';

            const depthLabel = document.createElement('span');
            depthLabel.style.width = '75px';
            depthLabel.style.color = 'var(--text-muted)';
            depthLabel.textContent = `Bước ${d + 1}:`;
            rowDiv.appendChild(depthLabel);

            nodesAtDepth.forEach(node => {
                const pill = document.createElement('span');
                pill.className = `tree-node-pill ${node.status === 'success' ? 'tree-node-success' : 'tree-node-deadlock'}`;
                const [nr, nc] = node.coords;
                pill.textContent = `${node.status === 'success' ? '✔' : '✖'} (H${nr + 1}, C${nc + 1}) = Số ${node.color}`;
                pill.title = node.status === 'deadlock'
                    ? 'Nước đi dẫn đến bế tắc — nhấp để tua lại trạng thái này'
                    : 'Nước đi hợp lệ dẫn tới lời giải';
                pill.addEventListener('click', () => {
                    timeTravelToNode(node);
                    closeBacktrackTreeModal();
                });
                rowDiv.appendChild(pill);
            });
            container.appendChild(rowDiv);
        }
    }

    setModalVisible('tree-modal', true);
}

function closeBacktrackTreeModal() {
    setModalVisible('tree-modal', false);
}

function timeTravelToNode(node) {
    if (!isTimeTravelMode) timeTravelSavedState = [...currentColors];
    isTimeTravelMode = true;
    currentColors = [...node.snapshot];
    selectedVertex = node.vertex;
    activeHintVertex = node.vertex;
    activeHintSecondaries = node.emptyVertex !== null ? [node.emptyVertex] : [];

    const [r, c] = node.coords;
    let emptyCoordText = ' đã đi vào ngõ cụt!';
    if (node.emptyVertex !== null) {
        const [er, ec] = currentGraph.indexToCoords(node.emptyVertex);
        emptyCoordText = ` đã khóa hết số hợp lệ tại ô (H${er + 1}, C${ec + 1})!`;
    }

    document.getElementById('timetravel-text').textContent =
        `⏳ Xem lại Bước #${node.id}: Điền Số ${node.color} tại (H${r + 1}, C${c + 1})${emptyCoordText}`;
    document.getElementById('timetravel-banner')?.classList.add('active');

    SoundManager.game.undo();
    renderBoard();
    updateInspector();
    logConsole(`TUA LẠI: Xem trạng thái Bước #${node.id} (Tầng ${node.depth + 1}).`, 'warn');
}

function exitTimeTravel(silent = false) {
    if (!isTimeTravelMode) return;
    isTimeTravelMode = false;
    document.getElementById('timetravel-banner')?.classList.remove('active');
    if (timeTravelSavedState) {
        currentColors = [...timeTravelSavedState];
        timeTravelSavedState = null;
    }
    selectedVertex = null;
    activeHintVertex = null;
    activeHintSecondaries = [];
    if (!silent) SoundManager.game.modeSwitch();
    renderBoard();
    updateInspector();
    logConsole('Đã thoát chế độ tua lại, trở về ván chơi hiện tại.', 'success');
}

// --- 3. Hybrid Solver Composer ---
function toggleSolverSelection(key) {
    if (!['wp', 'dsatur', 'bt'].includes(key)) return;
    const nextVal = !selectedSolvers[key];
    const activeCount = Object.values(selectedSolvers).filter(Boolean).length;
    if (!nextVal && activeCount <= 1) {
        SoundManager.game.lockedCell();
        logConsole('Cần giữ lại ít nhất 1 thuật toán để giải bàn cờ.', 'warn');
        return;
    }
    selectedSolvers[key] = nextVal;
    SoundManager.game.modeSwitch();
    updateSolverComposerUI();
}

function updateSolverComposerUI() {
    ['wp', 'dsatur', 'bt'].forEach(k => {
        document.getElementById(`algo-toggle-${k}`)?.classList.toggle('selected', !!selectedSolvers[k]);
    });

    const names = [
        selectedSolvers.wp && 'Welsh-Powell',
        selectedSolvers.dsatur && 'DSATUR',
        selectedSolvers.bt && 'Quay lui'
    ].filter(Boolean);

    const isHybrid = names.length > 1;
    const modeBadge = document.getElementById('algo-mode-badge');
    if (modeBadge) modeBadge.textContent = isHybrid ? `Kết hợp (${names.length})` : 'Đơn lẻ';

    const preview = document.getElementById('algo-pipeline-preview');
    if (preview) {
        preview.innerHTML = isHybrid
            ? `Chuỗi giải: <strong>${names.join(' → ')}</strong>`
            : `Đơn lẻ: <strong>${names[0] || '--'}</strong>`;
    }
}

function runSelectedAlgorithmPipeline() {
    const res = solveCombinedPipeline(currentGraph, currentColors, selectedSolvers, true);
    const resultBox = document.getElementById('algo-stage-result');
    if (res.treeNodes?.length) lastSearchTree = res.treeNodes;

    if (resultBox) {
        const lines = (res.stages || []).map((st, idx) => {
            const icon = (st.status === 'deadlock' || st.status === 'failed') ? '✖' : '✔';
            const btInfo = st.backtracks > 0 ? `, ${st.backtracks} quay lui` : '';
            return `<div>${icon} <b>Tầng ${idx + 1} (${st.name}):</b> +${st.filled} ô (${st.timeMs.toFixed(2)}ms${btInfo})</div>`;
        });
        lines.push(`<div style="margin-top:0.25rem; padding-top:0.25rem; border-top:1px solid var(--border-thin); color:var(--text-main);"><b>Tổng:</b> ${res.timeMs.toFixed(2)} ms · ${res.steps} bước · ${res.backtracks} quay lui</div>`);
        resultBox.innerHTML = lines.join('');
        resultBox.classList.add('visible');
    }

    if (res.success && res.solution) {
        currentColors = res.solution;
        if (res.conflictCount) conflictHeatmapData = res.conflictCount;
        SoundManager.game.solveSuccess();
        if (window.innerWidth <= 1040) switchMobilePanelTab('board', true);
        updateSolvabilityCheck();
        renderBoard();
        updateInspector();
        logConsole(`[${res.algorithm}] Giải thành công 100% trong ${res.timeMs.toFixed(2)} ms (${res.steps} bước, ${res.backtracks} quay lui).`, 'success');
    } else {
        SoundManager.game.solveDeadlock();
        let coordMsg = '';
        if (res.deadlockVertex >= 0) {
            const [dr, dc] = currentGraph.indexToCoords(res.deadlockVertex);
            coordMsg = ` tại ô (Hàng ${dr + 1}, Cột ${dc + 1})`;
        }
        logConsole(`[${res.algorithm}] Dừng do bế tắc${coordMsg}. Hãy bật thêm "Quay lui" để giải 100%!`, 'warn');
        showGenericModal(
            `Kết Quả: ${res.algorithm}`,
            `Chuỗi thuật toán "${res.algorithm}" gặp bế tắc${coordMsg} sau ${res.steps} bước (${res.timeMs.toFixed(2)} ms).\n\n` +
            `Gợi ý: Hãy tích chọn kết hợp thêm tầng "3. Quay Lui (Backtracking)" để tự động vượt qua các nhánh thử-sai.`,
            true
        );
    }
}

// --- 4. Benchmark Comparison & Export ---
function openBenchmarkComparison() {
    const tbody = document.getElementById('benchmark-tbody');
    tbody.innerHTML = '';

    const testColors = [...initialClues];
    const resWP = solveWelshPowell(currentGraph, testColors);
    const resDS = solveDSATURPure(currentGraph, testColors);
    const resBT = solveBacktrackDSATUR(currentGraph, testColors, false);
    const isCustomCombo = (selectedSolvers.wp && (selectedSolvers.dsatur || selectedSolvers.bt)) ||
        (!selectedSolvers.wp && !selectedSolvers.dsatur && selectedSolvers.bt);
    const resCustom = isCustomCombo ? solveCombinedPipeline(currentGraph, testColors, selectedSolvers, false) : null;

    const isPlayerSolved = currentColors.every(c => c > 0) && currentGraph.validatePrecoloring(currentColors).length === 0;
    const playerSteps = Math.max(
        undoStack.length,
        currentColors.filter(c => c > 0).length - initialClues.filter(c => c > 0).length
    );

    const benchmarks = [
        {
            key: 'player', subject: '👤 Người chơi (Bạn)',
            timeMs: timerSeconds * 1000, timeFormatted: formatTime(timerSeconds),
            steps: playerSteps, backtracks: mistakeCount,
            status: isPlayerSolved ? 'Hoàn thành 100% ✔' : 'Đang giải...',
            success: isPlayerSolved, color: '#10b981',
            note: 'Tư duy trực giác kết hợp quan sát logic'
        },
        {
            key: 'wp', subject: '1️⃣ Welsh-Powell',
            timeMs: parseFloat(resWP.timeMs.toFixed(2)), timeFormatted: `${resWP.timeMs.toFixed(2)} ms`,
            steps: resWP.steps, backtracks: 0,
            status: resWP.success ? 'Thành công ✔' : 'Bế tắc (Deadlock) ❌',
            success: resWP.success, color: '#f59e0b',
            note: 'Tham lam bậc tĩnh: dễ kẹt khi không có quay lui'
        },
        {
            key: 'dsatur', subject: '2️⃣ DSATUR thuần túy',
            timeMs: parseFloat(resDS.timeMs.toFixed(2)), timeFormatted: `${resDS.timeMs.toFixed(2)} ms`,
            steps: resDS.steps, backtracks: 0,
            status: resDS.success ? 'Thành công ✔' : 'Bế tắc (Deadlock) ❌',
            success: resDS.success, color: '#8b5cf6',
            note: 'Ưu tiên đỉnh bão hòa cao nhất: cực nhanh cho đề Dễ/Vừa'
        },
        {
            key: 'bt_dsatur', subject: '3️⃣ DSATUR + Quay Lui',
            timeMs: parseFloat(resBT.timeMs.toFixed(2)), timeFormatted: `${resBT.timeMs.toFixed(2)} ms`,
            steps: resBT.steps, backtracks: resBT.backtracks,
            status: resBT.success ? 'Chính xác 100% ✔' : 'Vô nghiệm ❌',
            success: resBT.success, color: '#2563eb',
            note: 'Kết hợp DSATUR + Forward Checking: giải chuẩn 100%'
        }
    ];

    if (resCustom) {
        benchmarks.push({
            key: 'custom_pipeline', subject: `🔀 Kết hợp (${resCustom.algorithm})`,
            timeMs: parseFloat(resCustom.timeMs.toFixed(2)), timeFormatted: `${resCustom.timeMs.toFixed(2)} ms`,
            steps: resCustom.steps, backtracks: resCustom.backtracks,
            status: resCustom.success ? 'Thành công 100% ✔' : 'Bế tắc ❌',
            success: resCustom.success, color: '#0f766e',
            note: 'Chuỗi thuật toán người dùng đang chọn'
        });
    }

    lastBenchmarkData = {
        timestamp: new Date().toISOString(),
        institution: 'Khoa CNTT - HCMUE',
        course: 'Lý thuyết Đồ thị và Ứng dụng',
        project: 'Sudoku Graph Lab & Game',
        variant: currentGraph.variant,
        numVertices: currentGraph.numVertices,
        numEdges: currentGraph.numEdges,
        degree: currentGraph.getDegree(0),
        cluesCount: initialClues.filter(c => c > 0).length,
        initialCluesString: initialClues.map(c => colorToChar(c)).join(''),
        benchmarks
    };

    benchmarks.forEach(r => {
        const tr = document.createElement('tr');
        const statusColor = r.success ? '#10b981' : (r.status.includes('Bế tắc') ? '#ef4444' : '#2563eb');
        tr.innerHTML = `
            <td><b>${r.subject}</b></td>
            <td style="font-family:monospace; font-weight:700;">${r.timeFormatted}</td>
            <td style="font-family:monospace;">${r.steps}</td>
            <td style="font-family:monospace; color:${r.backtracks > 0 ? '#ef4444' : 'inherit'}; font-weight:${r.backtracks > 0 ? '700' : 'normal'};">${r.backtracks}</td>
            <td><span style="font-weight:700; color:${statusColor}">${r.status}</span></td>
        `;
        tbody.appendChild(tr);
    });

    renderBenchmarkCharts(benchmarks);

    document.getElementById('benchmark-analysis').innerHTML = `
        <div style="font-weight:700; margin-bottom:0.35rem; color:var(--accent);">📋 NHẬN XÉT THỰC NGHIỆM:</div>
        <div style="margin-bottom:0.25rem;">&bull; <b>DSATUR + Quay Lui</b>: Giải đúng 100% trong <b>${resBT.timeMs.toFixed(2)} ms</b> (${resBT.steps} bước, ${resBT.backtracks} quay lui).</div>
        <div style="margin-bottom:0.25rem;">&bull; <b>DSATUR thuần túy</b>: Siêu nhanh (${resDS.timeMs.toFixed(2)} ms) cho đề Dễ/Vừa, dừng khi gặp nhánh cần suy đoán.</div>
        <div>&bull; <b>Welsh-Powell</b>: Mọi ô đều có bậc deg = ${currentGraph.getDegree(0)} như nhau nên dễ bế tắc khi không quay lui.</div>
    `;

    setModalVisible('benchmark-modal', true);
}

function renderBenchmarkCharts(benchmarks) {
    const container = document.getElementById('benchmark-charts-container');
    const buildChart = (title, subtitle, rows, getVal, unit, maxVal, highlightPositive = false) => {
        const bars = rows.map(b => {
            const val = getVal(b);
            const pct = val === 0 ? 4 : Math.max(8, Math.round((val / maxVal) * 100));
            const bg = highlightPositive && val > 0 ? '#ef4444' : b.color;
            return `
                <div class="chart-bar-row">
                    <div class="chart-bar-label">${b.subject}</div>
                    <div class="chart-bar-track">
                        <div class="chart-bar-fill" style="width:${pct}%; background-color:${bg};">${val}${unit === ' ms' ? ' ms' : ''}</div>
                    </div>
                    <div class="chart-bar-val">${val}${unit}</div>
                </div>
            `;
        }).join('');

        return `
            <div class="benchmark-chart-box">
                <div class="benchmark-chart-title">
                    <span>${title}</span>
                    <span style="font-size:0.7rem; color:var(--text-muted); font-weight:normal;">${subtitle}</span>
                </div>
                ${bars}
            </div>
        `;
    };

    const machine = benchmarks.filter(b => b.key !== 'player');
    container.innerHTML =
        buildChart('⏱ Thời Gian Thực Thi (ms)', 'Càng thấp càng tốt', machine, b => b.timeMs, ' ms', Math.max(...machine.map(b => b.timeMs), 0.1)) +
        buildChart('🔄 Số Bước Duyệt Trạng Thái', 'Số lần gán màu', benchmarks, b => b.steps, ' bước', Math.max(...benchmarks.map(b => b.steps), 1)) +
        buildChart('⚠️ Số Lần Quay Lui / Lỗi', 'Đo độ phức tạp tìm kiếm', benchmarks, b => b.backtracks, ' lần', Math.max(...benchmarks.map(b => b.backtracks), 1), true);
}

function exportBenchmarkCSV() {
    if (!lastBenchmarkData) openBenchmarkComparison();
    const d = lastBenchmarkData;
    let csv = `\uFEFF# BẢNG THỰC NGHIỆM ĐỐI SÁNH THUẬT TOÁN TÔ MÀU ĐỒ THỊ SUDOKU\n`;
    csv += `# Biến thể: ${d.variant} | |V|=${d.numVertices} | |E|=${d.numEdges} | deg(v)=${d.degree} | Clues=${d.cluesCount}\n\n`;
    csv += `Chủ Thể / Thuật Toán,Thời Gian (ms),Số Bước Duyệt,Số Lần Quay Lui,Trạng Thái,Thành Công (0/1),Ghi Chú\n`;
    d.benchmarks.forEach(b => {
        csv += `"${b.subject}","${b.timeMs}","${b.steps}","${b.backtracks}","${b.status}","${b.success ? 1 : 0}","${b.note.replace(/"/g, '""')}"\n`;
    });
    downloadFile(csv, `Sudoku_Benchmark_${d.variant}_${Date.now()}.csv`, 'text/csv;charset=utf-8;');
    SoundManager.game.saveSuccess();
    logConsole('Đã xuất tệp CSV bảng số liệu thực nghiệm!', 'success');
}

function exportBenchmarkJSON() {
    if (!lastBenchmarkData) openBenchmarkComparison();
    downloadFile(JSON.stringify(lastBenchmarkData, null, 2), `Sudoku_Benchmark_${lastBenchmarkData.variant}_${Date.now()}.json`, 'application/json;charset=utf-8;');
    SoundManager.game.saveSuccess();
    logConsole('Đã xuất tệp JSON dữ liệu thực nghiệm!', 'success');
}

function closeBenchmarkModal() {
    setModalVisible('benchmark-modal', false);
}

// --- 5. Import / Export Puzzle String ---
function openImportModal() {
    const textarea = document.getElementById('import-textarea');
    if (textarea) textarea.value = '';
    handleImportTextChange();
    setModalVisible('import-modal', true);
}

function closeImportModal() {
    setModalVisible('import-modal', false);
}

function handleImportTextChange() {
    const clean = document.getElementById('import-textarea').value.replace(/[^0-9A-Ca-c.]/g, '');
    const targetLen = currentGraph.numVertices;
    const badge = document.getElementById('import-counter-badge');
    const fbBox = document.getElementById('import-feedback-box');

    badge.textContent = `Độ dài: ${clean.length} / ${targetLen} ký tự`;
    if (clean.length === 0) {
        badge.style.color = 'var(--text-muted)';
        fbBox.style.display = 'none';
        return;
    }

    const validSquares = [16, 25, 36, 49, 64, 81, 100, 121, 144];
    fbBox.style.display = 'block';
    if (clean.length === targetLen) {
        badge.style.color = '#10b981';
        fbBox.style.background = 'rgba(16, 185, 129, 0.1)';
        fbBox.style.color = '#10b981';
        fbBox.style.border = '1px solid rgba(16, 185, 129, 0.3)';
        fbBox.innerHTML = `✔ Độ dài hoàn hảo (${clean.length}/${targetLen} ký tự). Sẵn sàng nạp!`;
    } else if (validSquares.includes(clean.length)) {
        const side = Math.round(Math.sqrt(clean.length));
        badge.style.color = '#f59e0b';
        fbBox.style.background = 'rgba(245, 158, 11, 0.1)';
        fbBox.style.color = '#f59e0b';
        fbBox.style.border = '1px solid rgba(245, 158, 11, 0.3)';
        fbBox.innerHTML = `⚠️ Phát hiện lưới <b>${side}×${side}</b> (${clean.length} ký tự). Hệ thống sẽ tự động chuyển đổi kích thước khi bấm Nạp!`;
    } else {
        badge.style.color = clean.length > targetLen ? '#ef4444' : '#2563eb';
        fbBox.style.background = 'rgba(37, 99, 235, 0.08)';
        fbBox.style.color = 'var(--text-main)';
        fbBox.style.border = '1px solid var(--border-thin)';
        fbBox.innerHTML = clean.length < targetLen
            ? `ℹ Còn thiếu ${targetLen - clean.length} ký tự nữa để đạt chuẩn ${targetLen}.`
            : `⚠️ Đang thừa ${clean.length - targetLen} ký tự so với chuẩn ${targetLen}!`;
    }
}

function sanitizeImportText() {
    const textarea = document.getElementById('import-textarea');
    textarea.value = textarea.value.replace(/[^0-9A-Ca-c.]/g, '');
    handleImportTextChange();
    SoundManager.game.modeSwitch();
}

function pasteSampleString(level) {
    if (!SAMPLE_PUZZLES[level]) return;
    document.getElementById('import-textarea').value = SAMPLE_PUZZLES[level];
    handleImportTextChange();
    SoundManager.game.modeSwitch();
}

function confirmImportString() {
    const clean = document.getElementById('import-textarea').value.replace(/[^0-9A-Ca-c.]/g, '');
    if (!clean.length) return alert('Vui lòng dán chuỗi số đề bài trước khi bấm Nạp!');

    const validSquares = [16, 25, 36, 49, 64, 81, 100, 121, 144];
    if (validSquares.includes(clean.length) && currentGraph.numVertices !== clean.length) {
        const side = Math.round(Math.sqrt(clean.length));
        switchVariant(`${side}x${side}`, true);
    }

    if (clean.length < currentGraph.numVertices) {
        return alert(`Bàn cờ ${currentGraph.variant} yêu cầu đúng ${currentGraph.numVertices} ký tự (hiện có ${clean.length}).`);
    }

    const testColors = Array.from({ length: currentGraph.numVertices }, (_, i) => charToColor(clean[i], currentGraph.size));
    const conflicts = currentGraph.validatePrecoloring(testColors);
    if (conflicts.length > 0) {
        SoundManager.game.conflict();
        const [r1, c1] = currentGraph.indexToCoords(conflicts[0].u);
        const [r2, c2] = currentGraph.indexToCoords(conflicts[0].v);
        return alert(`Đề bài bị trùng số ${conflicts[0].color} tại (H${r1 + 1}, C${c1 + 1}) và (H${r2 + 1}, C${c2 + 1})!`);
    }

    loadPuzzleString(clean, currentGraph.variant);
    SoundManager.game.newPuzzle();
    const diffTag = document.getElementById('board-diff-tag');
    if (diffTag) {
        diffTag.textContent = 'Đề Tùy Chỉnh';
        diffTag.className = 'status-badge badge-medium';
    }
    closeImportModal();
    logConsole(`Đã nạp đề tùy chỉnh (${clean.length} ký tự).`, 'success');
    saveGameStateToLocalStorage();
}

function exportCurrentString() {
    const str = currentColors.map(c => colorToChar(c)).join('');
    SoundManager.game.saveSuccess();
    navigator.clipboard.writeText(str)
        .then(() => showGenericModal('Sao Chép Thành Công', `Đã sao chép mã đề (${str.length} ký tự) vào clipboard:\n\n${str}`, true))
        .catch(() => showGenericModal('Mã Đề Sudoku', `Chuỗi đề hiện tại (${str.length} ký tự):\n\n${str}`, true));
}
