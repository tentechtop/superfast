# Android 真机验收

本目录编译独立测试 APK：`io.superfast.wallet.android.acceptance`。它与用户钱包包具有不同 UID、私有目录和 Keystore 命名空间；测试类及公开测试口令不会进入正式钱包 APK。

先阅读上级 AGENTS。仅对用户明确提供并授权调试、安装的手机运行。手机需要解锁；真实 Keystore 密钥设置了 `setUnlockedDeviceRequired(true)`。不要绕过 USB 安装提示，也不要清除已有应用数据。自动脚本遇到已有测试包会拒绝接管，除非它确实是本轮刚安装的测试包。

```powershell
./device-tests/build.ps1 -AndroidSdk 'F:\DependencyLibrary\AndroidSdk' -JdkHome 'D:\SoftwareSpace\JAVA\java21\jdk21'
$env:WALLET_TEST_DEVICE = '明确授权的设备序列号'
node ../tools/android-wallet-device-test.mjs
```

运行顺序：

1. 安装独立测试包，用随机临时身份验证创建、两种导入、改密、备份、密码及密文拒绝、真实 Keystore 加解密、不可导出的设备密钥。
2. 新建 `superfast-node/tmp/superfast-stage-cosmos-android-wallet-*` 隔离链，使用临时验证者和测试资金，不连接旧节点。
3. 只添加本轮三个未占用的 USB reverse 回环映射，验证 18 位转账、实际回执、精确费用、拒绝错误链和过期会话。
4. 重启本轮节点与测试应用进程，重新解锁同一账户并查询旧交易。
5. 通过 Android Instrumentation 调用真实 Activity 生命周期，验证截图保护、秘密字段不保存/不填充、后台锁定与秘密清空、迟到解锁回调丢弃。没有鼠标键盘注入、截屏或录屏；此项不等于完整人工 UI 操作验收。
6. 仅删除本轮 USB 映射并卸载本轮独立测试包，优雅停止本轮节点，删除临时私密身份，保留不含秘密的 `verification.json`。

构建器核对九个依赖 JAR 的锁定哈希、BIP39 词表资源和许可证，记录生产源码的构建前后哈希；源文件构建中变化会失败。测试 APK 只供验收，用户安装使用 `build/superfast-wallet-android-0.2.0-wallet-preview-debug.apk`。该预览包使用本地开发签名，尚未作为商店正式版本发布。
