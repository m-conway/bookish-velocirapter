import {
  DoubleSide, DynamicDrawUsage, Group, InterleavedBufferAttribute,
  Mesh, MeshBasicMaterial, Vector3, type BufferGeometry, type Color, type OrthographicCamera,
} from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';

type Edge = { a: Vector3; b: Vector3; first: Vector3; second?: Vector3 };

// Cache face adjacency once. In orthographic projection all viewing rays
// are parallel, so only the signs of adjacent face normals are needed.
function edgesOf(geometry: BufferGeometry) {
  const index = geometry.getIndex()!;
  const vertices = geometry.getAttribute('position');
  const points = Array.from({ length: vertices.count }, (_, i) =>
    new Vector3().fromBufferAttribute(vertices, i));
  const edges = new Map<number, Edge>();
  const side = new Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const normal = new Vector3().subVectors(points[b], points[a])
      .cross(side.subVectors(points[c], points[a])).normalize();
    for (let k = 0; k < 3; k++) {
      const from = index.getX(i + k), to = index.getX(i + (k + 1) % 3);
      const key = Math.min(from, to) * vertices.count + Math.max(from, to);
      const edge = edges.get(key);
      if (!edge) edges.set(key, { a: points[from], b: points[to], first: normal });
      // Leave sharp folds (e.g. the trailing edge) as permanent contours.
      else if (edge.first.dot(normal) > .5) edge.second = normal;
    }
  }
  return edges.values();
}

export function lineAircraft() {
  const model = new Group();
  const edges: Edge[] = [];
  const joints: number[] = [];
  const paper = new MeshBasicMaterial({
    side: DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const surface = paper.clone(), canopy = paper.clone(), solid = paper.clone();
  const ink = new LineMaterial({ linewidth: 1.18, alphaToCoverage: true });
  const detail = new LineMaterial({ linewidth: .78, alphaToCoverage: true });

  function add(name: string, geometry: BufferGeometry, material = paper) {
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    model.add(mesh);
    if (material !== solid) {
      for (const edge of edgesOf(geometry)) edges.push(edge);
    }
  }

  function seam(points: Vector3[]) {
    for (let i = 1; i < points.length; i++) {
      points[i - 1].toArray(joints, joints.length);
      points[i].toArray(joints, joints.length);
    }
  }

  function finish() {
    // Two screen-width line batches. The solid skins occlude hidden lines.
    // Only the visible prefix of the contour buffer changes as we orbit.
    const data = new Float32Array(edges.length * 6);
    const geometry = new LineSegmentsGeometry().setPositions(data);
    const position = geometry.getAttribute('instanceStart') as InterleavedBufferAttribute;
    position.data.setUsage(DynamicDrawUsage);
    const outlines = new LineSegments2(geometry, ink);
    outlines.frustumCulled = false;
    outlines.renderOrder = 2;
    const seams = new LineSegments2(new LineSegmentsGeometry().setPositions(joints), detail);
    seams.renderOrder = 1;
    model.add(outlines, seams);
    const eye = new Vector3();
    function draw(observer: OrthographicCamera) {
      // Both model and camera orbit are centred on the same fixed origin.
      model.worldToLocal(eye.copy(observer.position)).normalize();
      let offset = 0;
      for (const { a, b, first, second } of edges) {
        if (second && (first.dot(eye) > 0) === (second.dot(eye) > 0)) continue;
        a.toArray(data, offset);
        b.toArray(data, offset + 3);
        offset += 6;
      }
      geometry.instanceCount = offset / 6;
      position.data.clearUpdateRanges();
      position.data.addUpdateRange(0, offset);
      position.data.needsUpdate = true;
    }

    function theme(background: Color, foreground: Color) {
      const dark = background.r < .5;
      ink.color.copy(foreground);
      detail.color.copy(background).lerp(foreground, dark ? .40 : .76);
      solid.color.copy(foreground);
      paper.color.copy(background).lerp(foreground, dark ? .009 : .028);
      surface.color.copy(background).lerp(foreground, dark ? .035 : .145);
      canopy.color.copy(background).lerp(foreground, dark ? .18 : .39);
    }
    return { model, draw, theme };
  }

  return { add, seam, finish, paper, surface, canopy, solid };
}
