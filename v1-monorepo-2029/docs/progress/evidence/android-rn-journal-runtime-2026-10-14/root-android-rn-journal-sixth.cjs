const fs=require('node:fs');
let x=fs.readFileSync('.build/android-rn-journal-build-fifth.cjs','utf8');
x=x.replaceAll('product-build-fifth.json','product-build-sixth.json')
 .replaceAll('product-build-fifth-driver-before.snapshot','product-build-sixth-driver-before.snapshot')
 .replaceAll('product-gradle-fifth-driver-before.snapshot','product-gradle-sixth-driver-before.snapshot')
 .replaceAll('source-fifth-before','source-sixth-before')
 .replaceAll('/build-fifth-','/build-sixth-')
 .replaceAll('android-rn-journal-build-fifth.cjs','android-rn-journal-build-sixth.cjs')
 .replace("try{\n","try{\n run('changed-format',process.execPath,['node_modules/prettier/bin/prettier.cjs','--ignore-path','','--check','tests/native/task-journal-rn/runtime.ts','tests/native/task-journal-rn/product-wallet-entry.js','tests/native/task-journal-rn/product-admin-entry.js','tests/native/task-journal-rn/runtime.README.md','tests/native/task-journal-rn/product-runtime.README.md'],60000);\n run('changed-typecheck',process.execPath,['node_modules/typescript/bin/tsc','-p','tests/native/task-journal-rn/tsconfig.json'],60000);\n");
fs.writeFileSync('.build/android-rn-journal-build-sixth.cjs',x,{flag:'wx'});
