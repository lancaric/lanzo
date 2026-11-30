import { useEffect, useRef, useState } from "react";
import type { HeroScene } from "../../three/hero-scene";
export function HeroArtwork({
  alt,
  nodes,
  motion,
}: {
  alt: string;
  nodes: string[][];
  motion: { pause: string; resume: string };
}) {
  const frame = useRef<HTMLElement>(null);
  const scene = useRef<HeroScene | null>(null);
  const pausePreference = useRef(false);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const host = frame.current;
    if (!host || !window.IntersectionObserver || !window.ResizeObserver) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const small = matchMedia("(max-width: 55.999rem)");
    let intersecting = false,
      closed = false,
      loading = false,
      failed = false;
    let recoverOnReturn = false;
    let recovered = false;
    const visible = () => intersecting && !document.hidden;
    function release() {
      scene.current?.dispose();
      scene.current = null;
      setLive(false);
    }
    function fallback(reason?: "slow" | "context" | "render") {
      failed = true;
      recoverOnReturn = reason === "context" && !recovered;
      release();
    }
    async function update() {
      if (closed || !host) return;
      if (failed) {
        if (recoverOnReturn && !visible()) {
          failed = false;
          recovered = true;
          recoverOnReturn = false;
        }
        return;
      }
      if (reduced.matches) {
        release();
        return;
      }
      if (scene.current) {
        scene.current.setVisible(visible());
        return;
      }
      if (!visible() || loading) return;
      loading = true;
      try {
        await host
          .querySelector("img")
          ?.decode()
          .catch(() => {});
        if (closed || reduced.matches || !visible()) return;
        const { mountHero } = await import("../../three/hero-scene");
        if (closed || reduced.matches || !visible()) return;
        scene.current = mountHero(
          host,
          small.matches || navigator.hardwareConcurrency <= 4,
          fallback,
        );
        scene.current.setPaused(pausePreference.current);
        setLive(true);
      } catch {
        if (!closed) fallback();
      } finally {
        loading = false;
      }
    }
    function reframe() {
      release();
      void update();
    }
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting;
      void update();
    });
    observer.observe(host);
    reduced.addEventListener("change", update);
    small.addEventListener("change", reframe);
    document.addEventListener("visibilitychange", update);
    return () => {
      closed = true;
      observer.disconnect();
      reduced.removeEventListener("change", update);
      small.removeEventListener("change", reframe);
      document.removeEventListener("visibilitychange", update);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  return (
    <figure
      ref={frame}
      className="hero-artwork"
      data-hero-presentation={live ? "live" : "static"}
    >
      <img
        src="/media/hero.webp"
        srcSet="/media/hero-small.webp 680w, /media/hero.webp 1280w"
        sizes="(max-width: 895px) 100vw, (max-width: 1480px) 61vw, 900px"
        width="1280"
        height="720"
        alt={alt}
        fetchPriority="high"
      />
      <figcaption>
        <svg
          className="hero-artwork__leaders"
          aria-hidden="true"
          focusable="false"
        >
          {nodes.map(([name]) => (
            <g key={name}>
              <line />
              <circle r="2.6" />
            </g>
          ))}
        </svg>
        <ul className="hero-artwork__nodes">
          {nodes.map(([name, description]) => (
            <li key={name}>
              <strong>{name}</strong>
              <span>{description}</span>
            </li>
          ))}
        </ul>
      </figcaption>
      {live && (
        <button
          className="hero-motion"
          type="button"
          aria-label={paused ? motion.resume : motion.pause}
          title={paused ? motion.resume : motion.pause}
          onClick={() => {
            pausePreference.current = !paused;
            scene.current?.setPaused(!paused);
            setPaused(!paused);
          }}
        >
          <span aria-hidden="true">{paused ? "▶" : "Ⅱ"}</span>
        </button>
      )}
    </figure>
  );
}
