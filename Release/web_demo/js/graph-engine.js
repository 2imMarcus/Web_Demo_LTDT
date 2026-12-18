/**
 * Core Graph Engine — Mô hình hóa Sudoku N×N thành đồ thị G = (V, E)
 * Hỗ trợ động mọi kích thước từ 4×4 đến 12×12.
 */

const MIN_BOARD_SIZE = 4;
const MAX_BOARD_SIZE = 12;

function colorToChar(c) {
    if (!c || c <= 0) return '.';
    if (c <= 9) return String(c);
    return String.fromCharCode(55 + c); // 10->'A', 11->'B', 12->'C'
}

function charToColor(ch, maxSize = MAX_BOARD_SIZE) {
    if (!ch || ch === '0' || ch === '.') return 0;
    if (ch >= '1' && ch <= '9') {
        const v = parseInt(ch, 10);
        return v <= maxSize ? v : 0;
    }
    const upper = ch.toUpperCase();
    if (upper >= 'A' && upper <= 'C') {
        const v = upper.charCodeAt(0) - 55;
        return v <= maxSize ? v : 0;
    }
    return 0;
}

class SudokuGraph {
    static getBoxDimensions(n) {
        for (let r = Math.floor(Math.sqrt(n)); r >= 2; r--) {
            if (n % r === 0) {
                return { boxRows: r, boxCols: n / r, hasBoxes: true };
            }
        }
        return { boxRows: 1, boxCols: n, hasBoxes: false };
    }

    static parseVariant(variant = '9x9') {
        if (!variant || variant === '9x9_diagonal') {
            return { variant: '9x9', size: 9, ...SudokuGraph.getBoxDimensions(9) };
        }
        const match = String(variant).match(/^(\d+)x(\d+)$/i);
        let size = match ? parseInt(match[1], 10) : parseInt(variant, 10);
        if (!Number.isFinite(size)) size = 9;
        size = Math.max(MIN_BOARD_SIZE, Math.min(MAX_BOARD_SIZE, size));
        return { variant: `${size}x${size}`, size, ...SudokuGraph.getBoxDimensions(size) };
    }

    constructor(variant = '9x9') {
        const parsed = SudokuGraph.parseVariant(variant);
        this.variant = parsed.variant;
        this.size = parsed.size;
        this.boxRows = parsed.boxRows;
        this.boxCols = parsed.boxCols;
        this.hasBoxes = parsed.hasBoxes;
        this.initGraphTopology();
    }

    initGraphTopology() {
        this.numVertices = this.size * this.size;
        this.palette = Array.from({ length: this.size }, (_, i) => i + 1);
        this.fullMask = 0;
        for (let c = 1; c <= this.size; c++) {
            this.fullMask |= (1 << c);
        }

        this.adjacencyList = Array.from({ length: this.numVertices }, () => []);
        this.adjacencyMatrix = Array.from({ length: this.numVertices }, () => new Uint8Array(this.numVertices));
        this.edgeTypes = Array.from({ length: this.numVertices }, () => new Array(this.numVertices).fill(null));

        this.buildEdges();
        this.buildCliques();
    }

    coordsToIndex(r, c) {
        return r * this.size + c;
    }

    indexToCoords(v) {
        return [Math.floor(v / this.size), v % this.size];
    }

    getBoxIndex(r, c) {
        if (!this.hasBoxes) return -1;
        return Math.floor(r / this.boxRows) * (this.size / this.boxCols) + Math.floor(c / this.boxCols);
    }

    buildEdges() {
        this.numEdges = 0;
        for (let u = 0; u < this.numVertices; u++) {
            const [r1, c1] = this.indexToCoords(u);
            const b1 = this.hasBoxes ? this.getBoxIndex(r1, c1) : -1;

            for (let v = u + 1; v < this.numVertices; v++) {
                const [r2, c2] = this.indexToCoords(v);
                const b2 = this.hasBoxes ? this.getBoxIndex(r2, c2) : -2;

                let type = null;
                if (r1 === r2) type = 'row';
                else if (c1 === c2) type = 'col';
                else if (this.hasBoxes && b1 === b2) type = 'box';

                if (type) {
                    this.adjacencyList[u].push(v);
                    this.adjacencyList[v].push(u);
                    this.adjacencyMatrix[u][v] = 1;
                    this.adjacencyMatrix[v][u] = 1;
                    this.edgeTypes[u][v] = type;
                    this.edgeTypes[v][u] = type;
                    this.numEdges++;
                }
            }
        }
    }

    buildCliques() {
        this.cliques = [];
        const N = this.size;

        for (let r = 0; r < N; r++) {
            const vertices = Array.from({ length: N }, (_, c) => this.coordsToIndex(r, c));
            this.cliques.push({ name: `Hàng ${r + 1}`, type: 'row', id: r, vertices });
        }

        for (let c = 0; c < N; c++) {
            const vertices = Array.from({ length: N }, (_, r) => this.coordsToIndex(r, c));
            this.cliques.push({ name: `Cột ${c + 1}`, type: 'col', id: c, vertices });
        }

        if (this.hasBoxes) {
            const boxesPerRow = N / this.boxCols;
            const totalBoxes = (N / this.boxRows) * boxesPerRow;
            for (let b = 0; b < totalBoxes; b++) {
                const vertices = [];
                const br = Math.floor(b / boxesPerRow) * this.boxRows;
                const bc = (b % boxesPerRow) * this.boxCols;
                for (let r = br; r < br + this.boxRows; r++) {
                    for (let c = bc; c < bc + this.boxCols; c++) {
                        vertices.push(this.coordsToIndex(r, c));
                    }
                }
                this.cliques.push({ name: `Khối ${b + 1}`, type: 'box', id: b, vertices });
            }
        }
    }

    hasEdge(u, v) {
        return this.adjacencyMatrix[u][v] === 1;
    }

    getDegree(v) {
        return this.adjacencyList[v].length;
    }

    popcount(mask) {
        let count = 0;
        let m = mask;
        while (m > 0) {
            m &= (m - 1);
            count++;
        }
        return count;
    }

    getUsedColorMask(v, boardColors) {
        let mask = 0;
        const neighbors = this.adjacencyList[v];
        for (let i = 0; i < neighbors.length; i++) {
            const c = boardColors[neighbors[i]];
            if (c > 0) mask |= (1 << c);
        }
        return mask;
    }

    getSaturationDegree(v, boardColors) {
        return this.popcount(this.getUsedColorMask(v, boardColors));
    }

    getAvailableMask(v, boardColors) {
        return this.fullMask & (~this.getUsedColorMask(v, boardColors));
    }

    getAvailableColors(v, boardColors) {
        const mask = this.getAvailableMask(v, boardColors);
        const list = [];
        for (let c = 1; c <= this.size; c++) {
            if ((mask & (1 << c)) !== 0) list.push(c);
        }
        return list;
    }

    getMRV(v, boardColors) {
        return this.popcount(this.getAvailableMask(v, boardColors));
    }

    validatePrecoloring(boardColors) {
        const conflicts = [];
        for (let u = 0; u < this.numVertices; u++) {
            const cu = boardColors[u];
            if (cu === 0) continue;
            const neighbors = this.adjacencyList[u];
            for (let i = 0; i < neighbors.length; i++) {
                const v = neighbors[i];
                if (u < v && boardColors[v] === cu) {
                    conflicts.push({ u, v, color: cu, type: this.edgeTypes[u][v] });
                }
            }
        }
        return conflicts;
    }
}
