import {
  BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute,
  MeshBasicMaterial, Shape, SphereGeometry, Vector3,
} from 'three';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';

type Point2 = readonly [number, number];

/** Closed profiles share a centered, unit-sized coordinate system for instancing. */
function unit(geometry: BufferGeometry) {
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new Vector3());
  geometry.center();
  geometry.scale(1 / size.x, 1 / size.y, 1 / size.z);
  geometry.computeVertexNormals();
  return geometry;
}

function profile(points: readonly Point2[], depth = 0.18, bevel = 0.025) {
  const shape = new Shape();
  points.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
  shape.closePath();
  return unit(new ExtrudeGeometry(shape, {
    depth, steps: 1, bevelEnabled: bevel > 0, bevelSize: bevel,
    bevelThickness: bevel, bevelSegments: 1, curveSegments: 10,
  }));
}

/** Evaluate only while baking a template; no boolean operations run during animation. */
function subtract(base: BufferGeometry, cutters: BufferGeometry[]) {
  const evaluator = new Evaluator();
  evaluator.attributes = ['position', 'normal'];
  evaluator.useGroups = false;
  const material = new MeshBasicMaterial();
  let result = new Brush(base, material);
  try {
    for (const geometry of cutters) {
      const cutter = new Brush(geometry, material);
      result.geometry.clearGroups();
      cutter.geometry.clearGroups();
      result.updateMatrixWorld(true);
      cutter.updateMatrixWorld(true);
      const previous = result;
      try {
        result = evaluator.evaluate(previous, cutter, SUBTRACTION);
      } finally {
        previous.disposeCacheData();
        cutter.disposeCacheData();
        previous.geometry.dispose();
        cutter.geometry.dispose();
      }
    }
    const geometry = result.geometry;
    geometry.computeVertexNormals();
    geometry.userData.method = 'three-bvh-csg';
    return geometry;
  } finally {
    material.dispose();
  }
}

function opening(width: number, spring: number, bottom: number, depth: number) {
  const shape = new Shape();
  shape.moveTo(-width / 2, bottom);
  shape.lineTo(width / 2, bottom);
  shape.lineTo(width / 2, spring);
  shape.absarc(0, spring, width / 2, 0, Math.PI, false);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -depth / 2);
}

function arch() {
  return subtract(new BoxGeometry(1, 1, 1), [opening(0.52, -0.06, -0.65, 1.3)]);
}

function bridgeArch() {
  const outline = new Shape();
  outline.moveTo(-0.5, -0.5);
  outline.lineTo(-0.5, 0.12);
  outline.quadraticCurveTo(0, 0.8, 0.5, 0.12);
  outline.lineTo(0.5, -0.5);
  outline.closePath();
  const body = new ExtrudeGeometry(outline, { depth: 1, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -0.5);
  return unit(subtract(body, [opening(0.66, -0.22, -0.7, 1.3)]));
}

function helmet() {
  const outer = new SphereGeometry(0.5, 14, 10).scale(1, 0.92, 1);
  const inner = new SphereGeometry(0.412, 14, 10).scale(1, 0.92, 1).translate(0, -0.035, 0);
  const bottom = new BoxGeometry(1.3, 0.6, 1.3).translate(0, -0.49, 0);
  const face = new BoxGeometry(0.57, 0.36, 0.8).translate(0, -0.13, 0.41);
  return unit(subtract(outer, [inner, bottom, face]));
}

function wheel() {
  const outer = new CylinderGeometry(0.5, 0.5, 0.16, 20).rotateX(Math.PI / 2);
  const bore = new CylinderGeometry(0.34, 0.34, 0.3, 20).rotateX(Math.PI / 2);
  return unit(subtract(outer, [bore]));
}

/** Faceted, asymmetric strata replace cone-shaped mountains. */
function ridge() {
  const positions: number[] = [];
  const sides = 11, rings = 4;
  const points: number[][][] = [];
  for (let row = 0; row < rings; row++) {
    points[row] = [];
    for (let i = 0; i < sides; i++) {
      const angle = i / sides * Math.PI * 2;
      const r = [0.5, 0.42, 0.24, 0.045][row] * (1 + Math.sin(i * 7.13 + row * 1.9) * 0.22);
      const y = [-0.5, -0.28, 0.07, 0.5][row] + (row && row < 3 ? Math.sin(i * 2.7 + row) * 0.09 : 0);
      points[row].push([Math.cos(angle) * r + row * 0.035, y, Math.sin(angle) * r - row * 0.019]);
    }
  }
  const face = (a: number[], b: number[], c: number[]) => positions.push(...a, ...b, ...c);
  for (let row = 0; row < rings - 1; row++)
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      face(points[row][i], points[row + 1][i], points[row][next]);
      face(points[row][next], points[row + 1][i], points[row + 1][next]);
    }
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    face([0.105, 0.52, -0.057], points[3][next], points[3][i]);
    face([0, -0.5, 0], points[0][i], points[0][next]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A solid, waved silk mesh, including its thin hem and back face. */
function cloth() {
  const vertices: number[] = [], indices: number[] = [];
  const columns = 12, rows = 4;
  for (let side = 0; side < 2; side++)
    for (let row = 0; row <= rows; row++)
      for (let col = 0; col <= columns; col++) {
        const x = col / columns, v = row / rows;
        const wave = Math.sin(x * 9 - v * 1.7) * x;
        vertices.push(x - 0.5, (v - 0.5) * (1 - x * 0.12) - x * x * 0.09, wave * 0.14 + (side ? -0.012 : 0.012));
      }
  const stride = columns + 1, offset = stride * (rows + 1);
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, d, b, c, d);
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < columns; col++) {
      const a = row * stride + col;
      quad(a, a + 1, a + stride + 1, a + stride);
      quad(a + offset, a + stride + offset, a + stride + 1 + offset, a + 1 + offset);
    }
  for (let col = 0; col < columns; col++) {
    quad(col, col + offset, col + offset + 1, col + 1);
    const a = rows * stride + col;
    quad(a, a + 1, a + offset + 1, a + offset);
  }
  for (let row = 0; row < rows; row++) {
    const a = row * stride, b = a + columns;
    quad(a, a + stride, a + stride + offset, a + offset);
    quad(b, b + offset, b + stride + offset, b + stride);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Curved eaves on four closed roof slopes; roof origin remains at its base. */
function roof() {
  const positions: number[] = [];
  const corners = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  const rings = [[0.56, 0.54, 0.03], [0.43, 0.38, 0.26], [0.3, 0.13, 0.79], [0.26, 0.009, 1]];
  const point = (ring: number, i: number) => {
    const [x, z] = corners[i], [w, d, h] = rings[ring];
    return [x * w, h + (ring === 0 && x && z ? 0.16 : 0), z * d];
  };
  for (let row = 0; row < rings.length - 1; row++)
    for (let i = 0; i < 8; i++) {
      const n = (i + 1) % 8;
      positions.push(...point(row, i), ...point(row + 1, i), ...point(row, n));
      positions.push(...point(row, n), ...point(row + 1, i), ...point(row + 1, n));
    }
  for (let i = 0; i < 8; i++) {
    const n = (i + 1) % 8;
    positions.push(0, 0.03, 0, ...point(0, i), ...point(0, n));
    positions.push(0, 1, 0, ...point(3, n), ...point(3, i));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export const proceduralShapes = {
  roof, peak: ridge, cloth, arch, 'bridge-arch': bridgeArch, helmet, wheel,
  tile: () => profile([[-0.47, -0.47], [0.47, -0.47], [0.47, 0.47], [-0.47, 0.47]], 0.94, 0.03).rotateX(-Math.PI / 2),
  cuirass: () => profile([[-0.5, 0.29], [-0.3, 0.5], [0.3, 0.5], [0.5, 0.29], [0.38, -0.5], [-0.38, -0.5]]),
  tunic: () => profile([[-0.3, 0.5], [0.3, 0.5], [0.5, -0.5], [0.06, -0.43], [0, -0.32], [-0.06, -0.43], [-0.5, -0.5]]),
  shield: () => profile([[-0.5, 0.26], [-0.29, 0.5], [0.29, 0.5], [0.5, 0.26], [0.42, -0.23], [0, -0.5], [-0.42, -0.23]], 0.1),
  blade: () => profile([[-0.12, -0.5], [0.1, -0.5], [0.17, 0.14], [0, 0.5], [-0.18, 0.09]], 0.055, 0.008),
  glaive: () => profile([[-0.2, -0.5], [0.03, -0.5], [0.45, 0.18], [0.42, 0.5], [0.03, 0.35], [-0.4, 0.04]], 0.055, 0.01),
  bow: () => profile([[-0.15, -0.5], [0.06, -0.42], [0.25, -0.18], [0.3, 0], [0.25, 0.18], [0.06, 0.42], [-0.15, 0.5], [-0.1, 0.43], [0.14, 0.12], [0.17, 0], [0.14, -0.12], [-0.1, -0.43]], 0.09, 0.008),
  'horse-body': () => profile([[-0.5, 0.02], [-0.38, 0.38], [-0.03, 0.5], [0.39, 0.31], [0.5, 0.04], [0.31, -0.4], [-0.23, -0.5]], 0.48, 0.07).rotateY(Math.PI / 2),
  'horse-neck': () => profile([[-0.5, -0.5], [-0.38, 0.5], [0.09, 0.41], [0.5, -0.31]], 0.28).rotateY(Math.PI / 2),
  'horse-head': () => profile([[-0.5, 0.13], [-0.29, 0.5], [0.16, 0.4], [0.5, -0.18], [0.38, -0.5], [-0.19, -0.28]], 0.32).rotateY(Math.PI / 2),
  beard: () => profile([[-0.5, 0.5], [0.5, 0.5], [0.36, -0.06], [0, -0.5], [-0.35, -0.13]], 0.08, 0),
};

export type ProceduralShape = keyof typeof proceduralShapes;
const templates = new Map<ProceduralShape, BufferGeometry>();

/** CPU templates are immutable; each batch owns and disposes its GPU geometry. */
export function proceduralGeometry(shape: ProceduralShape) {
  let geometry = templates.get(shape);
  if (!geometry) {
    geometry = proceduralShapes[shape]();
    geometry.name = `procedural:${shape}`;
    geometry.userData.method ??= geometry instanceof ExtrudeGeometry ? 'ExtrudeGeometry' : 'BufferGeometry';
    templates.set(shape, geometry);
  }
  return geometry.clone();
}

if (import.meta.hot) import.meta.hot.dispose(() => {
  for (const geometry of templates.values()) geometry.dispose();
  templates.clear();
});
