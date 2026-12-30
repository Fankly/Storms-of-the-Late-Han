import { Group, Vector3 } from 'three';
import type { BattleState, Terrain, Unit, Point } from '../core/model.ts';
import { Miniatures, banner, disposeTree, pavilion, pine, seedRandom } from './geometry.ts';

export const boardIncline = 0.81;
type SceneUnit = Pick<Unit, 'id' | 'job' | 'side' | 'acted' | 'x' | 'y' | 'hp' | 'removed'> & {
  stepBudget?: number;
};
export type BattleScene = Pick<BattleState, 'width' | 'height' | 'map'> & {
  units: SceneUnit[];
  kind: string;
  campaignBattleId: string;
};
const elevation: Record<Terrain, number> = {
  plain: 0,
  forest: 0,
  high: 0.126,
  city: 0.026,
  river: -0.064,
  ford: -0.02,
  bridge: 0.04,
  gate: 0.018,
  wall: 0,
};

function terrainTiles(t: BattleScene) {
  const m = new Miniatures(),
    random = seedRandom(2048);
  const meadow = ['#a7b36f', '#a2b373', '#a7b373', '#adba77', '#a8b070'];
  const grass = ['#bcc47b', '#909e56', '#d2be73'];
  const palette: Partial<Record<Terrain, string>> = {
    forest: '#65865b',
    high: '#baa472',
    river: '#458794',
    bridge: '#43848f',
    ford: '#7eaaa1',
    city: '#c2aa7f',
    wall: '#a79d87',
    gate: '#c4a46a',
  };
  for (let z = 0; z < t.height; z++)
    for (let x = 0; x < t.width; x++) {
      const type = t.map[z][x],
        y = elevation[type];
      const color = palette[type] ?? meadow[Math.floor(random() * meadow.length)];
      m.box(color, x, y - 0.13, z, 1, 0.26, 1);
      switch (type) {
        case 'river':
        case 'ford':
          for (let j = 0; j < 12; j++) {
            const px = x + random() * 0.86 - 0.43,
              pz = z + random() * 0.74 - 0.37;
            m.box(j % 4 ? '#70aeae' : '#abd4ba', px, y + 0.008, pz, 0.022, 0.015, 0.045 + random() * 0.18, 0.05);
          }
          for (const sign of [-1, 1]) {
            for (let i = 0; i < 6; i++) {
              const r = 0.1 + random() * 0.115;
              m.add(
                'rock',
                i % 2 ? '#99a076' : '#788569',
                [x + sign * 0.49, y + 0.033, z - 0.41 + 0.17 * i],
                [r, r, r * 1.22],
                i,
              );
            }
          }
          if (type === 'ford')
            for (let i = -2; i <= 2; i++)
              m.add('rock', '#bdb496', [x + i * 0.19, y + 0.012, z + (i % 2) * 0.1], [0.205, 0.122, 0.2], i);
          break;
        case 'bridge':
          for (let k = -4; k <= 4; k++)
            m.box(k % 2 ? '#9c683c' : '#b88954', x + k * 0.111, y + 0.021, z, 0.102, 0.057, 0.8);
          for (const sign of [-1, 1]) {
            m.box('#74412e', x, y + 0.178, z + sign * 0.38, 1, 0.05, 0.05);
            for (let i = -1; i <= 1; i++)
              m.box('#723e2d', x + i * 0.432, y + 0.114, z + sign * 0.38, 0.067, 0.246, 0.066);
          }
          break;
        case 'forest':
          for (const [i, [dx, dz]] of [
            [-0.24, -0.17],
            [0.19, -0.15],
            [0.018, 0.24],
            [-0.32, 0.28],
            [0.33, 0.21],
          ].entries())
            pine(m, x + dx, y, z + dz, i === 0 ? 0.76 : i < 3 ? 0.59 : 0.41, i);
          break;
        case 'high':
          for (let i = 0; i < 7; i++) {
            const d = i * 0.9;
            m.add(
              'rock',
              i % 2 ? '#927b59' : '#ae9468',
              [x + Math.cos(d) * 0.32, y + 0.01, z + Math.sin(d) * 0.3],
              [0.38, 0.22, 0.32],
              d,
            );
          }
          m.add('base', '#d2ba86', [x, y + 0.065, z], [0.82, 0.114, 0.8]);
          break;
        case 'wall':
          m.box('#847e6e', x, 0.16, z, 0.69, 0.38, 1);
          for (let j = -1; j <= 1; j++)
            m.box(j % 2 ? '#a7a083' : '#aaa58d', x, 0.34, z + j * 0.327, 0.57, 0.36, 0.317);
          m.box('#676961', x, 0.517, z, 0.65, 0.068, 1);
          for (const sign of [-1, 1])
            for (let i = -1; i <= 1; i++) m.box('#c5bca3', x + 0.25 * sign, 0.601, z + i * 0.33, 0.11, 0.141, 0.2);
          break;
        case 'gate':
          for (const sign of [-1, 1]) {
            m.box('#894b2d', x, 0.243, z + 0.392 * sign, 0.59, 0.469, 0.139);
            m.box('#dbb766', x, 0.454, z + 0.392 * sign, 0.67, 0.054, 0.19);
          }
          m.box('#9b6936', x, 0.044, z, 0.8, 0.048, 0.646);
          break;
        case 'city':
          pavilion(m, x, y, z - 0.17, 0.89, '#334653', 2);
          banner(m, x - 0.35, y, z, 0.85, t.kind === 'siege' ? '#a93522' : '#096e66', 1);
          break;
        default:
          for (let i = 0; i < 7; i++) {
            const px = x + random() * 0.88 - 0.44,
              pz = z + random() * 0.88 - 0.44;
            m.add('pine', grass[i % 3], [px, 0.016, pz], [0.04, 0.04 + random() * 0.042, 0.04], 0.2, 0.12, 0.35);
            if (i === 0) m.add('rock', '#c4bc82', [px + 0.03, 0, pz], [0.082, 0.048, 0.068]);
          }
          if ((t.kind === 'siege' || t.kind === 'defense') && x > 8) {
            if (z === 1 || z === 5) m.box('#c1ad7a', x, 0.007, z, 1, 0.015, 0.62);
            if (z === 0 || z === 9)
              for (const sign of [-1, 1]) pavilion(m, x + sign * 0.24, 0, z - 0.08, 0.42, '#62635b');
          }
      }
    }
  return m.build();
}

function figurine(u: SceneUnit, selected: boolean) {
  const m = new Miniatures(),
    friend = u.side === 'player',
    dir = friend ? 1 : -1;
  const spent = friend && u.acted && !u.stepBudget;
  const coat = spent ? '#758177' : friend ? '#057676' : '#b53720';
  const armor = spent ? '#464e4e' : friend ? '#143f4b' : '#6f2d26';
  const trim = selected ? '#ffdd74' : '#dfb05b';
  const rider = u.job === 'cavalry' || u.job === 'tuji';
  const metal = '#39434a',
    tan = '#f6c188';
  m.add('base', selected ? '#fff09a' : armor, [0, 0.041, 0], [0.85, 0.096, 0.85]);
  m.add('column', coat, [0, 0.098, 0], [0.679, 0.048, 0.679]);
  if (u.job === 'cart') {
    for (const s of [-1, 1]) {
      m.add('column', '#5a3521', [0, 0.207, s * 0.246], [0.316, 0.067, 0.316], 0, Math.PI / 2);
      m.add('column', '#d19842', [0, 0.204, s * 0.281], [0.118, 0.02, 0.118], 0, Math.PI / 2);
      m.box('#825028', 0.227, 0.246, s * 0.19, 0.507, 0.06, 0.049);
    }
    m.box('#7c492d', 0, 0.273, 0, 0.564, 0.123, 0.408);
    for (let i = -1; i <= 1; i++) m.add('rock', '#e6b653', [i * 0.167, 0.419, 0], [0.254, 0.28, 0.432]);
    m.box('#d5a355', 0, 0.424, 0, 0.539, 0.04, 0.438);
  } else {
    if (rider) {
      const horse = u.job === 'tuji' ? '#494445' : friend ? '#994527' : '#704531';
      for (const a of [-1, 1])
        for (const b of [-1, 1]) m.box(horse, a * 0.156, 0.226, b * 0.09, 0.073, 0.206, 0.057);
      m.add('rock', horse, [0, 0.337, 0], [0.68, 0.344, 0.34]);
      m.add('box', horse, [dir * 0.25, 0.48, 0], [0.164, 0.338, 0.198], 0, 0, -dir * 0.35);
      m.box(horse, dir * 0.334, 0.594, 0, 0.251, 0.158, 0.184);
      m.box(trim, dir * 0.379, 0.593, 0, 0.04, 0.172, 0.193);
      for (const k of [-1, 1]) m.add('spire', metal, [dir * 0.265, 0.719, k * 0.057], [0.054, 0.128, 0.057]);
      m.box(coat, -0.066 * dir, 0.41, 0, 0.319, 0.145, 0.362);
    } else {
      for (const k of [-1, 1]) m.box(armor, k * 0.082, 0.18, 0, 0.099, 0.144, 0.133);
    }
    const y = rider ? 0.388 : 0.186;
    const x = rider ? -0.055 * dir : 0;
    m.add('base', coat, [x, y + 0.16, 0], [0.407, 0.293, 0.335]);
    m.add('base', armor, [x, y + 0.293, 0.016], [0.36, 0.196, 0.32]);
    m.box(trim, x, y + 0.232, 0, 0.34, 0.045, 0.292);
    m.box(tan, x + 0.013 * dir, y + 0.439, 0.043, 0.223, 0.196, 0.201);
    m.box(metal, x, y + 0.395, 0.128, 0.146, 0.074, 0.087);
    m.add('base', u.job === 'mage' ? '#ede0bd' : metal, [x, y + 0.544, 0], [0.328, 0.15, 0.313]);
    m.add('column', trim, [x, y + 0.49, 0], [0.349, 0.037, 0.327]);
    m.add('rock', coat, [x - 0.048 * dir, y + 0.644, 0], [0.195, 0.124, 0.112]);
    for (const k of [-1, 1]) {
      m.add('base', coat, [x + k * 0.196, y + 0.326, 0.015], [0.159, 0.123, 0.2]);
      m.box(tan, x + k * 0.21, y + 0.207, 0.077, 0.097, 0.104, 0.098);
    }
    const hand = x + dir * 0.25;
    if (u.job === 'archer') {
      m.beam('#61331d', [hand, y + 0.014, 0.118], [hand + 0.14 * dir, y + 0.28, 0.118], 0.041);
      m.beam('#61331d', [hand + 0.14 * dir, y + 0.28, 0.118], [hand, y + 0.597, 0.118], 0.041);
      m.box(trim, hand, y + 0.302, 0.114, 0.012, 0.565, 0.016);
    } else {
      m.beam('#684124', [hand, y - 0.024, 0.175], [hand + dir * 0.093, y + 0.686, 0.175], 0.037);
      m.add(
        u.job === 'mage' ? 'rock' : 'spire',
        u.job === 'mage' ? '#ffba36' : '#e3e4d6',
        [hand + dir * 0.093, y + 0.728, 0.175],
        [0.131, 0.204, 0.102],
      );
    }
    if (!rider && u.job !== 'mage' && u.job !== 'archer') {
      m.add('column', trim, [-0.155 * dir, y + 0.19, 0.19], [0.314, 0.049, 0.316], 0, Math.PI / 2);
      m.add('column', coat, [-0.155 * dir, y + 0.19, 0.223], [0.231, 0.042, 0.234], 0, Math.PI / 2);
    }
  }
  return m.build();
}

/** Terrain lives for the mission. Only changed figures are rebuilt or repositioned. */
export function buildBattlefield(initial: BattleScene) {
  const group = new Group();
  group.add(terrainTiles(initial));
  group.position.set(-(initial.width - 1) / 2, 0, -(initial.height - 1) / 2);
  const pieces = new Map<string, { model: Group; key: string; point: Point }>();
  const motions = new Map<Group, { start: Vector3; end: Vector3; time: number }>();
  function update(t: BattleScene, selected: string | null, animate: boolean) {
    const visible = t.units.filter((unit) => unit.hp > 0 && !unit.removed);
    const time = performance.now();
    for (const [id, piece] of pieces) {
      if (!visible.some((u) => u.id === id)) {
        motions.delete(piece.model);
        disposeTree(piece.model);
        pieces.delete(id);
      }
    }
    for (const unit of visible) {
      const key = [unit.job, unit.side, unit.acted, unit.stepBudget, unit.id === selected].join(':');
      const old = pieces.get(unit.id);
      const moved = old && (old.point.x !== unit.x || old.point.y !== unit.y);
      const from = old?.model.position.clone();
      const pos = new Vector3(unit.x, elevation[t.map[unit.y][unit.x]], unit.y + 0.163);
      if (old && old.key !== key) {
        motions.delete(old.model);
        disposeTree(old.model);
      }
      const model = old?.key === key ? old.model : figurine(unit, unit.id === selected);
      if (!model.parent) group.add(model);
      if (moved && from && animate) motions.set(model, { start: from, end: pos, time });
      else if (!motions.has(model)) model.position.copy(pos);
      pieces.set(unit.id, { model, key, point: { x: unit.x, y: unit.y } });
    }
  }
  function tick(now: number) {
    for (const [model, motion] of motions) {
      const p = Math.max(0, Math.min(1, (now - motion.time) / 205));
      model.position.lerpVectors(motion.start, motion.end, 1 - (1 - p) ** 3);
      model.position.y += Math.sin(p * Math.PI) * 0.153;
      if (p === 1) motions.delete(model);
    }
    return motions.size > 0;
  }
  return { group, update, tick };
}
