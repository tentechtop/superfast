const fs=require('node:fs');
let x=fs.readFileSync('.build/android-rn-journal-build.cjs','utf8');
x=x.replaceAll('product-build-first.json','product-build-second.json')
 .replaceAll('product-build-driver-before.snapshot','product-build-second-driver-before.snapshot')
 .replaceAll('product-gradle-driver-before.snapshot','product-gradle-second-driver-before.snapshot')
 .replaceAll("dir+'/source-before'","dir+'/source-second-before'")
 .replaceAll("dir+'/source-before/'","dir+'/source-second-before/'")
 .replaceAll("'/build-'","'/build-second-'")
 .replace("...sources.filter(p=>!p.endsWith('.gradle'))","'tests/native/task-journal-rn/runtime.ts'")
 .replace("fs.copyFileSync('.build/android-rn-journal-build.cjs'","fs.copyFileSync('.build/android-rn-journal-build-second.cjs'");
fs.writeFileSync('.build/android-rn-journal-build-second.cjs',x,{flag:'wx'});
