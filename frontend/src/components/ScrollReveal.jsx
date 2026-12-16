import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/**
 * Scroll reveal for elements marked with the `data-gsap-reveal` attribute.
 *
 * Each marked element starts hidden (opacity 0, translated down 48px)
 * and GSAP's ScrollTrigger fades it in the first time it enters the
 * viewport. The effect re-runs on route change because route changes
 * re-render the page DOM; clean-up kills the tweens and triggers.
 */
const ScrollReveal = () => {
    const location = useLocation();

    useEffect(() => {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduceMotion) return undefined;

        const els = Array.from(document.querySelectorAll('[data-gsap-reveal]'));
        if (!els.length) return undefined;

        const items = gsap.utils.toArray(els);
        items.forEach((el) => {
            gsap.fromTo(
                el,
                { opacity: 0, y: 48 },
                {
                    opacity: 1,
                    y: 0,
                    duration: 0.7,
                    ease: 'power3.out',
                    scrollTrigger: { trigger: el, start: 'top 88%', once: true },
                }
            );
        });

        return () => {
            items.forEach((el) => gsap.killTweensOf(el));
            ScrollTrigger.getAll().forEach((t) => {
                if (t.trigger && items.includes(t.trigger)) t.kill();
            });
        };
    }, [location.pathname]);

    return null;
};

export default ScrollReveal;
