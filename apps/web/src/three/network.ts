import * as T from "three";
import { sites } from "./modules";
import { surface } from "./surfaces";

export function buildNetwork(scene: T.Scene, compact: boolean) {
  const y = 0.31;
  const paths: T.Curve<T.Vector3>[] = sites.map(([x, z], i) => {
    const bend = i % 2 === 0 ? 0.52 : -0.52;
    return new T.CatmullRomCurve3([
      new T.Vector3(0, 0.72, 0),
      new T.Vector3(x * 0.34, 0.72, z * 0.22 + bend),
      new T.Vector3(x * 0.64, y, z * 0.7 - bend * 0.5),
      new T.Vector3(x, y, z),
    ]);
  });
  paths.push(
    new T.CatmullRomCurve3(
      [
        [-3.28, -1.05],
        [-3.0, -2.8],
        [-1.4, -3.47],
        [0.95, -3.05],
        [3.32, -2.22],
        [3.5, -0.55],
        [4.2, 1.17],
        [2.4, 2.6],
        [0, 3.38],
        [-2.62, 2.38],
        [-4.28, 1.55],
      ].map(
        ([x, z]) =>
          new T.Vector3(x, y - 0.13 + Math.max(0, -z - 1.35) * 0.45, z),
      ),
      true,
    ),
  );
  const wire = new T.MeshBasicMaterial({ color: 0x35baff });
  const aura = new T.MeshBasicMaterial({
    color: 0x009dff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  paths.forEach((curve, i) => {
    const ring = i === sites.length;
    const segments = (compact ? 32 : 64) * (ring ? 3 : 1);
    for (const [radius, material] of [
      [ring ? 0.012 : 0.024, wire],
      [ring ? 0.038 : 0.074, aura],
    ] as const) {
      scene.add(
        new T.Mesh(
          new T.TubeGeometry(curve, segments, radius, compact ? 4 : 6, ring),
          material,
        ),
      );
    }
  });
  const packets = paths.flatMap((curve, index) => {
    const count = index === sites.length ? (compact ? 4 : 8) : compact ? 1 : 2;
    return Array.from({ length: count }, (_, i) => ({
      curve,
      offset: (i + 0.17 * index) / count,
      speed:
        ((index % 2 ? -1 : 1) * (0.85 + 0.15 * (index % 3))) /
        curve.getLength(),
    }));
  });
  const geo = new T.BoxGeometry(0.12, 0.084, 0.084);
  const bodies = new T.InstancedMesh(
    geo,
    new T.MeshStandardMaterial({
      color: 0x64efff,
      emissive: 0x008bc2,
      metalness: 0.56,
      roughness: 0.22,
    }),
    packets.length,
  );
  const glow = surface(64, 64, (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "#eaffff");
    gradient.addColorStop(0.14, "#76f4fff2");
    gradient.addColorStop(0.38, "#00c8ff8a");
    gradient.addColorStop(1, "#008aff00");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  });
  const halos = new T.InstancedMesh(
    new T.PlaneGeometry(0.45, 0.45),
    new T.MeshBasicMaterial({
      map: glow,
      transparent: true,
      depthWrite: false,
    }),
    packets.length,
  );
  scene.add(bodies, halos);
  bodies.frustumCulled = halos.frustumCulled = false;
  const pose = new T.Object3D(),
    tangent = new T.Vector3(),
    axis = new T.Vector3(1, 0, 0);
  return (seconds: number, cameraRotation: T.Quaternion) => {
    packets.forEach(({ curve, offset, speed }, index) => {
      const u = T.MathUtils.euclideanModulo(offset + seconds * speed, 1);
      curve.getPointAt(u, pose.position);
      pose.quaternion.setFromUnitVectors(axis, curve.getTangentAt(u, tangent));
      pose.updateMatrix();
      bodies.setMatrixAt(index, pose.matrix);
      pose.quaternion.copy(cameraRotation);
      pose.updateMatrix();
      halos.setMatrixAt(index, pose.matrix);
    });
    bodies.instanceMatrix.needsUpdate = halos.instanceMatrix.needsUpdate = true;
  };
}
