import { MathUtils, Vector3 } from 'three';
import { bearingLabel, onArc, type AttitudeFrame } from './mathematics';
import type { Projection } from './sphere';
import type { Palette } from './cockpit';

const rad = MathUtils.degToRad;
const degrees = (n: number) => String(Number(n.toFixed(1))).replace('-', '−') + '°';

export function drawFrames(c: CanvasRenderingContext2D, view: Projection, f: AttitudeFrame, palette: Palette) {
  const { project, width, height, radius } = view;
  const { bearing, bank, pitch } = f.angles;
  const { ink, paper, heading, pitch: blue, accent, up } = palette;
  const labels: { anchor: Vector3; text: string; colour: string; axis: boolean }[] = [];
  c.save();
  c.lineJoin = 'round';
  c.font = '550 12px Jost, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';

  function path(a: Vector3, b: Vector3, colour: string, weight: number, dash: number[] = []) {
    c.strokeStyle = colour;
    c.lineWidth = weight;
    c.setLineDash(dash);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }

  function tip(p: Vector3, dx: number, dy: number, colour: string, size: number) {
    c.save();
    c.translate(p.x, p.y);
    c.rotate(Math.atan2(dy, dx));
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(0,0);
    c.lineTo(-size, -size * .39);
    c.lineTo(-size, size * .39);
    c.fill();
    c.restore();
  }

  const origin = new Vector3();
  const earth = [[f.north, 'N'], [f.east, 'E'], [f.up, 'Vertical']] as const;
  const body = [[f.nose, 'Nose', blue], [f.right, 'Right', accent], [f.bodyUp, 'Up', up]] as const;
  for (const [direction, name] of earth) {
    if (body.some(([v]) => v.dot(direction) > .999999)) continue;
    const p = project(direction);
    path(origin, p, ink, 1, [5, 4]);
    labels.push({anchor:p, text:name, colour:ink, axis:true});
  }

  function arc(start: Vector3, tangent: Vector3, angle: number, fraction: number, text: string, colour: string) {
    const normal = project(new Vector3().crossVectors(start, tangent));
    // An edge-on arc collapses to a line, not a measurable screen angle.
    if (Math.abs(normal.z) < .055 || Math.abs(angle) < .01) return;
    const a = project(start, fraction), b = project(tangent, fraction);
    const point = (t: number) => a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t));
    const sweep = rad(angle);
    const end = point(sweep);
    // Move the bearing annotation off the tail on long sweeps.
    const labelAngle = sweep * (.5 + .15 * MathUtils.smoothstep(angle, 180, 290));
    const mid = project(onArc(new Vector3(), start, tangent, labelAngle), fraction);
    c.beginPath();
    c.save();
    c.transform(a.x, a.y, b.x, b.y, 0, 0);
    c.arc(0, 0, 1, 0, sweep, angle < 0);
    c.restore();
    c.setLineDash([]);
    c.strokeStyle = colour;
    c.lineWidth = 1.65;
    c.stroke();
    const prev = point(sweep - Math.sign(angle) * .06);
    if (Math.abs(sweep) * radius * fraction > 13 && Math.hypot(end.x-prev.x, end.y-prev.y) > 2) {
      tip(end, end.x-prev.x, end.y-prev.y, colour, 6);
    }
    if (Math.abs(normal.z) > .15 && Math.abs(angle) >= 1)
      labels.push({ anchor: mid, text, colour, axis: false });
  }

  if (bearing !== null && bank !== null) {
    const horizontal = project(f.heading);
    if (Math.abs(pitch) > .01) {
      path(origin, horizontal, blue, 1, [3, 4]);
      path(project(f.nose), project(f.projection), blue, .9, [2, 3]);
    }
    if (Math.abs(bank) > .01) path(origin, project(f.levelRight), accent, 1, [3, 4]);
    // Positive heading follows the whole clockwise sweep, even past south.
    arc(f.north, f.east, bearing, .77, 'ψ ' + bearingLabel(bearing) + '°', heading);
    arc(f.heading, f.up, pitch, .97, 'θ ' + degrees(pitch), blue);
    arc(f.levelRight, f.pitchedUp.clone().negate(), bank, .91, 'φ ' + degrees(bank), accent);
  }

  for (const [direction, name, colour] of body) {
    const p = project(direction);
    const length = Math.hypot(p.x, p.y);
    if (length < 9) continue;
    path(origin, p.clone().multiplyScalar(1 - 5 / length), colour, 1.75);
    tip(p, p.x, p.y, colour, 8);
    const match = earth.find(([v]) => v.dot(direction) > .999999);
    labels.unshift({anchor:p, text:match ? name + ' · ' + match[1] : name, colour, axis:true});
  }
  c.fillStyle = ink;
  c.beginPath();
  c.arc(0,0,2.1,0,Math.PI*2);
  c.fill();

  // Keep labels readable at the limb and away from the airframe. Search
  // along the local tangent first and use a leader for displaced text.
  const occupied: {x:number; y:number; half:number}[] = [];
  for (const {anchor, text, colour, axis} of labels) {
    const {x, y} = anchor;
    const length = Math.hypot(x,y);
    if (length < 13 || Math.abs(x) > width/2 || Math.abs(y) > height/2) continue;
    const half = c.measureText(text).width / 2 + 3;
    const nx = x/length, ny = y/length;
    const distance = Math.max(length + 10 + Math.abs(nx)*half, radius * (axis ? .85 : .80));
    for (const offset of [0, 18, -18, 36, -36, 54, -54, 72, -72]) {
      const tx = MathUtils.clamp(nx*distance - ny*offset, half - width/2, width/2 - half);
      const ty = MathUtils.clamp(ny*distance + nx*offset, 10 - height/2, height/2 - 10);
      // Do not let the halo mask an arrowhead, even on a narrow screen.
      if (labels.some(other => Math.abs(tx-other.anchor.x) < half+3 &&
          Math.abs(ty-other.anchor.y) < 9)) continue;
      if (occupied.some(b => Math.abs(tx-b.x) < half+b.half && Math.abs(ty-b.y) < 16)) continue;
      occupied.push({x:tx, y:ty, half});
      if (Math.hypot(tx-x,ty-y) > half+13) path(anchor, new Vector3(tx,ty), colour, .8);
      c.strokeStyle = paper;
      c.lineWidth = 4;
      c.strokeText(text, tx, ty);
      c.fillStyle = colour;
      c.fillText(text, tx, ty);
      break;
    }
  }
  c.restore();
}
