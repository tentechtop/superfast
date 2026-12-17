# 已签状态恢复批次契约

复用旧 accountsignedjournal/accountledger/accountjournal/Pebble，不修改其源码。新增节点显式 development 恢复选项，完整严格本地初态文件；初态保持 unverified。权威输入仍为唯一完整 signed journal，不写第二余额库。Pebble 仅记最后已完整校验的日志前缀及状态指纹，严格 CAS、相同域、单调 revision 和不可变前缀；同库同步成功后才发节点启动 ACK。任何缺失/坏尾/签名失败/回退/前缀分叉/未知 checkpoint 写均拒绝启动。完整清库/回滚、可信新鲜性、专业与生产资金保持未完成。

首次 enrollment 必须显式且限全新 bootSequence=1；普通重开必须 checkpoint 与 log 同在。曾启用恢复的目录不得通过省略配置启动。启动失败释放资源且不写 clean；journal Close 成功先于 boot clean。

验收：既有公开独立 signed-journal 资料完整状态与费用/nonce/generation；真实文件重开；追加历史追平；缓存高于日志/等高分叉/更长分叉拒绝；坏尾与缺文件拒绝；配置漂移/丢失拒绝；原始状态无别名；同库 checkpoint CAS、未知写不发布；真实 CLI ACK 后 SIGKILL 再完整恢复，ready=503。旧同版 suite 不重复，新改动仅跑受影响 boot/host/recovery 消费者；race 缺编译环境如实记录。
