import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  appType: 'mpa',
  server: {host:'127.0.0.1', port: Number(process.env.PORT || 4173)},
  preview: {host:'127.0.0.1', port: 4173},
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {name:'three-core',test:/three[\\/]build[\\/]three\.core\.js$/,priority:20},
            {name:'three-webgl',test:/three[\\/]build[\\/]three\.module\.js$/},
          ],
        }
      },
      input: Object.fromEntries(['index', 'play', 'tactics', 'campaign'].map(name=>[name,resolve(import.meta.dirname,name+'.html')])),
    },
  },
});
