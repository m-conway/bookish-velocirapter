// Original front-seat study. The proportions and eye point are estimates
// from the Pilatus PC-21 fact sheet (p. 2) and brochure (pp. 13, 40–41).
// This is an illustration, not a dimensioned installation drawing.
// Coordinates are relative to the forward sightline in a 360-unit view.
export const panelHeight = 360;
export const glass = new Path2D('M-61 64 L-73 -59 L-51 -81 H51 L73 -59 L61 64 Z');

const innerPane = new Path2D('M-65 -44 L-45 -65 H45 L65 -44');
const leg = new Path2D('M56 65 L62 -31 L69 -53 L75 -48 L72 -25 L74 40 L80 65 Z');
const strut = new Path2D('M59 50 L65 -29 L70 -44 L71 -34 L66 11 L68 47 Z');
const sill = new Path2D('M178 141 L245 128 L460 142 V191 H178 Z');
const sillEdge = new Path2D('M187 149 L247 137 L460 154 V173 L245 148 L190 158 Z');
const shroud = new Path2D(
  'M-230 190 L-216 133 Q-214 119 -207 111 L-159 76 Q-149 70 -134 70 H134 Q149 70 159 76 L207 111 Q214 119 216 133 L230 190 Z',
);
const recess = new Path2D(
  'M-213 190 L-201 136 Q-199 124 -193 119 L-145 86 H145 L193 119 Q199 124 201 136 L213 190 Z',
);
const mirror = new Path2D(
  'M133 69 L145 49 Q147 46 151 48 Q185 64 203 87 Q206 91 204 95 L195 111 Q193 114 190 111 L134 74 Q131 72 133 69 Z',
);
const reflection = new Path2D('M137 70 L148 52 Q177 65 201 92 L192 107 Z');
const consoleFace = new Path2D('M-98 65 L-91 107 L-88 130 L-76 144 H76 L88 130 L91 107 L98 65 Z');
const sides = [-1, 1];

// The cockpit is fixed to the aircraft. Repaint only on resize or palette change.
export function drawPanel(c: CanvasRenderingContext2D, paper: string, ink: string) {
  const tone = (amount: number) => `color-mix(in srgb, ${ink} ${amount}%, ${paper})`;
  const face = tone(10), edge = tone(57), rim = tone(25), trim = tone(16), blank = tone(5);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.lineWidth = 0.9;
  c.strokeStyle = edge;
  function shape(path: Path2D, fill: string) {
    c.fillStyle = fill;
    c.fill(path);
    c.stroke(path);
  }
  function box(x: number, y: number, w: number, h: number, fill: string, r = 1.5) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    c.stroke();
  }
  function stud(x: number, y: number, radius = 1.1) {
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fillStyle = edge;
    c.fill();
  }

  // One-piece canopy. The only framing visible at the sides is the
  // lower return to the sills. There is no metal bow across the sightline.
  for (const side of sides) {
    c.save();
    c.scale(side, 1);
    c.strokeStyle = tone(34);
    c.stroke(new Path2D('M230 137 Q266 -4 343 -77'));
    c.strokeStyle = edge;
    shape(sill, trim);
    shape(sillEdge, face);
    c.restore();
  }
  c.save();
  c.strokeStyle = tone(45);
  c.lineWidth = 1.1;
  shape(glass, 'rgba(76, 162, 151, .055)');
  c.strokeStyle = tone(28);
  c.stroke(innerPane);
  c.restore();
  for (const side of sides) {
    c.save();
    c.scale(side, 1);
    shape(leg, rim);
    shape(strut, face);
    box(58, 36, 17, 26, trim, 3);
    stud(66.5, 43, 2.1);
    stud(66.5, 54, 2.1);
    stud(69, -34, 1.4);
    c.restore();
  }

  c.lineWidth = 1.25;
  c.strokeStyle = ink;
  shape(shroud, rim);
  c.lineWidth = .85;
  c.strokeStyle = edge;
  shape(recess, trim);
  for (const side of sides) {
    c.save();
    c.scale(side, 1);
    shape(mirror, rim);
    shape(reflection, blank);
    c.stroke(new Path2D('M145 71 L159 65 M149 74 L163 68'));
    // Standby displays, deliberately blank to avoid suggesting live data.
    box(93, 90, 43, 43, rim, 4);
    box(98, 95, 33, 32, blank, 2);
    box(100, 75, 16, 12, trim);
    for (let i = 0; i < 3; i++) box(142 + 10 * i, 118, 6, 8, face);
    c.restore();
  }

  // The side bezels turn in towards the pilot. All of their switches
  // and blank screens share the transform of the bezel they belong to.
  for (const side of [-1, 0, 1]) {
    c.save();
    c.translate(side * 132, side ? 137 : 146);
    if (side) c.transform(side, -.074, .055 * side, 1, 0, 0);
    box(-64, 0, 128, 148, rim, 5);
    box(-51, 14, 102, 122, face, 3);
    for (let i = -2; i <= 2; i++) box(i * 20 - 5, 5, 10, 5, blank, 1);
    for (const sign of sides) {
      stud(sign * 58, 7, 1.5);
      for (let i = 0; i < 3; i++) box(sign * 58 - 2.5, 18 + i * 17, 5, 9, trim, 1);
    }
    c.restore();
  }

  // Raised up-front control panel and the lower lip of the HUD mount.
  shape(consoleFace, trim);
  box(-100, 61, 200, 6, rim, 2);
  box(-85, 71, 170, 11, blank);
  for (const side of sides) {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) box(side * (16 + col * 17) - 5, 87 + row * 10, 10, 6, blank);
    }
    box(side * 25 - 22, 119, 44, 16, face);
    stud(side * 82, 91, 2);
    stud(side * 76, 124, 2);
  }
}
