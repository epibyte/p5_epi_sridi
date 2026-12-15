// run via: npx rollup -c
// git tag v0.0.5
// git push origin v0.0.5
// call: https://cdn.jsdelivr.net/gh/epibyte/p5_epi_sridi@v0.0.5/dist/p5-epi-sridi.js
import resolve from '@rollup/plugin-node-resolve';

export default {
  input: 'index.js',
  output: {
    file: 'dist/p5-epi-sridi.js',
    format: 'iife',            // Immediately Invoked Function Expression
    name: 'EpiSriDiPckg',      // Global namespace when included via script tag
  },
  plugins: [resolve()],
};