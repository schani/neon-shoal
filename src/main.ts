import { Engine } from './engine';
import { Game, Store } from './game';
import { createGrid, LEVELS, Town } from './model';
import { CityScene } from './scene';
import { mountUi } from './ui/ui';

const canvas = document.querySelector('canvas')!;
const uiRoot = document.querySelector<HTMLElement>('#ui')!;

/** Drives the loading screen drawn by index.html. */
const milestone = (done: number): Promise<void> => {
  document.documentElement.style.setProperty('--boot', String(done));
  return new Promise((next) => setTimeout(next));
};

/** Shown by index.html. A chip that went away does not come back. */
const trouble = (what: string | null): void => {
  const { dataset } = document.body;
  if (dataset.error === 'gpu-lost') return;
  if (what) dataset.error = what;
  else delete dataset.error;
};

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  document.fonts.load('1em "National Park"').catch(() => {});
  await milestone(0.1);
  CityScene.prepare();
  const grid = createGrid();
  const town = new Town(grid);
  await milestone(0.2);
  const demo = params.get('demo');
  const store = Store.browser(grid.cellCount);
  const engine = await Engine.create(canvas, grid.cellCount * LEVELS, trouble, demo ? 'high' : store.quality());
  await milestone(0.5);
  const scene = new CityScene(engine, town);
  const game = new Game(scene, town, canvas, store);
  await milestone(0.65);

  const resize = () => {
    scene.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2));
    game.resized();
  };
  addEventListener('resize', resize);
  resize();

  if (!demo || !game.openDemo(demo, params.has('noui'))) game.openTitle();
  await milestone(0.7);
  await scene.warmup((p) => void milestone(0.7 + 0.25 * p));
  game.rehearse();
  Object.assign(window, { __ns: { engine, scene, game, town, grid } });

  await new Promise<void>((opened) => {
    let last = performance.now();
    let frames = 0;
    let open = false;
    engine.renderer.setAnimationLoop((now: number) => {
      if (!engine.due(now)) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      game.update(dt);
      if (open || ++frames < 2 || !scene.settled) return;
      open = true;
      opened();
    });
  });
  scene.open();
  if (!params.has('noui')) mountUi(uiRoot, game);
  document.body.dataset.ready = '1';
  void milestone(1);
}

boot().catch((e: unknown) => {
  console.error(e);
  trouble(e instanceof Error ? e.message : String(e));
});
