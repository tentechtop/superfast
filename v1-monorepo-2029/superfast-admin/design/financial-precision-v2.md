# 管理端 v2：精密金融布局与材质修订

> 历史记录：本稿配色已被用户后续否定；当前参照 [Studio 规范](../../docs/studio-design-direction.md) 的场景中心工作台。

日期：2026-10-11。状态：用户已认可节点工作台方向；新增 v2.1 毛玻璃材质待视觉评审。技术继续使用独立 React Native 工程，Windows / Android / iOS 分别构建。

共用规则见 [产品设计修订](../../docs/product-design-direction.md)。此前 Clash 参考保留为桌面结构来源，本次由 RonDesignLab 的监控工作台与金融案例重新制定视觉层级，不复制案例业务数据。

## 节点工作台

- 深色侧栏包含品牌、节点选择和导航，浅青柠仅标明选中与主要操作；连接状态持续显示。
- 主区顺序：运行指标 → 节点连接与钱包身份 → 共识/同步 → SuperCore / SuperEVM → 事件日志。当前为未连接状态，不绘制假曲线或正常状态。
- 侧栏提供总览、节点、P2P、共识、执行层、验证者、区块链、治理、日志及设置。当前其他路由为相应的空状态结构预览，不是完整高保真业务页面或实现。
- 字体、按钮、边界与钱包共享；桌面信息密度更高，金额以外的监控数字仍采用等宽数字。手机重排指标与分区；本次窄屏结构用于验证内容不被裁剪，正式手机导航仍须原生评审。

## 状态与操作

未知值用 `—`，不能显示伪造的在线、同步完成、1 秒实测或零故障。身份面分开显示节点、绑定钱包、会话权限，未连接时不能生成假二维码。输入地址的预览只能检查格式，不能假装连接成功。

签名登录不保管私钥、不授权链上交易。查询列表与图表在接入真实数据后呈现；升级、停止和重启必须走节点授权接口，窗口关闭不停止核心。业务规则见 [管理客户端设计](../../docs/node-panel-design.md)。

v2.1 保留工作台布局与配色，把运行摘要、内容面板、顶部栏与执行层卡片改为白色半透明玻璃，侧栏用更实的深绿玻璃。文字清晰，登录与确认弹层保持实底。规则见 [毛玻璃材质](../../docs/glass-material-design.md)。

布局基线预览：[financial-precision.fragment.html](prototypes/financial-precision.fragment.html)。材质修订预览：[financial-glass.fragment.html](prototypes/financial-glass.fragment.html)。共享令牌：[financial-precision.ts](../../design-system/financial-precision.ts) 与 [financial-glass.ts](../../design-system/financial-glass.ts)。当前没有 RN 原生页面、节点连接、登录挑战、管理会话或安装包，本轮视觉检查不能替代这些验证。
