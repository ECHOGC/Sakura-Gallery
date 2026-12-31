import { useEffect } from 'react'

export default function SakuraEffect({ config, paused }) {
    useEffect(() => {
        const canvas = document.getElementById('sakura-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (paused) return;
        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let w = canvas.width = window.innerWidth;
        let h = canvas.height = window.innerHeight;

        const type = config.sakuraType || 'realistic';
        const speed = config.sakuraSpeed || 1.0;

        const petalImg = new Image();
        const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 35"><defs><linearGradient id="g" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#ffb7c5" /><stop offset="100%" stop-color="#ffe6eb" /></linearGradient></defs><path fill="url(#g)" d="M15,35 C5,25 0,15 2,8 C4,1 12,0 15,5 C18,0 26,1 28,8 C30,15 25,25 15,35 Z" /></svg>`;
        petalImg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr);

        const count = Math.round((type === 'snow' ? 80 : 45) * Math.min(1, Math.max(.35, w * h / 1250000)));
        const petals = Array.from({length: count}).map(() => ({
            x: Math.random() * w, y: Math.random() * h - h, s: Math.random() * 0.4 + 0.25, r: Math.random() * 360, vx: (Math.random() * 1.5 - 0.5) * speed, vy: (Math.random() * 1.2 + 0.8) * speed, rx: (Math.random() * 2 - 1) * speed, flip: Math.random() * Math.PI * 2, flipSpeed: (Math.random() * 0.05 + 0.02) * speed, sway: Math.random() * Math.PI * 2, swaySpeed: (Math.random() * 0.03 + 0.01) * speed
        }));

        let frame, last = 0, ready = type !== 'realistic';
        const draw = now => {
            frame = requestAnimationFrame(draw);
            if (last && now - last < 15) return;
            // Integrate elapsed time rather than advancing once per display refresh.
            const dt = last ? Math.min(3, (now - last) * .06) : 1;
            last = now;
            ctx.clearRect(0, 0, w, h);
            petals.forEach(p => {
                p.x += (p.vx + Math.sin(p.sway) * 1.5 * speed) * dt;
                p.y += p.vy * dt;
                p.r += p.rx * dt;
                p.flip += p.flipSpeed * dt;
                p.sway += p.swaySpeed * dt;
                if(p.y > h + 35) { p.y = -35; p.x = Math.random() * w; }
                if(p.x > w + 35) p.x = -35; else if(p.x < -35) p.x = w + 35;
                ctx.save(); ctx.translate(p.x, p.y);
                if (type === 'realistic') {
                    ctx.rotate(p.r * Math.PI / 180); ctx.scale(Math.sin(p.flip), 1); ctx.shadowBlur = 6 * p.s; ctx.shadowColor = 'rgba(255, 183, 197, 0.8)'; ctx.globalAlpha = 0.85; ctx.drawImage(petalImg, -15 * p.s, -17.5 * p.s, 30 * p.s, 35 * p.s);
                } else if (type === 'simple') {
                    ctx.rotate(p.r * Math.PI / 180); ctx.scale(Math.sin(p.flip), 1); ctx.beginPath(); ctx.ellipse(0, 0, 8 * p.s, 14 * p.s, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255, 183, 197, 0.8)'; ctx.fill();
                } else if (type === 'snow') {
                    ctx.beginPath(); ctx.arc(0, 0, 3 * p.s, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'; ctx.shadowBlur = 8 * p.s; ctx.shadowColor = 'rgba(255, 255, 255, 1)'; ctx.fill();
                }
                ctx.restore();
            });
        };
        function sync() {
            cancelAnimationFrame(frame);
            last = 0;
            if (!document.hidden && !motion.matches && ready) frame = requestAnimationFrame(draw);
            else ctx.clearRect(0, 0, w, h);
        }
        petalImg.onload = () => { ready = true; sync(); };
        document.addEventListener('visibilitychange', sync);
        motion.addEventListener('change', sync);
        sync();

        const handleResize = () => { w = canvas.width = window.innerWidth; h = canvas.height = window.innerHeight; };
        window.addEventListener('resize', handleResize);
        return () => {
            petalImg.onload = null;
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', handleResize);
            document.removeEventListener('visibilitychange', sync);
            motion.removeEventListener('change', sync);
        };
    }, [config.sakuraSpeed, config.sakuraType, paused]);
    return <canvas aria-hidden="true" id="sakura-canvas" className="fixed inset-0 pointer-events-none z-[5]"></canvas>;
}
