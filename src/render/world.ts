import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  MeshBasicMaterial,
  RingGeometry,
  DoubleSide,
  Vector3,
} from 'three';
import { Miniatures, pine, pavilion, banner, seedRandom, type Vec } from './geometry.ts';
import { figurine } from './figures.ts';
import type { MapCity } from './view.ts';

export const worldWidth = 24;
export const worldIncline = 0.69;
const riverX = (z: number) => -1.6 + Math.sin(z * 0.52 + 0.5) * 0.85 + Math.sin(z * 0.84 + 0.4) * 0.42;

export function worldLayout(cities: MapCity[], aspect: number) {
  const depth = worldWidth / aspect / worldIncline;
  return cities.map((city) => {
    // Keep labels in the same orthographic projection as the miniature bases.
    const threeCities = cities.length === 3;
    const left = threeCities
      ? ({ zhuo: 0.34, pingyuan: 0.58, ye: 0.81 }[city.id] ?? city.x / 100)
      : 0.12 + (0.76 * city.x) / 100;
    const top = threeCities
      ? ({ zhuo: 0.51, pingyuan: 0.6, ye: 0.34 }[city.id] ?? city.y / 100)
      : 0.17 + (0.7 * city.y) / 100;
    return { city, left, top, x: (left - 0.5) * worldWidth, z: (top - 0.5) * depth };
  });
}
type Settlement = ReturnType<typeof worldLayout>[number];

function citadel(m: Miniatures, site: Settlement) {
  const { x, z, city } = site;
  const allied = city.faction === 'liu',
    roof = allied ? '#153d4c' : '#3e424b';
  const flag = allied ? '#087f80' : city.faction === 'han' ? '#637cbb' : '#d38b25';
  m.box('#7a7253', x, 0.08, z, 3.51, 0.18, 2.74);
  m.box('#c4ab79', x, 0.19, z, 3.32, 0.08, 2.6);
  for (const sign of [-1, 1]) {
    m.box('#918874', x + sign * 1.54, 0.42, z, 0.24, 0.55, 2.62);
    m.box('#6e7062', x + sign * 1.54, 0.69, z, 0.285, 0.08, 2.61);
    for (let i = -4; i <= 4; i++) {
      m.box('#d1c3a2', x + sign * 1.54, 0.79, z + i * 0.275, 0.24, 0.17, 0.145);
    }
    for (const end of [-1, 1]) {
      m.box('#ad9e82', x + sign * 0.905, 0.424, z + end * 1.18, 1.36, 0.54, 0.26);
      m.box('#62665d', x + sign * 0.905, 0.698, z + end * 1.18, 1.36, 0.08, 0.3);
      for (let i = 0; i < 5; i++)
        m.box('#d1c3a2', x + sign * (0.36 + i * 0.27), 0.8, z + end * 1.18, 0.14, 0.17, 0.24);
      m.box('#8f8570', x + sign * 1.5, 0.47, z + end * 1.18, 0.49, 0.71, 0.49);
      pavilion(m, x + sign * 1.5, 0.8, z + end * 1.18, 0.68, roof);
    }
    for (let row = 0; row < 3; row++) {
      pavilion(m, x + sign * 0.995, 0.22, z + (0.6 - row * 0.63), 0.685, row === 1 ? '#675042' : roof);
    }
  }
  for (const end of [-1, 1]) {
    m.add('arch', '#b7a384', [x, 0.44, z + end * 1.18], [0.86, 0.58, 0.34]);
    m.box('#cbb68c', x, 0.758, z + end * 1.18, 0.94, 0.07, 0.44);
    for (const side of [-1, 1])
      m.box('#78664c', x + side * 0.3, 0.37, z + end * 1.37, 0.045, 0.36, 0.055);
  }
  pavilion(m, x, 0.77, z + 1.17, 1.05, roof);
  m.box('#776c5d', x, 0.34, z - 0.23, 1.54, 0.3, 1.26);
  pavilion(m, x, 0.48, z - 0.23, 1.75, roof, 2);
  banner(m, x - 0.72, 0.72, z - 0.67, 2.14, flag, -1);
  banner(m, x + 0.69, 0.76, z + 0.98, 1.17, flag, 1);
}

function landscape(depth: number, sites: Settlement[], heightAt: (x: number, z: number) => number) {
  const random = seedRandom(1580);
  const positions: number[] = [],
    colors: number[] = [];
  const n = 72,
    rows = Math.ceil(depth * 3.2) + 14;
  const points: Vec[][] = [];
  for (let zi = 0; zi <= rows; zi++) {
    const row: Vec[] = [];
    for (let xi = 0; xi <= n; xi++) {
      const x = (xi / n - 0.5) * 26 + random() * 0.19,
        z = (zi / rows - 0.5) * (depth + 5) + random() * 0.2;
      row.push([x, heightAt(x, z) - 0.06 + random() * 0.071, z]);
    }
    points.push(row);
  }
  function face(a: Vec, b: Vec, c: Vec) {
    const x = a[0],
      z = a[2],
      variation = Math.sin(x * 1.4 + z * 0.3) + Math.cos(z * 0.85 + x * 0.23) + Math.sin((z + x) * 0.47);
    const edge = Math.min(1, Math.max(0, (Math.abs(x) - 8) * 0.14, (Math.abs(z) - depth * 0.23) * 0.12));
    const col = new Color('#b3b675').lerp(
      new Color('#668e6e'),
      0.28 + variation * 0.13 + edge * 0.37 + random() * 0.12,
    );
    if (Math.abs(x - riverX(z)) < 1.27) col.lerp(new Color('#cfc9a0'), 0.5);
    if (sites.some((p) => Math.hypot(x - p.x, z - p.z) < 2.4)) col.lerp(new Color('#d8be83'), 0.47);
    positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colors.push(col.r, col.g, col.b);
  }
  for (let z = 0; z < rows; z++)
    for (let x = 0; x < n; x++) {
      const a = points[z][x],
        b = points[z][x + 1],
        c = points[z + 1][x],
        d = points[z + 1][x + 1];
      face(a, c, b);
      face(c, d, b);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const land = new Mesh(g, new MeshLambertMaterial({ vertexColors: true }));
  land.receiveShadow = true;
  return land;
}

function river(m: Miniatures, depth: number) {
  // Nested strips keep shallow, irregular banks and the main current continuous at bends.
  const positions: number[] = [],
    colors: number[] = [];
  const samples = Math.ceil(depth * 6) + 24;
  for (let i = 0; i <= samples; i++) {
    const z = (i / samples - 0.5) * (depth + 4),
      x = riverX(z);
    const halfWidth = 0.88 + 0.12 * Math.cos(z * 1.1);
    for (const t of [-1.14, -1, -0.82, -0.34, 0.38, 0.85, 1, 1.14]) {
      positions.push(x + t * halfWidth, 0.032, z);
      const c = new Color(
        Math.abs(t) > 1 ? '#ddcb9a' : Math.abs(t) > 0.83 ? '#7ab5a2' : Math.abs(t) > 0.4 ? '#4b9f99' : '#357e87',
      );
      colors.push(c.r, c.g, c.b);
    }
  }
  const idx: number[] = [];
  for (let row = 0; row < samples; row++)
    for (let j = 0; j < 7; j++) {
      const a = row * 8 + j;
      idx.push(a, a + 8, a + 1, a + 8, a + 9, a + 1);
    }
  const g = new BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const mesh = new Mesh(g, new MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  const r = seedRandom(910);
  for (let i = 0; i < 145; i++) {
    const z = (r() - 0.5) * depth,
      x = riverX(z) + (r() - 0.5) * 1.55;
    const len = 0.04 + r() * 0.37;
    m.beam(
      i % 3 ? '#76bbaf' : '#b4e2ce',
      [x, 0.052, z],
      [x + riverX(z + len) - riverX(z), 0.052, z + len],
      0.018 + r() * 0.015,
    );
  }
  return mesh;
}

function road(m: Miniatures, a: Settlement, b: Settlement) {
  const steps = 44;
  function point(i: number): Vec {
    const t = i / steps,
      x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t + Math.sin(t * Math.PI * 2) * 0.45;
    return [x, 0.058, z];
  }
  for (let i = 0; i < steps; i++) {
    const p = point(i),
      q = point(i + 1);
    m.beam('#d4b176', p, q, 0.33, 0.038);
    if (i % 2 === 0) m.beam('#ffe4a2', [p[0], 0.092, p[2]], [q[0], 0.092, q[2]], 0.08, 0.025);
  }
  if ((a.x - riverX(a.z)) * (b.x - riverX(b.z)) < 0) {
    const side = Math.sign(a.x - riverX(a.z));
    let i = 0;
    while (i < steps && Math.sign(point(i)[0] - riverX(point(i)[2])) === side) i++;
    const [x, , z] = point(i);
    const next = point(Math.min(steps, i + 1)), previous = point(Math.max(0, i - 1));
    const angle = Math.atan2(next[2] - previous[2], next[0] - previous[0]);
    const at = (dx: number, y: number, dz: number): Vec => [
      x + dx * Math.cos(angle) - dz * Math.sin(angle), y, z + dx * Math.sin(angle) + dz * Math.cos(angle),
    ];
    m.add('bridge-arch', '#a89a76', [x, 0, z], [3.06, 0.68, 0.73], -angle);
    for (let plank = -10; plank <= 10; plank++) {
      const y = 0.13 + 0.22 * (1 - (plank / 10) ** 2);
      m.add('box', plank % 2 ? '#875836' : '#a6774c', at(plank * 0.144, y, 0), [0.135, 0.1, 0.85], -angle);
      if (plank % 2 === 0)
        for (const k of [-1, 1]) {
          m.add('box', '#6b432b', at(plank * 0.144, y + 0.05, 0.397 * k), [0.07, 0.54, 0.07], -angle);
          if (plank < 10)
            m.beam(
              '#96532f',
              at(plank * 0.144, y + 0.276, 0.397 * k),
              at((plank + 2) * 0.144, 0.406 + 0.22 * (1 - ((plank + 2) / 10) ** 2), 0.397 * k),
              0.059,
            );
        }
    }
  }
}

function farmlands(m: Miniatures, x: number, z: number, size: number) {
  for (let i = -1; i <= 1; i++)
    for (let j = 0; j <= 1; j++) {
      const px = x + i * size * 0.94,
        pz = z + j * size * 0.76;
      m.box('#8f9157', px, 0.035, pz, 0.94 * size, 0.052, 0.755 * size);
      m.box(
        ['#e6bd59', '#aeaf57', '#c39847', '#cad075'][(i + 1 + 2 * j) % 4],
        px,
        0.064,
        pz,
        0.87 * size,
        0.03,
        0.675 * size,
      );
      for (let k = -2; k <= 2; k++)
        m.box(j ? '#dac26b' : '#bc9e50', px + k * 0.152 * size, 0.088, pz, 0.035, 0.024, 0.624 * size);
    }
  pavilion(m, x + 0.9 * size, 0.02, z - 0.7 * size, 0.79, '#554c43');
}

export function buildWorld(cities: MapCity[], aspect: number) {
  const group = new Group(),
    m = new Miniatures();
  const sites = worldLayout(cities, aspect);
  const depth = worldWidth / aspect / worldIncline;
  const random = seedRandom(184);
  const paths: [Settlement, Settlement][] = [];
  for (const site of sites)
    for (const id of site.city.neighbors) {
      const other = sites.find((s) => s.city.id === id);
      if (other && site.city.id < other.city.id) paths.push([site, other]);
    }
  const fields = [
    [-8.25, -depth * 0.218, 1.05],
    [4.65, depth * 0.29, 1.19],
    [8.85, depth * 0.166, 0.89],
    [-0.5, -depth * 0.19, 0.92],
  ];
  function heightAt(x: number, z: number) {
    // The same sampler places ground and scenery; towns, farms and roads keep level terraces.
    const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
    let mask = smooth((Math.abs(x - riverX(z)) - 1.3) / 0.8);
    for (const site of sites) mask *= smooth(Math.max(Math.abs(x - site.x) - 2.15, Math.abs(z - site.z) - 1.8) / 0.85);
    for (const [fx, fz, size] of fields)
      mask *= smooth(Math.max(Math.abs(x - fx) - 1.65 * size, Math.abs(z - fz) - 1.55 * size) / 0.7);
    for (const [a, b] of paths) {
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      const distance = Math.hypot(x - a.x - dx * t, z - a.z - dz * t - Math.sin(t * Math.PI * 2) * 0.45);
      mask *= smooth((distance - 0.65) / 0.8);
    }
    return mask * (0.14 + 0.11 * Math.sin(x * 0.67 + z * 0.21) + 0.07 * Math.cos(z * 0.91 - x * 0.27));
  }
  group.add(landscape(depth, sites, heightAt), river(m, depth));
  for (const city of sites) {
    if (cities.length === 3) citadel(m, city);
    else {
      const mini = new Miniatures();
      citadel(mini, city);
      const cityGroup = mini.build();
      cityGroup.scale.setScalar(0.7);
      cityGroup.position.set(city.x * 0.3, 0, city.z * 0.3);
      group.add(cityGroup);
    }
  }
  for (const [a, b] of paths) road(m, a, b);
  for (const [x, z, size] of fields) farmlands(m, x, z, size);
  function clear(x: number, z: number, margin = 0) {
    if (Math.abs(x - riverX(z)) < 1.15 + margin) return false;
    if (sites.some((s) => Math.abs(s.x - x) < 2.1 + margin && Math.abs(s.z - z) < 1.85 + margin)) return false;
    if (
      fields.some(
        ([fx, fz, size]) => Math.abs(x - fx) < 1.55 * size + margin && Math.abs(z - fz) < size * 1.32 + margin,
      )
    )
      return false;
    return paths.every(([a, b]) => {
      const t = (x - a.x) / (b.x - a.x);
      return (
        t < 0 || t > 1 || Math.abs(z - a.z - (b.z - a.z) * t - Math.sin(t * Math.PI * 2) * 0.45) > 0.51 + margin
      );
    });
  }
  // Layered ridge lines, with lower foothills and scattered trees at the water's edge.
  for (let i = 0; i < 155; i++) {
    let x = random() * 27 - 13.5,
      z = (random() - 0.5) * (depth + 1);
    if (i < 58) z = -depth * (0.29 + random() * 0.24);
    if (i > 113) z = depth * (0.4 + random() * 0.16);
    const rim = Math.abs(x) > 10.9 || Math.abs(z) > 0.32 * depth;
    if (!clear(x, z, 1.0) || (!rim && Math.sin(x * 1.3 + z * 0.8) < 0.76)) continue;
    const h = (rim ? 1.1 : 0.46) + random() * (rim ? 2.7 : 0.88);
    const width = 1.6 + h * 0.73;
    const shade = z < -0.29 * depth ? '#709383' : z > 0.32 * depth ? '#315f55' : '#59745a';
    m.add(
      'peak',
      shade,
      [x, heightAt(x, z) + h * 0.45 - 0.08, z],
      [width, h, width * 0.94],
      random() * 2,
      0.04,
      random() * 0.32 - 0.16,
    );
    if (h > 2.36) m.add('spire', '#aab497', [x, h * 0.821, z], [width * 0.24, h * 0.25, width * 0.25], 0.5);
    for (let j = 0; j < 3; j++) {
      const shift = (random() - 0.5) * width;
      m.add(
        'rock',
        j ? '#59755b' : '#809166',
        [x + shift, heightAt(x + shift, z + 0.37 * width) + h * 0.16, z + 0.37 * width],
        [width * 0.48, h * 0.58, width * 0.43],
        shift,
      );
    }
  }
  for (let i = 0; i < 1530; i++) {
    const x = random() * 25 - 12.5,
      z = (random() - 0.5) * (depth + 1);
    if (!clear(x, z, 0.06)) continue;
    const density = Math.sin(x * 1.7 + z * 0.43) + Math.sin(z * 1.28 - x * 0.71);
    if (density < 0.36 && random() > 0.085) continue;
    const h = 0.34 + random() ** 1.4 * 0.92;
    const y = heightAt(x, z);
    if (random() < 0.25) {
      m.box('#64442e', x, y + 0.18 * h, z, 0.084 * h, h * 0.44, 0.084 * h);
      m.add(
        'rock',
        ['#c46635', '#da9438', '#e7b745', '#a64e2c'][i % 4],
        [x, y + h * 0.55, z],
        [h * 0.67, h * 0.68, h * 0.68],
        x,
      );
    } else pine(m, x, y, z, h, i);
  }
  for (let i = 0; i < 90; i++) {
    const z = (random() - 0.5) * depth,
      x = riverX(z) + (i % 2 ? -1 : 1) * (1.02 + random() * 0.23);
    if (paths.some(([a, b]) => Math.abs(z - (a.z + b.z) / 2) < 0.58)) continue;
    const r = 0.09 + random() * 0.28;
    m.add('rock', '#85917a', [x, 0.05, z], [r, r * 0.82, r * 1.4], i);
  }
  group.add(m.build());
  const marker = new Mesh(
    new RingGeometry(2.13, 2.21, 64),
    new MeshBasicMaterial({ color: '#ffdf81', side: DoubleSide }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.scale.y = 0.85;
  group.add(marker);
  const patrols = paths.map(([a, b], index) => {
    const model = new Group();
    for (let i = 0; i < 3; i++) {
      const soldier = figurine({ id: `patrol-${index}-${i}`, job: 'infantry', side: a.city.faction === 'liu' ? 'player' : 'enemy', acted: false, x: 0, y: 0, hp: 1 }, false);
      soldier.scale.setScalar(0.37);
      soldier.rotation.y = 0;
      soldier.position.z = (i - 1) * 0.27;
      model.add(soldier);
    }
    const flags = new Miniatures();
    banner(flags, 0.08, 0, 0, 0.72, a.city.faction === 'liu' ? '#19765c' : '#d7ad58');
    model.add(flags.build());
    group.add(model);
    return { model, a, b, index };
  });
  const hits = sites.map((site) => ({ id: site.city.id, center: new Vector3(site.x, 0.53, site.z) }));
  return {
    group,
    sites,
    hits,
    tick(time: number) {
      for (const { model, a, b, index } of patrols) {
        const t = ((time / 75000 + index * 0.41) % 1) * 0.78 + 0.11;
        model.position.set(a.x + (b.x - a.x) * t, 0.06, a.z + (b.z - a.z) * t + Math.sin(t * Math.PI * 2) * 0.45);
        model.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      }
      return patrols.length > 0;
    },
    select(id: string) {
      const site = sites.find((s) => s.city.id === id);
      marker.visible = !!site;
      if (site) marker.position.set(site.x, 0.127, site.z);
    },
  };
}
