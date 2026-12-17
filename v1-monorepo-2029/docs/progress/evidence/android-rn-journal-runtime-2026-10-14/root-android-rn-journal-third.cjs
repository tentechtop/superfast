const fs=require('node:fs');
let x=fs.readFileSync('.build/android-rn-journal-build-second.cjs','utf8');
x=x.replaceAll('product-build-second.json','product-build-third.json')
 .replaceAll('product-build-second-driver-before.snapshot','product-build-third-driver-before.snapshot')
 .replaceAll('product-gradle-second-driver-before.snapshot','product-gradle-third-driver-before.snapshot')
 .replaceAll('source-second-before','source-third-before')
 .replaceAll('/build-second-','/build-third-')
 .replaceAll('android-rn-journal-build-second.cjs','android-rn-journal-build-third.cjs')
 .replace(" run('new-format',process.execPath,['node_modules/prettier/bin/prettier.cjs','--check','tests/native/task-journal-rn/runtime.ts'],60000);",'')
 .replace(" run('new-typecheck',process.execPath,['node_modules/typescript/bin/tsc','-p','tests/native/task-journal-rn/tsconfig.json'],60000);",'');
fs.writeFileSync('.build/android-rn-journal-build-third.cjs',x,{flag:'wx'});
