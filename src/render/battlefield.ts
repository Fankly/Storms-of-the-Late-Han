import { Group, Vector3 } from 'three';
import type { BattleState, Terrain, Point } from '../core/model.ts';
import { Miniatures, banner, disposeTree, pavilion, pine, seedRandom } from './geometry.ts';
import { figurine, type SceneUnit } from './figures.ts';

export const boardIncline = 0.81;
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
      m.add('tile', color, [x, y - 0.13, z], [1, 0.26, 1]);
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
          m.add('bridge-arch', '#ac9a76', [x, y - 0.11, z], [1.03, 0.29, 0.7]);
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
          m.add('arch', '#b4a07f', [x, 0.34, z], [0.93, 0.67, 0.62], Math.PI / 2);
          m.add('roof', '#3b4c50', [x, 0.675, z], [0.98, 0.18, 0.85], Math.PI / 2);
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
