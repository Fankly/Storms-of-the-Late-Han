import type { Unit } from '../core/model.ts';
import { Miniatures, banner } from './geometry.ts';

export type SceneUnit = Pick<Unit, 'id' | 'job' | 'side' | 'acted' | 'x' | 'y' | 'hp' | 'removed'> & { stepBudget?: number };

/** Local +z is forward. Side and equipment change the silhouette, not the rules. */
export function figurine(u: SceneUnit, selected: boolean) {
  const m = new Miniatures();
  const friend = u.side === 'player', spent = friend && u.acted && !u.stepBudget;
  const heavy = u.job === 'tuji', rider = u.job === 'cavalry' || heavy;
  const coat = spent ? '#77877c' : friend ? '#167e79' : u.job === 'yellow' ? '#b88a32' : '#ae3d2b';
  const armor = spent ? '#505b5c' : friend ? '#243f4c' : '#603c3b';
  const trim = selected ? '#ffe795' : '#d6b375', iron = '#758b91', skin = '#e8b88d';
  const leader = ['liu', 'guan', 'zhang', 'zhangbao'].includes(u.id);
  m.add('base', selected ? '#ffe29a' : '#655844', [0, 0.035, 0], [0.84, 0.07, 0.84]);
  m.add('column', coat, [0, 0.077, 0], [0.73, 0.023, 0.73]);
  if (u.job === 'cart') {
    for (const side of [-1, 1]) {
      m.add('wheel', '#5e3827', [side * 0.29, 0.24, 0], [0.3, 0.3, 0.06], Math.PI / 2);
      for (let spoke = 0; spoke < 4; spoke++) {
        const angle = spoke * Math.PI / 4;
        m.beam(trim, [side * 0.292, 0.24 + Math.sin(angle) * 0.12, Math.cos(angle) * 0.12],
          [side * 0.292, 0.24 - Math.sin(angle) * 0.12, -Math.cos(angle) * 0.12], 0.019);
      }
      m.add('column', iron, [side * 0.325, 0.24, 0], [0.07, 0.035, 0.07], 0, 0, Math.PI / 2);
      m.box('#8d5d38', side * 0.21, 0.26, 0.23, 0.035, 0.04, 0.78);
      m.box('#8d5d38', side * 0.25, 0.355, 0, 0.035, 0.16, 0.53);
    }
    for (let i = -2; i <= 2; i++) m.box(i % 2 ? '#9c6c41' : '#b8854e', i * 0.095, 0.29, 0, 0.09, 0.07, 0.53);
    for (let i = -1; i <= 1; i++) {
      m.add('rock', '#d5b784', [i * 0.142, 0.43, -0.055], [0.17, 0.22, 0.35]);
      m.box('#806346', i * 0.142, 0.5, -0.055, 0.018, 0.018, 0.29);
    }
    banner(m, -0.22, 0.32, -0.2, 0.46, coat);
  } else {
    let seat = 0;
    if (rider) {
      const horse = heavy ? '#4e4c4d' : friend ? '#98613b' : '#724735';
      const hoof = '#352e2b';
      for (const side of [-1, 1])
        for (const end of [-1, 1]) {
          const z = end * 0.2, knee = z + side * end * 0.038;
          m.beam(horse, [side * 0.104, 0.32, z], [side * 0.11, 0.19, knee], 0.067);
          m.beam(horse, [side * 0.11, 0.19, knee], [side * 0.115, 0.12, z + 0.025], 0.045);
          m.box(hoof, side * 0.115, 0.109, z + 0.032, 0.066, 0.053, 0.09);
        }
      m.add('horse-body', horse, [0, 0.35, -0.015], [0.32, 0.29, 0.61]);
      m.add('horse-neck', horse, [0, 0.51, 0.22], [0.17, 0.38, 0.28]);
      m.add('horse-head', horse, [0, 0.65, 0.29], [0.165, 0.22, 0.26]);
      for (const side of [-1, 1]) {
        m.add('spire', horse, [side * 0.058, 0.792, 0.24], [0.04, 0.115, 0.055]);
        m.box('#171f20', side * 0.086, 0.68, 0.285, 0.017, 0.022, 0.028);
        m.beam('#44372e', [side * 0.087, 0.64, 0.36], [side * 0.105, 0.53, 0.13], 0.014);
        m.box(trim, side * 0.13, 0.372, -0.015, 0.035, 0.12, 0.31);
      }
      m.beam(hoof, [0, 0.47, 0.1], [0, 0.73, 0.19], 0.053, 0.045);
      m.beam(hoof, [0, 0.41, -0.29], [0.02, 0.19, -0.38], 0.045);
      m.box(coat, 0, 0.46, -0.025, 0.36, 0.065, 0.32);
      if (heavy) {
        m.add('cuirass', armor, [0, 0.43, 0.18], [0.37, 0.27, 0.18]);
        m.add('shield', iron, [0, 0.64, 0.401], [0.11, 0.2, 0.035]);
      }
      seat = 0.285;
    }
    for (const side of [-1, 1]) {
      const x = side * (rider ? 0.165 : 0.073);
      m.beam(armor, [side * 0.07, seat + 0.27, 0], [x, seat + 0.13, rider ? 0.065 : 0], 0.085);
      m.box('#423a32', x, seat + 0.116, 0.034, 0.09, 0.081, 0.14);
    }
    m.add('tunic', coat, [0, seat + 0.286, 0], [0.34, 0.23, 0.25]);
    m.add('cuirass', armor, [0, seat + 0.447, 0], [0.31, 0.24, 0.225]);
    m.box(trim, 0, seat + 0.348, 0.012, 0.32, 0.031, 0.246);
    m.box('#f0d093', 0, seat + 0.348, 0.142, 0.046, 0.044, 0.026);
    // Individual lamellar rows stay instanced with every other small plate.
    for (let row = 0; row < 3; row++)
      for (let col = -2; col <= 2; col++)
        m.box(row % 2 ? '#8d9b94' : iron, col * 0.049, seat + 0.402 + row * 0.049, 0.119, 0.039, 0.032, 0.015);
    if (leader || heavy) {
      m.add('cloth', coat, [0, seat + 0.36, -0.16], [0.41, 0.42, 0.35], 0, -0.2);
      m.beam(trim, [-0.14, seat + 0.53, -0.135], [0.14, seat + 0.53, -0.135], 0.026);
    }
    m.add('rock', skin, [0, seat + 0.648, 0.018], [0.215, 0.226, 0.2]);
    m.box(skin, 0, seat + 0.63, 0.126, 0.041, 0.058, 0.04);
    for (const side of [-1, 1]) {
      m.box('#292f2c', side * 0.049, seat + 0.672, 0.112, 0.028, 0.013, 0.017);
      m.add('cuirass', armor, [side * 0.18, seat + 0.506, 0], [0.135, 0.104, 0.245], 0, 0, side * 0.19);
      m.beam(coat, [side * 0.182, seat + 0.486, 0.018], [side * 0.22, seat + 0.37, 0.1], 0.081);
      m.add('rock', skin, [side * 0.22, seat + 0.365, 0.11], [0.075, 0.075, 0.075]);
    }
    if (u.job === 'mage' || u.job === 'yellow') {
      m.add('base', u.job === 'mage' ? '#e2d3aa' : '#e5b64a', [0, seat + 0.765, 0], [0.245, 0.135, 0.225]);
      m.box(coat, 0, seat + 0.739, 0.115, 0.23, 0.03, 0.021);
      m.add('cloth', coat, [0, seat + 0.72, -0.14], [0.12, 0.25, 0.2], 0, -0.25);
    } else {
      m.add('helmet', iron, [0, seat + 0.741, 0], [0.27, 0.225, 0.27]);
      m.box(trim, 0, seat + 0.727, 0.133, 0.235, 0.024, 0.023);
      if (leader || heavy) {
        m.add('blade', coat, [0, seat + 0.909, -0.025], [0.077, 0.18, 0.13], 0, -0.29);
      }
    }
    if (leader) m.add('beard', u.id === 'guan' ? '#35332d' : '#4b3c2d', [0, seat + 0.558, 0.115], [0.11, u.id === 'guan' ? 0.2 : 0.1, 0.065]);
    if (u.job === 'archer') {
      m.add('bow', '#835431', [0.258, seat + 0.46, 0.15], [0.13, 0.5, 0.039]);
      m.beam('#e4d0a3', [0.194, seat + 0.21, 0.15], [0.194, seat + 0.71, 0.15], 0.009);
      m.beam('#c7a064', [-0.06, seat + 0.39, -0.15], [-0.14, seat + 0.67, -0.15], 0.09);
      for (let i = 0; i < 3; i++) m.beam('#ecdcaa', [-0.13 + i * 0.025, seat + 0.61, -0.15], [-0.19 + i * 0.025, seat + 0.78, -0.15], 0.012);
    } else if (u.job === 'mage') {
      m.beam('#75502f', [0.245, 0.12, 0.14], [0.245, seat + 0.92, 0.14], 0.035);
      m.add('rock', '#e8c46c', [0.245, seat + 0.94, 0.14], [0.11, 0.14, 0.09]);
      m.add('cloth', '#ecce80', [0.31, seat + 0.83, 0.14], [0.11, 0.15, 0.18]);
    } else {
      m.beam('#6a472d', [0.242, seat + 0.16, 0.12], [0.27, seat + 0.96, 0.12], 0.025);
      m.add(u.id === 'guan' ? 'glaive' : 'blade', '#c9dbd6', [0.274, seat + 1.02, 0.12], [u.id === 'guan' ? 0.17 : 0.075, 0.21, 0.035]);
      m.add('cloth', coat, [0.3, seat + 0.91, 0.12], [0.095, 0.08, 0.17]);
      if (!rider) {
        m.add('shield', trim, [-0.22, seat + 0.36, 0.16], [0.265, 0.34, 0.065], -0.2);
        m.add('shield', coat, [-0.22, seat + 0.36, 0.199], [0.225, 0.29, 0.02], -0.2);
        m.add('rock', iron, [-0.22, seat + 0.36, 0.216], [0.062, 0.068, 0.032]);
      }
    }
  }
  const group = m.build();
  group.name = `figurine:${u.id}:${u.job}`;
  group.rotation.y = friend ? Math.PI / 5 : -Math.PI / 3;
  return group;
}
