# FIX015 keys() 局部只读核对

MANAGER-NODE-019，2026-10-16，candidate0.65.3。固定closure raw SHA256 `3841ad3b685b7e7b7cb4cc5100c74cbc855fff0e2bada8d340fe907f07da9e1e`。

结论：017-Q1所指出的检查顺序已在本补丁源码中修正；此次局部对照未发现新增明确问题。没有运行JNI、异常注入或Android验证，不把P3源级修正当作运行通过。

`native/wallet-custody/observation/observation_jni.c` 新raw SHA256 `de1c0a8f0cc453e7331e82ff1a5a18918818c3cb0131b495fff2e047fc7eb7ba`；精确前像 `60416f5162caa1b3a73218bb8e43c7e68f27b5e79d14064d41f50dd2b9f5067a`，diff raw SHA256 `3c52f76a5d43c3e733ad3b1932b47d564390b0d55d135d5a7ea98425099929cb`。

- 新9–11行先拒绝已有pending exception，并在GetObjectClass后立即核对异常及返回值，失败不再继续分配数组。
- 13–16行分配／填充数组后逐次核对异常；18–23行method lookup、调用及长度读取后分别检查，只有精确两个long才读取数据。
- 24–25行读取元素后仍要求无异常、known为0/1、count非负，才写公开facts并将valid置1。其他路径保留默认valid=0。
- 26–27行沿用local-ref cleanup，没有ExceptionClear或成功替代；nativeObserve除行号外未改。其39行仍在pending exception时返回NULL，未把回调失败改为成功包。

最小依赖只核同一header的公开facts/无权限定义及Java keyFacts callback签名、alias存在／数量接口。没有增加真实key读取、认证或写入口；authenticated／backup／complete／fresh／funds边界不变。本审不重新展开017/018整模块，也不看008开发diff。

新源／前像2条、最小依赖2条及2JNI库＋10精确复用archive（含两个辅助secp）12条与固定摘要匹配。关联本批已有16 raw及编译／输入／输出元数据，不重算全部旧007源／产物。作者两个ABI日志均只有本JNI单元编译与链接，静态编译记录不作为运行或独立行为通过。

本批没有程序、测试、编译、绑定、设备／服务／网络操作；node62和旧35未写，018的既有节点关联仅引用，不刷新。原015中断只引用原记录，不重试、不研究F001。旧007／013／017／018快照不改。产品接线／重启fencing、Android/JNI异常/OOM、专业审查、F001、完整冻结及资金仍未通过；无共享文件变更请求、版本、提交或标签。
