/**
 * Puzzle Tools — Gợi ý sư phạm 3 cấp độ, Bộ sinh đề đối xứng & Bộ chấm điểm độ khó.
 */

class PedagogicalHintEngine {
    static findHint(graph, colors, solution = null) {
        // Cấp 0: Nếu có ô người chơi điền sai so với nghiệm duy nhất, chỉ thẳng ô sai đó
        if (solution && solution.length === graph.numVertices) {
            for (let v = 0; v < graph.numVertices; v++) {
                if (colors[v] > 0 && colors[v] !== solution[v]) {
                    const [r, c] = graph.indexToCoords(v);
                    return {
                        type: 'wrong_cell',
                        level: 0,
                        title: '❌ Ô Đang Điền Sai Số',
                        targetVertex: v,
                        secondaryVertices: [],
                        targetColor: solution[v],
                        explanation: `Ô tại Hàng ${r + 1}, Cột ${c + 1} đang điền số ${colors[v]} là chưa chính xác. Số đúng của ô này là 【 ${solution[v]} 】.`,
                        graphTheoryProof: 'Đề bài có nghiệm tô màu duy nhất; sửa ô sai này sẽ đưa bàn cờ về trạng thái hợp lệ ngay lập tức.',
                        actionType: 'fill'
                    };
                }
            }
        }

        // Cấp 1: Naked Single (Ô chỉ còn đúng 1 số khả dĩ)
        for (let v = 0; v < graph.numVertices; v++) {
            if (colors[v] !== 0) continue;
            const avail = graph.getAvailableColors(v, colors);
            if (avail.length === 1) {
                const [r, c] = graph.indexToCoords(v);
                const box = graph.getBoxIndex(r, c);
                const chosenColor = avail[0];
                const occupiedColors = [];
                const usedMask = graph.getUsedColorMask(v, colors);
                for (let col = 1; col <= graph.size; col++) {
                    if ((usedMask & (1 << col)) !== 0) occupiedColors.push(col);
                }

                return {
                    type: 'naked_single',
                    level: 1,
                    title: '🎯 GỢI Ý DỄ: Ô Chỉ Còn Đúng 1 Số (Naked Single)',
                    targetVertex: v,
                    secondaryVertices: graph.adjacencyList[v].filter(u => colors[u] > 0),
                    targetColor: chosenColor,
                    explanation: `Quan sát ô tại Hàng ${r + 1}, Cột ${c + 1}${box >= 0 ? ` (Khối ${box + 1})` : ''}: Các ô kề đã xuất hiện đủ ${occupiedColors.length} số {${occupiedColors.join(', ')}}. Số duy nhất còn lại là: 【 ${chosenColor} 】.`,
                    graphTheoryProof: `Quy tắc tô màu đỉnh: ${graph.getDegree(v)} đỉnh kề đã chiếm ${graph.size - 1} màu (bậc bão hòa sat_deg = ${occupiedColors.length}), suy ra nghiệm duy nhất là ${chosenColor}.`,
                    actionType: 'fill'
                };
            }
        }

        // Cấp 2: Hidden Single (Số chỉ xuất hiện được ở 1 vị trí trong 1 hàng/cột/khối)
        for (const clique of graph.cliques) {
            for (let color = 1; color <= graph.size; color++) {
                if (clique.vertices.some(v => colors[v] === color)) continue;
                const candidates = clique.vertices.filter(v => colors[v] === 0 && graph.getAvailableColors(v, colors).includes(color));
                if (candidates.length === 1) {
                    const targetV = candidates[0];
                    const [r, c] = graph.indexToCoords(targetV);
                    return {
                        type: 'hidden_single',
                        level: 2,
                        title: `💡 GỢI Ý VỪA: Vị Trí Duy Nhất Cho Số ${color} (Hidden Single)`,
                        targetVertex: targetV,
                        secondaryVertices: clique.vertices.filter(v => v !== targetV),
                        targetColor: color,
                        explanation: `Trong ${clique.name}, số 【 ${color} 】 chỉ còn đúng 1 vị trí trống hợp lệ là ô Hàng ${r + 1}, Cột ${c + 1}.`,
                        graphTheoryProof: `Ràng buộc Clique: Mỗi vùng bắt buộc đủ các màu 1..${graph.size}. Mọi ô trống khác trong vùng đều đã kề với màu ${color}.`,
                        actionType: 'fill'
                    };
                }
            }
        }

        // Cấp 3A: Naked Pair
        for (const clique of graph.cliques) {
            const emptyCells = clique.vertices.filter(v => colors[v] === 0);
            const pairs = emptyCells
                .map(v => ({ v, avail: graph.getAvailableColors(v, colors) }))
                .filter(item => item.avail.length === 2);

            for (let i = 0; i < pairs.length; i++) {
                for (let j = i + 1; j < pairs.length; j++) {
                    const [p1, p2] = [pairs[i], pairs[j]];
                    if (p1.avail[0] !== p2.avail[0] || p1.avail[1] !== p2.avail[1]) continue;

                    const [c1, c2] = p1.avail;
                    const prunable = emptyCells.filter(v =>
                        v !== p1.v && v !== p2.v &&
                        (graph.getAvailableColors(v, colors).includes(c1) || graph.getAvailableColors(v, colors).includes(c2))
                    );

                    if (prunable.length > 0) {
                        const [r1, col1] = graph.indexToCoords(p1.v);
                        const [r2, col2] = graph.indexToCoords(p2.v);
                        return {
                            type: 'naked_pair',
                            level: 3,
                            title: `⚡ GỢI Ý NÂNG CAO: Cặp Số Độc Quyền (Naked Pair) trong ${clique.name}`,
                            targetVertex: p1.v,
                            secondaryVertices: [p2.v, ...prunable],
                            targetColor: c1,
                            pairColors: [c1, c2],
                            pruneList: prunable,
                            explanation: `Trong ${clique.name}, hai ô (H${r1 + 1}, C${col1 + 1}) và (H${r2 + 1}, C${col2 + 1}) chỉ nhận {${c1}, ${c2}}. Bạn có thể loại bỏ 2 số này khỏi các ô còn lại trong ${clique.name}.`,
                            graphTheoryProof: `Forward Checking trên tập cô lập: Loại trừ màu {${c1}, ${c2}} khỏi ghi chú của ${prunable.length} ô cùng vùng.`,
                            actionType: 'prune'
                        };
                    }
                }
            }
        }

        // Cấp 3B: Pointing Pair (Khối -> Hàng)
        if (graph.hasBoxes) {
            for (const boxClique of graph.cliques.filter(c => c.type === 'box')) {
                for (let color = 1; color <= graph.size; color++) {
                    const cellsWithCol = boxClique.vertices.filter(v => colors[v] === 0 && graph.getAvailableColors(v, colors).includes(color));
                    if (cellsWithCol.length < 2 || cellsWithCol.length > graph.boxCols) continue;

                    const rows = new Set(cellsWithCol.map(v => graph.indexToCoords(v)[0]));
                    if (rows.size !== 1) continue;

                    const rowIdx = [...rows][0];
                    const rowClique = graph.cliques.find(c => c.type === 'row' && c.id === rowIdx);
                    const prunable = rowClique.vertices.filter(v =>
                        colors[v] === 0 && !boxClique.vertices.includes(v) && graph.getAvailableColors(v, colors).includes(color)
                    );

                    if (prunable.length > 0) {
                        return {
                            type: 'pointing_pair',
                            level: 3,
                            title: `⚡ GỢI Ý NÂNG CAO: Số Định Hướng Hàng (Khối ${boxClique.id + 1} ➔ Hàng ${rowIdx + 1})`,
                            targetVertex: cellsWithCol[0],
                            secondaryVertices: [...cellsWithCol, ...prunable],
                            targetColor: color,
                            pruneList: prunable,
                            explanation: `Trong Khối ${boxClique.id + 1}, số ${color} chỉ có thể nằm trên Hàng ${rowIdx + 1}, nên có thể loại bỏ số ${color} khỏi các ô còn lại trên Hàng ${rowIdx + 1}.`,
                            graphTheoryProof: 'Giao thoa giữa 2 Clique (Khối ∩ Hàng): Cắt tỉa sớm ứng viên giúp thu hẹp không gian tìm kiếm.',
                            actionType: 'prune'
                        };
                    }
                }
            }
        }

        // Fallback: Heuristic DSATUR (đỉnh có bậc bão hòa lớn nhất)
        let bestV = -1;
        let maxSat = -1;
        let bestAvail = [];
        for (let v = 0; v < graph.numVertices; v++) {
            if (colors[v] !== 0) continue;
            const sat = graph.getSaturationDegree(v, colors);
            if (sat > maxSat) {
                maxSat = sat;
                bestV = v;
                bestAvail = graph.getAvailableColors(v, colors);
            }
        }

        if (bestV === -1) return null;

        const [r, c] = graph.indexToCoords(bestV);
        return {
            type: 'max_dsatur',
            level: 2,
            title: '💡 GỢI Ý CHIẾN LƯỢC: Ô Có Nhiều Ràng Buộc Nhất (DSATUR)',
            targetVertex: bestV,
            secondaryVertices: graph.adjacencyList[bestV].filter(u => colors[u] > 0),
            targetColor: bestAvail[0],
            explanation: `Ô (Hàng ${r + 1}, Cột ${c + 1}) bị bao quanh bởi ${maxSat} số khác nhau. Các lựa chọn còn lại: {${bestAvail.join(', ')}}. Hãy thử số 【 ${bestAvail[0]} 】.`,
            graphTheoryProof: 'Chiến lược DSATUR ưu tiên đỉnh có bậc bão hòa lớn nhất để tối thiểu hóa nhánh phân rẽ.',
            actionType: 'fill'
        };
    }
}

function mulberry32(a) {
    return function () {
        let t = (a += 0x6D2B79F5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function hashStringToInt(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    return hash;
}

class PuzzleGenerator {
    static shuffleWithRng(arr, rng) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    /** Sinh nhanh bảng lời giải đầy đủ O(N^2) bằng hoán vị hàng/cột/nhóm khối */
    static generateFullBoardFast(graph, rng) {
        const N = graph.size;
        const symbols = this.shuffleWithRng(Array.from({ length: N }, (_, i) => i + 1), rng);
        const fullBoard = new Array(graph.numVertices).fill(0);

        if (graph.hasBoxes) {
            const { boxRows: br, boxCols: bc } = graph;
            const bandOrder = this.shuffleWithRng(Array.from({ length: N / br }, (_, i) => i), rng);
            const rowMap = bandOrder.flatMap(b =>
                this.shuffleWithRng(Array.from({ length: br }, (_, i) => b * br + i), rng)
            );

            const stackOrder = this.shuffleWithRng(Array.from({ length: N / bc }, (_, i) => i), rng);
            const colMap = stackOrder.flatMap(s =>
                this.shuffleWithRng(Array.from({ length: bc }, (_, i) => s * bc + i), rng)
            );

            for (let r = 0; r < N; r++) {
                const srcR = rowMap[r];
                for (let c = 0; c < N; c++) {
                    const srcC = colMap[c];
                    const patternIdx = ((srcR % br) * bc + Math.floor(srcR / br) + srcC) % N;
                    fullBoard[r * N + c] = symbols[patternIdx];
                }
            }
        } else {
            const rowMap = this.shuffleWithRng(Array.from({ length: N }, (_, i) => i), rng);
            const colMap = this.shuffleWithRng(Array.from({ length: N }, (_, i) => i), rng);
            for (let r = 0; r < N; r++) {
                for (let c = 0; c < N; c++) {
                    fullBoard[r * N + c] = symbols[(rowMap[r] + colMap[c]) % N];
                }
            }
        }

        return fullBoard;
    }

    static generate(graph, level = 'medium', seed = null) {
        const rng = seed != null ? mulberry32(hashStringToInt(String(seed))) : Math.random;
        const targetClues = SmartDifficultyEvaluator.getTierSpec(level, graph.variant).idealClues;
        const fullBoard = this.generateFullBoardFast(graph, rng);

        // Gom các cặp ô đối xứng tâm 180°
        const N = graph.size;
        const pairs = [];
        const visited = new Set();
        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) {
                const u = graph.coordsToIndex(r, c);
                const v = graph.coordsToIndex(N - 1 - r, N - 1 - c);
                if (!visited.has(u) && !visited.has(v)) {
                    pairs.push([u, v]);
                    visited.add(u);
                    visited.add(v);
                }
            }
        }
        this.shuffleWithRng(pairs, rng);

        const puzzle = [...fullBoard];
        let currentClues = graph.numVertices;
        const tStart = performance.now();
        const maxDigMs = N >= 10 ? 280 : 180;
        const nodeBudget = N >= 11 ? 5000 : (N >= 10 ? 8000 : 22000);

        for (const [u, v] of pairs) {
            if (currentClues <= targetClues || performance.now() - tStart > maxDigMs) break;

            const [valU, valV] = [puzzle[u], puzzle[v]];
            puzzle[u] = 0;
            if (u !== v) puzzle[v] = 0;

            if (countSolutions(graph, puzzle, 2, nodeBudget) === 1) {
                currentClues -= (u === v ? 1 : 2);
            } else {
                puzzle[u] = valU;
                if (u !== v) puzzle[v] = valV;
            }
        }

        return { puzzle, cluesCount: currentClues, fullBoard, seed: seed || null };
    }

    /**
     * Biến đổi đẳng cấu ngẫu nhiên cho đề 9×9 (hoán vị chữ số, hàng/cột trong khối, band/stack, chuyển vị).
     * Bảo toàn 100% tính duy nhất nghiệm và độ khó, nhưng tạo ra bộ đề mới khác biệt mỗi ván.
     */
    static randomizeFromBase9x9(puzzleStr, rng = Math.random) {
        const clean = String(puzzleStr || '').replace(/[^0-9.]/g, '');
        if (clean.length !== 81) return puzzleStr;

        const digitMap = [0, ...this.shuffleWithRng([1, 2, 3, 4, 5, 6, 7, 8, 9], rng)];
        const bandOrder = this.shuffleWithRng([0, 1, 2], rng);
        const rowMap = bandOrder.flatMap(b => this.shuffleWithRng([b * 3, b * 3 + 1, b * 3 + 2], rng));
        const stackOrder = this.shuffleWithRng([0, 1, 2], rng);
        const colMap = stackOrder.flatMap(s => this.shuffleWithRng([s * 3, s * 3 + 1, s * 3 + 2], rng));
        const transpose = rng() < 0.5;

        const out = new Array(81);
        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                const srcR = transpose ? colMap[c] : rowMap[r];
                const srcC = transpose ? rowMap[r] : colMap[c];
                const ch = clean[srcR * 9 + srcC];
                const val = (ch >= '1' && ch <= '9') ? digitMap[parseInt(ch, 10)] : 0;
                out[r * 9 + c] = val === 0 ? '0' : String(val);
            }
        }
        return out.join('');
    }
}

class SmartDifficultyEvaluator {
    static TIERS = {
        easy:   { key: 'easy',   order: 0, minScore: 0,  maxScore: 25,  zoneLeft: 0,  shortLabel: 'Dễ',         levelName: 'Dễ (Easy)',           badgeClass: 'badge-easy',   tierClass: 'tier-easy' },
        medium: { key: 'medium', order: 1, minScore: 26, maxScore: 50,  zoneLeft: 25, shortLabel: 'Vừa',        levelName: 'Vừa (Medium)',        badgeClass: 'badge-medium', tierClass: 'tier-medium' },
        hard:   { key: 'hard',   order: 2, minScore: 51, maxScore: 75,  zoneLeft: 50, shortLabel: 'Khó',        levelName: 'Khó (Hard)',          badgeClass: 'badge-hard',   tierClass: 'tier-hard' },
        expert: { key: 'expert', order: 3, minScore: 76, maxScore: 100, zoneLeft: 75, shortLabel: 'Chuyên gia', levelName: 'Chuyên gia (Expert)', badgeClass: 'badge-expert', tierClass: 'tier-expert' }
    };

    static PRESET_CLUE_BANDS = {
        4:  { easy: [9, 12],  medium: [7, 8],   hard: [5, 6],   expert: [4, 4] },
        6:  { easy: [19, 24], medium: [15, 18], hard: [12, 14], expert: [8, 11] },
        8:  { easy: [32, 40], medium: [26, 31], hard: [21, 25], expert: [15, 20] },
        9:  { easy: [36, 46], medium: [30, 35], hard: [25, 29], expert: [17, 24] },
        10: { easy: [50, 62], medium: [42, 49], hard: [34, 41], expert: [26, 33] },
        12: { easy: [74, 90], medium: [62, 73], hard: [52, 61], expert: [42, 51] }
    };

    static getClueBands(variant = '9x9') {
        const N = SudokuGraph.parseVariant(variant).size;
        if (this.PRESET_CLUE_BANDS[N]) return this.PRESET_CLUE_BANDS[N];
        const total = N * N;
        return {
            easy:   [Math.round(total * 0.50), Math.round(total * 0.62)],
            medium: [Math.round(total * 0.41), Math.round(total * 0.49)],
            hard:   [Math.round(total * 0.33), Math.round(total * 0.40)],
            expert: [Math.round(total * 0.24), Math.round(total * 0.32)]
        };
    }

    static getTierSpec(levelKey = 'medium', variant = '9x9') {
        const tier = this.TIERS[levelKey] || this.TIERS.medium;
        const bands = this.getClueBands(variant);
        const [minClues, maxClues] = bands[tier.key] || bands.medium;
        return { ...tier, minClues, maxClues, idealClues: Math.round((minClues + maxClues) / 2) };
    }

    static classifyScore(score) {
        if (score >= 76) return this.TIERS.expert;
        if (score >= 51) return this.TIERS.hard;
        if (score >= 26) return this.TIERS.medium;
        return this.TIERS.easy;
    }

    static computeClueSparsityScore(clueCount, bands) {
        const [eMin, eMax] = bands.easy;
        const [mMin] = bands.medium;
        const [hMin] = bands.hard;
        const [xMin] = bands.expert;

        const lerp = (val, fromHi, fromLo, toLo, toHi) => {
            if (fromHi === fromLo) return (toLo + toHi) / 2;
            const t = Math.max(0, Math.min(1, (fromHi - val) / (fromHi - fromLo)));
            return toLo + t * (toHi - toLo);
        };

        if (clueCount >= eMax) return 4;
        if (clueCount >= eMin) return lerp(clueCount, eMax, eMin, 5, 19);
        if (clueCount >= mMin) return lerp(clueCount, eMin, mMin, 22, 34);
        if (clueCount >= hMin) return lerp(clueCount, mMin, hMin, 37, 46);
        return lerp(clueCount, hMin, xMin, 50, 68);
    }

    static evaluate(graph, boardColors) {
        let satMaxCount = 0;
        let clueCount = 0;
        let highChoiceCount = 0;
        let totalMRV = 0;

        for (let v = 0; v < graph.numVertices; v++) {
            if (boardColors[v] > 0) {
                clueCount++;
            } else {
                const mrv = graph.getMRV(v, boardColors);
                totalMRV += mrv;
                if (mrv === 1) satMaxCount++;
                if (mrv >= Math.max(3, Math.ceil(graph.size * 0.33))) highChoiceCount++;
            }
        }

        const uncoloredCount = Math.max(0, graph.numVertices - clueCount);
        if (uncoloredCount === 0) {
            const easy = this.TIERS.easy;
            return {
                score: 5,
                levelKey: easy.key,
                shortLabel: easy.shortLabel,
                levelName: easy.levelName,
                levelBadgeClass: easy.badgeClass,
                tierClass: easy.tierClass,
                clueCount,
                satMaxCount: 0,
                straightPct: 100,
                backtracks: 0
            };
        }

        const clueScore = this.computeClueSparsityScore(clueCount, this.getClueBands(graph.variant));

        const dsaturRes = solveDSATURPure(graph, boardColors);
        const straightSolveCount = dsaturRes.success ? uncoloredCount : Math.max(0, dsaturRes.steps - 1);
        const straightPct = Math.min(100, Math.round((straightSolveCount / uncoloredCount) * 100));
        const avgMRVRatio = (totalMRV / uncoloredCount) / graph.size;
        const highChoiceRatio = highChoiceCount / uncoloredCount;
        const nakedSingleRatio = satMaxCount / uncoloredCount;

        const dsaturPenalty = dsaturRes.success ? 0 : (4 + (100 - straightPct) * 0.08);
        const branchingPressure = Math.max(0, Math.min(5, (avgMRVRatio - 0.18) * 14 + highChoiceRatio * 3 - nakedSingleRatio * 4.5));
        const deductionScore = Math.min(15, dsaturPenalty + branchingPressure);

        const btRes = solveBacktrackDSATUR(graph, boardColors, false, 60000);
        const backtracks = btRes.backtracks || 0;
        const backtrackScore = backtracks > 0 ? Math.min(17, Math.log2(backtracks + 1) * 2.0) : 0;

        const score = Math.max(5, Math.min(100, Math.round(clueScore + deductionScore + backtrackScore)));
        const tier = this.classifyScore(score);

        return {
            score,
            levelKey: tier.key,
            shortLabel: tier.shortLabel,
            levelName: tier.levelName,
            levelBadgeClass: tier.badgeClass,
            tierClass: tier.tierClass,
            clueCount,
            satMaxCount,
            straightPct,
            backtracks
        };
    }

    static compareWithTarget(evalRes, targetKey = 'medium', variant = '9x9') {
        const target = this.getTierSpec(targetKey, variant);
        const actual = this.TIERS[evalRes.levelKey] || this.TIERS.medium;
        const deltaLevels = actual.order - target.order;

        let status = 'match';
        let badgeText = 'Khớp chuẩn ✔';
        let detail = `Đánh giá thực tế (${evalRes.shortLabel} · ${evalRes.score}/100) đồng bộ tốt với độ khó mục tiêu.`;

        if (Math.abs(deltaLevels) === 1) {
            status = 'close';
            badgeText = deltaLevels < 0 ? 'Hơi dễ hơn 1 bậc' : 'Hơi khó hơn 1 bậc';
            detail = deltaLevels < 0
                ? `Đề đang ở mức ${evalRes.shortLabel} (${evalRes.score}đ), thấp hơn mục tiêu ${target.shortLabel} (${target.minScore}–${target.maxScore}đ). Nên giảm về khoảng ${target.minClues}–${target.maxClues} số.`
                : `Đề đang ở mức ${evalRes.shortLabel} (${evalRes.score}đ), cao hơn mục tiêu ${target.shortLabel} (${target.minScore}–${target.maxScore}đ). Nên thêm vài số về vùng ${target.minClues}–${target.maxClues} số.`;
        } else if (Math.abs(deltaLevels) >= 2) {
            status = 'mismatch';
            badgeText = deltaLevels < 0 ? 'Lệch nhiều (Quá dễ)' : 'Lệch nhiều (Quá khó)';
            detail = deltaLevels < 0
                ? `Độ khó đánh giá (${evalRes.shortLabel} · ${evalRes.score}đ) lệch khá xa mục tiêu ${target.shortLabel}. Hãy bấm "Cân Chỉnh Khớp Độ Khó" về ~${target.idealClues} số.`
                : `Độ khó đánh giá (${evalRes.shortLabel} · ${evalRes.score}đ) cao hơn nhiều mục tiêu ${target.shortLabel}. Hãy bấm "Cân Chỉnh Khớp Độ Khó" về ~${target.idealClues} số.`;
        }

        return { status, deltaLevels, badgeText, detail, target, actual };
    }
}
