import { useEffect, useRef } from 'react';

/**
 * Keeps screen content up to date without a manual page refresh.
 *
 * - Refetches when the tab/window becomes visible again (alt-tab, refocus,
 *   returning to the browser) — this is what people normally do an F5 for.
 * - Refetches on a fixed interval so changes made elsewhere (another user
 *   approving/rejecting a request) show up on their own.
 *
 * It never runs while the tab is hidden (background tabs cost nothing) and
 * never runs more than once every `minGapMs`, so the focus event and the
 * interval firing close together can't cause request bursts.
 *
 *   useAutoRefresh(loadData, 60000);
 */
export default function useAutoRefresh(callback, intervalMs = 60000, minGapMs = 5000) {
    const callbackRef = useRef(callback);
    const lastRunRef = useRef(0);

    // Always call the latest callback without re-subscribing the listeners.
    useEffect(() => {
        callbackRef.current = callback;
    }, [callback]);

    useEffect(() => {
        const refresh = () => {
            if (typeof document !== 'undefined' && document.hidden) return;

            const now = Date.now();
            if (now - lastRunRef.current < minGapMs) return;
            lastRunRef.current = now;

            try {
                Promise.resolve(callbackRef.current && callbackRef.current()).catch(() => {
                    // Refreshes are best-effort: a failed poll must never break
                    // the screen or spam the console. The next tick retries.
                });
            } catch {
                // Same: ignore transient refresh failures.
            }
        };

        const onVisibilityChange = () => {
            if (!document.hidden) refresh();
        };

        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('focus', refresh);
        const timer = setInterval(refresh, intervalMs);

        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('focus', refresh);
            clearInterval(timer);
        };
    }, [intervalMs, minGapMs]);
}
