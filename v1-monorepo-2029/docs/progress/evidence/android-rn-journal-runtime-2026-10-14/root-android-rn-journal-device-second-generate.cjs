const fs=require('node:fs');
let x=fs.readFileSync('.build/android-rn-journal-device.cjs','utf8');
x=x.replaceAll('device-first.json','device-second.json')
 .replaceAll('device-driver-before.snapshot','device-second-driver-before.snapshot')
 .replaceAll(".build/android-rn-journal-device.cjs",".build/android-rn-journal-device-second.cjs")
 .replaceAll("String(++serial).padStart(3,'0')","'second-'+String(++serial).padStart(3,'0')")
 .replaceAll('normal-wallet-top-filtered.raw','second-normal-wallet-top-filtered.raw')
 .replace("/^superfast-m0-preview\\r?\\nOK\\r?\\n$/.test(command('avd',['emu','avd','name']).stdout.toString())","command('avd',['emu','avd','name']).stdout.toString().replace(/\\r{1,2}\\n/g,'\\n')==='superfast-m0-preview\\nOK\\n'");
fs.writeFileSync('.build/android-rn-journal-device-second.cjs',x,{flag:'wx'});
