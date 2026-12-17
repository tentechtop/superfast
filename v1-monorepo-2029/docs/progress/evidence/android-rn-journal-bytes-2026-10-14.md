# RN 日志字节传输修复与两产品实际重开

批次 F8-ANDROID-RN-JOURNAL-BYTES-20261014，M0.04，协议候选0.53 draft/416；软件0.0.1，未完成里程碑，不打完成标签。

原 String API被移除，protocol2仅数字数组ID/payload。原生检查全部长度/type/finite整数/范围后复制到拥有的hex ID/ASCII String，再入有界worker。没有String/hex兼容回退，不修改RN依赖；旧strict金融adapter/Java宿主/JNI/C、队列/生命周期/完整ACK/unknownSTOPPED段保持。8明确artifact升级0.2，1新增集中契约；415全部before原源/对象保留，407未改raw/LF/对象。

[首轮19cmd](android-rn-journal-bytes-2026-10-14/build-first.json)均0：受影响格式/类型/脚本50PASS及两test/两currentnormal包；[第二轮10cmd](android-rn-journal-bytes-2026-10-14/build-second.json)仅runtime增ID256/Boolean子观察、类型和两test重建，50及normal结果继承不重跑。六份APK/当前HBC98 map/原JNI绑定保存；normal无test-entry/consumer且Androiddebuggablefalse。第二轮报告result沿用合成build标签，真实执行范围由10命令/two-test与inheritedNormalAPKs明确。

[真实设备](android-rn-journal-bytes-2026-10-14/device-first.json)95命令完成，两App UID10222/10223，API36/x86_64/Hermes98、4K页。每端inputs2/create10/reopen4全部通过，合计32event组；每invalid组26观察准确为25固定拒绝+1不存在load，不是26错误。NUL数组[65,0,66]为PAYLOAD_ASCII，不落记录，旧String方法不可见，ID256/Boolean等拒绝。主完整11字段/canonical/revision/race严格CAS、报告ACK及独立SFTASK全部header/ID/revision/payload/CRC/owner0600/nlink1核对后，Home→唯一已核PID SIGKILL→旧PID消失→同runID新PID/reopen，完整r2原字节不变/load durable=false。inputs cold-start kill与主ACK后恢复kill分别记录，不将它们混成掉电/真正未知写恢复。

最后安装首轮已源码关联的当前v2 normal两APK（非历史v1），同签名/包/UID，钱包前台。配置只散列观察临时安装后第一次启动前→reopen后、normal恢复前，不读内容，不扩大为更新前/normal恢复后全部userdata验收；不清除数据/PIN/秘密/API服务、不操作phone/sol/Windows。旧0.52真实NUL失败和A原文件不修改。

[独立工程审查](android-rn-journal-bytes-2026-10-14/engineering-review.json)source/stream/CRC/UID/PID/currentnormal关联通过，unresolved implementation findings为空，专业与完整钱包false。原生金融完整JSON/身份修订独立再验、全局unknown/故障切点/hardlink/掉电、Android ARM/iOS、创建导入/设备认证/本笔签名、可信账户/模拟/节点提交/最终回执仍未通过，F1-F8保持draft。下一批直接推进这些核心必要实现，复用本版已过32/50结果。
