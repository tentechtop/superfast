const fs=require('node:fs');
let x=fs.readFileSync('.build/android-rn-journal-build-third.cjs','utf8');
x=x.replaceAll('product-build-third.json','product-build-fourth.json')
 .replaceAll('product-build-third-driver-before.snapshot','product-build-fourth-driver-before.snapshot')
 .replaceAll('product-gradle-third-driver-before.snapshot','product-gradle-fourth-driver-before.snapshot')
 .replaceAll('source-third-before','source-fourth-before')
 .replaceAll('/build-third-','/build-fourth-')
 .replaceAll('android-rn-journal-build-third.cjs','android-rn-journal-build-fourth.cjs');
fs.writeFileSync('.build/android-rn-journal-build-fourth.cjs',x,{flag:'wx'});
