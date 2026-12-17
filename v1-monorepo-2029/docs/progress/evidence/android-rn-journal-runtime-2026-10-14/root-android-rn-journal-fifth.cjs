const fs=require('node:fs');
let x=fs.readFileSync('.build/android-rn-journal-build-fourth.cjs','utf8');
x=x.replaceAll('product-build-fourth.json','product-build-fifth.json')
 .replaceAll('product-build-fourth-driver-before.snapshot','product-build-fifth-driver-before.snapshot')
 .replaceAll('product-gradle-fourth-driver-before.snapshot','product-gradle-fifth-driver-before.snapshot')
 .replaceAll('source-fourth-before','source-fifth-before')
 .replaceAll('/build-fourth-','/build-fifth-')
 .replaceAll('android-rn-journal-build-fourth.cjs','android-rn-journal-build-fifth.cjs');
fs.writeFileSync('.build/android-rn-journal-build-fifth.cjs',x,{flag:'wx'});
