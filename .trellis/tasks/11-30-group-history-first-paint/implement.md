---
id: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-implement"
type: "guide"
title: "实施与验证顺序"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-prd"
---
# 实施与验证顺序

1. 日用窗口只读观察，不修改设置或发送消息。受控切换DS-Bot群和数据开发群，首个AX观察帧分别约1098ms／1007ms已就绪；冷等待曾可见但未受控，不伪记为精确耗时。
2. 实际.37和.38安装包逐文件对比；在隔离SDK rc.5宿主使用同一由公开工具创建的历史进行冷／暖浏览器首屏测量，记录最近消息可见时间与请求数。基线先于功能修改。
3. 增量实现同屏批量、旧段按需、派生索引，分别用可发现语义变化的测试验证。
4. 固定源码复跑同一首屏场景与任务生命周期／通信回归，独立审查。截图可记录真实只读加载行为，不将模拟模型演示称为业务模型验证。
5. 停止本任务服务并核实进程／端口／浏览器clone退出；本地打包、更新既有profile和完整内容回读，等待用户自行重新加载。
