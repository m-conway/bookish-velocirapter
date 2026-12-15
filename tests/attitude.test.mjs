// Run with node --experimental-strip-types --test tests/attitude.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, PerspectiveCamera, Quaternion, Vector3, MathUtils } from 'three';
import {
  attitudeFrame,
  onArc,
  orient,
  pilotVerticalFov,
  wrapRoll,
  bearingLabel,
  limit,
  projectElevation,
  wrapHeading,
} from '../src/scripts/attitude/mathematics.ts';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
function camera(pitch, roll, heading = 0, aspect = 1.6, fov = pilotVerticalFov) {
  const view = new PerspectiveCamera(fov, aspect, 0.1, 10000);
  view.quaternion.copy(orient({ pitch, roll, heading }));
  view.updateMatrixWorld();
  return view;
}

test('horizon passes through the optical centre and drops with positive pitch', () => {
  for (const pitch of [-10, 0, 15]) {
    const view = camera(pitch, 0);
    for (const x of [-1, 0, 1]) {
      const point = new Vector3(x, 0, -5).project(view);
      near(
        point.y,
        -Math.tan(MathUtils.degToRad(pitch)) / Math.tan(MathUtils.degToRad(pilotVerticalFov / 2)),
      );
    }
  }
});

test('right bank lowers the right wing and raises the right horizon', () => {
  const view = camera(0, 30);
  near(new Vector3(1, 0, 0).applyQuaternion(view.quaternion).y, -0.5);
  assert.ok(new Vector3(1, 0, -5).project(view).y > 0);
  for (const x of [-1, 0, 1]) near(new Vector3(x, 0, -5).project(camera(0, 90)).x, 0);
  near(wrapRoll(181), -179);
  near(wrapRoll(-181), 179);
});

test('inverted sky, vertical sight line and clockwise heading', () => {
  near(new Vector3(0, 1, 0).applyQuaternion(camera(0, 180).quaternion).y, -1);
  near(camera(90, 0).getWorldDirection(new Vector3()).y, 1);
  near(camera(0, 0, 90).getWorldDirection(new Vector3()).x, 1);
});

test('combined attitude projects a level world line correctly after resize', () => {
  // In normalised device coordinates the horizon satisfies
  // y cos(bank) - x aspect sin(bank) = -tan(pitch) / tan(fov/2).
  for (const aspect of [0.7, 1, 1.8]) {
    for (const fov of [30, pilotVerticalFov, 100]) {
      const view = camera(12, 37, 90, aspect, fov);
      const bank = MathUtils.degToRad(37);
      for (const z of [-2, 0, 2]) {
        const { x, y } = new Vector3(10, 0, z).project(view);
        near(
          y * Math.cos(bank) - x * aspect * Math.sin(bank),
          -Math.tan(MathUtils.degToRad(12)) / Math.tan(MathUtils.degToRad(fov / 2)),
        );
      }
    }
  }
});

test('body vectors match the endpoints of the three Earth-relative rotations', () => {
  const f = attitudeFrame();
  const v = new Vector3();
  for (const [pitch, roll, heading] of [
    [0, 0, 0],
    [15, 30, 345],
    [-25, -75, 150],
    [0, 180, 90],
    [89.999, 60, 240],
    [-89.999, -30, 360],
  ]) {
    const state = { pitch, roll, heading };
    f.update(state);
    const rad = MathUtils.degToRad;
    near(onArc(v, f.north, f.east, rad(wrapRoll(heading))).distanceTo(f.heading), 0);
    near(onArc(v, f.heading, f.up, rad(pitch)).distanceTo(f.nose), 0);
    near(onArc(v, f.levelRight, f.pitchedUp, -rad(roll)).distanceTo(f.right), 0);
    near(v.crossVectors(f.right, f.nose).distanceTo(f.bodyUp), 0);
    near(f.levelRight.y, 0);
    near(f.levelRight.length(), 1);
    near(f.pitchedUp.dot(f.nose), 0);
  }
});

const rad = MathUtils.degToRad;
// Expand Ry(−ψ) Rx(θ) Rz(−φ) independently of Three's Euler conversion.
function matrix({ pitch, roll, heading }) {
  const [s, t, p] = [heading, pitch, roll].map(a => Math.sin(rad(a)));
  const [c, u, q] = [heading, pitch, roll].map(a => Math.cos(rad(a)));
  return new Matrix4().set(
    c*q+s*t*p, c*p-s*t*q, -s*u, 0,
    -u*p,      u*q,       -t,   0,
    s*q-c*t*p, s*p+c*t*q,  c*u, 0,
    0,         0,           0,   1,
  );
}

test('proper, orthonormal rotation, inverse camera and measured angles agree over the full envelope', () => {
  const f = attitudeFrame();
  for (const heading of [0, 0.25, 45, 90, 180, 207, 270, 359, 360]) {
    for (const pitch of [-90, -89.999, -45, -10, 0, 15, 89.5, 89.999, 90]) {
      for (const roll of [-180, -135, -90, -60, -45, -30, 0, 30, 45, 60, 90, 125, 179, 180]) {
        const state = { pitch, roll, heading };
        f.update(state);
        const expected = matrix(state);
        const actual = new Matrix4().makeRotationFromQuaternion(f.rotation);
        near(actual.determinant(), 1);
        near(f.rotation.length(), 1);
        actual.elements.forEach((value, i) => near(value, expected.elements[i]));
        const composed = new Quaternion().setFromAxisAngle(f.up, -rad(heading))
          .multiply(new Quaternion().setFromAxisAngle(f.east, rad(pitch)))
          .multiply(new Quaternion().setFromAxisAngle(f.north, rad(roll)));
        near(Math.abs(composed.dot(f.rotation)), 1);
        const inverse = camera(pitch, roll, heading).matrixWorldInverse;
        near(f.nose.clone().applyMatrix4(inverse).distanceTo(f.north), 0);
        near(f.right.clone().applyMatrix4(inverse).distanceTo(f.east), 0);
        near(f.bodyUp.clone().applyMatrix4(inverse).distanceTo(f.up), 0);
        for (const axis of [f.nose, f.right, f.bodyUp]) near(axis.length(), 1);
        near(f.nose.dot(f.right), 0);
        near(f.right.dot(f.bodyUp), 0);
        near(f.bodyUp.dot(f.nose), 0);
        near(f.angles.pitch, pitch);
        near(f.projection.y, 0);
        near(f.projection.length(), Math.cos(rad(pitch)));
        if (Math.abs(pitch) === 90) continue;
        near(rad(wrapRoll(f.angles.bearing - heading)), 0);
        near(rad(wrapRoll(f.angles.bank - roll)), 0);
        near(f.levelRight.dot(f.nose), 0);
        near(f.heading.dot(f.up), 0);
        near(f.pitchedUp.dot(f.right), -Math.sin(rad(roll)));
      }
    }
  }
});

test('both vertical attitudes retain the physical pose but no arbitrary heading or bank plane', () => {
  const first = attitudeFrame(), second = attitudeFrame();
  for (const sign of [-1, 1]) {
    first.update({ pitch: 0, roll: 52, heading: 127 });
    first.update({ pitch: sign * 90, roll: 0, heading: 0 });
    second.update({ pitch: sign * 90, roll: sign * 45, heading: 45 });
    near(first.nose.y, sign);
    near(first.right.distanceTo(second.right), 0);
    near(first.bodyUp.distanceTo(second.bodyUp), 0);
    for (const f of [first, second]) {
      assert.equal(f.angles.bearing, null);
      assert.equal(f.angles.bank, null);
      for (const v of [f.projection, f.heading, f.levelRight, f.pitchedUp]) near(v.length(), 0);
      assert.equal(projectElevation(new Vector3(), f, 300, 0, 0), false);
    }
  }
});

test('heading and roll cross their seams continuously, including the HUD tape', () => {
  assert.deepEqual([-1, 0, 360, 361, 725].map(wrapHeading), [359, 0, 0, 1, 5]);
  assert.deepEqual([-10, -1, 359.75, 360, 370].map(bearingLabel), ['350', '359', '000', '000', '010']);
  assert.equal(limit('heading', 360), 0);
  assert.equal(limit('roll', -181), 179);
  assert.equal(limit('pitch', 91.5), 90);
  assert.equal(limit('pitch', -14.7), -14.5);
  assert.equal(limit('pitch', NaN), 0);
  const a = orient({pitch:13, roll:179.99, heading:359.99});
  const b = orient({pitch:13, roll:-180, heading:359.99});
  const c = orient({pitch:13, roll:-180, heading:0});
  near(a.angleTo(b), rad(0.01));
  near(b.angleTo(c), rad(0.01));
});

test('every pitch mark, including its outer end, projects to its stated Earth elevation', () => {
  const f = attitudeFrame(), p = new Vector3();
  for (const pitch of [-89.5, -55, 0, 12.5, 77, 89.5]) {
    for (const roll of [-155, -90, 0, 30, 45, 60, 90, 180]) {
      const view = camera(pitch, roll, 319, 1.435);
      f.update({pitch, roll, heading:319});
      const h = 415, w = h * view.aspect;
      const focal = h * view.projectionMatrix.elements[5] / 2;
      for (const a of [-5, 0, 5].map(delta => Math.round(pitch / 5) * 5 + delta)) {
        if (Math.abs(a) > 90) continue;
        for (const b of [-30, -8, 0, 8, 30]) {
          assert.ok(projectElevation(p, f, focal, rad(a), rad(b)));
          const ray = new Vector3(2*p.x/w, -2*p.y/h, 0).unproject(view).normalize();
          near(ray.y, Math.sin(rad(a)));
          if (b === 0) near(Math.hypot(p.x,p.y), Math.abs(focal*Math.tan(rad(pitch-a))));
        }
      }
    }
  }
  f.update({pitch:0,roll:0,heading:0});
  assert.equal(projectElevation(p, f, 200, 0, Math.PI), false);
});
