/**
 * Sound Manager (Web Audio API)
 * Tách biệt hoàn toàn 2 kênh âm thanh độc lập:
 *   1. SoundManager.menu — Âm thanh ở Main Menu (trong trẻo, tối giản, dạng chuông thủy tinh)
 *   2. SoundManager.game — Âm thanh khi chơi game & Phòng Lab (mộc mạc, tactile như bàn cờ gỗ/bút chì)
 * Không cần file âm thanh ngoài, chạy tức thì cả khi mở trực tiếp qua file://.
 */

const SoundManager = (() => {
    const STORAGE_KEYS = {
        menu: 'sudoku_sfx_menu_v1',
        game: 'sudoku_sfx_game_v1'
    };

    // Pentatonic frequencies (C5..A6) giúp âm điền số 1..12 êm tai, không chói
    const DIGIT_SCALE = [
        523.25, 587.33, 659.25, 783.99, 880.00, 1046.50,
        1174.66, 1318.51, 1567.98, 1760.00, 1975.53, 2093.00
    ];

    const DIFFICULTY_PITCH = {
        easy: 523.25,   // C5
        medium: 587.33, // D5
        hard: 659.25,   // E5
        expert: 783.99  // G5
    };

    let audioCtx = null;
    let menuBus = null;
    let gameBus = null;
    let noiseBuffer = null;

    let activeContext = 'menu'; // 'menu' | 'game'
    let menuEnabled = readBoolPref(STORAGE_KEYS.menu, true);
    let gameEnabled = readBoolPref(STORAGE_KEYS.game, true);
    let lastSimTickTime = 0;

    function readBoolPref(key, fallback) {
        try {
            const val = localStorage.getItem(key);
            return val === null ? fallback : val === 'true';
        } catch {
            return fallback;
        }
    }

    function saveBoolPref(key, value) {
        try {
            localStorage.setItem(key, String(value));
        } catch {}
    }

    function ensureAudio() {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;

        if (!audioCtx) {
            audioCtx = new AudioContextClass();

            // Hai bus GainNode tách biệt cho Menu và Game
            menuBus = audioCtx.createGain();
            menuBus.gain.value = menuEnabled ? 0.85 : 0;
            menuBus.connect(audioCtx.destination);

            gameBus = audioCtx.createGain();
            gameBus.gain.value = gameEnabled ? 0.9 : 0;
            gameBus.connect(audioCtx.destination);
        }

        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

    function getNoiseBuffer(ctx) {
        if (noiseBuffer) return noiseBuffer;
        const length = Math.floor(ctx.sampleRate * 0.12);
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        noiseBuffer = buffer;
        return buffer;
    }

    /** Phát một nốt âm tổng hợp cơ bản lên đúng kênh bus */
    function playTone(bus, {
        freq = 440,
        endFreq = null,
        type = 'sine',
        gain = 0.12,
        attack = 0.006,
        duration = 0.12,
        delay = 0
    }) {
        const ctx = ensureAudio();
        if (!ctx || !bus) return;

        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (endFreq && endFreq !== freq) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
        }

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(gain, now + attack);
        env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(env);
        env.connect(bus);
        osc.start(now);
        osc.stop(now + duration + 0.02);
    }

    /** Phát tiếng noise lọc dải (dùng cho tiếng bút chì ghi chú hoặc xóa nháp trong game) */
    function playFilteredNoise(bus, {
        filterType = 'bandpass',
        frequency = 2400,
        q = 2.0,
        gain = 0.06,
        duration = 0.045,
        delay = 0
    }) {
        const ctx = ensureAudio();
        if (!ctx || !bus) return;

        const now = ctx.currentTime + delay;
        const src = ctx.createBufferSource();
        src.buffer = getNoiseBuffer(ctx);

        const filter = ctx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.setValueAtTime(frequency, now);
        filter.Q.setValueAtTime(q, now);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(gain, now + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        src.connect(filter);
        filter.connect(env);
        env.connect(bus);
        src.start(now);
        src.stop(now + duration + 0.015);
    }

    function canPlayMenu(allowCrossContext = false) {
        if (!menuEnabled) return false;
        return allowCrossContext || activeContext === 'menu';
    }

    function canPlayGame() {
        return gameEnabled && activeContext === 'game';
    }

    function syncBusGains() {
        if (!audioCtx) return;
        const now = audioCtx.currentTime;
        if (menuBus) menuBus.gain.setTargetAtTime(menuEnabled ? 0.85 : 0, now, 0.015);
        if (gameBus) gameBus.gain.setTargetAtTime(gameEnabled ? 0.9 : 0, now, 0.015);
    }

    // =========================================================================
    // KÊNH 1: MENU SOUND EFFECTS (Âm thanh thủy tinh / tối giản chỉ dùng ở Menu)
    // =========================================================================
    const menu = {
        click() {
            if (!canPlayMenu()) return;
            ensureAudio();
            playTone(menuBus, { freq: 720, endFreq: 860, type: 'sine', gain: 0.075, duration: 0.07 });
            playTone(menuBus, { freq: 1440, type: 'sine', gain: 0.025, duration: 0.055 });
        },

        openSubmenu() {
            if (!canPlayMenu()) return;
            ensureAudio();
            playTone(menuBus, { freq: 523.25, type: 'sine', gain: 0.07, duration: 0.14, delay: 0 });
            playTone(menuBus, { freq: 659.25, type: 'sine', gain: 0.07, duration: 0.16, delay: 0.045 });
            playTone(menuBus, { freq: 783.99, type: 'triangle', gain: 0.04, duration: 0.2, delay: 0.09 });
        },

        back(allowCrossContext = false) {
            if (!canPlayMenu(allowCrossContext)) return;
            ensureAudio();
            playTone(menuBus, { freq: 659.25, endFreq: 523.25, type: 'sine', gain: 0.065, duration: 0.12 });
            playTone(menuBus, { freq: 440, type: 'sine', gain: 0.05, duration: 0.14, delay: 0.04 });
        },

        selectDifficulty(level) {
            if (!canPlayMenu()) return;
            ensureAudio();
            const base = DIFFICULTY_PITCH[level] || 587.33;
            playTone(menuBus, { freq: base, type: 'sine', gain: 0.08, duration: 0.13 });
            playTone(menuBus, { freq: base * 1.5, type: 'sine', gain: 0.03, duration: 0.11, delay: 0.02 });
        },

        locked() {
            if (!canPlayMenu()) return;
            ensureAudio();
            playTone(menuBus, { freq: 240, endFreq: 190, type: 'triangle', gain: 0.08, duration: 0.08 });
            playTone(menuBus, { freq: 200, endFreq: 165, type: 'triangle', gain: 0.07, duration: 0.09, delay: 0.09 });
        },

        enterGame() {
            // Âm chuyển cảnh từ Menu -> Vào Game
            if (!canPlayMenu(true)) return;
            ensureAudio();
            const notes = [523.25, 659.25, 783.99, 1046.50];
            notes.forEach((f, idx) => {
                playTone(menuBus, { freq: f, type: 'sine', gain: 0.065, duration: 0.28, delay: idx * 0.045 });
            });
        },

        modalOpen() {
            if (!canPlayMenu()) return;
            ensureAudio();
            playTone(menuBus, { freq: 580, endFreq: 760, type: 'sine', gain: 0.055, duration: 0.09 });
        },

        modalClose() {
            if (!canPlayMenu()) return;
            ensureAudio();
            playTone(menuBus, { freq: 640, endFreq: 480, type: 'sine', gain: 0.05, duration: 0.085 });
        },

        themeToggle() {
            if (!canPlayMenu()) return;
            ensureAudio();
            playTone(menuBus, { freq: 880, endFreq: 660, type: 'sine', gain: 0.06, duration: 0.08 });
        }
    };

    // =========================================================================
    // KÊNH 2: IN-GAME SOUND EFFECTS (Âm thanh mộc mạc, tactile khi chơi & giải)
    // =========================================================================
    const game = {
        cellSelect() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 340, endFreq: 260, type: 'triangle', gain: 0.055, attack: 0.003, duration: 0.04 });
        },

        placeNumber(digit = 5) {
            if (!canPlayGame()) return;
            ensureAudio();
            const idx = Math.max(0, Math.min(DIGIT_SCALE.length - 1, (digit || 1) - 1));
            const base = DIGIT_SCALE[idx] * 0.5; // Âm mộc trung tính (dùng cho Trình tạo đề)
            playTone(gameBus, { freq: base, type: 'triangle', gain: 0.12, attack: 0.004, duration: 0.1 });
            playTone(gameBus, { freq: base * 2, type: 'sine', gain: 0.04, attack: 0.003, duration: 0.06 });
        },

        correctNumber(digit = 5) {
            if (!canPlayGame()) return;
            ensureAudio();
            // Âm điền ĐÚNG: trong trẻo, quãng 5 đi lên tạo cảm giác xác nhận tích cực
            const idx = Math.max(0, Math.min(DIGIT_SCALE.length - 1, (digit || 1) - 1));
            const base = DIGIT_SCALE[idx] * 0.6;
            playTone(gameBus, { freq: base, type: 'triangle', gain: 0.12, attack: 0.004, duration: 0.11, delay: 0 });
            playTone(gameBus, { freq: base * 1.5, type: 'sine', gain: 0.085, attack: 0.004, duration: 0.14, delay: 0.035 });
        },

        wrongNumber() {
            if (!canPlayGame()) return;
            ensureAudio();
            // Âm điền SAI: trầm, đục, 2 nhịp đi xuống phân biệt rõ rệt với âm đúng
            playTone(gameBus, { freq: 215, endFreq: 165, type: 'sawtooth', gain: 0.065, duration: 0.11, delay: 0 });
            playTone(gameBus, { freq: 160, endFreq: 118, type: 'triangle', gain: 0.105, duration: 0.16, delay: 0.08 });
        },

        noteToggle() {
            if (!canPlayGame()) return;
            ensureAudio();
            // Tiếng bút chì chấm nhẹ lên giấy
            playFilteredNoise(gameBus, { filterType: 'bandpass', frequency: 2800, q: 2.5, gain: 0.055, duration: 0.035 });
            playTone(gameBus, { freq: 920, endFreq: 760, type: 'sine', gain: 0.03, attack: 0.002, duration: 0.03 });
        },

        erase() {
            if (!canPlayGame()) return;
            ensureAudio();
            playFilteredNoise(gameBus, { filterType: 'lowpass', frequency: 1400, q: 1.0, gain: 0.05, duration: 0.06 });
            playTone(gameBus, { freq: 320, endFreq: 200, type: 'sine', gain: 0.06, duration: 0.07 });
        },

        conflict() {
            if (!canPlayGame()) return;
            ensureAudio();
            // Tiếng cảnh báo trầm, ấm, không chói gắt
            playTone(gameBus, { freq: 210, endFreq: 165, type: 'sawtooth', gain: 0.07, duration: 0.11 });
            playTone(gameBus, { freq: 155, endFreq: 120, type: 'triangle', gain: 0.09, duration: 0.14, delay: 0.075 });
        },

        lockedCell() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 185, endFreq: 140, type: 'triangle', gain: 0.07, duration: 0.065 });
        },

        undo() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 440, endFreq: 310, type: 'triangle', gain: 0.07, duration: 0.085 });
        },

        redo() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 330, endFreq: 460, type: 'triangle', gain: 0.07, duration: 0.085 });
        },

        hint() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 587.33, type: 'sine', gain: 0.07, duration: 0.14, delay: 0 });
            playTone(gameBus, { freq: 880.00, type: 'sine', gain: 0.07, duration: 0.18, delay: 0.06 });
            playTone(gameBus, { freq: 1174.66, type: 'sine', gain: 0.045, duration: 0.22, delay: 0.12 });
        },

        completeDigit() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 659.25, type: 'triangle', gain: 0.07, duration: 0.14, delay: 0.04 });
            playTone(gameBus, { freq: 987.77, type: 'sine', gain: 0.075, duration: 0.22, delay: 0.1 });
        },

        newPuzzle() {
            if (!canPlayGame()) return;
            ensureAudio();
            [392.0, 493.88, 587.33].forEach((f, idx) => {
                playTone(gameBus, { freq: f, type: 'triangle', gain: 0.065, duration: 0.12, delay: idx * 0.04 });
            });
        },

        modeSwitch() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 480, endFreq: 560, type: 'triangle', gain: 0.06, duration: 0.06 });
        },

        simStep(isBacktrack = false) {
            if (!canPlayGame()) return;
            const nowMs = performance.now();
            if (nowMs - lastSimTickTime < 45) return; // Chống rè âm khi mô phỏng tốc độ cao
            lastSimTickTime = nowMs;
            ensureAudio();

            if (isBacktrack) {
                playTone(gameBus, { freq: 240, endFreq: 190, type: 'triangle', gain: 0.055, duration: 0.055 });
            } else {
                playTone(gameBus, { freq: 540, endFreq: 600, type: 'sine', gain: 0.045, duration: 0.045 });
            }
        },

        solveSuccess() {
            if (!canPlayGame()) return;
            ensureAudio();
            [523.25, 659.25, 783.99, 1046.50].forEach((f, idx) => {
                playTone(gameBus, { freq: f, type: 'triangle', gain: 0.08, duration: 0.22, delay: idx * 0.06 });
            });
        },

        solveDeadlock() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 311.13, type: 'triangle', gain: 0.08, duration: 0.14, delay: 0 });
            playTone(gameBus, { freq: 233.08, type: 'triangle', gain: 0.08, duration: 0.2, delay: 0.1 });
        },

        victory() {
            if (!canPlayGame()) return;
            ensureAudio();
            // Hợp âm Major 9th rải êm ái ăn mừng thắng ván
            const fanfare = [523.25, 659.25, 783.99, 987.77, 1174.66, 1046.50];
            fanfare.forEach((f, idx) => {
                const isLast = idx === fanfare.length - 1;
                playTone(gameBus, {
                    freq: f,
                    type: isLast ? 'triangle' : 'sine',
                    gain: isLast ? 0.11 : 0.075,
                    duration: isLast ? 0.55 : 0.24,
                    delay: idx * 0.075
                });
            });
        },

        gameOver() {
            if (!canPlayGame()) return;
            ensureAudio();
            // Chuỗi nốt thứ đi xuống báo thua ván khi sai đủ 3/3 lỗi
            const notes = [329.63, 311.13, 277.18, 220.00];
            notes.forEach((f, idx) => {
                const isLast = idx === notes.length - 1;
                playTone(gameBus, {
                    freq: f,
                    type: 'triangle',
                    gain: isLast ? 0.11 : 0.085,
                    duration: isLast ? 0.5 : 0.18,
                    delay: idx * 0.11
                });
            });
        },

        saveSuccess() {
            if (!canPlayGame()) return;
            ensureAudio();
            playTone(gameBus, { freq: 587.33, type: 'sine', gain: 0.075, duration: 0.12, delay: 0 });
            playTone(gameBus, { freq: 880.00, type: 'sine', gain: 0.08, duration: 0.18, delay: 0.07 });
        }
    };

    return {
        menu,
        game,

        getContext() {
            return activeContext;
        },

        setContext(ctxName) {
            if (ctxName === 'menu' || ctxName === 'game') {
                activeContext = ctxName;
            }
        },

        isMenuEnabled() {
            return menuEnabled;
        },

        isGameEnabled() {
            return gameEnabled;
        },

        setMenuEnabled(val) {
            menuEnabled = !!val;
            saveBoolPref(STORAGE_KEYS.menu, menuEnabled);
            syncBusGains();
            if (menuEnabled) {
                ensureAudio();
                playTone(menuBus, { freq: 740, endFreq: 920, type: 'sine', gain: 0.07, duration: 0.09 });
            }
        },

        setGameEnabled(val) {
            gameEnabled = !!val;
            saveBoolPref(STORAGE_KEYS.game, gameEnabled);
            syncBusGains();
            if (gameEnabled) {
                ensureAudio();
                playTone(gameBus, { freq: 523.25, type: 'triangle', gain: 0.09, duration: 0.1 });
            }
        },

        toggleMenuSound() {
            this.setMenuEnabled(!menuEnabled);
            return menuEnabled;
        },

        toggleGameSound() {
            this.setGameEnabled(!gameEnabled);
            return gameEnabled;
        },

        /** Helper dùng cho nút chung (VD: đổi Theme, mở/đóng modal) để phát đúng kênh đang hoạt động */
        playModalOpen() {
            if (activeContext === 'menu') menu.modalOpen();
            else game.modeSwitch();
        },

        playModalClose() {
            if (activeContext === 'menu') menu.modalClose();
            else game.modeSwitch();
        },

        playThemeToggle() {
            if (activeContext === 'menu') menu.themeToggle();
            else game.modeSwitch();
        }
    };
})();
