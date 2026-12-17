# superfast 手机钱包 · 设计预览

当前目录为 React + TypeScript + Vite 手机网页预览。根据用户最新要求，首页聚焦钱包：没有交易平台入口或市场、活动、赛事模块。首页包含钱包切换、扫码、网络状态、可用余额、收款、转账、质押、领取收益、质押与收益概览、SFAST 资产、最近记录和底部四项导航。

三套设计供选择：A 参考旧钱包的白底、深色资产卡和蓝紫细节；B 参考用户提供的富途牛牛截图，采用白灰分区和橙色选中态；C 参考用户提供的手机钱包截图，采用浅色背景、蓝色余额卡、圆角功能宫格和悬浮底栏，并提供“我的”页面预览。默认入口暂时展示 A，仅用于预览，不代表用户已选择。详见 [设计方案说明](docs/design-comparison/README.md)。

最初按交易平台截图还原的代码和截图仅保留作历史对照，已退出当前页面入口。没有修改相邻 MetaMask Mobile 工程。

默认 A 方案现在是可操作的本地钱包演示：可以创建/导入多个本地演示账户、切换网络、生成收款地址与二维码预览、领取测试网资产、验证转账表单、质押、领取收益、查看资产与交易记录，并锁定或清除本机演示数据。默认仍使用 `--` 表示没有账户时的未知余额。

演示数据保存在浏览器 `localStorage` 中，创建和导入流程不会把真实密钥用于链上签名；转账、质押和收益只会更新本地状态并生成演示记录。要进入可上线的钱包形态，还需要接入正式的密钥派生、系统安全存储、节点 RPC、交易签名和广播服务。本轮没有制作 APK、构建 iOS 或进行真机钱包验收。

## 运行

要求 Node.js 22.12+（本轮实际使用 24.16.0）。

```powershell
Set-Location 'I:\workspace2026\superfast-wallet-ai'
npm ci
npm run dev
```

打开 http://127.0.0.1:5173/ 。开发服务仅监听本机；手机上的 127.0.0.1 不指向这台电脑。

```powershell
npm run build          # TypeScript 检查与生产构建，产物 dist/
npm run preview        # 本机预览构建产物，端口 4173
npm run test:wallet     # 钱包主流程：创建、网络、领水、转账、质押、记录、收款、安全锁定
npm run test:visual     # test:wallet 的兼容别名
npm run test:design    # 双方案启动页、首页、交互与窄屏检查
npm run test:design-c  # C 方案首页、我的、启动页、交互与窄屏检查
```

截图检查使用 Playwright Chromium。若本机尚未安装浏览器：`npx playwright install chromium`。也可以用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定已安装的 Chromium 可执行文件；`PREVIEW_URL` 可指定其他本机预览地址。

## 实现位置

- `src/SimpleWalletHome.tsx`：钱包首页、账户管理、网络、收款、转账、质押、收益、资产、记录和安全弹层。
- `src/wallet-model.ts`：本地演示钱包的数据模型、网络预设、地址生成、持久化和金额格式化。
- `src/CWalletHome.tsx`、`src/c-wallet.css`：C 方案首页与“我的”页面。
- `src/DesignPreview.tsx`、`src/design-preview.css`：两套设计与启动页。
- `src/Icon.tsx`：手绘 SVG 图标，无 emoji、无图标字体依赖。
- `src/App.tsx`、`public/assets/`：旧截图还原阶段的历史代码与素材，不作为当前首页入口。
- `public/design-preview/`：品牌图标和 A 方案背景。
- `public/fonts/`：本地 Roboto / Noto Sans SC 子集及 OFL 许可证，不依赖在线字体请求。
- `scripts/design-options-check.mjs`：双方案截图、交互、窄屏溢出和底栏遮挡检查。

## 查看交付

- [双方案首页对照](docs/design-comparison/balanced-compare-home.png)
- [双方案启动页对照](docs/design-comparison/balanced-compare-startup.png)
- [双方案检查结果](docs/design-comparison/balanced-verification.json)
- [C 方案首页与我的页面](docs/design-comparison/c-overview.png)
- [C 方案检查结果](docs/design-comparison/c-verification.json)
- [旧截图尺寸分析（历史）](docs/design-analysis.md)
- [旧截图视觉验收（历史）](docs/visual-verification.md)
- [旧素材来源与待替换项（历史）](public/assets/ASSET-SOURCES.md)

页面默认入口可完成本地演示流程；真实链上调用仍需要接入节点、签名和安全存储服务。
