import { useEffect, useRef, useState } from 'react';

export function useFullscreen() {
    const ref = useRef<HTMLDivElement>(null);
    const [full, setFull] = useState(false);

    useEffect(() => {
        const sync = () => setFull(document.fullscreenElement === ref.current);
        const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !document.fullscreenElement && setFull(false);
        document.addEventListener('fullscreenchange', sync);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('fullscreenchange', sync);
            document.removeEventListener('keydown', onKey);
        };
    }, []);

    useEffect(() => {
        document.documentElement.classList.toggle('kx-max', full);
        return () => document.documentElement.classList.remove('kx-max');
    }, [full]);

    const toggle = () => {
        const el = ref.current;
        if (!el) return;
        if (document.fullscreenElement) void document.exitFullscreen();
        else if (full) setFull(false);
        else if (el.requestFullscreen) el.requestFullscreen().catch(() => setFull(true));
        else setFull(true);
    };

    return { ref, full, toggle };
}
