# 原生恢复材料前置 · 2026-10-15

新增原生 `recovery_payload` 及固定profile描述：按ADR0006保存BIP39熵、精确索引和原始附加口令，绑定现有容器metadata的profile/index，完整解析、所有失败输出清零与可控缓冲清理。源码和明确限制见 `docs/protocol-freeze/native-recovery-payload-candidate.md`；不接受产品秘密或JS输入，没有创建/导入/派生/签名权限。

现有NDK27.1/CMake3.22离线Android API24双ABI编译通过。独立Python struct生成7份完整公开事实，C消费者在Android API36 x86_64 shell UID2000实际通过，覆盖所有熵长度、原始Unicode/31组合符保留、逐字节完整编码、每个截断、尾随、profile/索引错误、UTF-8非法与全零失败输出。1837317条大部分为固定输出逐字节清零断言，不代表同等数量独立业务场景。原始输出与来源见同目录 `association.json`。

实体11785d69核实offline，因此ARM64运行未验收；新模拟器执行结果不能回填为真机。没有操作模拟器UI、安装APK、读取API设置或真实秘密。旧恢复向量/Go NonConst、libsecp/AEAD/vault_store/任务日志原实现及同版套件未重跑或改宽。后续仍需恒定时间秘密恢复provider、助记词生成/导入的受保护原生UI、真实AEAD与派生身份核对、可信noBackup/JNI宿主、设备认证、APP UID、iOS与专业审查。

用户新增AI读取问题暂时优先，本批保留真实原生材料实现与可审中间状态。完整钱包资金闭环、节点共识出块、质押奖励及完整冻结/专业门槛不提升。无新完成里程碑，软件0.0.1，不做完成提交/tag。

后续设备恢复在线后，先核ADB，再将同源ARM64公开ELF推送到本批临时路径并首次实际运行，7份事实/清零与拒绝检查通过，UID2000；原始runtime-arm64.raw.txt。与模拟器记录分开保存，不代替真实APP UID/秘密/认证路径。
