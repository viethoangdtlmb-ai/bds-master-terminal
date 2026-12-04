document.addEventListener('DOMContentLoaded', () => {
    const appContainer = document.getElementById('appContainer');
    const sidebar = document.getElementById('appSidebar');
    const navItems = document.querySelectorAll('.nav-item');
    const loadingOverlay = document.getElementById('loading-overlay');
    const mobileDockTrigger = document.getElementById('mobileDockTrigger');
    const mobileDockClose = document.getElementById('mobileDockClose');
    const desktopSidebarToggle = document.getElementById('desktopSidebarToggle');
    const desktopSidebarExpand = document.getElementById('desktopSidebarExpand');

    const mobileMq = window.matchMedia('(max-width: 768px), (max-height: 500px)');
    const STORAGE_KEY_COLLAPSE = 'super_app_desktop_sidebar_collapsed';

    let activeRequestId = 0;
    let loadFallbackTimer = null;
    let dockAutoHideTimer = null;

    // ===== LOADING OVERLAY (WITH RACE-CONDITION & TIMEOUT GUARD) =====
    function showLoading() {
        if (loadFallbackTimer) clearTimeout(loadFallbackTimer);
        loadingOverlay.classList.remove('hidden');
        const reqId = ++activeRequestId;
        loadFallbackTimer = setTimeout(() => {
            if (reqId === activeRequestId) {
                loadingOverlay.classList.add('hidden');
            }
        }, 6000);
        return reqId;
    }

    function hideLoading(reqId) {
        if (reqId !== undefined && reqId !== activeRequestId) return;
        if (loadFallbackTimer) {
            clearTimeout(loadFallbackTimer);
            loadFallbackTimer = null;
        }
        setTimeout(() => {
            if (reqId === undefined || reqId === activeRequestId) {
                loadingOverlay.classList.add('hidden');
            }
        }, 150);
    }

    // Initial app load
    const initialFrame = document.querySelector('.app-frame.active');
    const initialReqId = showLoading();
    if (initialFrame) {
        initialFrame.addEventListener('load', () => {
            hideLoading(initialReqId);
            attachIframeScroll(initialFrame);
        }, { once: true });
        initialFrame.addEventListener('error', () => hideLoading(initialReqId), { once: true });
    }
    window.addEventListener('load', () => hideLoading(initialReqId), { once: true });

    // ===== MOBILE FLOATING DOCK (HYBRID AUTO-HIDE) =====
    function clearDockTimer() {
        if (dockAutoHideTimer) {
            clearTimeout(dockAutoHideTimer);
            dockAutoHideTimer = null;
        }
    }

    function hideDock() {
        if (!mobileMq.matches) return;
        clearDockTimer();
        sidebar.classList.add('dock-hidden');
        mobileDockTrigger.classList.add('visible');
        mobileDockTrigger.setAttribute('aria-expanded', 'false');
    }

    function showDock(autoHideMs = 0) {
        if (!mobileMq.matches) return;
        clearDockTimer();
        sidebar.classList.remove('dock-hidden');
        mobileDockTrigger.classList.remove('visible');
        mobileDockTrigger.setAttribute('aria-expanded', 'true');
        if (autoHideMs > 0) {
            dockAutoHideTimer = setTimeout(hideDock, autoHideMs);
        }
    }

    function syncResponsiveDock() {
        clearDockTimer();
        if (mobileMq.matches) {
            // Show dock briefly on mobile entry, then auto-hide to give 100% screen space
            showDock(3500);
        } else {
            sidebar.classList.remove('dock-hidden');
            mobileDockTrigger.classList.remove('visible');
            mobileDockTrigger.setAttribute('aria-expanded', 'false');
        }
    }

    mobileDockTrigger.addEventListener('click', () => showDock(5000));
    mobileDockClose.addEventListener('click', hideDock);

    if (typeof mobileMq.addEventListener === 'function') {
        mobileMq.addEventListener('change', syncResponsiveDock);
    } else if (typeof mobileMq.addListener === 'function') {
        mobileMq.addListener(syncResponsiveDock);
    }
    syncResponsiveDock();

    // Scroll-aware auto-hide inside same-origin iframes (silently ignored on file://)
    function attachIframeScroll(iframe) {
        if (!iframe || iframe.dataset.scrollBound === '1') return;
        try {
            const win = iframe.contentWindow;
            if (!win || !win.document) return;
            iframe.dataset.scrollBound = '1';

            let lastY = win.scrollY || 0;
            let ticking = false;

            win.addEventListener('scroll', () => {
                if (!mobileMq.matches || ticking) return;
                ticking = true;
                win.requestAnimationFrame(() => {
                    const currentY = win.scrollY || 0;
                    const delta = currentY - lastY;
                    if (delta > 24 && currentY > 40) {
                        hideDock();
                    } else if (delta < -16) {
                        showDock(4000);
                    }
                    lastY = currentY;
                    ticking = false;
                });
            }, { passive: true });
        } catch (_) {
            // Expected on file:// or cross-origin frames; Floating Pill handles toggling cleanly
        }
    }

    // ===== DESKTOP SIDEBAR COLLAPSE =====
    function setDesktopCollapsed(collapsed) {
        appContainer.classList.toggle('sidebar-collapsed', collapsed);
        try {
            localStorage.setItem(STORAGE_KEY_COLLAPSE, collapsed ? '1' : '0');
        } catch (_) {
            // Ignore storage errors in private mode
        }
    }

    try {
        if (localStorage.getItem(STORAGE_KEY_COLLAPSE) === '1') {
            appContainer.classList.add('sidebar-collapsed');
        }
    } catch (_) {
        // Ignore storage errors
    }

    if (desktopSidebarToggle) {
        desktopSidebarToggle.addEventListener('click', () => setDesktopCollapsed(true));
    }
    if (desktopSidebarExpand) {
        desktopSidebarExpand.addEventListener('click', () => setDesktopCollapsed(false));
    }

    // ===== TAB NAVIGATION & LAZY LOADING =====
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetId = item.getAttribute('data-target');
            const targetIframe = document.getElementById(targetId);
            if (!targetIframe) return;

            if (item.classList.contains('active')) {
                if (mobileMq.matches) hideDock();
                return;
            }

            const prevActive = document.querySelector('.nav-item.active');
            if (prevActive) {
                prevActive.classList.remove('active');
                prevActive.removeAttribute('aria-current');
            }
            item.classList.add('active');
            item.setAttribute('aria-current', 'page');

            const currentActiveIframe = document.querySelector('.app-frame.active');
            if (currentActiveIframe) {
                currentActiveIframe.classList.remove('active');
            }

            const dataSrc = targetIframe.getAttribute('data-src');
            if (dataSrc) {
                const reqId = showLoading();
                targetIframe.src = dataSrc;
                targetIframe.removeAttribute('data-src');

                targetIframe.addEventListener('load', () => {
                    hideLoading(reqId);
                    attachIframeScroll(targetIframe);
                }, { once: true });
                targetIframe.addEventListener('error', () => hideLoading(reqId), { once: true });
            } else {
                hideLoading();
                attachIframeScroll(targetIframe);
            }

            targetIframe.classList.add('active');

            if (mobileMq.matches) {
                clearDockTimer();
                dockAutoHideTimer = setTimeout(hideDock, 350);
            }
        });
    });
});
