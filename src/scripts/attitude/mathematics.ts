import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

// Controls and annotations use degrees. All trigonometric arguments are radians.
export const instruments = {
  pitch: { label: 'Pitch', min: -90, max: 90, step: 0.5, initial: 0 },
  roll: { label: 'Roll', min: -180, max: 180, step: 1, initial: 0 },
  heading: { label: 'Heading', min: 0, max: 359, step: 1, initial: 0 },
};
export type Channel = keyof typeof instruments;
export type State = Record<Channel, number>;
export const channels = Object.keys(instruments) as Channel[];

const { degToRad, radToDeg, euclideanModulo, clamp } = MathUtils;

// A fixed 65° vertical angle gives about 90° horizontally at a 1.57:1
// aspect ratio. On narrow screens we lose peripheral vision, never height.
export const pilotVerticalFov = 65;

export function wrapHeading(degrees: number) {
  return euclideanModulo(degrees, 360);
}

export function wrapRoll(degrees: number) {
  // Retain the selected sign at either end of the roll slider.
  if (Math.abs(degrees) <= 180) return degrees;
  return wrapHeading(degrees + 180) - 180;
}

export function limit(key: Channel, value: number) {
  const { min, max, step, initial } = instruments[key];
  if (!Number.isFinite(value)) return initial;
  const rounded = Math.round(value / step) * step;
  if (key === 'heading') return wrapHeading(rounded);
  if (key === 'roll') return wrapRoll(rounded);
  return clamp(rounded, min, max);
}

export function bearingLabel(angle: number) {
  return String(wrapHeading(Math.round(angle))).padStart(3, '0');
}

// Right-handed Earth and body frames coincide at zero attitude. +X is east
// (right), +Y is up, −Z is north (forward). Active body-to-Earth rotation
// R = Ry(−ψ) Rx(θ) Rz(−φ). The pilot's view uses its transpose.
export function orient(state: State, euler = new Euler(), result = new Quaternion()) {
  euler.set(degToRad(state.pitch), -degToRad(state.heading), -degToRad(state.roll), 'YXZ');
  return result.setFromEuler(euler);
}

// Reuse one pose per simulator. The controls specify a rotation, including
// at the poles. Everything observable is measured from that rotation.
export function attitudeFrame() {
  const euler = new Euler();
  const rotation = new Quaternion();
  const north = new Vector3(0, 0, -1);
  const east = new Vector3(1, 0, 0);
  const up = new Vector3(0, 1, 0);
  const nose = new Vector3(), right = new Vector3(), bodyUp = new Vector3();
  const projection = new Vector3(), heading = new Vector3();
  const levelRight = new Vector3(), pitchedUp = new Vector3();
  const angles: { pitch: number; bank: number | null; bearing: number | null } = {
    pitch: 0, bank: 0, bearing: 0,
  };

  function update(state: State) {
    orient(state, euler, rotation);
    nose.copy(north).applyQuaternion(rotation);
    right.copy(east).applyQuaternion(rotation);
    bodyUp.copy(up).applyQuaternion(rotation);

    projection.set(nose.x, 0, nose.z);
    const horizontal = projection.length();
    angles.pitch = radToDeg(Math.atan2(nose.y, horizontal));
    // At vertical pitch only the combination ψ − φ (up) or ψ + φ
    // (down) is observable. Never normalise a vanishing projection.
    if (horizontal < 1e-12) {
      projection.setScalar(0);
      heading.setScalar(0);
      levelRight.setScalar(0);
      pitchedUp.setScalar(0);
      angles.bearing = angles.bank = null;
      angles.pitch = Math.sign(nose.y) * 90;
      return;
    }
    heading.copy(projection).divideScalar(horizontal);
    levelRight.crossVectors(heading, up);
    pitchedUp.crossVectors(levelRight, nose);
    const bearing = wrapHeading(radToDeg(Math.atan2(heading.x, -heading.z)));
    // Directional round-off grows as 1 / cos θ. Snap seam noise to zero
    // before it can turn a north-facing attitude into a full 360° arc.
    const tolerance = radToDeg(16 * Number.EPSILON / horizontal);
    angles.bearing = Math.min(bearing, 360 - bearing) < tolerance ? 0 : bearing;
    // Resolve bank in the plane normal to the nose. Right-wing elevation
    // alone cannot distinguish e.g. a 30° bank from a 150° bank.
    const bank = radToDeg(Math.atan2(-right.dot(pitchedUp), right.dot(levelRight)));
    angles.bank = Math.abs(Math.abs(bank) - 180) < tolerance ? Math.sign(state.roll) * 180 : bank;
  }

  return { rotation, north, east, up, nose, right, bodyUp, projection, heading,
    levelRight, pitchedUp, angles, update };
}

export type AttitudeFrame = ReturnType<typeof attitudeFrame>;

// Great-circle point in a plane spanned by orthogonal unit directions.
export function onArc(out: Vector3, start: Vector3, tangent: Vector3, radians: number) {
  return out.copy(start).multiplyScalar(Math.cos(radians)).addScaledVector(tangent, Math.sin(radians));
}

// A ladder rung lies at constant Earth elevation α. Sweep a horizontal
// azimuth β either side of the heading, then elevate by α. Project by
// Rᵀ and the pilot focal length, in pixels relative to the optical centre.
// Positive screen y is down. At the poles there is no preferred meridian.
export function projectElevation(
  out: Vector3, frame: AttitudeFrame, focal: number, alpha: number, beta: number,
) {
  if (frame.angles.bearing === null) return false;
  onArc(out, frame.heading, frame.levelRight, beta)
    .multiplyScalar(Math.cos(alpha)).addScaledVector(frame.up, Math.sin(alpha));
  const depth = out.dot(frame.nose);
  if (depth <= 1e-10) return false;
  out.set(focal * out.dot(frame.right) / depth, -focal * out.dot(frame.bodyUp) / depth, depth);
  return true;
}
