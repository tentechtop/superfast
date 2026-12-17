# 第三方来源记录

M0 原生项目由 `@react-native-community/cli 20.2.0` 使用 `@react-native-community/template 0.84.1` 初始化，Windows 工程由 `react-native-windows 0.84.0` 的 cpp-app 模板生成。

- React Native Community template，MIT；许可证保存在 `third-party-licenses/react-native-template-MIT.txt`，本次从官方仓库 0.84-stable 的 LICENSE 核对并保存。
- React Native，MIT / Meta Platforms；当前安装版本的 LICENSE 保存在 `third-party-licenses/react-native-MIT.txt`。
- React Native Windows，MIT / Microsoft Corporation and contributors，含 React Native 来源声明；当前安装版本的 LICENSE 保存在 `third-party-licenses/react-native-windows-MIT.txt`。

具体 npm 包、版本、完整性摘要与许可证元数据由 `scripts/dependency-check.mjs` 检查并输出 `.build/npm-dependencies.json`；`rechoir 0.6.2` 缺少 package.json license 字段，使用其实际 MIT LICENSE 文件及 SHA256 核查。

这份记录不代替发行所需的完整第三方声明，NuGet、Android/iOS 原生依赖与实际打包包含项仍需在平台发行时核对和附带。项目自己的代码许可未在本次自动指定。

本次没有导入 sol 数据库或 P2P 源码；后续复用时记录文件摘要、修改与具体许可证声明。
