# 辩论赛现场实时投票系统

## 功能
- 微信扫码进入观众投票页；大屏通过 Socket.IO 实时更新票数、百分比和柱状图。
- 管理后台支持开始、暂停、结束、清零、修改标题及正反方名称。
- 使用 PostgreSQL 保存投票记录；未配置数据库时退回本地 data.json（仅供本地预览）。

## Render 部署
- Runtime: Node
- Build Command: npm install
- Start Command: npm start
- Region: Singapore
- Environment: ADMIN_PIN（自设强口令）、DATABASE_URL（Render PostgreSQL Internal Database URL）
- 请使用 PostgreSQL 持久化票数。免费数据库可能有期限或资源限制，正式活动前核对 Render 当前方案；重要活动建议使用持续有效的付费数据库或其他可靠托管数据库。

## 页面
- /display.html 大屏展示
- /vote.html 观众投票
- /admin.html 主持人后台
- /health 服务健康检查

## 限制说明
“一台设备一次”基于浏览器本地 token 和数据库唯一键，能拦截同一浏览器重复提交；清除浏览器数据、换设备或隐私模式可能再次投票，不等同实名身份验证。正式活动请提前压测网络与现场设备。