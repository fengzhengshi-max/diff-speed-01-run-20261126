# BUILD-PLAN — diff-speed-01-run-20261126

比赛：`diff-speed-01-run-20261126`，$100（前 10 名各 $10，须击败 house baseline），无报名费。
截止：2026-11-29 14:07 北京时间；结果 2026-12-14 公布；目前 600 参赛。

## 任务
给 makefun-diff 1.0.0 写更快且输出字节一致的替代实现。`run({old, new})` 返回一行
JSON 字符串（即 patch 字符串本身）。行按 `\n` 切分，`\r` 是行内容；行相等当且仅当
码元完全相同（含末行有无 `\n`）。编辑脚本：公共前后缀快剪后，中间用 Myers 贪心搜索，
删除优先于插入（与 jsdiff 相反）、不越界、不剪对角线、沿相同行一路跟到底，最先同时
到达两端者胜。patch 格式见 RULES.txt：首行 `makefun-diff/1 old=N new=M hunks=H
deleted=D inserted=I`，hunk 行 `@ os ol ns nl`，行前 `=`/`-`/`+`，每段改动先删后插，
前后各留最多 3 行上下文，两段改动之间 ≤6 行保留行时合并；无换行结尾的行补换行并跟
一行 `%`；完全相同只输出首行。

## 数据特征（practice 集实测）
- 每案 old/new 各 2.1–3.2 万行、约 1MB 文本；改动行 1200–2000。
- 基线输出：deleted+inserted ≈ 3480–3980，即 Myers 距离 D≈3500–4000；
  前向搜索约 D²/2 ≈ 600–800 万次 (d,k) 迭代。
- 基线（对象链表存整条路径历史）实测：g-0001 912ms、g-0002 847ms、
  g-0003 699ms、g-0004 867ms，合计约 3.3s。目标：每案 ≤200ms（加速比 ≥4x），
  越快越好（决赛按 CPU 时间排名，最快者胜）。

## 算法方案
1. **行整数化**：把两文本按基线方式切行（含末行无 `\n` 的区分），用
   `Map<string,number>` 把每行映射成整数 id；之后所有比较都是 Int32 比较，
   彻底去掉字符串比较。行 id 在两文本间共享（同一 Map），相等 ⟺ id 相等。
2. **公共前后缀快剪**：在 id 数组上做（与基线在字符串数组上做等价），只对
   中间段跑 Myers。
3. **Myers 前向搜索（typed-array 版）**：只存每深度 d 每对角线 k 的 snake 后
   x 坐标，存在一块平铺 Int32Array 里（`V[d]` 起点为 `d*d`，长度 `2d+1`，
   哨兵 -1 表无路径）。每步按基线规则选前驱：删除候选 x=`V[k-1]+1`（要求
   前驱存在且 `x<N`），插入候选 x=`V[k+1]`（要求前驱存在且 `y<M`）；删除
   `>=` 插入时取删除；无候选则该对角线记 -1。snake 用 Int32Array 上的
   紧循环。到达 (N,M) 即停，D=d。
4. **回溯重建**：从 (D, N-M) 出发，用存下的各层 V 按同一规则反推每步是删
   还是插（V 值唯一确定前驱，无需靠行相等往回走，避免删/插行与邻行恰好
   相等时的歧义），snake 段即 KEEP 段；倒序收集 ops 再反转，合并成 runs。
   前向的 V 值与基线路径的 oldPos+1 完全对应，故重建路径与基线逐条一致。
5. **patch 生成**：按基线逻辑从 runs 建 changes（连续删/插合并为一段）、
   按 ≤6 行保留行合并 hunks、按 3 行上下文裁剪、输出 `%` 行与首行计数。
   输出用字符串数组 join，一次成型。
6. **入口 main.ts**：按 kit 的 program 结构自己写：读 `/input/cases.json`
  （或 MAKEFUN_INPUT_DIR），逐案调 run，写 `/output/answers.json`；
   开头 `setFlagsFromString('--no-incremental-marking')`（与基线一致）。

## 文件清单（~/workspace/make-fun/diff-speed-01-run-20261126/）
- `BUILD-PLAN.md`（本文件）
- `solve.js`（v1：直截了当的 typed-array 实现；v2：在 v1 上改写优化，至少两稿）
- `main.ts`（v1/v2 两稿）
- `package.json`（`{"type":"module"}`，与基线一致）
- `verify.mjs`（本地脚本，不进提交仓库：调 solve.js 跑 practice 4 案，与
  `practice/reference/expected.json` 逐字节比对，报告每案耗时与加速比）
- `bench.mjs`（本地脚本：多次运行取稳定计时，含基线对照与两次运行确定性比对）
- `README.md`（仓库说明：做法、验证方法、许可证说明）

## 验证命令（每步都要跑）
- 正确性：`node verify.mjs` —— 4 案与 expected.json 字节级一致才算过。
- 计时：`node bench.mjs` —— 多次运行取中位数，与基线逐案对比加速比。
- 确定性：bench 内两次完整运行答案逐字节相同。
- 官方本地评分：`node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot <workdir> --driver process`
 （program/v1 的评分器在 kit 里；若 grade-local 被拒，记录原因，以 verify.mjs 为准）。
- 边界自测：空文本、单行无换行、完全相同、纯 CRLF、只有插入/只有删除、
  重复行长串 —— 用基线 solve.js 作 oracle 逐项比对（verify.mjs 内含小 case 表）。

## 风险点
- tie-break 与边界条件必须与基线一字不差（删除优先、`x<N`/`y<M` 候选
  判定、回溯时用 V 值而非行相等倒推）；任何偏差都会在重复行密集的 case
  上错 whole case（全对才计速度）。
- 决赛集是新 drand round 生成的同分布 case，practice 上的加速比不代表
  决赛排名；优化要针对分布（重复行多、改动均匀），不要针对 practice 的
  具体文本过拟合。
- 不抄 baseline/vendor 代码：只看结构与规则头，按 RULES 自己写。

## 实施记录（2026-11-27）
- v1：行整数化（Map）+ 平铺 Int32Array 存各层 V + 回溯重建。practice
  4/4 字节一致、23 边界 case 全过，但只比基线快 ~1.4x。profile 显示
  搜索占 58%、`grow()` 倍增复制占 15%。
- v2：去掉 Map（字符串数组直接比较）、去掉闭包捕获、复用 flat 缓冲。
  ~2.7x。profile：搜索占 78%，snake 总步数仅约 2.8 万/700 万次迭代——
  每轮 snake 条件的字符串 `===` 是主因。
- v3：恢复 Map 行 id（键为行字符串本身，不拼接 `'\n'`），k 递进时用
  running index 读写层。~3.2x。
- v4：终止检查移出 k 循环（每深度查一次对角线 nm）、两端对角线单独
  处理。修过两个 bug：d=1 时 k=d 边对角线漏处理；nm 越界/奇偶不符时
  终止检查会读到 stale 槽位（已加 range/parity 守卫）。~30% 提升。
- v5（当前）：去掉 `+'\n'` 拼接——直接用 split 的 parts 作 Map 键，
  末行无换行用负数 id 区分，输出时再补 `\n`/`%`。**最终成绩：
  bench.mjs 5 轮中位数每案 178/187/165/173ms，基线 794/839/734/
  691ms，加速比 4.0–4.5x，合计 744ms vs 3180ms（4.27x）**；两次完整
  运行逐字节相同。
- 试过 Uint16Array 存层：与 Int32 无差别，已丢弃。
- `grade-local`（kit CLI，process driver）：4/4 通过，L1 复核逐字节
  一致。authored 为 0 是因为 grade-local 无 transcript，作者占比以
  提交时 bundle 的 thinking_reproduces 为准；本作品 solve.js 历经 5 稿、
  main.ts 2 稿，全部在本会话内亲手写成，未逐行照抄 baseline/vendor。
- 未做的事：未提交、未付费、未绑钱包、未建 GitHub 仓库——等用户过目
  批准后由父代理处理。
