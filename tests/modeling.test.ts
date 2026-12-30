import test from 'node:test';
import assert from 'node:assert/strict';
import { DoubleSide, InstancedMesh, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { proceduralGeometry, proceduralShapes, type ProceduralShape } from '../src/render/procedural.ts';
import { figurine, type SceneUnit } from '../src/render/figures.ts';
import { buildBattlefield, type BattleScene } from '../src/render/battlefield.ts';
import { buildWorld } from '../src/render/world.ts';
import { disposeTree } from '../src/render/geometry.ts';

function probe(shape: ProceduralShape, x: number, y: number) {
  const mesh = new Mesh(proceduralGeometry(shape), new MeshBasicMaterial({ side: DoubleSide }));
  mesh.updateMatrixWorld(true);
  const hits = new Raycaster(new Vector3(x, y, 2), new Vector3(0, 0, -1)).intersectObject(mesh);
  disposeTree(mesh);
  return hits.length;
}

test('布尔切割形成真实贯通的城门、桥洞和轮毂孔，实体部分仍可命中', () => {
  for (const shape of ['arch', 'bridge-arch', 'wheel'] as const) {
    assert.equal(probe(shape, 0, -0.1), 0, `${shape} opening`);
    assert.ok(probe(shape, 0.4, 0) > 0, `${shape} side`);
    assert.ok(probe(shape, 0, 0.4) > 0, `${shape} top`);
  }
});

test('头盔保留内腔及底部开口，内部向上可命中壳壁', () => {
  const mesh = new Mesh(proceduralGeometry('helmet'), new MeshBasicMaterial({ side: DoubleSide }));
  const ray = new Raycaster(new Vector3(0, -0.3, 0), new Vector3(0, -1, 0));
  assert.equal(ray.intersectObject(mesh).length, 0);
  ray.ray.direction.set(0, 1, 0);
  const hits = ray.intersectObject(mesh);
  assert.ok(hits.length >= 2, 'inner and outer shell surfaces');
  assert.ok(hits[0].distance < hits.at(-1)!.distance);
  disposeTree(mesh);
});

test('全部程序化几何体具有有效顶点、法线和包围体', () => {
  for (const shape of Object.keys(proceduralShapes) as ProceduralShape[]) {
    const geometry = proceduralGeometry(shape);
    assert.ok(geometry.attributes.position.count > 0, shape);
    for (const attribute of ['position', 'normal']) {
      assert.ok(Array.from(geometry.attributes[attribute].array).every(Number.isFinite), `${shape} ${attribute}`);
    }
    geometry.computeBoundingSphere();
    assert.ok(Number.isFinite(geometry.boundingSphere!.radius) && geometry.boundingSphere!.radius > 0, shape);
    geometry.dispose();
  }
});

test('模板拷贝独立，释放或修改一个批次不污染后续模型', () => {
  const first = proceduralGeometry('helmet'), second = proceduralGeometry('helmet');
  assert.notEqual(first.attributes.position.array, second.attributes.position.array);
  const expected = second.attributes.position.getX(0);
  first.attributes.position.setX(0, 99);
  first.dispose();
  const third = proceduralGeometry('helmet');
  assert.equal(second.attributes.position.getX(0), expected);
  assert.equal(third.attributes.position.getX(0), expected);
  second.dispose();
  third.dispose();
});

test('各兵种具有可辨识的装备几何，已行动与选中状态均可生成', () => {
  const equipment = { infantry: 'shield', cavalry: 'horse-body', tuji: 'horse-body', archer: 'bow', mage: 'cloth', yellow: 'shield', cart: 'wheel' } as const;
  for (const [job, shape] of Object.entries(equipment)) {
    const unit: SceneUnit = { id: 'liu', job: job as SceneUnit['job'], side: 'player', acted: true, x: 0, y: 0, hp: 1 };
    for (const selected of [true, false]) {
      const model = figurine(unit, selected);
      assert.ok(model.getObjectByName(`miniatures:${shape}`), job);
      disposeTree(model);
    }
  }
});

test('战场模型在切换选择、跨地形移动和移除后正确更新并释放', () => {
  const unit: SceneUnit = { id: 'liu', job: 'infantry', side: 'player', acted: false, x: 0, y: 0, hp: 1 };
  const scene: BattleScene = { width: 3, height: 1, kind: 'siege', campaignBattleId: 'models', map: [['gate', 'bridge', 'high']], units: [unit] };
  const board = buildBattlefield(scene);
  assert.ok(board.group.getObjectByName('miniatures:arch'));
  assert.ok(board.group.getObjectByName('miniatures:bridge-arch'));
  board.update(scene, null, false);
  const original = board.group.getObjectByName('figurine:liu:infantry')!;
  let disposed = false;
  (original.children[0] as Mesh).geometry.addEventListener('dispose', () => disposed = true);
  unit.x = 2;
  board.update(scene, 'liu', true);
  board.tick(performance.now() + 1000);
  const moved = board.group.getObjectByName('figurine:liu:infantry')!;
  assert.ok(disposed);
  assert.equal(moved.position.x, 2);
  assert.equal(moved.position.y, 0.126);
  unit.hp = 0;
  board.update(scene, null, false);
  assert.equal(board.group.getObjectByName('figurine:liu:infantry'), undefined);
  disposeTree(board.group);
});

test('桌面与竖屏地图在重复建设后仍有有效实例和布尔城门', () => {
  const cities = [
    { id: 'zhuo', name: '涿郡', x: 20, y: 60, faction: 'liu', neighbors: ['pingyuan'] },
    { id: 'pingyuan', name: '平原', x: 60, y: 60, faction: 'yellow', neighbors: ['zhuo', 'ye'] },
    { id: 'ye', name: '邺城', x: 80, y: 20, faction: 'yellow', neighbors: ['pingyuan'] },
  ];
  for (const aspect of [1.6, 0.46, 1.6]) {
    const world = buildWorld(cities, aspect);
    assert.ok(world.group.getObjectByName('miniatures:arch'));
    assert.equal(world.hits.length, 3);
    world.tick(18000);
    world.group.traverse(node => {
      if (node instanceof InstancedMesh) {
        assert.ok(Array.from(node.instanceMatrix.array).every(Number.isFinite), node.name);
      }
    });
    disposeTree(world.group);
  }
});
