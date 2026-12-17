# 素材来源及待替换清单

| 文件 | 来源 | 当前处理 / 后续 |
| --- | --- | --- |
| superfast.svg | 现有 `F:/workSpace2030/superfast/superfast-wallet/android/metamask-mobile/app/images/superfast.svg` | 直接复用品牌 SVG；未复制上游钱包或任何用户数据 |
| campaign-coin.png | 用户上传白底黄色截图右侧活动插画 | 裁切；待替换为清晰透明原稿 |
| team-ind.png | 同一截图中的 IND 队标 | 裁切；待替换为正式授权原始资源 |
| team-den.png | 同一截图中的 DEN 队标 | 裁切；待替换为正式授权原始资源 |
| trader-avatars.png | 同一截图中的三人头像组 | 裁切；待替换为产品实际头像素材 |
| assistant.png | 同一截图中的黄色悬浮助手 | 裁切，CSS 蒙版去掉背景边角；待替换为透明 PNG/SVG |
| 界面 SVG 图标 | `src/Icon.tsx` 按截图轮廓绘制 | 临时矢量图；可逐个替换为产品最终图标集 |
| AKE 头像 | 原图不可辨识 | 保留空白位置，等待原始资源 |
| 首屏外币种头像 | 页面内字母占位 | 等待实际代币图标 |

截图裁切使用提供给本次任务的用户素材，不表示已取得其中第三方品牌/活动的正式分发授权；本轮仅供本机页面对照。

字体来自 Google Fonts 的官方仓库：

- [Roboto](https://github.com/google/fonts/tree/main/ofl/roboto)，本地 `../fonts/Roboto-OFL.txt`。
- [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc)，本地 `../fonts/NotoSansSC-OFL.txt`。

本地 WOFF2 使用 fontTools 按页面字符生成子集，保留变量字重和许可证。不使用在线字体 CDN；增加文案后应重新生成子集或使用完整字体。
