# 装修手账

手机与电脑共用的装修预算和设计图库。使用完整邀请链接进入，想一起修改的人可从「更多」复制链接。没有邀请信息时只展示入口。

- 在预算中修改工程量、单价、柜体投影尺寸和备用金，保存前预览总额变化。
- 根据实际情况选择省钱项目。原价更低时按原价计入。
- 设计图可按房间浏览、放大、添加、替换或恢复原图。
- 图号对应全屋图册页码。同一页的多个视角可分别下载。部分效果图与尺寸图可直接切换，图示尺寸请按完成面复核。
- 更新图册后，你替换过的照片仍会优先显示。点「查看方案原图」可对照新版，预览和下载不会改动共享内容。
- 「重置」可只还原预算、只还原图库，或还原两者。所有参与者都会看到变更。
- 「记录」按时间倒序展示保存成功的全部操作。点开查看字段变动，继续向前翻页，或点「导出全部」保存 CSV。重置、撤销均会追加记录。支持逐次撤销最近最多 20 步，历史查看独立于撤销范围。旧版本已移除的历史无法补录。共用链接不区分人员身份。
- 手机返回键支持返回上一层页面或关闭弹窗，在最初打开的首页上遵循浏览器正常返回行为。
- 「更多」可备份预算或打印。预算文件不包含设计图。

## 共享与存储

GitHub Pages 只托管前端和加密的初始资料。邀请信息放在链接的片段中。持有完整链接的任何人都能查看并编辑同一份手账，请谨慎转发。未设置账号和逐人权限。

共享服务存放加密的快照及图片。读取、保存及重置都需要链接派生的访问凭证。使用版本检查防止旧页面直接覆盖新内容。重新打开或切回页面时会拉取最新版本，页面在前台时会定时检查更新。

请在所有设备上刷新到新版。新版会读取旧数据，使用紧凑的撤销快照和分段加密的修改记录。旧版不能读取更新后的手账。

## 手机离线使用

首次打开后，支持离线缓存的浏览器会保存页面和已查看的加密图片。预算修改会在无法连接时加密暂存于当前浏览器。连接恢复后，保持页面打开或重新进入，等待「已同步」再切换设备。上传和替换图片需要联网。清理本浏览器数据、卸载或关闭隐私窗口可能丢失待同步的改动。若本机与云端各自有更新，请先在「核对」中导出本机预算，再决定是否使用云端版本。

## 发布

在项目根目录运行 `node build.mjs`。脚本从 `shell.html`、样式、脚本和两份已加密的首屏资料生成带脚本哈希校验的 `index.html`。改动源文件后请一起更新生成文件。

更新图册时保留原图 ID，用加密目录里的页码和排序控制显示。更换图片须同时生成带相同版本后缀的加密原图和缩略图，并把 `storage.js` 的 `baseId` 指向新目录。不要复用旧文件名或清空离线数据库。已打开的页面可以在保存修改后联网刷新。

重置会保留历史记录。请勿把邀请链接、明文备份、照片或访问凭据提交到仓库。

## Gallery and booklet
The encrypted catalog keeps stable image IDs and folios, including paired cabinet views. The optional book is an encrypted asset fetched only on demand. Keep sealed/previews-<version>.txt in sync with the catalog. The build inlines only the encrypted catalog; the small encrypted previews (sealed/lite-*.bin, up to 360 × 430 px) are fetched on demand and cached by the service worker so the full-screen view can show a preview while the original downloads without bloating the app shell. `node build.mjs` also stamps sw.js with the page hash so each deployment replaces the cached shell. Do not add plaintext assets, invite links or snapshots to this repository.
