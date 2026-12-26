import {execSync} from 'node:child_process';import {readFileSync} from 'node:fs';import {gzipSync} from 'node:zlib';
const p='packages/core/src/layout/textConformance/expected.json';const now=JSON.parse(readFileSync(p));
const was=JSON.parse(execSync('git show HEAD:'+p,{maxBuffer:1e9}));const out={};let moved=0;
for(const [k,v] of Object.entries(now.cases)){const w=was.cases[k];if(!w||w.fingerprint!==v.fingerprint||/word-spacing|soft-hyphen|tab-adv/.test(k))out[k]=v;else if(JSON.stringify(w.chrome)!==JSON.stringify(v.chrome)){moved++;console.log('MOVED',k,JSON.stringify(w.chrome),JSON.stringify(v.chrome))}}
console.log('moved',moved,'new',Object.keys(out).length);
const b=gzipSync(JSON.stringify(out)).toString('base64');for(let i=0;i<b.length;i+=4000)console.log('DUMP '+b.slice(i,i+4000));