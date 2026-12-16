import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import gsap from 'gsap';

/**
 * Route transition.
 *
 * On every route change the container that holds the routed pages
 * fades in, slides up and blurs out. Combined with the Lenis smooth
 * scroll wrapper (SmoothScroll), each navigation restarts at the top
 * of the page and the new page animates into place.
 *
 * The animation is skipped when the visitor prefers reduced motion.
 */
const RouteTransition = ({ children }) => {
    const location = useLocation();
    const ref = useRef(null);

    useEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

        const ctx = gsap.context(() => {
            gsap.fromTo(
                el,
                { opacity: 0, y: 32, filter: 'blur(6px)' },
                { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.55, ease: 'power3.out' }
            );
        }, el);
        return () => ctx.revert();
    }, [location.pathname]);

    return <div ref={ref}>{children}</div>;
};

export default RouteTransition;
