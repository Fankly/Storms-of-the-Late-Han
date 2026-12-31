import {defineConfig} from 'vite';
export default defineConfig({base:'./',appType:'mpa',server:{host:'127.0.0.1',port:4173},build:{rolldownOptions:{input:['index.html','play.html'],output:{codeSplitting:{groups:[{name:'graphics',test:/three[\/]build[\/]three.module/},{name:'geometry',test:/three[\/]build[\/]three.core/}]}}}}});
