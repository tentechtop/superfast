# 原生 BIP32 最小恢复内核候选

2026-10-15取得依赖，2026-10-16实施与续核。精确源码/复用项、依赖、二进制与限制见 [closure](native-recovery-provider-2026-10-15/closure.json)、[恢复点](native-recovery-provider-2026-10-15/handoff.json)及 [契约](../../protocol-freeze/native-recovery-provider-minimum-candidate.md)。这不是完整创建/导入、自托管宿主或资金里程碑。

新增 C 内核接收64字节种子，固定 `m/44'/60'/0'/0/index`，只输出 profile/index、公钥及地址。复用旧 nsp/libsecp 的私有随机化context、公钥、销毁与原 payload 的清理/profile；用libsecp secret scalar加法处理子钥，未使用Go NonConst/JS私钥运算。HMAC为MbedTLS3.6.7最小md/sha512/platform_util，地址使用锁定Keccak C的legacy算法；没有导入Ethash PoW、TLS或新网络功能。输入owned复制、逐层取消/本地单调时钟期限、完整失败输出清零；master/child范围和零结果拒绝，子IL=0可用，不跳index。真实native宿主还须提供CSPRNG blind及同一时钟的deadline。

依赖均来自官方固定归档并存SHA/逐文件/树摘要；CMake重核libsecp141项（含cmake辅助）、MbedTLS277、Keccak13。收紧cmake辅助源的pin只重新配置校验，不重跑已过算法或重新生成binary。许可证分别MIT、MbedTLS的Apache2替代和Keccak Apache2。`acquire.py`及新独立CI仅配置/语法/YAML检查，下载脚本实际执行及远程CI未运行。

独立Python直接消费旧24官方公开seed，各取0/1/2147483647共72身份；复用既有公开ECC/Keccak数学实现，另生成两组IL=0/1的精确chain/message/public资料。未重跑旧NFKD/PBKDF2，也未从新C输出回填期待值。默认Python3.7缺importlib.metadata的初失败保留；使用既有py3.10成功，无安装。

现有NDK27.1/API24两ABI构建通过；x86_64静态Bionic公开程序在WSL Linux内核实际通过72身份/2有效罕见seam及4391断言（大量为逐字节输出清零，并非4391业务用例）。包括每层IL≥n/零结果、provider失败、逐层取消、期限/输入拒绝；失败不跳号。原始PowerShell/WSL启动警告混入UTF16/NUL，原文件保留，实际PASS行和exit0单独抽取，未为清理输出重复运行。ARM64只完成编译、ELF与符号检查；正常两静态库均无私有nr_test_derive注入符号，测试库独立。

没有在实际Android runtime/App UID、实体手机或真实秘密上运行。手机USB授权待用户；WSL内核运行不替代真机，也不借旧模拟器结果认定通过。没有读取凭据、操作PIN、清App数据或更新已安装钱包；Agent/API语音5db25b4f包仍按其独立设备待验记录。

作者有限自查完成，独立工程/具名专业、侧信道/全部内存副本安全尚未审。候选在有效路径使用恒定时间取向的secret scalar原语，不宣称完整恒定时间秘密宿主已验收。native pure NFKD Unicode15、BIP39校验/PBKDF2、受保护创建/导入UI、可信JNI/noBackup、AEAD派生身份绑定、Keystore认证与逐笔签名/可信节点资金仍未完成。

Manifest0.59.0/486项draft：11新登记，475旧条目不改；软件0.0.1、Git HEAD保持，无完成里程碑、提交、tag或推送。原provider/恢复profile/payload/AEAD/store旧同版套件不重复。下一继续pure NFKD/BIP39/PBKDF2原生段和可信密文宿主，USB恢复后再验实际设备；新节点锚交付另按精确版本审阅，完整冻结/资金/安全/Windows取消保持。
