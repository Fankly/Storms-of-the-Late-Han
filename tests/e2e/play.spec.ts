import { test, expect, type Page } from '@playwright/test';
import { createGame, command } from '../../src/core/campaign.ts';
import { marchTemplate, playtestPreset, simulateMarch, autoPlayerPhase } from '../../src/simulation/autoplay.ts';
import type { CampaignState } from '../../src/core/model.ts';

const saveKey = 'han-h0-playtest-v1';
const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const messages: string[] = [];
  errors.set(page, messages);
  page.on('pageerror', (e) => messages.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') messages.push(msg.text());
  });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

async function saved(page: Page): Promise<CampaignState> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state, saveKey);
}
async function seed(page: Page, state: CampaignState, preBattle?: CampaignState) {
  await page.addInitScript(
    ({ key, data }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, data);
    },
    { key: saveKey, data: JSON.stringify({ state, preBattle, history: preBattle ? [preBattle] : [] }) },
  );
}
async function start(page: Page) {
  await page.goto('/');
  await expect(page.locator('#world-map canvas')).toBeVisible();
  await expect(page.locator('#modal')).not.toBeVisible();
  await expect(page.locator('#city-labels button')).toHaveCount(3);
  await expect(page.locator('#command-drawer')).not.toBeVisible();
}
async function deploy(page: Page) {
  await page.locator('#execute-btn').click();
  await page.locator('[data-confirm-launch]').click();
  await expect(page.locator('#battle-view')).toBeVisible();
  await expect(page.locator('#board-surface canvas')).toBeVisible();
}
async function resume(page: Page) {
  await expect(page.locator('#world-map canvas')).toBeVisible();
  await page.locator('#resume-battle-btn').click();
  await expect(page.locator('#board-surface canvas')).toBeVisible();
}

test('首页铺满大地图，模型选城、缩放、拖动和复位，切视角保持 Three.js', async ({ page }) => {
  await start(page);
  const canvas = page.locator('#world-map canvas');
  const rect = (await canvas.boundingBox())!;
  expect(rect.width).toBe(1440);
  expect(rect.height).toBeGreaterThan(800);
  const label = page.locator('[data-city="pingyuan"]');
  const center = await label.evaluate((node) => ({
    x: parseFloat((node as HTMLElement).style.getPropertyValue('--city-x')),
    y: parseFloat((node as HTMLElement).style.getPropertyValue('--city-y')),
  }));
  await canvas.click({ position: { x: (rect.width * center.x) / 100, y: (rect.height * center.y) / 100 - 25 } });
  await expect(page.locator('#city-detail h2')).toHaveText('平原');
  await page.locator('[data-map-control="in"]').click();
  await expect(page.locator('#world-map')).toHaveAttribute('data-zoom', '1.20');
  const before = (await label.boundingBox())!;
  await page.mouse.move(860, 360);
  await page.mouse.down();
  await page.mouse.move(960, 400, { steps: 8 });
  await page.mouse.up();
  const after = (await label.boundingBox())!;
  expect(after.x - before.x).toBeGreaterThan(80);
  await page.locator('[data-map-control="reset"]').click();
  await expect(page.locator('#world-map')).toHaveAttribute('data-zoom', '1.00');
  await page.locator('#view-mode').click();
  await expect(page.locator('#view-mode')).toHaveText('立体视角');
  await expect(canvas).toBeVisible();
  await page.reload();
  await expect(page.locator('#view-mode')).toHaveText('立体视角');
  await expect(canvas).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 680 });
  await expect(page.locator('.map-app')).toHaveCSS('min-width', '1280px');
  const smallWindow = (await page.locator('.map-app').boundingBox())!;
  expect(smallWindow.width).toBe(1280);
  expect(smallWindow.height).toBe(720);
  await expect(page.locator('.command-dock')).toHaveCSS('flex-direction', 'row');
});

test('图标工具栏打开政令，学堂执行可回退，刷新优先展示大地图', async ({ page }) => {
  await start(page);
  await page.locator('[data-dock="academy"]').click();
  await expect(page.locator('#command-drawer')).toBeVisible();
  await page.locator('#execute-btn').click();
  expect((await saved(page)).officers[0].courses.short.level).toBe(2);
  await page.reload();
  await expect(page.locator('#command-drawer')).not.toBeVisible();
  await expect(page.locator('#resource-hud')).toContainText('2');
  await page.keyboard.press('z');
  expect((await saved(page)).officers[0].courses.short.level).toBe(0);
  await page.locator('[data-dock="officers"]').click();
  await expect(page.locator('#officers-drawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#officers-drawer')).not.toBeVisible();
  await page.locator('[data-city-info="zhuo"]').click();
  await expect(page.locator('#modal')).toContainText('城池情报');
});

test('编成、后台推演、攻城、地图与战场切换、代打与重试', async ({ page }) => {
  const initial = createGame();
  await seed(page, initial);
  await start(page);
  await page.locator('[data-dock="march"]').click();
  await page.locator('[data-march-template="heavy"]').click();
  const plan = marchTemplate(initial, 'zhuo', 'siege', 'heavy');
  const expected = simulateMarch(initial, plan);
  const forecast = page.waitForEvent('worker');
  await page.locator('#simulate-march-btn').click();
  await forecast;
  await expect(page.locator('.sim-result')).toContainText(String(expected.report.survivors));
  expect(await saved(page)).toEqual(initial);
  await deploy(page);
  const before = command(initial, plan);
  expect((await saved(page)).activeBattle?.tactical).toEqual(before.activeBattle!.tactical);
  await expect(page.locator('canvas')).toHaveCount(1);
  await page.keyboard.press('t');
  expect(await page.locator('#board .danger').count()).toBeGreaterThan(0);
  await page.locator('#board [data-x="3"][data-y="3"]').click();
  await expect(page.locator('#board [data-x="3"][data-y="3"]')).toHaveClass(/selected/);
  await page.keyboard.press('z');
  const phase = page.waitForEvent('worker');
  await page.locator('#bot-turn-btn').click();
  await phase;
  await expect(page.locator('#battle-turn')).toContainText('02');
  expect((await saved(page)).activeBattle?.tactical).toEqual(autoPlayerPhase(before.activeBattle!.tactical));
  await page.locator('#world-btn').click();
  await expect(page.locator('#world-map canvas')).toBeVisible();
  await expect(page.locator('#month-btn')).not.toBeVisible();
  await page.locator('#resume-battle-btn').click();
  await expect(page.locator('#battle-turn')).toContainText('02');
  await page.reload();
  await resume(page);
  await expect(page.locator('#battle-turn')).toContainText('02');
  await page.locator('#retry-btn').click();
  await page.locator('[data-dialog="retry"]').click();
  await expect(page.locator('#world-map canvas')).toBeVisible();
  expect((await saved(page)).cities).toEqual(initial.cities);
});

for (const [width, height, kind] of [
  [1280, 720, 'intercept'],
  [1440, 900, 'siege'],
  [1920, 1080, 'rescue'],
] as const) {
  test('桌面 ' + width + '×' + height + ' · ' + kind + ' 棋盘与三维场景对齐', async ({ page }) => {
    await page.setViewportSize({ width, height });
    const initial = createGame('feb-prep');
    const next = command(initial, marchTemplate(initial, 'zhuo', kind, 'heavy'));
    const t = next.activeBattle!.tactical;
    await seed(page, next, initial);
    await page.goto('/play.html');
    await expect(page.locator('#world-map canvas')).toBeVisible();
    const quest = (await page.locator('.quest-card').boundingBox())!;
    const city = (await page.locator('.city-card').boundingBox())!;
    const dock = (await page.locator('.command-dock').boundingBox())!;
    expect(quest.y + quest.height).toBeLessThan(city.y);
    expect(city.y + city.height).toBeLessThan(dock.y);
    await expect(page.locator('.quest-card-footer button')).toBeInViewport();
    await expect(page.locator('.city-card-actions button').first()).toBeInViewport();
    await resume(page);
    await expect(page.locator('#board button')).toHaveCount(t.width * t.height);
    const canvas = (await page.locator('#board-surface canvas').boundingBox())!;
    const edge = (await page.locator('#board button').last().boundingBox())!;
    expect(Math.abs(edge.x + edge.width - canvas.x - canvas.width)).toBeLessThan(1);
    expect(Math.abs(edge.y + edge.height - canvas.y - canvas.height)).toBeLessThan(1);
    expect(edge.width).toBeGreaterThan(40);
    expect(canvas.y + canvas.height).toBeLessThan(height);
    await expect(page.locator('#end-turn-btn')).toBeInViewport();
    await expect(page.locator('#battle-squad')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.keyboard.press('2');
    await expect(page.locator('#battle-unit-panel')).toContainText(
      t.units.filter((u) => u.side === 'player')[1].name,
    );
    expect(await saved(page)).toEqual(next);
  });
}

test('手动守城、地图中恢复战斗、弃城后月份续结和回退', async ({ page }) => {
  const initial = playtestPreset('counter');
  await seed(page, initial);
  await start(page);
  await page.locator('#month-btn').click();
  await page.locator('[data-dialog="confirm-month"]').click();
  await expect(page.locator('#battle-title')).toContainText('平原守城');
  await page.reload();
  await resume(page);
  await page.locator('#retreat-btn').click();
  await page.locator('[data-dialog="confirm-retreat"]').click();
  const state = await saved(page);
  expect(state.tick).toBe(initial.tick + 1);
  expect(state.activeBattle).toBeNull();
  expect(state.pendingMonth).toBeNull();
  expect(state.cities[1].faction).toBe('yellow');
  await page.locator('#undo-btn').click();
  expect(await saved(page)).toEqual(initial);
});

test('WebGL 暂不可用时显示重试，恢复后仍使用 Three.js 地图', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (type: string, ...args: unknown[]) {
        return type === 'webgl2' && document.documentElement.dataset.allowWebgl !== 'true'
          ? null
          : Reflect.apply(original, this, [type, ...args]);
      },
    });
  });
  await page.goto('/play.html');
  await expect(page.locator('.viewport-error')).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.evaluate(() => (document.documentElement.dataset.allowWebgl = 'true'));
  await page.locator('.viewport-error button').click();
  await expect(page.locator('#world-map canvas')).toBeVisible();
  await expect(page.locator('.viewport-error')).toHaveCount(0);
});

test('两关与八城入口均使用 Three.js 并保持可玩', async ({ page }) => {
  await page.goto('/tactics.html');
  await page.keyboard.press('Escape');
  await expect(page.locator('#board-surface canvas')).toBeVisible();
  await expect(page.locator('#board .tile')).toHaveCount(140);
  await page.locator('#end-turn').click();
  await expect(page.locator('#turn')).toContainText('02');
  await page.goto('/campaign.html');
  await expect(page.locator('#world-map canvas')).toBeVisible();
  await expect(page.locator('#city-labels button')).toHaveCount(8);
  await page.locator('#execute').click();
  await expect(page.locator('#undo')).toBeEnabled();
  await page.locator('#undo').click();
  await expect(page.locator('#undo')).toBeDisabled();
});
