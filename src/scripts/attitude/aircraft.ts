import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import { lineAircraft } from './diagram.ts';

// Published dimensions in metres. Pilatus PC-21 Fact Sheet (2019, p. 2)
// and brochure (2017, p. 38). The older brochure states 11.22 m length.
// All intermediate stations, profiles, angles and the pivot are estimates
// from the three-view and RAAF photographs, not production geometry.
export const dimensions = {
  length: 11.23, span: 9.11, tailSpan: 4, width: 1, propeller: 2.39, wingArea: 15.22,
};

// Longitudinal stations run aft from the spinner tip. The drawing rotates
// about a point in the wing, with no claim about the loaded centre of gravity.
export const pivot = 4.58;
const sides = [-1, 1];
const circle = 2 * Math.PI;
const point = (x: number, y: number, station: number) => new Vector3(x, y, station - pivot);

type Section = [span: number, height: number, leading: number, trailing: number];
type Station = [distance: number, centre: number, halfWidth: number, halfHeight: number];

export const wingSections: Section[] = [
  [0, -.338, 3.52, 5.78],
  [.5, -.338, 3.58, 5.75],
  [.68, -.326, 3.63, 5.73],
  [2.68, -.198, 4.08, 5.66],
  [4.1, -.107, 4.404, 5.61],
  [4.25, -.092, 4.46, 5.61],
  [4.39, -.07, 4.57, 5.61],
  [4.50, -.03, 4.83, 5.61],
  [dimensions.span / 2, .017, 5.31, 5.61],
];
const tailSections: Section[] = [
  [0, .085, 9.46, 10.98],
  [.28, .085, 9.75, 10.95],
  [.5, .085, 9.81, 10.94],
  [1.75, .085, 10.17, 10.89],
  [1.91, .085, 10.22, 10.88],
  [dimensions.tailSpan / 2, .085, 10.48, 10.88],
];
const finSections: Section[] = [
  [.03, 0, 7.02, 10.59],
  [.38, 0, 7.27, 10.58],
  [.61, 0, 8.69, 10.57],
  [.71, 0, 9.09, 10.57],
  [.81, 0, 9.23, 10.57],
  [1.83, 0, 9.72, 10.59],
  [1.94, 0, 9.81, 10.60],
  [2, 0, 10.03, 10.61],
  [2.075, 0, 10.56, 10.61],
];

// Indexed, closed skins. End caps share the final ring and winding with
// the sides. This prevents holes and duplicate edges when viewed end-on.
function skin(rings: Vector3[][]) {
  const count = rings[0].length;
  const vertices = rings.flat();
  const indices: number[] = [];
  for (let r = 1; r < rings.length; r++) {
    for (let i = 0; i < count; i++) {
      const a = (r - 1) * count + i;
      const b = (r - 1) * count + ((i + 1) % count);
      indices.push(a, b, a + count, b, b + count, a + count);
    }
  }
  for (const r of [0, rings.length - 1]) {
    const centre = new Vector3();
    for (const v of rings[r]) centre.add(v);
    const end = vertices.push(centre.divideScalar(count)) - 1;
    for (let i = 0; i < count; i++) {
      const a = r * count + i, b = r * count + ((i + 1) % count);
      if (r === 0) indices.push(end, b, a);
      else indices.push(end, a, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices.flatMap(v => v.toArray()), 3));
  geometry.setIndex(indices);
  return geometry;
}

function loft(stations: Station[], squareness = 1) {
  const curve = (n: number) => Math.sign(n) * Math.pow(Math.abs(n), squareness);
  return stations.map(([z, centre, w, h]) => Array.from({ length: 28 }, (_, i) => {
    const a = circle * i / 28;
    return point(w * curve(Math.cos(a)), centre + h * curve(Math.sin(a)), z);
  }));
}

export function aircraft() {
  const drawing = lineAircraft();
  const { add, seam, surface, solid, canopy } = drawing;
  const body = loft([
    [.824, 0, .283, .283],
    [1.04, -.016, .314, .333],
    [1.55, -.059, .355, .436],
    [2.13, -.07, .417, .516],
    [2.94, -.075, .48, .585],
    [3.56, -.094, dimensions.width / 2, .636],
    [4.35, -.068, dimensions.width / 2, .687],
    [5.32, -.025, dimensions.width / 2, .72],
    [6.17, .03, .477, .714],
    [6.6, .054, .451, .656],
    [7.38, .064, .391, .545],
    [8.6, .066, .291, .374],
    [9.86, .055, .19, .229],
    [10.68, .04, .114, .137],
    [11.05, .025, .056, .068],
    [dimensions.length, .012, .008, .013],
  ], .865);
  add('Fuselage', skin(body));
  seam([...body[3], body[3][0]]);
  add('Spinner', skin(loft([
    [0, 0, .006, .006], [.054, 0, .062, .062], [.20, 0, .127, .127],
    [.45, 0, .213, .213], [.69, 0, .26, .26], [.836, 0, .281, .281],
  ])));
  add('Chin intake', skin(loft([
    [.97, -.389, .229, .098], [1.07, -.391, .25, .12],
    [1.36, -.429, .268, .141], [1.78, -.45, .252, .143], [2.24, -.47, .174, .07],
  ])));
  add('Intake opening', skin(loft([
    [.965, -.389, .202, .076], [.975, -.389, .202, .076],
  ])), solid);

  // The canopy is one continuous bubble. Its bow and lower rails follow
  // actual surface vertices, so a seam cannot float above the glazing.
  const bubble = loft([
    [2.94, .484, .042, .048], [3.07, .478, .248, .143],
    [3.32, .477, .371, .281], [3.63, .478, .42, .417],
    [4.06, .506, .429, .522], [4.69, .558, .429, .59],
    [4.79, .564, .429, .598], [5.23, .602, .426, .578],
    [5.61, .63, .419, .532], [5.99, .658, .358, .417],
    [6.24, .682, .261, .291], [6.43, .69, .129, .154], [6.53, .68, .035, .03],
  ]);
  add('Canopy', skin(bubble), canopy);
  for (const i of [5, 6]) seam(bubble[i].slice(0, 15));
  for (const i of [0, 14]) seam(bubble.map(ring => ring[i]));

  // Elliptical leading edge and fine trailing edge. Incidence is about
  // the quarter chord. Dihedral and tip upturn are in the section heights.
  function foil(name: string, stations: Section[], side: number, incidence = 0) {
    const rings = stations.map(([span, y, front, back], i) => {
      const chord = back - front;
      const depth = i === stations.length - 1 ? .012 : .05;
      return Array.from({ length: 28 }, (_, j) => {
        const a = circle * j / 28;
        let u = (1 - Math.cos(a)) / 2;
        if (name === 'Fin' && i < stations.length - 1) {
          // The dorsal fillet varies the local chord considerably. Align
          // the rudder hinge in space instead of bending it with the fillet.
          const join = (1 - Math.cos(circle * 10 / 28)) / 2;
          const hinge = (9.76 + .275 * span - front) / chord;
          u = u <= join ? hinge * u / join : 1 - (1 - hinge) * (1 - u) / (1 - join);
        }
        const thickness = chord * depth * Math.sin(a) * (1.38 - 1.02 * u);
        const z = front + u * chord;
        if (name === 'Fin') return point(thickness, span, z);
        const camberLine = y + (.25 - u) * chord * Math.tan(MathUtils.degToRad(incidence));
        return point(span * side, camberLine + thickness, z);
      });
    });
    add(name, skin(rings), surface);
    // Hinges and inboard/outboard cuts follow the skin, on both faces.
    for (const j of [10, 18]) {
      const start = name === 'Fin' ? 1 : 2;
      const last = name === 'Wing' ? 4 : rings.length - 2;
      seam(rings.slice(start, last + 1).map(ring => ring[j]));
      for (const i of name === 'Wing' ? [3, last] : [last]) {
        seam(rings[i].slice(Math.min(j, 14), Math.max(j, 14) + 1));
      }
    }
  }
  for (const side of sides) {
    foil('Wing', wingSections, side, 1.5);
    foil('Tailplane', tailSections, side);

    // Swept exhausts run outboard, then turn aft into a dark mouth.
    const elbow = [
      [1.21, .273, .119, 1.48], [1.25, .453, .118, 1.19],
      [1.34, .583, .114, .65], [1.48, .642, .105, .2], [1.635, .65, .097, .05],
    ].map(([z, x, radius, turn]) => Array.from({ length: 14 }, (_, i) => {
      const a = i * circle / 14;
      return point(side * (x + radius * Math.cos(a) * Math.cos(turn)),
        .033 + radius * Math.sin(a), z - radius * Math.cos(a) * Math.sin(turn));
    }));
    add('Exhaust', skin(elbow), surface);
    const rim = elbow[elbow.length - 1];
    add('Exhaust opening', skin([rim, rim.map(p => p.clone().add(new Vector3(0, 0, .013)))]), solid);
  }
  foil('Fin', finSections, 1);

  // Five scimitar blades. The swept centreline follows a constant radial
  // station, so the nominal propeller disc is exactly 2.39 m in diameter.
  const radius = dimensions.propeller / 2;
  for (let i = 0; i < 5; i++) {
    const phase = .24 + i * circle / 5;
    const blade = [
      [.19, .054, 0, .81], [.37, .09, 0, .66], [.66, .102, .025, .46],
      [.98, .093, .078, .37], [1.11, .072, .106, .32], [radius, .035, .132, .28],
    ].map(([r, width, sweep, twist]) => Array.from({ length: 12 }, (_, j) => {
      const a = circle * j / 12, chord = width * Math.cos(a), t = .016 * Math.sin(a);
      const angle = phase + (sweep + chord * Math.cos(twist) - t * Math.sin(twist)) / r;
      return point(r * Math.sin(angle), r * Math.cos(angle), .715 + chord * Math.sin(twist) + t * Math.cos(twist));
    }));
    add('Blade', skin(blade), solid);
  }
  return drawing.finish();
}
