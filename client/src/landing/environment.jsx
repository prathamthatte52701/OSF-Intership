import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

// Inertial scrolling for the landing page only; destroyed on unmount.
export function useSmoothScroll() {
  const reduce = useReducedMotion();
  const lenisRef = useRef(null);
  useEffect(() => {
    if (reduce || !window.matchMedia('(hover: hover) and (pointer: fine)').matches)
      return undefined;
    let frame = 0;
    let cancelled = false;
    let lenis;
    const html = document.documentElement;
    import('lenis').then(({ default: Lenis }) => {
      if (cancelled) return;
      html.classList.add('lv-lenis');
      lenis = new Lenis({ lerp: 0.11 });
      lenisRef.current = lenis;
      const raf = (time) => {
        lenis.raf(time);
        frame = requestAnimationFrame(raf);
      };
      frame = requestAnimationFrame(raf);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      lenis?.destroy();
      lenisRef.current = null;
      html.classList.remove('lv-lenis');
    };
  }, [reduce]);

  // Delegated handler so every in-page anchor uses the same scroll.
  return (event) => {
    const link = event.target.closest?.('a[href^="#"]');
    const target = link && document.getElementById(link.getAttribute('href').slice(1));
    if (!target || !lenisRef.current) return;
    event.preventDefault();
    history.replaceState(history.state, '', link.getAttribute('href'));
    lenisRef.current.scrollTo(target, { offset: -76 });
  };
}

const vertex = `attribute vec2 position; attribute vec2 uv; varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position, 0.0, 1.0); }`;

// Flowing noise between the page background, lavender and violet.
const fragment = `precision mediump float; varying vec2 vUv; uniform float uTime;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 p = vUv * 2.4; float t = uTime * 0.09;
  float a = noise(p + vec2(t, -t) + noise(p * 1.6 - t));
  float b = noise(p * 1.3 - vec2(t * 1.4, t) + a);
  vec3 bg = vec3(0.980,0.976,1.0), lav = vec3(0.722,0.643,0.910), vio = vec3(0.537,0.451,0.773);
  vec3 col = mix(bg, lav, smoothstep(0.35, 0.85, a));
  col = mix(col, vio, smoothstep(0.55, 0.95, b) * 0.55);
  col = mix(col, bg, smoothstep(0.9, 0.15, vUv.x) * 0.9);
  col = mix(bg, col, smoothstep(0.0, 0.35, vUv.y));
  col = mix(col, bg, smoothstep(0.78, 1.0, vUv.y));
  gl_FragColor = vec4(col, 1.0);
}`;

// WebGL hero background. Anything unsupported leaves the CSS aurora underneath visible.
export function ShaderBackground() {
  const host = useRef(null);
  const reduce = useReducedMotion();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = host.current;
    if (reduce || failed || !node || window.innerWidth < 768) return undefined;
    let frame = 0;
    let cancelled = false;
    let visible = true;
    let cleanup = () => {};
    import('ogl')
      .then(({ Renderer, Program, Mesh, Triangle }) => {
        if (cancelled) return;
        let renderer;
        try {
          renderer = new Renderer({
            dpr: Math.min(window.devicePixelRatio || 1, 1.5),
            antialias: false,
            alpha: true,
          });
        } catch {
          setFailed(true);
          return;
        }
        const { gl } = renderer;
        if (!gl) {
          setFailed(true);
          return;
        }
        const program = new Program(gl, { vertex, fragment, uniforms: { uTime: { value: 0 } } });
        const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });
        node.appendChild(gl.canvas);
        // GL viewports are anchored bottom-left, so a stale one leaves a bare band at the TOP.
        // Keep the canvas stretched by CSS, drop ogl's cached viewport and redraw on every resize.
        const resize = () => {
          renderer.setSize(node.clientWidth, node.clientHeight);
          gl.canvas.style.width = '100%';
          gl.canvas.style.height = '100%';
          renderer.state.viewport.width = null;
          renderer.render({ scene: mesh });
        };
        const sizer = new ResizeObserver(resize);
        sizer.observe(node);
        let frames = 0;
        let since = 0;
        const render = (time) => {
          program.uniforms.uTime.value = time * 0.001;
          renderer.render({ scene: mesh });
          if (!since) since = time;
          frames += 1;
          // one-off frame rate check: give up on slow machines
          if (frames === 90 && 90000 / (time - since) < 24) {
            setFailed(true);
            return;
          }
          frame = requestAnimationFrame(render);
        };
        const play = () => {
          cancelAnimationFrame(frame);
          if (visible && !document.hidden) {
            frames = 0;
            since = 0;
            frame = requestAnimationFrame(render);
          }
        };
        const observer = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          play();
        });
        observer.observe(node);
        document.addEventListener('visibilitychange', play);
        cleanup = () => {
          observer.disconnect();
          sizer.disconnect();
          document.removeEventListener('visibilitychange', play);
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          gl.canvas.remove();
        };
        play();
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      cleanup();
    };
  }, [reduce, failed]);

  return <div ref={host} className="lv-shader" aria-hidden="true" />;
}

export async function burstConfetti(event) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = event.currentTarget.getBoundingClientRect();
  const origin = {
    x: (r.left + r.width / 2) / window.innerWidth,
    y: (r.top + r.height / 2) / window.innerHeight,
  };
  const { default: confetti } = await import('canvas-confetti');
  confetti({
    particleCount: 90,
    spread: 75,
    startVelocity: 38,
    origin,
    colors: ['#B8A4E8', '#8973C5', '#FFFFFF'],
  });
}

// Small ring trailing the mouse. The native cursor is never hidden.
export function CursorRing() {
  const ring = useRef(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const node = ring.current;
    if (reduce || !node || !window.matchMedia('(hover: hover) and (pointer: fine)').matches)
      return undefined;
    let x = 0;
    let y = 0;
    let cx = 0;
    let cy = 0;
    let frame = 0;
    const follow = () => {
      cx += (x - cx) * 0.2;
      cy += (y - cy) * 0.2;
      node.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      frame = Math.abs(x - cx) + Math.abs(y - cy) > 0.3 ? requestAnimationFrame(follow) : 0;
    };
    const move = (e) => {
      x = e.clientX;
      y = e.clientY;
      node.classList.add('is-on');
      node.classList.toggle('is-big', !!e.target.closest?.('a, button'));
      if (!frame) frame = requestAnimationFrame(follow);
    };
    const leave = () => node.classList.remove('is-on');
    window.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, [reduce]);
  return <div ref={ring} className="lv-cursor" aria-hidden="true" />;
}
