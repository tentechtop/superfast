# 钱包图标

用户于 2026-10-15 指定本目录的 `wallet-icon-source.png` 为钱包 App 图标。原始 PNG 按字节保留，256 × 256，透明背景；荧光绿 S 和原始比例保持。

Android 使用五档密度的普通/圆形图标，以及 API 26 起的自适应图标。自适应前景将原图放在 108dp 图层的中央 72dp，避免系统形状裁切标识；背景使用原图圆盘的 `#101510`。

iOS AppIcon 包含 iPhone、iPad 和 1024px 营销尺寸。iOS 要求图标不透明，因此以相同圆盘颜色合成背景。所有尺寸从原图缩放，没有重绘标识。

在 Windows PowerShell 7 执行 `./superfast-wallet/scripts/generate-app-icons.ps1` 可重新生成资源，使用系统 System.Drawing，不下载依赖。此图标仅用于独立钱包，管理端及现有页面主题保持原设定。
