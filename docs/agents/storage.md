# 本地数据(`internal/store/`)

## 数据库文件

- 一个 SQLite 文件,放在 `mygo.PathUserData`,经 mygo SQLite 插件的 Go API(`sqlite.Open`)打开;启动时先确保目录存在。
- 目录取不到、数据库打不开或迁移失败时,`main.go` 弹出系统错误对话框(数据目录与原因),然后退出;应用没有数据就没有可显示的内容,静默退出会让用户以为是闪退。
- 打开后启用 WAL。插件默认开启外键:级联删除由表上的 `ON DELETE CASCADE` 完成,service 不再手动逐表删除。

## 设置

- 应用设置复用 `settings(key,value)` 表,`preferences`(外观、接收测试版)与 `mcp` 两个键分别存 JSON。缺失时使用默认值。外观默认跟随系统;MCP 默认开启、端口 18765，启动时为已开启且缺少令牌的配置生成并保存令牌；监听与保存顺序见 [mcp.md](mcp.md)。
- 赛事设置存在 `meets.settings`(JSON 文本,空 = 全部默认):默认开启同单位分散和均衡人数、关闭项目另起一页、秩序册印代表队名单与竞赛日程表、成绩册印团体总分表、不印成绩时间、最短休息时间 0(只查重叠)、检录提前时间 20 分钟、检录单与成绩记录表每个轮次一页。JSON 缺少某个字段时该字段按默认值读取;旧的 `printCheckInNewPage` 开关读作检录单分页(service `parseMeetSettings`)。赛事设置不进交换格式,导入或新建的赛事用默认值;沿用项目与赛制新建赛事时例外:选用的打印样式 `printStyleId` 随之沿用,其余仍是默认值。`printStyleId`(空 = 默认样式)只由 `SetMeetPrintStyle` 写,`SaveMeetSettings` 保持它不变;读取时指向已删除样式的 id 读作空(→ [print-style.md](print-style.md))。
- 所有设置写入走 service 写锁与日志;应用设置广播 `settings` 变更,赛事设置广播带赛事 ID 的 `meets` 变更(日志动作 `meet.settings`);令牌只保存在本地配置中,不写操作日志。监听切换规则见 [mcp.md](mcp.md)。

## 迁移

- `internal/store/migrations/NNNN_名称.sql`,启动时按序号执行未执行过的,执行记录存在 `schema_migrations` 表。每个迁移在一个事务里完成。
- 同一改动里更新 `schema.sql` 快照(当前完整结构)。`internal/store/schema_test.go` 比对快照与迁移执行后的表、列、外键和索引,不一致即失败;`CHECK` 约束不在比对范围内,靠人工对照。
- 已发布的迁移文件不再修改,只追加新迁移:用户机器上已经跑过旧内容,改了不会重跑。

- **迁移前备份**:数据库里已有执行记录、又有待执行的迁移时,先关闭连接,把 `sportsmeet.db` 复制为数据目录下的 `backups/sportsmeet-<年月日-时分秒>-v<迁移前序号>.db`,保留最新 5 份,再重新打开执行迁移。复制失败(目录不可写、另一个进程正占用数据库)就不迁移,`Open` 返回错误。迁移在某份真实数据上出错时,把副本放回原处即可恢复。
- 复制文件而不用 `VACUUM INTO`:插件拒绝这条语句。关闭最后一个连接会把预写日志并入主文件,所以单个文件就是完整副本;复制前若仍有非空的 `-wal` 文件,说明别的进程开着它,按失败处理。
- 新建的数据库没有可保留的数据,不备份。
- **不打开更新版本的数据**:执行记录里有本机迁移文件之外的更大序号时,`Open` 返回 `ErrNewer`,启动对话框提示安装最新版。照常打开会让旧代码往它不认识的结构里写。

## 索引与唯一性

- **外键所在的列都有完整索引**，`entries.event_id` 使用 `idx_entries_event`，个人 / 队伍的条件索引不能覆盖整个项目的报名查询。级联删除要按这些列找受影响的行,没有索引就是全表扫描。新增外键列时同一迁移里建索引。
- **号码布 / 学号的赛事内唯一由 service 校验,库里不建唯一索引**。SQLite 的唯一索引逐条语句检查、不能推迟到事务结束,一次导入里两名运动员互换号码时,第一条 `UPDATE` 就会失败,而最终状态是合法的。

- `0008_query_indexes.sql` 为运动员增加 `bib_key`、`student_number_key`、`name_key` 与赛事内的非唯一索引，并为 `entries.event_id` 建完整索引。迁移在 Go 中按 `domain.NormalizeText` 计算已有运动员的检索键，与结构变更放在同一事务中；SQLite 的 `lower` / `trim` 无法代替这套 Unicode 与空白规则。`service` 的运动员新增 / 更新语句同步维护三个键，原始号码、学号与姓名保持原值；交换文件不包含这些内部检索键。

## 项目配置

- `events.start_mode`、`distance_mode`、`relay_leg_count` 独立保存起跑方式、跳跃 / 投掷与建议棒数；追加迁移 `0002_event_config.sql`，缺省为空、空、0。读取这些缺省值时按领域兼容规则解释，保留已有道次和成绩，不依据项目名批量改数据。

## 计划时间

- `0006_schedule.sql` 追加 `rounds.scheduled_at`(轮次开始时间,`TEXT NOT NULL DEFAULT ''`,空为未安排)与 `heats.duration_minutes`(预计用时,可空整数),并建操作日志索引 `idx_audit_meet(meet_id, ts)`。已有数据库升级后轮次都未安排开始时间、组都没有预计用时,组自己的 `scheduled_at` 保持原值,显示与排序不变。
- `0007_heat_started.sql` 追加 `heats.started_at`(实际开赛时间,`TEXT NOT NULL DEFAULT ''`,空为未记录);已有的组升级后都未记录。它与位置、成绩分开存,编排保存的 `UPDATE` 不写这一列,所以重排位置不会清掉它。
- `heats.scheduled_at` 只存组单独指定的时间,沿用轮次的组存空;生效时间在读取后由 domain 计算,不存储,轮次开始时间改动时不需要改写组(→ [domain.md](domain.md)「时间」)。

## 打印样式数据

- `0014_print_styles.sql` 新增五张表:`print_styles`(`id`、唯一的 `name`、`params_json`、`css`、`slots_json`、`templates_json`、`data_version`、`version`、时间)、`print_style_versions`(`style_id` + `version` 为主键,`source`、`snapshot_json`)、`print_style_assets`(`style_id`、`name`、`mime`、`data` BLOB、`sha256`,`style_id` + `name` 唯一)、`meet_front_pages`(`meet_id`、`position`、`title`、`body_md`、`reports_json`)与 `meet_assets`(结构同样式图片,`meet_id` + `name` 唯一)。样式是全局的,没有赛事外键;版本与样式图片随样式级联删除,前置页与赛事图片随赛事级联删除。
- 外键列都是所在主键或唯一约束的第一列(`style_id`、`meet_id`),`meet_front_pages` 另建 `idx_meet_front_pages_meet(meet_id, position)`,按它们查找与级联删除都走索引。已有数据库升级后没有样式、前置页与图片,赛事读作默认样式,行为与升级前一致。
- **图片是 BLOB,列表查询不读数据**:`ListAssets` 默认只取名称、类型、指纹与 `length(data)`,只有渲染(且内容里出现了 `asset:`)与导出、复制才带 `withData`;样式列表、详情与版本列表因此不随图片体积变慢。缩略图由前端按指纹单张读取。
- 版本快照里的图片只存名称与指纹,不存数据:恢复版本不恢复图片。每次保存后 `TrimPrintStyleVersions` 在同一事务里删掉 30 个之前的版本。
- 样式的使用情况(哪些赛事选用了它)由 `ListMeetStyleUse` 一次查询从 `meets.settings` 的 JSON 取出,不逐赛事读取。
- 日志动作与广播见 [print-style.md](print-style.md);迁移前备份沿用上面的规则。

## 连接与并发

- **应用只运行一份**:`main.go` 启动时先取 `RequestSingleInstanceLock`,已有一份在运行时把它的窗口带到前面,然后退出。下面的写锁只在一个进程内有效,两份同时运行会各自校验旧数据再写入,互相覆盖。
- mygo 每次绑定调用在独立 goroutine 执行,MCP 请求也并发到达。**只有一个写连接**,所有写入走 `Store.Write`,避免 goroutine 之间出现 `SQLITE_BUSY`。
- **插件的事务只接收一批语句**(`Transaction([]Statement)`),不能在事务里先读再决定写什么。所以 service 的写方法在持有 `Service.mu` 期间完成「读 → 校验 / 计算 → 一批写入」;所有写都经 service,持锁期间读到的数据就不会被别处改掉。不要在 service 之外调 `Store.Write`,否则这个保证失效。
- 读取经 `Store.Query` 使用固定 4 个只读连接，等待连接时支持取消；关闭会唤醒等待者并中断在途查询，全部连接只关闭一次。service 写锁与单一写连接保持读后校验的一致性；只读连接不用于写入。
- 迁移文件按「行尾分号」切成语句逐条执行,迁移里不写触发器,也不写跨行且含行尾分号的字符串。

## 全能与队伍数据

- 高度的 `heightPending`、并列裁定 `tieBreak` 与 `attempts / bars` 共用 `results.detail_json`；缺少 `heightPending` 时按已确认读取，缺少 `tieBreak` 时为未裁定，无需结构迁移。读回与写出均保留过程状态，成绩复制、重新排名和编排移动位置时一并保留。

- `0003_scalar_events.sql` 的 `events.config_json` 保存参赛方式、建议人数、小数位、汇总方式与排名方向；缺省 JSON 为 `{}`，按领域默认解释。
- `0004_combined.sql` 的 `combined_events`、`combined_components`、`combined_entries` 保存全能、规则与统一名单；`events.combined_id` 外键级联分项。`Store.ListCombined` 对查询范围固定读取父项、分项和报名三次，不逐个全能查询。
- 全能读取一次加载赛事项目、轮次、运动员和单位，计分与打印在内存组装，查询次数不随分项或组数增长。完整规则见 [combined.md](combined.md)。

## 队伍名单

- 使用 `teams` / `team_members` 与 `entries.team_id`、`slots.team_id`,棒次为从 1 开始的连续 `leg`;个人项目只写 `athlete_id`。普通队伍与接力共用这组外键与名单结构。
- `ListTeams` 对整个查询范围读取队伍与成员,固定两次查询;运动员使用计数合并个人报名与经队伍取得的报名和位置。名单删除保护由 service 完成,见 [domain.md](domain.md)「队伍与接力」。

## 查询

- `ListRounds` 只读取轮次定义，不加载组、位置或成绩；`LoadRounds` / `LoadPlanRounds` 共用它读取轮次头。沿用项目与赛制新建赛事使用该只读查询，规则见 [domain.md](domain.md)「沿用项目与赛制新建赛事」。
- **列表查询次数不随组数增长**:项目概览由 `EventOverviews` 在 SQLite 中汇总报名、组、位置、成绩计数与轮次时间，只返回轮次与项目数量的行；详情才读取位置和成绩。运动会动辄几百组,逐组查询会让每次变更后的界面刷新明显卡顿。
- 时间戳存毫秒整数;日期存 `YYYY-MM-DD` 文本,计划时间存本地 `YYYY-MM-DDTHH:mm` 文本,与交换格式一致,不做时区换算;校验与显示见 [domain.md](domain.md)「时间」。
- 组读取在成绩那次查询里一并取 `updated_at`,算出每组成绩的最后修改时间,不另查。
- 操作日志按 `ts DESC, id DESC` 读取,以「时刻 + id」接续分页,一页一次查询;不筛赛事时走 `idx_audit_ts`,按赛事筛选时走 `idx_audit_meet(meet_id, ts)`,不必扫过其他赛事的日志。
- 组读取的那次查询一并取 `duration_minutes`,轮次读取一并取 `scheduled_at`,查询次数不变。
- 日程、草稿冲突与改时间后的冲突通过 `LoadPlanRounds` 一次读取轮次、组、位置与成绩存在标记（高度只保存了过程的另标出，供总览判断完成），位置查询合并成绩修改时间和 Q/q 晋级标记，不读取成绩详情；轻量成绩按存在、录入过程与 Q/q 共用只读摘要。`EntryPeople` 在 SQLite 中按赛事项目汇总报名人数并展开队伍。`loadMeetPlan` 的查询次数固定。`LoadPlanRounds` 的结果只用于时间、人数、锁定状态、晋级者是否已排入与总览的完成判定，不用于排名、成绩显示或写回。总览要数影响晋级的并列时，只为仍有晋级者未排入的项目另用 `LoadRounds` 按 `EventIDs` 一次读取完整成绩，查询次数仍然固定。
- 编排页与成绩页的轮次表(`MeetRounds`)读 `loadMeetPlan`,另用一次 `LoadRounds` 读全赛事完整成绩(判断录完与并列)、一次 `ListEntries` 读报名,查询次数固定;批量自动编排的预览 / 提交只为目标项目读取完整详情。
- 排时间的预览 / 提交在轻量全赛事日程之上，固定一次 `LoadRounds` 读取全部目标项目的完整轮次与成绩，供确认指纹使用；成绩或备注变化仍使确认失效。
- 项目详情、自动编排与成绩保存用 `ListParticipants` 读取该项目的报名者、位置上的运动员与队伍成员；报名、编排保存和队伍名单编辑仍读取赛事全部运动员，允许加入尚未报名者。
- 秩序册读取时间、位置与报名成绩，不加载最终成绩或计算排名；成绩册读取完整成绩。按部分项目打印时，先展开选中全能的分项，再按项目集合读取报名、组、成绩、队伍与运动员；`Scope.EventIDs` 为 nil 表示整个赛事，空集合表示不选择任何项目，集合查询使用 `json_each` 维持固定参数和查询次数。

## 团体计分规则

- `0009_team_scoring.sql` 的 `meet_team_scoring(meet_id, rules_json)` 保存赛事级规则，`meet_id` 为主键及级联外键；已有赛事缺省未启用。单位总分与名次读取时计算，批量读取查询次数不随项目或组数增长，规则及失效目标引用处理见 [team-scoring.md](team-scoring.md)。

## 报名限制

- `0011_entry_limits.sql` 给 `meets` 追加 `limit_athlete_events`、`limit_unit_athletes`、`limit_unit_teams`(`INTEGER NOT NULL DEFAULT 0`),已有赛事升级后不限。计数读取 `LimitEntries` 固定一次查询,不随项目数增长;规则见 [domain.md](domain.md)「报名限制」。
- `0012_meet_settings.sql` 给 `meets` 追加 `settings`(`TEXT NOT NULL DEFAULT ''`),并把已存的 `preferences` JSON 复制到每个已有赛事,升级后各赛事沿用原来的编排与打印设置;`preferences` 只读外观与接收测试版两项。

## 组别数据

- `0010_meet_groups.sql` 的 `meet_groups(id, meet_id, name, name_key, ordinal)` 保存赛事组别目录，`unit_groups(unit_id, group_id)` 保存单位多组归属；`events`、`combined_events`、`athletes` 的 `group_id` 外键均建完整索引。名称规范化与唯一性由 service 维护。
- 迁移在同一事务中按赛事和规范化名称将项目、全能的非空 `group_label` 建为目录引用；空组别保持空，运动员年级、单位和报名仅供用户后续整理建议，不自动赋归属。迁移保留所有原始成绩、编排与时间，已有数据库执行前先备份。
- `0013_athlete_unit_groups.sql` 只改数据：单位缺少其运动员所在的组别时补上，单一组别单位里未分组的运动员归入该组别，使已有数据符合「运动员的组别跟着单位」（[groups.md](groups.md)）。
- 项目与全能读取按 `group_id` 派生 `groupLabel`，同名列为兼容缓存，写入及目录改名同步维护。单位归属使用同一列表查询聚合读取，不按单位逐次查库。完整领域规则见 [groups.md](groups.md)。

## 运动员参赛类别与性别认同

- `0015_athlete_gender_identity.sql` 在同一事务中将运动员 `gender` 重命名为 `competition_gender`，保留男、女和空值；新增 `gender_identity TEXT NOT NULL DEFAULT ''`，不从旧类别推断个人认同。项目与全能的 `gender` 不变。升级前沿用自动备份，已有报名、位置、成绩与时间保持。
- 运动员读取与全部 service 新增／更新语句分别维护两列，身份检索键、查询次数与索引规则不变。
