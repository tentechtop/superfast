# 原生签名 provider CMake 修订独立审查

修订源码范围通过（passed），专业批准 false。当前26绑定中仅CMake变更，其他25精确不变；初始审查和实际失败全部保留，没有运行配置、编译、密码学或设备。

首轮header/格式0、x86配置1，实际错误为API24 gate。官方NDK27.1默认legacy，其CMAKE_SYSTEM_VERSION固定1；修订读ANDROID_NATIVE_API_LEVEL并继续严格要求24。ABI改读ANDROID_ABI，继续只允许x86_64/arm64-v8a。官方legacy也设置正常CMAKE_ANDROID_ARCH_ABI；此前“ABI变量未填/该gate会失败”推断撤回，首轮并未执行到该gate。

仅三个变量token替换，不改变密码学、资料、模块排除或16KB链接要求。首CMake未及时保存原字节；逆替换重建完整bytes与原审查SHA精确相同，明确标为reconstructed，不能冒充预编辑capture。受影响的真实配置/构建需后续工程材料确认，未重跑已过header/格式/数学或旧套件。完整绑定与来源见 [JSON](source-review-revised.json)。
