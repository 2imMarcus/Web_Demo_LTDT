/**
 * Graph Coloring Solvers — Welsh-Powell, DSATUR, Backtracking + Forward Checking,
 * chuỗi kết hợp đa tầng (Hybrid Pipeline) và Bộ đếm nghiệm (Solution Counter).
 */

function solveWelshPowell(graph, boardColors) {
    const t0 = performance.now();
    const colors = [...boardColors];
    let steps = 0;
    let deadlocked = false;
    let deadlockVertex = -1;

    const uncolored = [];
    for (let v = 0; v < graph.numVertices; v++) {
        if (colors[v] === 0) uncolored.push(v);
    }

    uncolored.sort((a, b) => {
        const degDiff = graph.getDegree(b) - graph.getDegree(a);
        return degDiff !== 0 ? degDiff : a - b;
    });

    for (const v of uncolored) {
        steps++;
        const avail = graph.getAvailableColors(v, colors);
        if (avail.length === 0) {
            deadlocked = true;
            deadlockVertex = v;
            break;
        }
        colors[v] = avail[0];
    }

    const success = !deadlocked && colors.every(c => c > 0);
    return {
        algorithm: 'Welsh-Powell (Static Degree)',
        success,
        deadlocked,
        deadlockVertex,
        steps,
        backtracks: 0,
        timeMs: performance.now() - t0,
        solution: success ? colors : null,
        notes: 'Minh họa sự thoái hóa trên đồ thị chính quy. Dễ bế tắc do không có quay lui.'
    };
}

function solveDSATURPure(graph, boardColors) {
    const t0 = performance.now();
    const colors = [...boardColors];
    let steps = 0;
    let deadlocked = false;
    let deadlockVertex = -1;

    while (true) {
        let bestV = -1;
        let maxSat = -1;
        let maxUncoloredNbrs = -1;
        let minMRV = graph.size + 1;
        let bestAvail = [];

        for (let v = 0; v < graph.numVertices; v++) {
            if (colors[v] !== 0) continue;

            const sat = graph.getSaturationDegree(v, colors);
            const avail = graph.getAvailableColors(v, colors);
            const mrv = avail.length;

            let uncoloredNbrs = 0;
            for (const nbr of graph.adjacencyList[v]) {
                if (colors[nbr] === 0) uncoloredNbrs++;
            }

            const isBetter =
                sat > maxSat ||
                (sat === maxSat && uncoloredNbrs > maxUncoloredNbrs) ||
                (sat === maxSat && uncoloredNbrs === maxUncoloredNbrs && mrv < minMRV) ||
                (sat === maxSat && uncoloredNbrs === maxUncoloredNbrs && mrv === minMRV && bestV !== -1 && v < bestV);

            if (isBetter) {
                maxSat = sat;
                maxUncoloredNbrs = uncoloredNbrs;
                minMRV = mrv;
                bestV = v;
                bestAvail = avail;
            }
        }

        if (bestV === -1) break;

        steps++;
        if (bestAvail.length === 0) {
            deadlocked = true;
            deadlockVertex = bestV;
            break;
        }
        colors[bestV] = bestAvail[0];
    }

    const success = !deadlocked && colors.every(c => c > 0);
    return {
        algorithm: 'DSATUR thuần túy (Brélaz 1979)',
        success,
        deadlocked,
        deadlockVertex,
        steps,
        backtracks: 0,
        timeMs: performance.now() - t0,
        solution: success ? colors : null,
        notes: success
            ? 'Giải thành công 100% bằng suy luận tham lam động không cần quay lui!'
            : 'Gặp Deadlock trên đề khó vì không có cơ chế quay lui.'
    };
}

function solveBacktrackDSATUR(graph, boardColors, collectTree = true, maxSteps = 220000) {
    const t0 = performance.now();
    const colors = [...boardColors];
    const conflictCount = new Array(graph.numVertices).fill(0);
    const treeNodes = [];
    let steps = 0;
    let backtracks = 0;
    let nextNodeId = 1;
    let aborted = false;

    function backtrack(depth, parentNodeId) {
        if (steps >= maxSteps) {
            aborted = true;
            return false;
        }

        let bestV = -1;
        let maxSat = -1;
        let minMRV = graph.size + 1;
        let bestMask = 0;

        for (let v = 0; v < graph.numVertices; v++) {
            if (colors[v] !== 0) continue;
            const usedMask = graph.getUsedColorMask(v, colors);
            const availMask = graph.fullMask & (~usedMask);
            const mrv = graph.popcount(availMask);
            if (mrv === 0) return false;

            const sat = graph.popcount(usedMask);
            if (sat > maxSat || (sat === maxSat && mrv < minMRV)) {
                maxSat = sat;
                minMRV = mrv;
                bestV = v;
                bestMask = availMask;
                if (minMRV === 1) break;
            }
        }

        if (bestV === -1) return true;

        let mask = bestMask;
        while (mask !== 0) {
            const bit = mask & -mask;
            const c = 31 - Math.clz32(bit);
            mask ^= bit;

            steps++;
            colors[bestV] = c;

            const currentId = nextNodeId++;
            let nodeInfo = null;
            if (collectTree && treeNodes.length < 250) {
                nodeInfo = {
                    id: currentId,
                    parentId: parentNodeId,
                    depth,
                    vertex: bestV,
                    coords: graph.indexToCoords(bestV),
                    color: c,
                    status: 'active',
                    emptyVertex: null,
                    snapshot: [...colors]
                };
                treeNodes.push(nodeInfo);
            }

            // Forward Checking
            let forwardSafe = true;
            let emptyNbr = null;
            for (const nbr of graph.adjacencyList[bestV]) {
                if (colors[nbr] === 0 && graph.getAvailableMask(nbr, colors) === 0) {
                    forwardSafe = false;
                    emptyNbr = nbr;
                    break;
                }
            }

            if (forwardSafe && backtrack(depth + 1, currentId)) {
                if (nodeInfo) nodeInfo.status = 'success';
                return true;
            }

            colors[bestV] = 0;
            backtracks++;
            conflictCount[bestV]++;
            if (nodeInfo) {
                nodeInfo.status = 'deadlock';
                nodeInfo.emptyVertex = emptyNbr;
            }
            if (aborted) return false;
        }
        return false;
    }

    const success = backtrack(0, 0);
    return {
        algorithm: 'BacktrackDSATUR + Forward Checking',
        success,
        aborted,
        steps,
        backtracks,
        timeMs: performance.now() - t0,
        solution: success ? colors : null,
        conflictCount,
        treeNodes,
        notes: 'Động cơ giải hoàn chỉnh 100%, ghi nhận đầy đủ Heatmap và Cây Quay lui.'
    };
}

function solveBacktrackStaticOrder(graph, boardColors, useWelshPowellOrder = false, collectTree = true) {
    const t0 = performance.now();
    const colors = [...boardColors];
    const conflictCount = new Array(graph.numVertices).fill(0);
    const treeNodes = [];
    const MAX_STEPS = 250000;
    let steps = 0;
    let backtracks = 0;
    let nextNodeId = 1;
    let aborted = false;

    const order = [];
    for (let v = 0; v < graph.numVertices; v++) {
        if (colors[v] === 0) order.push(v);
    }

    if (useWelshPowellOrder) {
        order.sort((a, b) => {
            const degDiff = graph.getDegree(b) - graph.getDegree(a);
            if (degDiff !== 0) return degDiff;
            const satDiff = graph.getSaturationDegree(b, boardColors) - graph.getSaturationDegree(a, boardColors);
            return satDiff !== 0 ? satDiff : a - b;
        });
    }

    function backtrack(idx, parentNodeId) {
        if (idx >= order.length) return true;
        if (steps >= MAX_STEPS) {
            aborted = true;
            return false;
        }

        const v = order[idx];
        const avail = graph.getAvailableColors(v, colors);
        if (avail.length === 0) return false;

        for (const c of avail) {
            steps++;
            colors[v] = c;

            const currentId = nextNodeId++;
            let nodeInfo = null;
            if (collectTree && treeNodes.length < 250) {
                nodeInfo = {
                    id: currentId,
                    parentId: parentNodeId,
                    depth: idx,
                    vertex: v,
                    coords: graph.indexToCoords(v),
                    color: c,
                    status: 'active',
                    emptyVertex: null,
                    snapshot: [...colors]
                };
                treeNodes.push(nodeInfo);
            }

            let forwardSafe = true;
            let emptyNbr = null;
            for (const nbr of graph.adjacencyList[v]) {
                if (colors[nbr] === 0 && graph.getMRV(nbr, colors) === 0) {
                    forwardSafe = false;
                    emptyNbr = nbr;
                    break;
                }
            }

            if (forwardSafe && backtrack(idx + 1, currentId)) {
                if (nodeInfo) nodeInfo.status = 'success';
                return true;
            }

            colors[v] = 0;
            backtracks++;
            conflictCount[v]++;
            if (nodeInfo) {
                nodeInfo.status = 'deadlock';
                nodeInfo.emptyVertex = emptyNbr;
            }
            if (aborted) return false;
        }
        return false;
    }

    const success = backtrack(0, 0);
    return {
        algorithm: useWelshPowellOrder
            ? 'Welsh-Powell + Quay Lui (Static Order FC)'
            : 'Quay Lui thuần (Backtracking + FC)',
        success,
        aborted,
        steps,
        backtracks,
        timeMs: performance.now() - t0,
        solution: success ? colors : null,
        conflictCount,
        treeNodes
    };
}

/** Bộ giải đa tầng: hỗ trợ chạy đơn lẻ 1 trong 3 thuật toán hoặc kết hợp chuỗi */
function solveCombinedPipeline(graph, boardColors, sel = { wp: false, dsatur: true, bt: true }, collectTree = true) {
    const useWP = !!sel.wp;
    const useDS = !!sel.dsatur;
    const useBT = !!sel.bt;

    if (!useWP && !useDS && !useBT) {
        return {
            algorithm: 'Chưa chọn thuật toán',
            stages: [],
            success: false,
            deadlocked: false,
            deadlockVertex: -1,
            steps: 0,
            backtracks: 0,
            timeMs: 0,
            solution: null,
            conflictCount: new Array(graph.numVertices).fill(0),
            treeNodes: []
        };
    }

    // Trường hợp đơn lẻ 1 thuật toán
    if (useWP && !useDS && !useBT) {
        const res = solveWelshPowell(graph, boardColors);
        const filled = res.solution ? res.solution.filter((c, i) => c > 0 && boardColors[i] === 0).length : res.steps;
        return {
            ...res,
            algorithm: 'Welsh-Powell (Đơn lẻ)',
            stages: [{ key: 'wp', name: 'Welsh-Powell', filled, steps: res.steps, backtracks: 0, timeMs: res.timeMs, status: res.success ? 'done' : 'deadlock' }],
            conflictCount: new Array(graph.numVertices).fill(0),
            treeNodes: []
        };
    }

    if (!useWP && useDS && !useBT) {
        const res = solveDSATURPure(graph, boardColors);
        const filled = res.solution ? res.solution.filter((c, i) => c > 0 && boardColors[i] === 0).length : res.steps;
        return {
            ...res,
            algorithm: 'DSATUR thuần túy (Đơn lẻ)',
            stages: [{ key: 'dsatur', name: 'DSATUR', filled, steps: res.steps, backtracks: 0, timeMs: res.timeMs, status: res.success ? 'done' : 'deadlock' }],
            conflictCount: new Array(graph.numVertices).fill(0),
            treeNodes: []
        };
    }

    if (!useWP && !useDS && useBT) {
        const res = solveBacktrackStaticOrder(graph, boardColors, false, collectTree);
        const filled = res.solution ? res.solution.filter((c, i) => c > 0 && boardColors[i] === 0).length : 0;
        return {
            ...res,
            algorithm: 'Quay lui + Forward Checking (Đơn lẻ)',
            stages: [{ key: 'bt', name: 'Quay lui (FC)', filled, steps: res.steps, backtracks: res.backtracks, timeMs: res.timeMs, status: res.success ? 'done' : 'failed' }]
        };
    }

    // Trường hợp kết hợp 2 hoặc 3 thuật toán thành chuỗi đa tầng
    const tStart = performance.now();
    let working = [...boardColors];
    const stages = [];
    let totalSteps = 0;
    let totalBacktracks = 0;
    let conflictCount = new Array(graph.numVertices).fill(0);
    let treeNodes = [];
    let deadlocked = false;
    let deadlockVertex = -1;

    // Tầng 1: Tiền xử lý theo thứ tự bậc tĩnh Welsh-Powell (chỉ tô ô MRV = 1 an toàn)
    if (useWP) {
        const t1 = performance.now();
        let wpSteps = 0;
        let wpFilled = 0;
        const staticOrder = [];
        for (let v = 0; v < graph.numVertices; v++) {
            if (working[v] === 0) staticOrder.push(v);
        }
        staticOrder.sort((a, b) => (graph.getDegree(b) - graph.getDegree(a)) || (a - b));

        for (const v of staticOrder) {
            if (working[v] !== 0) continue;
            wpSteps++;
            const avail = graph.getAvailableColors(v, working);
            if (avail.length === 1) {
                working[v] = avail[0];
                wpFilled++;
            } else if (avail.length === 0) {
                deadlocked = true;
                deadlockVertex = v;
                break;
            }
        }

        totalSteps += wpSteps;
        stages.push({
            key: 'wp',
            name: 'Welsh-Powell (Tiền xử lý bậc tĩnh)',
            filled: wpFilled,
            steps: wpSteps,
            backtracks: 0,
            timeMs: performance.now() - t1,
            status: deadlocked ? 'deadlock' : (working.every(c => c > 0) ? 'done' : 'pass')
        });
    }

    // Tầng 2: Lan truyền suy luận theo bậc bão hòa động DSATUR
    if (!deadlocked && useDS && working.some(c => c === 0)) {
        const t2 = performance.now();
        let dsSteps = 0;
        let dsFilled = 0;

        if (useBT) {
            while (true) {
                let bestV = -1;
                let bestColor = 0;
                let maxSat = -1;
                for (let v = 0; v < graph.numVertices; v++) {
                    if (working[v] !== 0) continue;
                    const avail = graph.getAvailableColors(v, working);
                    if (avail.length === 0) {
                        deadlocked = true;
                        deadlockVertex = v;
                        break;
                    }
                    if (avail.length === 1) {
                        const sat = graph.getSaturationDegree(v, working);
                        if (sat > maxSat) {
                            maxSat = sat;
                            bestV = v;
                            bestColor = avail[0];
                        }
                    }
                }
                if (deadlocked || bestV === -1) break;
                working[bestV] = bestColor;
                dsSteps++;
                dsFilled++;
            }
        } else {
            const dsRes = solveDSATURPure(graph, working);
            dsSteps = dsRes.steps;
            if (dsRes.success && dsRes.solution) {
                dsFilled = dsRes.solution.filter((c, i) => c > 0 && working[i] === 0).length;
                working = dsRes.solution;
            } else {
                deadlocked = true;
                deadlockVertex = dsRes.deadlockVertex;
            }
        }

        totalSteps += dsSteps;
        stages.push({
            key: 'dsatur',
            name: useBT ? 'DSATUR (Lan truyền bão hòa)' : 'DSATUR (Tô màu động)',
            filled: dsFilled,
            steps: dsSteps,
            backtracks: 0,
            timeMs: performance.now() - t2,
            status: deadlocked ? 'deadlock' : (working.every(c => c > 0) ? 'done' : 'pass')
        });
    }

    // Tầng 3: Quay lui + Forward Checking giải hoàn chỉnh nhánh còn lại
    if (!deadlocked && useBT && working.some(c => c === 0)) {
        const remainingBefore = working.filter(c => c === 0).length;
        const btRes = useDS
            ? solveBacktrackDSATUR(graph, working, collectTree)
            : solveBacktrackStaticOrder(graph, working, useWP, collectTree);

        totalSteps += btRes.steps;
        totalBacktracks += btRes.backtracks;
        if (btRes.conflictCount) conflictCount = btRes.conflictCount;
        if (btRes.treeNodes) treeNodes = btRes.treeNodes;

        const stageName = useDS ? 'DSATUR + Quay lui (FC)' : 'Quay lui bậc tĩnh (WP+FC)';
        if (btRes.success && btRes.solution) {
            working = btRes.solution;
            stages.push({
                key: 'bt',
                name: stageName,
                filled: remainingBefore,
                steps: btRes.steps,
                backtracks: btRes.backtracks,
                timeMs: btRes.timeMs,
                status: 'done'
            });
        } else {
            deadlocked = true;
            stages.push({
                key: 'bt',
                name: stageName,
                filled: 0,
                steps: btRes.steps,
                backtracks: btRes.backtracks,
                timeMs: btRes.timeMs,
                status: 'failed'
            });
        }
    }

    const success = !deadlocked && working.every(c => c > 0) && graph.validatePrecoloring(working).length === 0;
    const labelParts = [
        useWP && 'Welsh-Powell',
        useDS && 'DSATUR',
        useBT && 'Quay lui'
    ].filter(Boolean);

    return {
        algorithm: labelParts.join(' → '),
        stages,
        success,
        deadlocked,
        deadlockVertex,
        steps: totalSteps,
        backtracks: totalBacktracks,
        timeMs: performance.now() - tStart,
        solution: success ? working : null,
        conflictCount,
        treeNodes
    };
}

function countSolutions(graph, boardColors, limit = 2, maxNodes = 45000) {
    let count = 0;
    let nodes = 0;
    const colors = [...boardColors];

    function search() {
        if (count >= limit) return;
        if (++nodes > maxNodes) {
            count = limit;
            return;
        }

        let bestV = -1;
        let minMRV = graph.size + 1;
        let bestMask = 0;

        for (let v = 0; v < graph.numVertices; v++) {
            if (colors[v] !== 0) continue;
            const availMask = graph.getAvailableMask(v, colors);
            if (availMask === 0) return;
            const mrv = graph.popcount(availMask);
            if (mrv < minMRV) {
                minMRV = mrv;
                bestV = v;
                bestMask = availMask;
                if (minMRV === 1) break;
            }
        }

        if (bestV === -1) {
            count++;
            return;
        }

        let mask = bestMask;
        while (mask !== 0) {
            const bit = mask & -mask;
            colors[bestV] = 31 - Math.clz32(bit);
            mask ^= bit;
            search();
            colors[bestV] = 0;
            if (count >= limit) return;
        }
    }

    search();
    return count;
}
