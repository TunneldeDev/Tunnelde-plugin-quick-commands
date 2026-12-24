# 开发插件

点击 Use this template 创建自己的仓库，然后运行 README 中的初始化命令替换插件身份。此生成仓库使用 `{{RUNTIME}}` runtime，初始示例是 {{RUNTIME_SUMMARY}}。可以给 `npm run init` 传入 `--runtime frontend`、`--runtime theme` 或 `--runtime declarative` 选择其他模板。模板提供固定版本 SDK、按 runtime 区分的简单 demo、确定性 ZIP 打包和独立发布工作流。安装时不运行 npm、不下载依赖。

发布前写明宿主最低版本、Node 授权、所需权限和数据访问行为。发布 vX.Y.Z 后，将 marketplace.json 元数据及仓库映射提交到 Hub；Hub 校验真实发布资产后只分发链接，后续自动提出版本更新 PR。

维护模板本身时，运行 `npm run verify:template`。CI 在 Node 22/24 上初始化独立插件、安装构建依赖、构建测试、校验重复打包结果，并从已校验的 ZIP 启动无需额外依赖的真实协议进程。
