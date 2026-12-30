import {
  Box3,
  DirectionalLight,
  HemisphereLight,
  OrthographicCamera,
  PCFShadowMap,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  Color,
  Plane,
} from 'three';
import { buildWorld, worldIncline, worldWidth } from './world.ts';
import { buildBattlefield, boardIncline } from './battlefield.ts';
import { disposeTree } from './geometry.ts';
import type { View, MapControl } from './view.ts';

export function createViewport(onFailure: (error: unknown) => void) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'relief';
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'default' });
  if (!context) throw new Error('WebGL 2 unavailable');
  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  scene.background = new Color('#7e9c7c');
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 150);
  const light = new DirectionalLight('#ffedcc', 2.16);
  light.position.set(-13, 23, 11);
  light.castShadow = true;
  Object.assign(light.shadow.camera, { left: -23, right: 23, top: 30, bottom: -30, near: 1, far: 85 });
  light.shadow.mapSize.set(1536, 1536);
  light.shadow.normalBias = 0.018;
  light.shadow.bias = -0.00032;
  light.shadow.radius = 2;
  scene.add(new HemisphereLight('#fff6e5', '#799c8b', 1.65), light);
  const raycaster = new Raycaster();
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pan = new Vector3();
  let zoom = 1,
    overhead = false;
  let world: ReturnType<typeof buildWorld> | undefined;
  let board: ReturnType<typeof buildBattlefield> | undefined;
  let current: View | undefined;
  let active: HTMLElement | undefined;
  let animation = 0,
    lastKey = '',
    disposed = false;
  let drag: { id: number; x: number; y: number; startX: number; startY: number; moved: boolean } | undefined;
  let suppressClick = false;
  function renderFrame(time: number) {
    animation = 0;
    if (disposed || !active || document.hidden) return;
    try {
      const moving = board?.tick(time);
      const living = world && !reduced.matches && world.tick(time);
      renderer.render(scene, camera);
      if (moving || living) animation = requestAnimationFrame(renderFrame);
    } catch (error) {
      onFailure(error);
    }
  }
  function invalidate() {
    if (!animation && !disposed) animation = requestAnimationFrame(renderFrame);
  }
  function releaseScene() {
    if (board) disposeTree(board.group);
    if (world) disposeTree(world.group);
    world = undefined;
    board = undefined;
    lastKey = '';
  }
  function positionLabels() {
    if (!world || !active) return;
    for (const { city, x, z } of world.sites) {
      const node = active.querySelector<HTMLElement>('[data-city="' + CSS.escape(city.id) + '"]');
      if (!node) continue;
      const p = new Vector3(x, 0, z).project(camera);
      node.style.setProperty('--city-x', (p.x * 0.5 + 0.5) * 100 + '%');
      node.style.setProperty('--city-y', (-p.y * 0.5 + 0.5) * 100 + '%');
      node.style.left = (p.x * 0.5 + 0.5) * 100 + '%';
      node.style.top = (-p.y * 0.5 + 0.5) * 100 + '%';
    }
    active.dataset.zoom = zoom.toFixed(2);
  }
  function updateCamera() {
    if (!active || !current) return;
    const aspect = active.clientWidth / active.clientHeight;
    const incline = current.kind === 'world' ? (overhead ? 0.97 : worldIncline) : boardIncline;
    const width = current.kind === 'world' ? worldWidth : current.battle.width;
    const height = current.kind === 'world' ? worldWidth / aspect : current.battle.height * incline;
    const target = current.kind === 'world' ? pan : new Vector3();
    camera.position.set(target.x, 48 * incline, target.z + 48 * Math.sqrt(1 - incline * incline));
    camera.lookAt(target);
    Object.assign(camera, {
      left: -width / 2,
      right: width / 2,
      top: height / 2,
      bottom: -height / 2,
      zoom: current.kind === 'world' ? zoom : 1,
    });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    positionLabels();
    invalidate();
  }
  function resize() {
    if (!active || !current || disposed) return;
    const width = active.clientWidth,
      height = active.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3300000 / (width * height)));
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
    }
    if (current.kind === 'world') {
      const key = 'world/' + aspect.toFixed(3) + '/' + current.cities.map((c) => c.id + c.faction).join('.');
      if (!world || lastKey !== key) {
        releaseScene();
        world = buildWorld(current.cities, aspect);
        world.tick(0);
        lastKey = key;
        scene.add(world.group);
      }
      world.select(current.selected);
    } else {
      const t = current.battle;
      const key = t.campaignBattleId + '-' + t.kind + '-' + t.map.map((row) => row.join(',')).join('/');
      if (!board || key !== lastKey) {
        releaseScene();
        board = buildBattlefield(t);
        lastKey = key;
        scene.add(board.group);
      }
      board.update(t, current.selected, !reduced.matches);
    }
    updateCamera();
  }
  function handleResize() {
    try {
      resize();
    } catch (error) {
      onFailure(error);
    }
  }
  const observer = new ResizeObserver(handleResize);
  function setRay(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    raycaster.setFromCamera(
      new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2),
      camera,
    );
  }
  function hit(event: PointerEvent | MouseEvent) {
    if (!world || !active) return;
    setRay(event.clientX, event.clientY);
    const bounds = new Box3(),
      size = new Vector3(3.48, 2.32, 2.62),
      point = new Vector3();
    const candidates = world.hits.map(({ id, center }) => ({
      id,
      point: raycaster.ray.intersectBox(bounds.setFromCenterAndSize(center, size), point)?.clone(),
    }));
    return candidates
      .filter((item) => item.point)
      .sort((a, b) => a.point!.distanceTo(camera.position) - b.point!.distanceTo(camera.position))[0]?.id;
  }
  function applyZoom(value: number, clientX?: number, clientY?: number) {
    if (current?.kind !== 'world') return;
    const before = new Vector3(),
      after = new Vector3();
    if (clientX !== undefined && clientY !== undefined) {
      setRay(clientX, clientY);
      raycaster.ray.intersectPlane(ground, before);
    }
    zoom = Math.max(0.82, Math.min(2.5, value));
    updateCamera();
    if (clientX !== undefined && clientY !== undefined) {
      setRay(clientX, clientY);
      raycaster.ray.intersectPlane(ground, after);
      pan.add(before.sub(after));
      clampPan();
      updateCamera();
    }
  }
  function clampPan() {
    pan.x = Math.max(-7, Math.min(7, pan.x));
    const maxZ = Math.max(4, active ? (worldWidth / active.clientWidth) * active.clientHeight * 0.38 : 7);
    pan.z = Math.max(-maxZ, Math.min(maxZ, pan.z));
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (!world || event.pointerType !== 'mouse' || event.button !== 0) return;
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!world || event.pointerType !== 'mouse') return;
    if (drag?.id === event.pointerId) {
      const dx = event.clientX - drag.x,
        dy = event.clientY - drag.y;
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 5) drag.moved = true;
      if (drag.moved && active) {
        pan.x -= (dx * worldWidth) / active.clientWidth / zoom;
        pan.z -= (dy * worldWidth) / active.clientWidth / (overhead ? 0.97 : worldIncline) / zoom;
        clampPan();
        updateCamera();
        canvas.style.cursor = 'grabbing';
      }
      drag.x = event.clientX;
      drag.y = event.clientY;
    } else canvas.style.cursor = hit(event) ? 'pointer' : 'grab';
  });
  function endPointer(event: PointerEvent) {
    if (drag?.id === event.pointerId) {
      suppressClick = drag.moved || suppressClick;
      drag = undefined;
    }
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    canvas.style.cursor = 'grab';
    if (event.type === 'pointercancel') suppressClick = false;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('click', (event) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const id = hit(event);
    if (id) active?.querySelector<HTMLButtonElement>('[data-city="' + CSS.escape(id) + '"]')?.click();
  });
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (current?.kind !== 'world') return;
      event.preventDefault();
      applyZoom(
        zoom * Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) * 0.0018),
        event.clientX,
        event.clientY,
      );
    },
    { passive: false },
  );
  const lost = (event: Event) => {
    event.preventDefault();
    onFailure(new Error('WebGL context lost'));
  };
  canvas.addEventListener('webglcontextlost', lost);
  document.addEventListener('visibilitychange', invalidate);
  window.addEventListener('resize', handleResize);
  function display(next: View) {
    current = next;
    const host = document.getElementById(next.host || (next.kind === 'world' ? 'world-map' : 'board-surface'))!;
    if (active !== host) {
      active?.classList.remove('is-3d');
      observer.disconnect();
      active = host;
      host.prepend(canvas);
      observer.observe(host);
    }
    host.querySelector('.viewport-error')?.remove();
    host.classList.add('is-3d');
    resize();
  }
  function setOverhead(value: boolean) {
    if (overhead !== value) {
      overhead = value;
      updateCamera();
    }
  }
  function control(action: MapControl) {
    if (action === 'reset') {
      zoom = 1;
      pan.set(0, 0, 0);
      updateCamera();
    } else applyZoom(zoom * (action === 'in' ? 1.2 : 1 / 1.2));
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animation);
    observer.disconnect();
    canvas.removeEventListener('webglcontextlost', lost);
    document.removeEventListener('visibilitychange', invalidate);
    window.removeEventListener('resize', handleResize);
    active?.classList.remove('is-3d');
    releaseScene();
    light.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  return { display, dispose, setOverhead, control };
}
