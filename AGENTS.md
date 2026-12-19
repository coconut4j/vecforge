# VecForge 协作约定

## 交付即推送

- 在本仓库完成用户请求的修改后，默认流程是：验证 → `git add` 本次相关源码 → `git commit` → `git push origin main`。
- 用户已经长期授权自动推送；验证通过后不要再询问“要不要 push”。只有用户明确说“先不要 push / 只改本地”，或者验证失败、变更范围不清时，才停在本地并说明原因。
- 推送到 `main` 会自动触发仓库里的 GitHub Actions，构建并部署到 GitHub Pages 与 `design.coconut4j.site`；推送后确认本地与远端 commit 一致。

## 验证与清理

- 修改后至少运行 TypeScript 类型检查和 Vite 生产构建；涉及界面或生成器时尽量用浏览器或断言脚本验证实际输出。
- 不提交 `node_modules/`、`dist/`、`tsconfig.tsbuildinfo` 或任何 `.tmp-*` 临时验证文件。
- 提交信息简洁说明本次功能变化，不把无关文件混入提交。
