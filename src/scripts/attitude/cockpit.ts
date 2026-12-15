import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { bearingLabel, projectElevation, wrapRoll, type AttitudeFrame } from './mathematics';
import { drawPanel, glass, panelHeight } from './panel';

const { degToRad } = MathUtils;
const sides = [-1, 1];

export interface Palette {
  paper: string;
  ink: string;
  accent: string;
  pitch: string;
  heading: string;
  up: string;
}

// The tapes are instruments with fixed indices. Only the ladder is a
// conformal projection of directions in the world through the combiner.
export function cockpit(panel: HTMLCanvasElement, overlay: HTMLCanvasElement) {
  const fixed = panel.getContext('2d')!;
  const c = overlay.getContext('2d')!;
  const point = new Vector3();
  const end = new Vector3();
  let scale = 1;
  let focal = 0;
  let fontSize = 12;
  let colour = '',
    paper = '';

  function prepare(
    w: number,
    h: number,
    density: number,
    pilot: PerspectiveCamera,
    palette: Palette,
  ) {
    scale = h / panelHeight;
    // The projection matrix supplies the real focal length. Convert it
    // from CSS pixels to the uniform drawing units used by both panes.
    focal = ((h / 2) * pilot.projectionMatrix.elements[5]) / scale;
    fontSize = Math.max(11.5, 10.5 / scale);
    paper = palette.paper;
    colour = palette.accent;
    for (const ctx of [fixed, c]) {
      ctx.canvas.width = Math.round(w * density);
      ctx.canvas.height = Math.round(h * density);
      ctx.setTransform(
        scale * density,
        0,
        0,
        scale * density,
        ctx.canvas.width / 2,
        ctx.canvas.height / 2,
      );
    }
    drawPanel(fixed, palette.paper, palette.ink);
    c.lineJoin = 'round';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `550 ${fontSize}px Jost, sans-serif`;
    c.fillStyle = colour;
  }

  function stroke() {
    c.lineWidth = 3.1;
    c.strokeStyle = paper;
    c.stroke();
    c.lineWidth = 1.35;
    c.strokeStyle = colour;
    c.stroke();
  }
  function label(text: string, x: number, y: number) {
    c.strokeStyle = paper;
    c.lineWidth = 3;
    c.strokeText(text, x, y);
    c.fillText(text, x, y);
  }
  function index(y: number, direction: number) {
    c.moveTo(-3.5, y + direction * 8);
    c.lineTo(0, y + direction * 3);
    c.lineTo(3.5, y + direction * 8);
    c.closePath();
  }

  function headingTape(bearing: number) {
    const y = -44;
    const spacing = 3.1;
    c.beginPath();
    c.moveTo(-53, y);
    c.lineTo(53, y);
    // Only the text wraps. The ticks move continuously past the index.
    for (let tick = Math.ceil((bearing - 17) / 5) * 5; tick <= bearing + 17; tick += 5) {
      const x = (tick - bearing) * spacing;
      c.moveTo(x, y);
      c.lineTo(x, y - (tick % 10 ? 3 : 6));
      if (tick % 10 === 0 && Math.abs(x) < 45) label(bearingLabel(tick), x, y - 13);
    }
    index(y, 1);
    stroke();
  }

  function bankScale(bank: number) {
    const radius = 76,
      centre = 43 - radius;
    c.beginPath();
    c.arc(0, centre, radius, degToRad(57), degToRad(123));
    // Real angular spacing, signed in the same sense as the roll control.
    // There is a single tick for the common −180° / +180° direction.
    for (let tick = -180; tick < 180; tick += 5) {
      if (tick % 10 && tick % 45) continue;
      const delta = wrapRoll(tick - bank);
      if (Math.abs(delta) > 33) continue;
      const a = degToRad(delta),
        x = Math.sin(a),
        y = Math.cos(a);
      const major = tick % 30 === 0;
      const length = major ? 5 : tick % 45 === 0 ? 4 : 2.8;
      c.moveTo(radius * x, centre + radius * y);
      c.lineTo((radius + length) * x, centre + (radius + length) * y);
      if (major) {
        const text = tick === -180 ? '180' : String(tick).replace('-', '−');
        if (Math.abs(x) * (radius + 12) + c.measureText(text).width / 2 < 56) {
          label(text, (radius + 12) * x, centre + (radius + 12) * y);
        }
      }
    }
    index(43, -1);
    stroke();
  }

  // Reserve the two scale bands and the aircraft symbol. The bank band
  // curves upwards at the sides. Test in glass coordinates even at 90°.
  function clear(x: number, y: number, halfWidth = 0, halfHeight = 0) {
    const outer = Math.abs(x) + halfWidth;
    if (outer > 56 || y - halfHeight < -34) return false;
    const bottom = 43 - (outer * outer) / 137;
    return y + halfHeight < Math.min(32, bottom - 3);
  }

  const placed: { x: number; y: number; half: number }[] = [];
  function pitchLabel(text: string, x: number, y: number, half: number) {
    // Keep the numeric legend beside its own rung. The opposite end is
    // tried when a pole legend already occupies the preferred end.
    const top = -34 + fontSize / 2;
    const bottom = Math.min(32, 39 - (Math.abs(x) + half) ** 2 / 137) - fontSize / 2;
    const baseline = MathUtils.clamp(y, top, bottom);
    if (Math.abs(baseline - y) > 4 || Math.abs(x) + half > 56 || Math.hypot(x, baseline) < 19)
      return false;
    if (
      placed.some(
        (p) => Math.abs(p.x - x) < p.half + half + 2 && Math.abs(p.y - baseline) < fontSize + 2,
      )
    )
      return false;
    placed.push({ x, y: baseline, half });
    label(text, x, baseline);
    return true;
  }

  function ladder(frame: AttitudeFrame) {
    placed.length = 0;
    const { pitch } = frame.angles;
    // At a pole the constant-elevation circle degenerates to one point.
    // Mark the pole itself, never an arbitrary horizontal line through it.
    const pole = Math.sign(pitch) * 90;
    if (Math.abs(pitch) > 80) {
      if (frame.angles.bearing === null) point.set(0, 0, 1);
      else projectElevation(point, frame, focal, degToRad(pole), 0);
      if (clear(point.x, point.y, 9, 9)) {
        c.beginPath();
        // At the pole leave openings for the wings of the fixed symbol.
        if (frame.angles.bearing === null) {
          c.arc(0, 0, 8, 0.5, Math.PI - 0.5);
          c.moveTo(-8 * Math.cos(0.5), -8 * Math.sin(0.5));
          c.arc(0, 0, 8, Math.PI + 0.5, 2 * Math.PI - 0.5);
        } else {
          c.arc(point.x, point.y, 8, 0, 2 * Math.PI);
        }
        stroke();
        const y = frame.angles.bearing === null
          ? -Math.sign(pole) * 20
          : point.y > 0 ? point.y + 15 : point.y - 15;
        const text = pole > 0 ? '+90' : '−90';
        const half = c.measureText(text).width / 2;
        if (!pitchLabel(text, point.x, y, half)) {
          pitchLabel(text, point.x + (point.x < 0 ? -1 : 1) * (half + 10), point.y, half);
        }
      }
    }
    if (frame.angles.bearing === null) return;

    // Shorten the bars at high bank to leave room for upright type.
    const steepness = Math.abs(Math.sin(degToRad(frame.angles.bank ?? 0)));
    const first = Math.max(-85, Math.ceil((pitch - 14) / 5) * 5);
    for (let angle = first; angle <= Math.min(85, pitch + 14); angle += 5) {
      const alpha = degToRad(angle);
      const major = angle % 10 === 0;
      const text = String(angle).replace('-', '−');
      const half = c.measureText(text).width / 2;
      const span = MathUtils.lerp(major ? 29 : 25, 20, steepness ** 3);
      // Near a pole, meridians converge. Limit the azimuth sweep to
      // avoid folding a short pitch mark around the back of the pole.
      const outer = Math.min(degToRad(62), span / (focal * Math.cos(alpha)));
      const inner = (outer * 14) / span;
      let labelled = false;
      for (const side of sides) {
        c.beginPath();
        let length = 0;
        for (let i = 0; i <= 8; i++) {
          const beta = side * (inner + (i / 8) * (outer - inner));
          if (
            !projectElevation(point, frame, focal, alpha, beta) ||
            !clear(point.x, point.y) ||
            Math.hypot(point.x, point.y) < 13
          )
            break;
          if (i === 0) c.moveTo(point.x, point.y);
          else c.lineTo(point.x, point.y);
          end.copy(point);
          length++;
        }
        if (length < 5) continue;
        if (angle < 0) c.setLineDash([2.8, 1.7]);
        stroke();
        c.setLineDash([]);
        if (labelled || length < 9) continue;
        // Numbers stay upright. Extend the tangent at the end of the mark.
        projectElevation(point, frame, focal, alpha, side * (outer - 0.01));
        point.subVectors(end, point).normalize();
        const gap = 2 + half * Math.abs(point.x) + 0.45 * fontSize * Math.abs(point.y);
        labelled = pitchLabel(text, end.x + point.x * gap, end.y + point.y * gap, half);
      }
    }
  }

  function draw(frame: AttitudeFrame, enabled: boolean) {
    c.clearRect(-80, -85, 160, 152);
    if (!enabled) return;
    c.save();
    c.clip(glass);
    const { bearing, bank } = frame.angles;
    if (bearing !== null && bank !== null) {
      headingTape(bearing);
      bankScale(bank);
    }
    ladder(frame);
    // The reference denotes the optical axis, never a velocity vector.
    c.beginPath();
    c.arc(0, 0, 3, 0, 2 * Math.PI);
    for (const side of sides) {
      c.moveTo(side * 5, 3);
      c.lineTo(side * 8, 0);
      c.lineTo(side * 12, 0);
    }
    stroke();
    c.restore();
  }

  return { prepare, draw };
}
