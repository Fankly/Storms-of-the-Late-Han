import {defineConfig} from '@playwright/test';
import {existsSync} from 'node:fs';

const baseURL='http://127.0.0.1:43173';
const localChrome=existsSync('/Applications/Google Chrome.app') && process.platform==='darwin';
export default defineConfig({
  testDir:'tests/e2e',
  workers:1,
  timeout:30_000,
  expect:{timeout:5_000},
  reporter:'list',
  use:{
    baseURL,
    browserName:'chromium',
    channel:localChrome?'chrome':undefined,
    launchOptions:{args:['--enable-unsafe-swiftshader']},
    reducedMotion:'reduce',
    viewport:{width:1440,height:900},
    screenshot:'only-on-failure',
    trace:'retain-on-failure',
  },
  webServer:{
    command:'npm run preview -- --port 43173 --strictPort',
    url:baseURL+'/play.html',
    reuseExistingServer:false,
  },
});
