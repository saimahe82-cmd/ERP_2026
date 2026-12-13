import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ReactLenis } from 'lenis/react';
import 'lenis/dist/lenis.css';

/**
 * Smooth scrolling for the marketing surfaces of the ERP.
 *
 * Lenis is intentionally disabled when the visitor asks for reduced motion,
 * and we reset the scroll position on route changes so panel navigation
 * always starts at the top of the page.
 */
const SmoothScroll = ({ children }) => {
    const [reduceMotion, setReduceMotion] = useState(false);
    const location = useLocation();

    useEffect(() => {
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        const sync = () => setReduceMotion(media.matches);
        sync();
        media.addEventListener?.('change', sync);
        return () => media.removeEventListener?.('change', sync);
    }, []);

    useEffect(() => {
        if (reduceMotion) return;
        // Let Lenis settle after the new route has painted.
        const id = window.requestAnimationFrame(() => {
            window.scrollTo(0, 0);
        });
        return () => window.cancelAnimationFrame(id);
    }, [location.pathname, reduceMotion]);

    if (reduceMotion) return children;

    return (
        <ReactLenis
            root
            options={{
                lerp: 0.09,
                duration: 1.1,
                smoothWheel: true,
                wheelMultiplier: 0.9,
                touchMultiplier: 1.4,
                // Dialogs own their scrolling. Without this Lenis swallows the
                // wheel gesture over a modal and moves the page behind it, so a
                // long approval form cannot be scrolled.
                prevent: (node) =>
                    node instanceof HTMLElement &&
                    (node.classList.contains('modal-overlay') || node.classList.contains('modal')),
            }}
        >
            {children}
        </ReactLenis>
    );
};

export default SmoothScroll;
