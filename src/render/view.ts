import type { City } from '../core/model.ts';
import type { BattleScene } from './battlefield.ts';
import type { createViewport } from './viewport.ts';

export type MapCity = Pick<City, 'id' | 'name' | 'x' | 'y' | 'neighbors'> & { faction: string };
export type View = (
  | { kind: 'world'; cities: MapCity[]; selected: string }
  | { kind: 'battle'; battle: BattleScene; selected: string | null }
) & { host?: string };
type Viewport = ReturnType<typeof createViewport>;
export type MapControl = 'in' | 'out' | 'reset';

export function viewController(button: HTMLButtonElement, notify: (text: string) => void) {
  let latest: View | undefined;
  let viewport: Viewport | undefined;
  let overhead = false,
    loading = false,
    disposed = false;
  try {
    overhead = localStorage.getItem('han-camera-mode') === 'overhead';
  } catch {
    /* optional preference */
  }
  function refreshButton() {
    button.textContent = loading ? '载入沙盘…' : overhead ? '立体视角' : '俯瞰视角';
    button.disabled = loading || latest?.kind === 'battle';
    button.setAttribute('aria-pressed', String(overhead));
    button.setAttribute('aria-label', overhead ? '切换至立体视角' : '切换至俯瞰视角');
  }
  function failed(error: unknown) {
    console.warn('Three.js renderer unavailable', error);
    viewport?.dispose();
    viewport = undefined;
    const host = document.getElementById(
      latest?.host || (latest?.kind === 'battle' ? 'board-surface' : 'world-map'),
    );
    if (host && !host.querySelector('.viewport-error')) {
      const message = document.createElement('div');
      message.className = 'viewport-error';
      message.innerHTML =
        '<strong>立体沙盘暂时无法显示</strong><p>请启用浏览器的硬件加速，或重试载入。当前游戏进度已保留。</p><button type="button" class="primary">重新载入沙盘</button>';
      message.querySelector('button')!.onclick = () => {
        message.remove();
        if (latest) void render(latest);
      };
      host.append(message);
    }
    notify('沙盘渲染暂不可用，可在地图中重试。');
    refreshButton();
  }
  async function render(next: View) {
    latest = next;
    if (disposed || loading) return;
    try {
      if (!viewport) {
        loading = true;
        refreshButton();
        const { createViewport } = await import('./viewport.ts');
        if (disposed) return;
        viewport = createViewport(failed);
      }
      viewport.setOverhead(overhead);
      viewport.display(latest);
    } catch (error) {
      failed(error);
    } finally {
      loading = false;
      refreshButton();
    }
  }
  button.onclick = () => {
    overhead = !overhead;
    try {
      localStorage.setItem('han-camera-mode', overhead ? 'overhead' : 'relief');
    } catch {
      /* optional preference */
    }
    viewport?.setOverhead(overhead);
    refreshButton();
  };
  function control(action: MapControl) {
    viewport?.control(action);
  }
  refreshButton();
  function dispose() {
    disposed = true;
    viewport?.dispose();
    viewport = undefined;
    button.onclick = null;
  }
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) dispose();
  });
  if (import.meta.hot) import.meta.hot.dispose(dispose);
  return { render, control };
}
