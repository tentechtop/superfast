# F2 严格点载体验证候选 0.1.0

日期2026-10-12，`draft`。本候选只验证BLS12-381 MinPK的48字节G1公钥载体和96字节G2签名/PoP载体：规范压缩编码、非identity、曲线与r阶子群、精确消费/roundtrip。**接受点不是验签成功、有效PoP、合法成员、QC或最终确认**。完整suite、历史权益、KeyGen与全部F1–F8/独立专业门槛不变。

## 1. 隔离工程与依赖

实现位于 [测试Go module](../../tests/protocol/bls-point-candidate/points.go)，仅锁定gnark-crypto v0.19.2作离线候选后端；节点go.mod/运行入口和旧67登记产物不改，不表示正式链选用了该库。该版本已在上一材料批核对，现在仅评估点解码。Go module/校验和锁、依赖及许可证的实际获取/闭包证据单独保存，不能以下载或模块verify代替漏洞/专业审查。

[固定marshal源码](https://raw.githubusercontent.com/Consensys/gnark-crypto/v0.19.2/ecc/bls12-381/marshal.go) 的单点SetBytes默认检查子群，也接受raw载体；本包装先限制恰好48/96与压缩flag，再调用单点默认路径，**不用NoSubgroupChecks、slice Decoder或宽松Unmarshal回退**。显式检查on-curve/subgroup/identity和Bytes roundtrip，返回新的固定数组；不暴露任意“已验PoP”布尔或签名权限。

## 2. 精确点字节与拒绝

采用 [zkcrypto 0.7.0的Zcash serialization记录](https://raw.githubusercontent.com/zkcrypto/bls12_381/0.7.0/src/notes/serialization.rs) 和固定gnark对应实现：Fp坐标48字节大端；Fp2的c0+c1*u编码为c1后c0，G2压缩X共96字节。最高bit C必须为1，次bit I必须为0，第三bit S按Y和-Y的字典序选择；其余coordinate取值必须规范小于p。只接收非identity的规范压缩点，不接收uncompressed或尾随数据。

失败顺序：长度不恰好→LENGTH；C=0→FLAGS；I=1→INFINITY（即使同时有非法padding/sign）；库解析失败、未精确消费、非曲线/非r阶子群→POINT；剩余identity→INFINITY；Bytes roundtrip不符→CANONICAL。错误返回完整类型零数组，不按库错误字符串猜分类，不保留部分成功。POINT涵盖非法field/无平方根/子群，不宣称三者具有相同故障原因。

此编码与Borsh preimage/P2P外壳是不同层；G2点字节没有证明它对任何message/DST有效。公钥/签名/PoP用途、注册网络/keyID/有效权益以及相同message聚合的PoP前置仍按 [BLS套件](bls-suite-v1.md) 和 [证书契约](complete-certificates.md)，不能把点解析当另一套认证。

## 3. 独立字节和数学事实

[28固定向量](../../tests/vectors/cryptography/bls/point-v0.1.json) 包括两群标准公开generator、负点/倍点（8正向），长度/flag/infinity/field overflow/无平方根/非子群（20拒绝）。仅公开群元素，未使用真实私钥/助记词/APIkey，也未生成签名或PoP。期望由 [Python参考](../../tests/vectors/cryptography/bls/point_reference.py) 在Go执行前独立得到。

Python只使用标准库大整数、Fp/Fp2加乘逆/sqrt、仿射点加法与完整r倍检查，不导入gnark/Go或使用其结果作真值；常量/公开generator对应固定primary曲线源。它是同一作者的独立实现，不是独立专业审查或生产密码学库。Go直接读取固定期望，另有手写G1 generator、全部144截断/多一个byte、全部16种C/I/S flag、跨group、复制与128只读并发轮。

本批仅用已安装Go编译Linux amd64 CGO0 ELF，在已有WSL Ubuntu实际执行；Windows目标/打包/工具链安装取消不变。native Linux compiler/race、Android/iOS/RN、PoP/Pairing/hash-to-curve/签名/证书/实际收发与独立专业均未完成。源码/模块/原始输出/点数学和实际验证记录见 [本批证据](../progress/evidence/f2-point-2026-10-12.md)。后续需完整PoP/真实message/跨域聚合向量与密码学审查，才能接入运行链或钱包资金。
