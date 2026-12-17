# superfast Wallet · 扩展

Chrome / Edge MV3 钱包开发预览，基于固定 Rabby v0.94.13 完整源码，面向 superfast Cosmos EVM，SFAST 精度为 18 位。

开发、构建、加载入口与功能边界见 [开发说明](docs/superfast-development.md)，实际结果见 [验证记录](docs/verification.md)。上游介绍保留在 [原始 README](docs/UPSTREAM-README.md)，许可与品牌限制见 [LICENSE](LICENSE)，固定来源见 [UPSTREAM.json](UPSTREAM.json)。

```powershell
node .yarn/releases/yarn-4.14.1.cjs install --immutable --mode=skip-build
node .yarn/releases/yarn-4.14.1.cjs exec patch-package
node tools/build-superfast.cjs
```

输出 `dist/`。此为开发预览，未完成浏览器交互验收或应用商店发布。Windows 与 Android 是相邻独立工程，各自验收。
