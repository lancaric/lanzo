import * as T from "three";
import { buildModules } from "./modules";
import { buildNetwork } from "./network";
import { studioTexture } from "./surfaces";

export interface HeroScene {
  setVisible(visible: boolean): void;
  setPaused(paused: boolean): void;
  dispose(): void;
}

function releaseScene(scene: T.Scene) {
  const geometry = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>(),
    textures = new Set<T.Texture>();
  scene.traverse((object) => {
    if (!(object instanceof T.Mesh)) return;
    geometry.add(object.geometry);
    for (const material of Array.isArray(object.material)
      ? object.material
      : [object.material])
      materials.add(material);
    if (object instanceof T.InstancedMesh) object.dispose();
  });
  if (scene.environment) textures.add(scene.environment);
  for (const material of materials) {
    for (const value of Object.values(material))
      if (value instanceof T.Texture) textures.add(value);
    material.dispose();
  }
  geometry.forEach((value) => value.dispose());
  textures.forEach((value) => value.dispose());
  scene.clear();
}

export function mountHero(
  host: HTMLElement,
  compact: boolean,
  onFailure: (reason: "slow" | "context" | "render") => void,
): HeroScene {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const attributes: WebGLContextAttributes = {
    alpha: true,
    antialias: !compact,
    powerPreference: "low-power",
  };
  const context = canvas.getContext("webgl2", attributes);
  if (!context) throw new Error("WebGL 2 unavailable");
  const scene = new T.Scene();
  const listeners = new AbortController();
  const { signal } = listeners;
  let renderer: T.WebGLRenderer | undefined;
  let resize: ResizeObserver | undefined, theme: MutationObserver | undefined;
  let raf = 0,
    disposed = false;
  const labels = Array.from(
    host.querySelectorAll<HTMLElement>(".hero-artwork__nodes li"),
  );
  const leaders = host.querySelector<SVGSVGElement>(".hero-artwork__leaders");
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    listeners.abort();
    resize?.disconnect();
    theme?.disconnect();
    for (const label of labels) delete label.dataset.active;
    canvas.remove();
    releaseScene(scene);
    renderer?.dispose();
    if (!context?.isContextLost())
      context?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  try {
    const gpu = new T.WebGLRenderer({ canvas, context, ...attributes });
    renderer = gpu;
    gpu.setClearColor(0, 0);
    scene.environment = studioTexture();
    const sky = new T.HemisphereLight(0xf2f7ff, 0x4c617b, 1.2);
    const key = new T.DirectionalLight(0xffffff, 2.25);
    key.position.set(-4, 7, 4);
    const edge = new T.DirectionalLight(0xc1e2ff, 1.5);
    edge.position.set(4, 5, -3);
    scene.add(sky, key, edge);
    const { modules, rims, silver, shadow } = buildModules(scene, compact);
    const movePackets = buildNetwork(scene, compact);
    const camera = new T.OrthographicCamera(-5, 5, 3, -3, 0.1, 50);
    const pointer = new T.Vector2(),
      ray = new T.Raycaster();
    let active = -1,
      visible = true,
      paused = false,
      last = 0,
      seconds = 0,
      yaw = 0,
      pitch = 0;
    let ratio = Math.min(window.devicePixelRatio || 1, compact ? 1.15 : 1.65);
    let samples = 0,
      windowMs = 0,
      low = false;
    function resizeBuffer() {
      const { width, height } = host.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const aspect = width / height;
      const span = Math.max(5.45, (compact ? 9.95 : 10.95) / aspect);
      camera.left = (-span * aspect) / 2;
      camera.right = -camera.left;
      camera.top = span / 2;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      gpu.setPixelRatio(ratio);
      gpu.setSize(width, height, false);
    }
    function updateTheme() {
      const explicit = document.documentElement.dataset.theme;
      const dark = explicit
        ? explicit === "dark"
        : window.matchMedia("(prefers-color-scheme: dark)").matches;
      scene.environmentIntensity = dark ? 0.74 : 1.03;
      silver.color.setHex(dark ? 0xaebed1 : 0xd1d8e3);
      sky.intensity = dark ? 0.77 : 1.16;
      shadow.opacity = dark ? 0.52 : 0.72;
      canvas.dataset.lighting = dark ? "dark" : "light";
    }
    // Lay out the reference's callout leaders only when the artwork or label sizes change.
    function placeLeaders() {
      if (!leaders?.getBoundingClientRect().width) return;
      const bounds = host.getBoundingClientRect();
      const heights = [1.5, 1.62, 1.27, 0.82, 1.36];
      modules.forEach((module, i) => {
        const pin = module.position.clone();
        pin.y = heights[i];
        pin.project(camera);
        const x = ((pin.x + 1) / 2) * bounds.width,
          y = ((1 - pin.y) / 2) * bounds.height;
        const label = labels[i].getBoundingClientRect();
        const group = leaders.children[i];
        const line = group.querySelector("line")!,
          dot = group.querySelector("circle")!;
        line.setAttribute(
          "x1",
          String(
            T.MathUtils.clamp(
              x,
              label.left - bounds.left + 6,
              label.right - bounds.left - 6,
            ),
          ),
        );
        line.setAttribute(
          "y1",
          String(
            T.MathUtils.clamp(
              y,
              label.top - bounds.top + 6,
              label.bottom - bounds.top - 6,
            ),
          ),
        );
        line.setAttribute("x2", String(x));
        line.setAttribute("y2", String(y));
        dot.setAttribute("cx", String(x));
        dot.setAttribute("cy", String(y));
      });
    }
    function highlight(index: number) {
      if (active === index) return;
      active = index;
      rims.forEach((mat, i) => {
        mat.color.setHex(i === index ? 0x20caff : 0xbddffb);
        labels[i]?.toggleAttribute("data-active", i === index);
      });
    }
    function pick(event: PointerEvent) {
      const box = canvas.getBoundingClientRect();
      const x = ((event.clientX - box.left) / box.width) * 2 - 1;
      const y = 1 - ((event.clientY - box.top) / box.height) * 2;
      if (event.pointerType === "mouse" && !paused) pointer.set(x, y);
      ray.setFromCamera(new T.Vector2(x, y), camera);
      const hit = ray
        .intersectObjects(modules, true)
        .find(
          ({ object }) =>
            object instanceof T.Mesh && object.material !== shadow,
        );
      let root = hit?.object;
      while (root?.parent && root.parent !== scene) root = root.parent;
      highlight(modules.indexOf(root as T.Group));
      if (paused) requestFrame();
    }
    function paint(dt: number) {
      seconds += dt;
      const blend = 1 - Math.exp(-dt * 5);
      yaw += (pointer.x * 0.27 - yaw) * blend;
      pitch += (pointer.y * 0.15 - pitch) * blend;
      camera.position.set(yaw, 8 + pitch, 11.5);
      camera.lookAt(0, 0.58, 0);
      camera.updateMatrixWorld();
      movePackets(seconds, camera.quaternion);
      gpu.render(scene, camera);
    }
    function frame(now: number) {
      raf = 0;
      if (disposed || !visible) return;
      const elapsed = last ? now - last : 0;
      last = now;
      try {
        paint(paused ? 0 : Math.min(elapsed / 1000, 0.08));
        if (!paused && elapsed > 0) {
          samples++;
          windowMs += elapsed;
          if (samples >= 30 && windowMs > 2000) {
            const interval = windowMs / samples;
            if (interval > 1000 / 30 && !low) {
              low = true;
              ratio = Math.min(ratio, 0.8);
              resizeBuffer();
              canvas.dataset.quality = "low";
            } else if (interval > 1000 / 30 && low) {
              onFailure("slow");
              return;
            }
            samples = 0;
            windowMs = 0;
          }
        }
        if (!paused) requestFrame();
      } catch {
        onFailure("render");
      }
    }
    function requestFrame() {
      if (!raf && visible && !disposed) raf = requestAnimationFrame(frame);
    }
    resizeBuffer();
    updateTheme();
    paint(0);
    if (context.isContextLost())
      throw new Error("Context lost during scene initialization");
    canvas.dataset.quality = compact ? "compact" : "desktop";
    host.prepend(canvas);
    canvas.addEventListener(
      "webglcontextlost",
      (event) => {
        event.preventDefault();
        queueMicrotask(() => {
          if (!disposed) onFailure("context");
        });
      },
      { signal },
    );
    canvas.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType === "mouse") pick(event);
      },
      { signal },
    );
    canvas.addEventListener("pointerup", pick, { signal });
    canvas.addEventListener(
      "pointerleave",
      (event) => {
        if (event.pointerType === "mouse") {
          pointer.set(0, 0);
          highlight(-1);
          if (paused) requestFrame();
        }
      },
      { signal },
    );
    resize = new ResizeObserver(() => {
      resizeBuffer();
      placeLeaders();
      requestFrame();
    });
    resize.observe(host);
    if (leaders) resize.observe(leaders);
    for (const label of labels) resize.observe(label);
    const repaintTheme = () => {
      updateTheme();
      requestFrame();
    };
    theme = new MutationObserver(repaintTheme);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    window
      .matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", repaintTheme, { signal });
    requestFrame();
    return {
      setVisible(value) {
        visible = value;
        cancelAnimationFrame(raf);
        raf = 0;
        last = 0;
        samples = 0;
        windowMs = 0;
        requestFrame();
      },
      setPaused(value) {
        paused = value;
        last = 0;
        requestFrame();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
