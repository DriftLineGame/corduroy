import * as THREE from 'three/webgpu';
import './render/lights';
import '@fontsource/barlow-semi-condensed/500.css';
import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import './ui/style.css';
import { Game, RELOAD } from './game/game';
import { pickPreset } from './game/perf';
import { loadSettings, saveSettings } from './game/settings';
import { Input } from './input/input';
import { Guard } from './render/guard';
import { setupModels } from './render/assets';
import { Splash } from './ui/splash';
import { h } from './ui/dom';
import { fetchLoops } from './audio/loops';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

async function main(): Promise<void> {
  const settings = loadSettings(), first = settings.preset === null;
  const input = new Input(canvas);
  const splash = new Splash(sessionStorage.getItem(RELOAD) !== null);
  document.body.append(splash.el);
  const skip = setInterval(() => { input.poll(0.05); if (input.takeAny()) splash.skip(); }, 50);
  splash.say('Loading');
  // let the splash paint before the heavy work starts
  await new Promise((r) => setTimeout(r, 120));
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).has('webgl') || Guard.fallback });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();
  setupModels(renderer);
  const game = new Game(renderer, input, settings, ui);
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('test')) {
    (window as any).game = game;
    (window as any).dev = await import('./game/dev');
  }
  if (new URLSearchParams(location.search).has('lite')) game.perf.pin = -1; // test scripts choose when to draw
  fetchLoops();
  await game.build((s) => splash.say(s));
  if (first) {
    splash.say('Choosing graphics settings');
    const ms = await game.bench();
    settings.preset = pickPreset(ms);
    saveSettings(settings);
    console.info(`Graphics test: ${ms.toFixed(1)} ms a frame on Medium, so ${settings.preset}`);
    if (settings.preset !== 'medium') { sessionStorage.setItem(RELOAD, sessionStorage.getItem(RELOAD) ?? 'press'); location.reload(); return; }
  }
  clearInterval(skip);
  await splash.finish();
  await game.start();
}

main().catch((e) => {
  console.error(e);
  document.querySelector('.splash')?.remove();
  document.body.append(h('div.failure', { role: 'alert' }, h('h2', null, 'Corduroy could not start'),
    h('p', null, 'It needs a browser with WebGPU or WebGL 2. Try the latest Safari or Chrome, close other heavy tabs, then reload.'),
    h('p', null, String((e as Error)?.message ?? e)), h('button.item.focus', { type: 'button', onclick: () => location.reload() }, 'Reload')));
});
