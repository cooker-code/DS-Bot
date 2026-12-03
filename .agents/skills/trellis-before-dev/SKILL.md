---
name: trellis-before-dev
description: "在实现开始前发现并注入 .trellis/spec/ 中的项目专属编码规范。读取目标包的 Spec 索引、开发前检查清单和共享思考指南。适用于开始新的编码任务、编写代码前、切换包或需要刷新项目约定与标准时。"
id: "dsbot-source-agents-skills-trellis-before-dev-skill"
type: "skill"
status: "active"
---

在开始 task 前读取相关开发规范。

执行以下步骤：

1. **读取当前 Task 产物**：
   - `prd.md`：面向人的“目标、需求、用户可见结果”合同
   - `design.md`（如存在）：技术设计
   - `implement.md`（如存在）：执行顺序和验证计划

2. **发现包及其 Spec 层**：
   ```bash
   python3 ./.trellis/scripts/get_context.py --mode packages
   ```

3. 根据以下信息**判断哪些 specs 适用于当前 Task**：
   - 正在修改哪个包（例如 `cli/`、`docs-site/`）
   - 工作类型（后端、前端、单元测试、文档等）
   - Task 产物中引用的任何 Spec/调研路径

4. **读取每个相关模块的 Spec 索引**：
   ```bash
   cat .trellis/spec/<package>/<layer>/index.md
   ```
   遵循索引中的 **“开发前检查清单”** 部分。

5. **读取开发前检查清单中列出的、与 Task 相关的具体规范文件**。索引不是终点——它会指向真正的规范文档（例如 `error-handling.md`、`conventions.md`、`mock-strategies.md`）。阅读这些文件，理解编码标准和项目模式。

6. **始终读取共享指南**：
   ```bash
   cat .trellis/spec/guides/index.md
   ```

7. **对于非简单 Task，在编写代码前先说明变更边界。** 非简单 Task 是指它会修改多个文件、跨越层级、变更公开接口，或编辑你并非刚刚编写的代码。写明：
   - 当前行为与应有行为之间最小的缺口
   - 该行为实际所在的位置（而非最容易拦截它的位置）
   - 预计修改的文件，以及每个文件为何必要
   - 本 Task 明确不做的内容
   - 如果需要本地重构，如何证明它没有改变行为

   小而范围明确的变更不需要这一步，可以直接实施。

   如果实际范围显然更大，在继续前说明原因；不要自行扩大变更范围。

8. 理解需要遵循的编码标准和模式，然后再开始开发计划。

此步骤在编写任何代码前都是**强制要求**。
