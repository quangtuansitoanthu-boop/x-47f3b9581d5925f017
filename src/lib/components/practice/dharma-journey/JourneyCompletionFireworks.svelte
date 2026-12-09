<script lang="ts">
  import { onMount } from 'svelte';
  import { pickSafeFireworkTarget, type ExclusionRect } from '$lib/domain/dharma-journey/fireworks-bounds';

  type Pt = { x: number; y: number };
  type Rocket = { x: number; y: number; vx: number; vy: number; age: number; dur: number; gold: boolean; color: string; trail: Pt[] };
  type Particle = {
    kind: 'ribbon' | 'foil' | 'star'; x: number; y: number; vx: number; vy: number; alpha: number; decay: number; color: string;
    width?: number; trail?: Pt[]; phase?: number; w?: number; h?: number; rot?: number; rotSpeed?: number; spin?: number; spinSpeed?: number; size?: number; twinkle?: number;
  };

  let canvasEl: HTMLCanvasElement;

  onMount(() => {
    const ctx = canvasEl?.getContext('2d');
    if (!canvasEl || !ctx || !document.body) return;

    // Portal to document.body so position:fixed covers the full viewport while scrolling
    document.body.appendChild(canvasEl);

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    let rafId = 0, lastTime = 0, nextLaunchIn = 0.2, lastScrollBurst = 0, width = 1, height = 1, isDark = false;
    let golds: string[] = ['gold'], rainbow: string[] = ['gold'], glintCore = 'gold';
    const isLowEnd = () => document.documentElement.dataset.lowEnd === 'true';
    const maxParticles = () => (isLowEnd() ? 96 : 260);
    const rockets: Rocket[] = [], particles: Particle[] = [];

    const syncPalette = () => {
      const root = document.documentElement;
      const st = getComputedStyle(root);
      const pick = (keys: string[]) => keys.map((k) => st.getPropertyValue(k).trim()).filter(Boolean);
      isDark = root.getAttribute('data-theme') === 'dark';
      const g = pick(['--practice-coin-gold', '--gold2', '--gold', '--wave-intuitive']);
      const r = pick(['--wave-physical', '--library-popular-ink', '--practice-coin-gold', '--wave-spiritual', '--bio-end', '--wave-intellectual', '--practice-flower-icon', '--wave-aesthetic']);
      golds = g.length ? g : ['gold'];
      rainbow = r.length ? r : golds;
      glintCore = st.getPropertyValue('--practice-coin-glint').trim() || st.getPropertyValue('--video-ink').trim() || golds[0];
    };

    const resize = () => {
      width = Math.max(1, window.visualViewport?.width ?? window.innerWidth);
      height = Math.max(1, window.visualViewport?.height ?? window.innerHeight);
      const dpr = isLowEnd() ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      canvasEl.width = Math.round(width * dpr); canvasEl.height = Math.round(height * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const pickGold = () => golds[Math.floor(Math.random() * golds.length)];
    const pickRain = (idx?: number) => rainbow[(idx ?? Math.floor(Math.random() * rainbow.length)) % rainbow.length];

    const drawStar = (cx: number, cy: number, r: number, rot: number, fill: string, alpha: number) => {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      if (!isLowEnd()) { ctx.shadowColor = fill; ctx.shadowBlur = isDark ? 8 : 4; }
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (Math.PI / 4) * i, rad = i % 2 === 0 ? r : r * 0.28;
        i === 0 ? ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad) : ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath(); ctx.fill(); ctx.restore();
    };

    const drawTrail = (pts: Pt[], color: string, baseW: number, alpha: number) => {
      ctx.save(); ctx.lineCap = 'round';
      for (let t = 1; t < pts.length; t += 1) {
        const f = t / pts.length;
        ctx.beginPath(); ctx.moveTo(pts[t - 1].x, pts[t - 1].y); ctx.lineTo(pts[t].x, pts[t].y);
        ctx.strokeStyle = color; ctx.lineWidth = baseW * f; ctx.globalAlpha = Math.max(0, alpha * f); ctx.stroke();
      }
      ctx.restore();
    };

    const getPortraitRect = (): ExclusionRect | null => {
      const rect = document.querySelector('.journey-completion-art img')?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    };

    const launchRocket = (fx?: number, fy?: number) => {
      const pr = getPortraitRect();
      const target = pickSafeFireworkTarget(width, height, pr, Math.random, { fx, fy });
      if (!target) return;
      const tx = target.x, ty = target.y;
      let sx = tx + (Math.random() - 0.5) * 64;
      const sy = height + 10;
      if (pr && ty < pr.top + pr.height) {
        if (tx < pr.left) sx = Math.min(sx, pr.left - 12);
        else if (tx > pr.left + pr.width) sx = Math.max(sx, pr.left + pr.width + 12);
      }
      const dur = 0.36 + Math.random() * 0.2;
      const gold = Math.random() < 0.42;
      rockets.push({ x: sx, y: sy, vx: (tx - sx) / dur, vy: (ty - sy) / dur, age: 0, dur, gold, color: gold ? pickGold() : pickRain(), trail: [] });
    };

    const burstTinsel = (x: number, y: number, gold: boolean) => {
      const cap = maxParticles();
      if (particles.length > cap) particles.splice(0, particles.length - cap + 36);
      const off = Math.floor(Math.random() * rainbow.length);
      for (let i = 0; i < 16; i += 1) {
        const a = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.18, sp = 86 + Math.random() * 98;
        particles.push({ kind: 'ribbon', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, alpha: 1, decay: 0.72 + Math.random() * 0.4, color: (gold ? i % 3 !== 0 : i % 2 === 0) ? pickGold() : pickRain(off + i), width: 1.6 + Math.random() * 1.1, trail: [{ x, y }], phase: Math.random() * Math.PI * 2 });
      }
      for (let i = 0; i < 12; i += 1) {
        const a = Math.random() * Math.PI * 2, sp = 46 + Math.random() * 82;
        particles.push({ kind: 'foil', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 14, alpha: 1, decay: 0.54 + Math.random() * 0.34, color: i % 2 === 0 ? pickGold() : pickRain(i), w: 5.2 + Math.random() * 2.8, h: 2.1 + Math.random() * 1.2, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 7, spin: Math.random() * Math.PI * 2, spinSpeed: 8 + Math.random() * 8 });
      }
      for (let i = 0; i < 6; i += 1) {
        const a = (Math.PI * 2 * i) / 6 + Math.random() * 0.35, sp = 30 + Math.random() * 48;
        particles.push({ kind: 'star', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, alpha: 1, decay: 0.88 + Math.random() * 0.42, color: i % 2 === 0 ? glintCore : pickRain(off + i), size: 4.8 + Math.random() * 3.6, rot: Math.random() * Math.PI, twinkle: Math.random() * Math.PI * 2 });
      }
    };

    const frame = (now: number) => {
      if (reducedMotion || document.hidden) { rafId = 0; return; }
      if (isLowEnd() && lastTime && (now - lastTime) < 30) { rafId = requestAnimationFrame(frame); return; }
      const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
      lastTime = now;
      nextLaunchIn -= dt;
      if (nextLaunchIn <= 0) {
        launchRocket();
        if (Math.random() < 0.4) launchRocket();
        nextLaunchIn = 0.4 + Math.random() * 0.32;
      }
      ctx.clearRect(0, 0, width, height);
      for (let i = rockets.length - 1; i >= 0; i -= 1) {
        const r = rockets[i];
        r.trail.push({ x: r.x, y: r.y }); if (r.trail.length > 8) r.trail.shift();
        r.x += r.vx * dt; r.y += r.vy * dt; r.age += dt;
        drawTrail(r.trail, r.color, 1.9, 0.72);
        drawStar(r.x, r.y, 4.4, r.age * 8, isDark ? glintCore : r.color, 0.95);
        if (r.age >= r.dur) { burstTinsel(r.x, r.y, r.gold); rockets.splice(i, 1); }
      }
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.alpha -= p.decay * dt;
        if (p.alpha <= 0.02) { particles.splice(i, 1); continue; }
        if (p.kind === 'ribbon' && p.trail) {
          p.vx *= Math.pow(0.26, dt); p.vy = p.vy * Math.pow(0.28, dt) + 56 * dt;
          p.x += p.vx * dt; p.y += p.vy * dt; p.phase = (p.phase ?? 0) + 14 * dt;
          p.trail.push({ x: p.x, y: p.y }); if (p.trail.length > 9) p.trail.shift();
          const sh = 0.65 + 0.35 * Math.sin(p.phase);
          drawTrail(p.trail, p.color, p.width ?? 1.8, p.alpha * sh);
          ctx.save(); ctx.globalAlpha = Math.max(0, p.alpha * sh); ctx.fillStyle = glintCore;
          ctx.beginPath(); ctx.arc(p.x, p.y, (p.width ?? 1.8) * 0.72, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        } else if (p.kind === 'foil') {
          p.vx *= Math.pow(0.35, dt); p.vy = p.vy * Math.pow(0.45, dt) + 40 * dt;
          p.spin = (p.spin ?? 0) + (p.spinSpeed ?? 10) * dt; p.rot = (p.rot ?? 0) + (p.rotSpeed ?? 4) * dt;
          p.x += p.vx * dt + Math.sin(p.spin) * 14 * dt; p.y += p.vy * dt;
          const flip = Math.cos(p.spin), glint = Math.abs(flip) > 0.86;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.max(0.18, Math.abs(flip)));
          ctx.globalAlpha = Math.max(0, p.alpha * (glint ? 1 : 0.86)); ctx.fillStyle = glint ? glintCore : p.color;
          if (!isLowEnd()) { ctx.shadowColor = p.color; ctx.shadowBlur = glint ? 7 : 3; }
          ctx.fillRect(-(p.w ?? 5) / 2, -(p.h ?? 2.4) / 2, p.w ?? 5, p.h ?? 2.4); ctx.restore();
        } else {
          p.vx *= Math.pow(0.22, dt); p.vy = p.vy * Math.pow(0.22, dt) + 18 * dt;
          p.x += p.vx * dt; p.y += p.vy * dt; p.twinkle = (p.twinkle ?? 0) + 12 * dt;
          drawStar(p.x, p.y, (p.size ?? 5) * (0.65 + 0.45 * Math.abs(Math.sin(p.twinkle))), (p.rot ?? 0) + p.twinkle * 0.15, p.color, Math.max(0, p.alpha));
        }
      }
      const pr = getPortraitRect();
      if (pr) ctx.clearRect(pr.left - 4, pr.top - 4, pr.width + 8, pr.height + 8);
      rafId = requestAnimationFrame(frame);
    };

    const start = () => {
      if (reducedMotion || document.hidden) return;
      resize(); lastTime = 0; nextLaunchIn = 0.2;
      launchRocket(0.2, 0.22); launchRocket(0.8, 0.26); launchRocket(0.5, 0.16);
      if (!rafId) rafId = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      rockets.length = 0; particles.length = 0; ctx.clearRect(0, 0, width, height);
    };
    const onScroll = () => {
      if (reducedMotion || document.hidden) return;
      const now = performance.now();
      if (now - lastScrollBurst < 260) return;
      lastScrollBurst = now;
      launchRocket(0.12 + Math.random() * 0.76, 0.15 + Math.random() * 0.58);
      if (!rafId) { lastTime = 0; rafId = requestAnimationFrame(frame); }
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const onMotion = (e: MediaQueryListEvent) => { reducedMotion = e.matches; reducedMotion ? stop() : start(); };
    const mo = typeof MutationObserver === 'function' ? new MutationObserver(syncPalette) : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-app-palette'] });
    window.addEventListener('resize', resize); window.visualViewport?.addEventListener('resize', resize);
    window.addEventListener('scroll', onScroll, { passive: true }); document.addEventListener('visibilitychange', onVisibility);
    motionQuery.addEventListener?.('change', onMotion); syncPalette(); start();

    return () => {
      stop(); mo?.disconnect();
      window.removeEventListener('resize', resize); window.visualViewport?.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', onVisibility);
      motionQuery.removeEventListener?.('change', onMotion); canvasEl.remove();
    };
  });
</script>
<canvas bind:this={canvasEl} class="journey-completion-fireworks" aria-hidden="true"></canvas>
