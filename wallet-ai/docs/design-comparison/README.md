# 三套风格设计预览

当前为设计选择稿，未决定最终方案。根据用户最新反馈，两套首页保留四个常用操作（收款、转账、质押、领取收益）、已质押/解绑中/委托奖励、SFAST 资产和最近记录；没有交易平台和市场内容。默认 `/` 为方案 A 的临时预览，两套也可从 `/design-preview/` 分别查看；默认值不代表用户已选定方案。先前的较密集设计及较简洁版本保存在 `compare-home.png` 和 `simple-compare-home.png` 等历史文件。

## 方案 A：参考原钱包设计稿

参考用户指定的 `F:\workSpace2029\sol\nulla\design-draft\54-wallet-home-chain-only.png`、`73-ordexus-resource-reference.png` 等：白/浅灰背景、黑色资产卡、蓝紫色图形细节、边框信息卡。启动页以深色网络背景配 superfast 绿色 S 标识。

- 首页：`http://127.0.0.1:5173/design-preview/?style=a`
- 启动页：`http://127.0.0.1:5173/design-preview/?style=a&screen=startup`

## 方案 B：参考富途牛牛截图

参考用户本轮上传的市场、账户和发现截图：白灰分区、清晰的卡片边界、橙色选中态、黑色主按钮、轻量图标。启动页为白色底、绿色 S 标识和橙色点缀。没有复用富途牛牛的商标或图标。

- 首页：`http://127.0.0.1:5173/design-preview/?style=b`
- 启动页：`http://127.0.0.1:5173/design-preview/?style=b&screen=startup`

## 方案 C：参考手机钱包截图

参考用户随后提供的钱包首页、保障页和我的页面截图的视觉：浅蓝/浅灰背景、蓝色余额卡、大圆角白卡、彩色功能宫格与悬浮底栏。内容限定为 superfast 钱包操作；不引入截图中的贷款、保险、优惠或其他与钱包无关的产品。页面不使用截图中的真实账号名称、头像或手机号。

- 首页：`http://127.0.0.1:5173/design-preview/?style=c`
- 我的：`http://127.0.0.1:5173/design-preview/?style=c&screen=profile`
- 启动页：`http://127.0.0.1:5173/design-preview/?style=c&screen=startup`
- 本地截图：`c-overview.png`；首页与“我的”可以用底部导航切换。

两套都使用用户在原工程选定的 `assets/brand/user-selected-source.png` 作为标识；A 的网络背景复用原工程 `assets/brand/backgrounds/background-network.png`。没有使用历史 SOL、ORDU 标志或链规则。已复制素材来源及边界见 `public/design-preview/README.md`。

## 实际检查

2026-11-07 本机 Node 24.16 / Playwright Chromium：

- `npm run build`：通过，主页面与 `design-preview/index.html` 均进入生产输出。
- `npm run test:design`：两套启动页与首页截图、品牌加载、四个钱包操作、三项质押数据、SFAST 资产、四项底栏、收款/网络/收益弹窗、隐藏余额、390/320px 无横向溢出及底栏遮挡均通过；首页和默认入口不含交易平台、股票、赛事或活动。详情 `balanced-verification.json`。
- `npm run test:design-c`：C 的首页、我的和启动页截图、钱包入口弹层、隐藏余额、320/390px 布局与底栏遮挡检查通过。详情 `c-verification.json`。

对照图为统一 430 × 871 CSS px 浏览器视口。真实 Android/iOS 原生启动页和设备视觉尚未验收。

未配置网络时的余额、质押及委托奖励显示 `--`，不是零余额。委托奖励与验证者佣金在收益入口分别说明，不将可领取额称为累计收益。三套都没有连接钱包、节点或真实交易；弹层仅说明拟提供的入口。
