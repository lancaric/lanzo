import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { coreMark, equipmentFace, surface } from "./surfaces";

// Coordinates are in the floor plane. The order matches the localized HTML labels.
export const sites = [
  [-3.28, -1.05],
  [0.95, -3.05],
  [3.5, -0.55],
  [-2.62, 2.38],
  [2.4, 2.6],
] as const;

export function buildModules(scene: T.Scene, compact: boolean) {
  const finish = surface(128, 128, (ctx) => {
    const reflection = ctx.createLinearGradient(0, 24, 124, 94);
    reflection.addColorStop(0, "#95a4b6");
    reflection.addColorStop(0.34, "#d1dce5");
    reflection.addColorStop(0.48, "#f6faff");
    reflection.addColorStop(0.74, "#bbc9d8");
    reflection.addColorStop(1, "#8496ac");
    ctx.fillStyle = reflection;
    ctx.fillRect(0, 0, 128, 128);
  });
  const silver = new T.MeshStandardMaterial({
    map: finish,
    color: 0xc7d0de,
    metalness: 0.79,
    roughness: 0.26,
  });
  const graphite = new T.MeshStandardMaterial({
    map: finish,
    color: 0x202b3b,
    metalness: 0.68,
    roughness: 0.27,
  });
  const face = new T.MeshStandardMaterial({
    map: finish,
    color: 0x111b2b,
    metalness: 0.49,
    roughness: 0.2,
  });
  const glass = new T.MeshStandardMaterial({
    color: 0xb8e1ff,
    metalness: 0.4,
    roughness: 0.15,
    transparent: true,
    opacity: 0.39,
    depthWrite: false,
  });
  const blue = new T.MeshBasicMaterial({ color: 0x36caff });
  const bright = new T.MeshBasicMaterial({ color: 0xc5f7ff });
  const geometryCache = new Map<string, T.BufferGeometry>();
  function solid(
    group: T.Group,
    geo: T.BufferGeometry,
    mat: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  function box(
    group: T.Group,
    w: number,
    h: number,
    d: number,
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    r = 0.06,
  ) {
    const key = [w, h, d, r].join("/");
    let geo = geometryCache.get(key);
    if (!geo) {
      geo = new RoundedBoxGeometry(
        w,
        h,
        d,
        compact ? 1 : 2,
        Math.min(r, h * 0.45),
      );
      geometryCache.set(key, geo);
    }
    return solid(group, geo, mat, x, y, z);
  }
  function panel(
    group: T.Group,
    w: number,
    h: number,
    map: T.Texture,
    x: number,
    y: number,
    z: number,
    top = false,
  ) {
    const mat = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
    });
    const mesh = solid(group, new T.PlaneGeometry(w, h), mat, x, y, z);
    if (top) mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }
  function plate(
    group: T.Group,
    w: number,
    h: number,
    d: number,
    mat: T.Material,
    y: number,
  ) {
    const edge = Math.min(h * 0.3, 0.04);
    const x = w / 2 - edge,
      z = d / 2 - edge,
      r = w * 0.08;
    const profile = new T.Shape();
    profile.moveTo(-x + r, -z);
    profile.lineTo(x - r, -z);
    profile.quadraticCurveTo(x, -z, x, -z + r);
    profile.lineTo(x, z - r);
    profile.quadraticCurveTo(x, z, x - r, z);
    profile.lineTo(-x + r, z);
    profile.quadraticCurveTo(-x, z, -x, z - r);
    profile.lineTo(-x, -z + r);
    profile.quadraticCurveTo(-x, -z, -x + r, -z);
    const geo = new T.ExtrudeGeometry(profile, {
      depth: h - 2 * edge,
      bevelSize: edge,
      bevelThickness: edge,
      bevelSegments: compact ? 1 : 2,
      curveSegments: compact ? 3 : 6,
    });
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / d + 0.5);
    geo.rotateX(-Math.PI / 2);
    solid(group, geo, mat, 0, y - h / 2 + edge, 0);
  }
  const shadowMap = surface(96, 96, (ctx) => {
    const g = ctx.createRadialGradient(48, 48, 7, 48, 48, 48);
    g.addColorStop(0, "rgba(13,25,42,.8)");
    g.addColorStop(0.5, "rgba(18,29,44,.45)");
    g.addColorStop(1, "rgba(22,31,49,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
  });
  const shadow = new T.MeshBasicMaterial({
    map: shadowMap,
    transparent: true,
    depthWrite: false,
  });
  const rims: T.MeshBasicMaterial[] = [];
  function platform(
    x: number,
    z: number,
    w: number,
    d: number,
    central = false,
  ) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = -0.54;
    scene.add(g);
    const foot = solid(
      g,
      new T.PlaneGeometry(w * 1.55, d * 1.65),
      shadow,
      0.1,
      0.008,
      0.12,
    );
    foot.rotation.x = -Math.PI / 2;
    box(g, w * 0.86, 0.13, d * 0.86, graphite, 0, 0.13, 0, 0.1);
    plate(g, w, 0.27, d, silver, 0.27);
    const rim = new T.MeshBasicMaterial({
      color: central ? 0x84e4ff : 0xbddffb,
    });
    rims.push(rim);
    plate(g, w * 0.989, 0.037, d * 0.989, rim, 0.399);
    plate(g, w * 0.97, 0.07, d * 0.97, silver, 0.441);
    return g;
  }
  const core = platform(0, 0, 2.65, 2.4, true);
  plate(core, 2.26, 0.23, 2.03, graphite, 0.57);
  plate(core, 2.3, 0.09, 2.07, blue, 0.71);
  plate(core, 2.52, 0.16, 2.27, glass, 0.8);
  plate(core, 2.19, 0.045, 1.98, bright, 0.87);
  plate(core, 2.2, 0.17, 1.99, face, 0.96);
  panel(core, 2.13, 1.91, coreMark(), 0, 1.048, 0, true);
  const rack = platform(...sites[0], 1.95, 1.58);
  const rackFace = equipmentFace("rack");
  for (let i = 0; i < 3; i++) {
    const y = 0.65 + i * 0.35;
    box(rack, 1.61, 0.32, 1.19, graphite, 0, y, 0);
    box(rack, 1.58, 0.035, 1.16, silver, 0, y + 0.15, 0);
    panel(rack, 1.52, 0.26, rackFace, 0, y, 0.599);
    box(rack, 0.014, 0.055, 0.77, blue, 0.807, y, 0);
  }
  const cloud = platform(...sites[1], 2.0, 1.38);
  box(cloud, 1.8, 1.24, 0.18, glass, 0, 1.11, -0.05, 0.085);
  const contour = new T.Shape();
  contour.moveTo(-0.63, -0.26);
  contour.bezierCurveTo(-0.91, -0.24, -0.87, 0.22, -0.54, 0.24);
  contour.bezierCurveTo(-0.4, 0.6, 0.04, 0.66, 0.23, 0.38);
  contour.bezierCurveTo(0.55, 0.45, 0.65, 0.25, 0.66, 0.12);
  contour.bezierCurveTo(0.97, 0.02, 0.84, -0.28, 0.62, -0.28);
  contour.lineTo(-0.63, -0.26);
  const cloudShape = new T.ExtrudeGeometry(contour, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 2,
    curveSegments: compact ? 6 : 12,
  });
  const cloudColors = [];
  const ice = new T.Color(0x8aaed2),
    steel = new T.Color(0x23354c),
    tint = new T.Color();
  const vertices = cloudShape.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const t = T.MathUtils.clamp(
      (vertices.getY(i) - vertices.getX(i) * 0.35 + 0.14) * 1.5,
      0,
      1,
    );
    tint.lerpColors(steel, ice, t);
    cloudColors.push(tint.r, tint.g, tint.b);
  }
  cloudShape.setAttribute(
    "color",
    new T.Float32BufferAttribute(cloudColors, 3),
  );
  solid(
    cloud,
    cloudShape,
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.63,
      roughness: 0.21,
    }),
    0,
    1,
    0.07,
  );
  const outline = contour
    .getPoints(compact ? 8 : 16)
    .map((p) => new T.Vector3(p.x, p.y, 0));
  const cloudEdge = new T.CatmullRomCurve3(outline, true);
  solid(
    cloud,
    new T.TubeGeometry(cloudEdge, compact ? 42 : 84, 0.023, 5, true),
    bright,
    0,
    1,
    0.225,
  );
  solid(
    cloud,
    new T.TubeGeometry(cloudEdge, compact ? 42 : 84, 0.043, 5, true),
    blue,
    0,
    1,
    0.18,
  );
  const laptop = platform(...sites[2], 1.97, 1.52);
  box(laptop, 1.58, 0.095, 1.04, silver, 0, 0.505, 0.12);
  panel(laptop, 1.42, 0.88, equipmentFace("keys"), 0, 0.555, 0.12, true);
  const lid = new T.Group();
  lid.position.set(0, 0.56, -0.38);
  lid.rotation.x = -0.18;
  laptop.add(lid);
  box(lid, 1.57, 1.02, 0.085, graphite, 0, 0.5, 0);
  panel(lid, 1.44, 0.88, equipmentFace("screen"), 0, 0.5, 0.045);
  const network = platform(...sites[3], 1.91, 1.37);
  box(network, 1.61, 0.34, 0.91, graphite, 0, 0.64, 0);
  box(network, 1.6, 0.045, 0.91, silver, 0, 0.81, 0);
  panel(network, 1.55, 0.28, equipmentFace("switch"), 0, 0.64, 0.46);
  const data = platform(...sites[4], 1.55, 1.44);
  const cylinder = new T.CylinderGeometry(0.53, 0.53, 0.26, compact ? 20 : 40);
  const band = new T.CylinderGeometry(0.528, 0.528, 0.035, compact ? 20 : 40);
  for (let i = 0; i < 3; i++) {
    const y = 0.6 + i * 0.31;
    solid(data, cylinder, graphite, 0, y, 0);
    solid(data, band, blue, 0, y - 0.144, 0);
    solid(data, band, i === 2 ? silver : bright, 0, y + 0.139, 0);
  }
  return {
    modules: [rack, cloud, laptop, network, data],
    rims: rims.slice(1),
    silver,
    shadow,
  };
}
