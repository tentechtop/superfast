const {dirname,resolve}=require("node:path");
const publicCodec=resolve(__dirname,"shared/native-wallet.mjs");
module.exports = {
  input:"src/index.js", output:{path:"dist",filename:"bundle.js"}, server:{port:8080},
  // Shared public helpers live outside this package. Resolve their hash import
  // to this package's locked dependency when building the standalone archive.
  customizeWebpackConfig:config=>({...config,resolve:{...config.resolve,alias:{...config.resolve?.alias,"../../../shared/native-wallet.mjs$":publicCodec,"@noble/hashes":dirname(require.resolve("@noble/hashes/sha2.js"))}}})
};
