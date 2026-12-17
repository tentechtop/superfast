// Separate product; no upstream signing, update service, notarization or publish hook.
module.exports = {
 productName: 'superfast Wallet', appId: 'org.superfast.wallet.desktop',
 asar: true, asarUnpack: '**/*.{node,dll}',
 copyright: 'superfast Wallet; includes MIT-licensed Rabby Desktop',
 files: ['dist','node_modules','package.json'],
 directories: { app:'release/app', buildResources:'assets', output:'release/superfast-0.2.0-rabby.2' },
 win: { target:[{target:'nsis',arch:['x64']}], icon:'assets/icon.ico', signAndEditExecutable:false },
 nsis: { artifactName:'superfast-wallet-desktop-setup-${version}.${ext}', deleteAppDataOnUninstall:false, oneClick:false, allowToChangeInstallationDirectory:true },
 extraResources:[{from:'assets',to:'assets',filter:['**/*','!scripts/**','!fonts/SF-*','!*.icns']},{from:'LICENSE',to:'licenses/RabbyDesktop-LICENSE.txt'},{from:'SUPERFAST_UPSTREAM.json',to:'licenses/SUPERFAST_UPSTREAM.json'}],
 npmRebuild: false, publish: null
};
