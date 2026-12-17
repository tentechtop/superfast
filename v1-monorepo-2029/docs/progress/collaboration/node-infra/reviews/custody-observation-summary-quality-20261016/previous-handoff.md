# 节点交接：019 keys()局部补丁核对

MANAGER-NODE-019 ready_for_review。FIX015已补017-Q1的早检查顺序，异常保留／cleanup与nativeObserve失败出口不变，未发现明确新增局部源码问题。只接受源码修订对照；无测试、编译、JNI异常注入、Android或其他运行验证。

[交接](reviews/custody-observation-jni-fix-quality-20261016/handoff.md)、[简短审阅](reviews/custody-observation-jni-fix-quality-20261016/review.md)、[结果](reviews/custody-observation-jni-fix-quality-20261016/review-result.json)、[源／产物清单](reviews/custody-observation-jni-fix-quality-20261016/source-manifest.json)。本源／前像、最小依赖2、JNI库2＋精确archive10，以及原raw16和编译元数据均关联；不扩展／重跑017/018或全量旧007 hash，不看008 diff。

仅本review及本方status/handoff写入；node62/旧35、钱包、全局、rootCI、manifest和版本不写。原015中断及F001保留，不重试、不研究／关闭。产品接线／重启fencing、真实Android／认证／专业、完整冻结及资金前置不提升；无共享变更请求、版本／提交／标签。
