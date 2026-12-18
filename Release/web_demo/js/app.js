/**
 * App Bootstrap — Khởi tạo ứng dụng, Modal Hướng dẫn & Phím tắt bàn phím.
 */

function initApp() {
    initThemeAndSoundUI();
    ensureDefaultUserSetup();
    updateSavedBoardsBadge();
    updateActiveUserLabels();
    updateSolverComposerUI();

    const hasSavedGame = loadGameStateFromLocalStorage();
    if (!hasSavedGame) {
        loadRandomPuzzle('easy', true);
    }

    syncVariantButtons(currentGraph.variant);
    updateMenuResumeChip(hasSavedGame);
    stopTimer();
    showMainMenu(true);
}

// --- Guide Modal ---
function openGuideModal(defaultTab = 'classic') {
    setModalVisible('guide-modal', true);
    switchGuideTab(defaultTab, true);
}

function closeGuideModal() {
    setModalVisible('guide-modal', false);
}

function switchGuideTab(tab, silent = false) {
    if (!silent) {
        SoundManager.getContext() === 'menu' ? SoundManager.menu.click() : SoundManager.game.modeSwitch();
    }
    ['classic', 'algo', 'shortcuts'].forEach(t => {
        document.getElementById(`guide-tab-${t}`)?.classList.toggle('active', t === tab);
        const content = document.getElementById(`guide-content-${t}`);
        if (content) content.style.display = t === tab ? 'block' : 'none';
    });
}

// --- Global Event Listeners ---
document.addEventListener('click', event => {
    if (!event.target.closest('.sound-control-wrap')) {
        closeSoundPopovers();
    }
});

window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeSoundPopovers();
        if (document.querySelector(".modal-overlay[style*='display: flex']")) {
            closeAllModals();
        }
        return;
    }

    // Bỏ qua phím tắt bàn cờ nếu đang mở modal, đã thua ván, đang ở Main Menu hoặc đang gõ input
    if (document.querySelector(".modal-overlay[style*='display: flex']")) return;
    const menuEl = document.getElementById('main-menu-screen');
    if (menuEl && !menuEl.classList.contains('hidden')) return;
    if (isGameOver && !isCustomCreationMode) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (selectedVertex === null) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            handleCellClick(0);
        }
        return;
    }

    const [r, c] = currentGraph.indexToCoords(selectedVertex);
    const N = currentGraph.size;

    if (e.key >= '1' && e.key <= '9') {
        const num = parseInt(e.key, 10);
        if (num <= N) handleNumberInput(num);
    } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        handleErase();
    } else if (!isCustomCreationMode && (e.key === ' ' || e.code === 'Space')) {
        e.preventDefault();
        toggleNotesMode();
    } else if (!isCustomCreationMode && (e.key === 'x' || e.key === 'X')) {
        e.preventDefault();
        toggleXRayMode();
    } else if (!isCustomCreationMode && e.ctrlKey && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        triggerUndo();
    } else if (!isCustomCreationMode && e.ctrlKey && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        triggerRedo();
    } else if (!isCustomCreationMode && (e.key === 'h' || e.key === 'H')) {
        triggerPedagogicalHint();
    } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        if (r > 0) handleCellClick(currentGraph.coordsToIndex(r - 1, c));
    } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        if (r < N - 1) handleCellClick(currentGraph.coordsToIndex(r + 1, c));
    } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        if (c > 0) handleCellClick(currentGraph.coordsToIndex(r, c - 1));
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        if (c < N - 1) handleCellClick(currentGraph.coordsToIndex(r, c + 1));
    }
});

window.addEventListener('DOMContentLoaded', initApp);

window.addEventListener('beforeunload', () => {
    if (!isCustomCreationMode) saveGameStateToLocalStorage();
});
