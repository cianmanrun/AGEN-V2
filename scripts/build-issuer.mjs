import { build } from 'esbuild';
await build({entryPoints:['issuer/launch.js'],outfile:'app/assets/issuer.bundle.js',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,legalComments:'eof',inject:['issuer/shim.js'],define:{global:'globalThis','process.env.NODE_ENV':'"production"','process.env.ANCHOR_BROWSER':'"true"','process.env.BROWSER':'"true"'}});
