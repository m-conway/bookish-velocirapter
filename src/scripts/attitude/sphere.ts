import { MathUtils, Vector3, type OrthographicCamera } from 'three';
import type { AttitudeFrame } from './mathematics';

// 6.65 m from the pivot to the tail, with clearance for the construction.
export const sphereRadius = 7.35;

// Project world-space circles through the same orthographic camera as the
// airframe. Canvas strokes keep fine dashes and arrowheads in CSS pixels.
export function projection(camera: OrthographicCamera, width: number, height: number) {
  const radius = sphereRadius * camera.projectionMatrix.elements[5] * height / 2;
  const inverse = camera.quaternion.clone().invert();
  function project(direction: Vector3, fraction = 1) {
    const p = direction.clone().applyQuaternion(inverse);
    return p.set(p.x * radius * fraction, -p.y * radius * fraction, p.z);
  }
  return { project, radius, width, height };
}
export type Projection = ReturnType<typeof projection>;

export function drawSphere(c: CanvasRenderingContext2D, view: Projection, frame: AttitudeFrame, ink: string) {
  const { project, radius } = view;
  const { north, east, up } = frame;
  const rad = MathUtils.degToRad;
  const a = project(north), b = project(east), pole = project(up);
  c.save();
  c.strokeStyle = ink;
  // A projected circle is the affine image of a unit circle. Separate
  // the two halves at the limb using the sign of the eye-space depth.
  function circle(u: Vector3, v: Vector3, latitude = 0, equator = false) {
    const h = Math.sin(rad(latitude)), r = Math.cos(rad(latitude));
    const depth = Math.hypot(u.z, v.z) * r;
    const centre = Math.atan2(v.z, u.z);
    const half = depth < 1e-9 ? (pole.z * h >= 0 ? Math.PI : 0)
      : Math.acos(MathUtils.clamp(-pole.z * h / depth, -1, 1));
    for (const far of [true, false]) {
      const from = far ? centre + half : centre - half;
      const to = far ? centre + 2 * Math.PI - half : centre + half;
      if (to <= from) continue;
      c.beginPath();
      c.save();
      c.transform(u.x*r, u.y*r, v.x*r, v.y*r, pole.x*h, pole.y*h);
      c.arc(0, 0, 1, from, to);
      c.restore();
      c.globalAlpha = equator ? (far ? .41 : .65) : (far ? .15 : .22);
      c.setLineDash(far ? [3, 4] : []);
      c.lineWidth = equator ? 1.1 : .8;
      c.stroke();
    }
  }
  for (const lat of [-60, -30, 30, 60]) circle(a, b, lat);
  for (const angle of [0, 45, 90, 135]) {
    const horizontal = a.clone().multiplyScalar(Math.cos(rad(angle))).addScaledVector(b, Math.sin(rad(angle)));
    circle(horizontal, pole);
  }
  circle(a, b, 0, true);
  c.setLineDash([]);
  c.lineWidth = .9;
  for (let tick = 0; tick < 360; tick += 10) {
    const angle = rad(tick);
    const x = a.x * Math.cos(angle) + b.x * Math.sin(angle);
    const y = a.y * Math.cos(angle) + b.y * Math.sin(angle);
    const t = rad(tick % 30 ? 1.15 : 2.35);
    c.globalAlpha = a.z * Math.cos(angle) + b.z * Math.sin(angle) < 0 ? .26 : .54;
    c.beginPath();
    // Looking down on the equator, graduate the rim radially instead.
    if (Math.abs(pole.z) > .94) {
      c.moveTo(x,y);
      c.lineTo(x * (1-t), y * (1-t));
    } else {
      c.moveTo(x * Math.cos(t) - pole.x * Math.sin(t), y * Math.cos(t) - pole.y * Math.sin(t));
      c.lineTo(x * Math.cos(t) + pole.x * Math.sin(t), y * Math.cos(t) + pole.y * Math.sin(t));
    }
    c.stroke();
  }
  c.globalAlpha = .53;
  c.beginPath();
  c.arc(0, 0, radius, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}
