import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

// The layout parameters' limits as Go gives them (internal/service print_rules_test.go keeps the file current).
const paramRules = JSON.parse(readFileSync("testdata/print/param-rules.json", "utf8"));

// Page tests exercise the UI with a deterministic mygo bridge. Business writes
// and actual HTTP MCP calls are verified against real SQLite by the Go tests.
export async function installRuntime(page: Page, options: { emptyMeets?: boolean; rejectExampleCreate?: boolean; rejectMeetCreate?: boolean; limits?: boolean; athleteCount?: number; schedule?: boolean; planning?: boolean; staleSchedule?: boolean; scheduleErrors?: boolean; relay?: boolean; rejectTeamSave?: boolean; brokenEvent?: boolean; eventConfig?: "group" | "throw" | "count" | "score" | "teamCount" | "height"; heightRounds?: boolean; rejectHeightSave?: boolean; emptyBoard?: boolean; conflicts?: boolean; datedList?: boolean; selfUpdate?: boolean; rejectUpdatePreferences?: boolean; slowUpdatePreferences?: boolean; ties?: boolean; groups?: boolean; denseTimeline?: boolean } = {}) {
  await page.addInitScript((options) => {
    const listeners = new Set<(change: unknown) => void>();
    let prefs = { updatePrereleases: false, theme: "system" };
    let meetSettings = { separateUnits: true, balance: true, printNewPage: false, printSchedule: true, printRoster: true, printCompact: false, minRestMinutes: 0, checkInLeadMinutes: 20, printCheckInBreak: "round", printRecordBreak: "round", printResultsTime: false, printTeamScores: true, printStyleId: "" };
    let mcp = { enabled: true, running: true, port: 18765, address: "http://127.0.0.1:18765/mcp", error: "" };
    const meet = { id: "meet", name: "秋季运动会", startDate: "2026-11-12", endDate: "", location: "体育场", note: "", createdAt: 1, datesText: "2026-11-12", entryLimits: { athleteEvents: options.limits ? 2 : 0, unitAthletes: 0, unitTeams: 0 } };
    const createdMeets: typeof meet[] = [];
    const event = { id: "event", meetId: "meet", name: "男子100m 初中组", gender: "男", discipline: "100m", groupLabel: "初中组", kind: "track", date: "", laneCount: 8, attemptCount: 3, note: "", startMode: "lanes", distanceMode: "", relayLegCount: 0, participantMode: "athlete", teamSize: 0, scoreDecimals: 0, rankDirection: "", attemptMode: "" };
    const athletes = Array.from({ length: options.athleteCount ?? 24 }, (_, i) => ({ id: `a${i}`, meetId: "meet", name: `运动员${i + 1}`, competitionGender: "男", genderIdentity: "", bib: String(100 + i), studentNumber: "", unitId: "unit", groupId: options.groups ? "g1" : "", className: "一班", grade: "", birthDate: "", note: "", createdAt: 1 }));
    const entries = athletes.map((a) => ({ athleteId: a.id, competitorId: a.id, name: a.name, competitionGender: "男", competitionGenderText: "男子", bib: a.bib, unitId: "unit", unitName: "一班", seedMark: null, seedText: "", placed: false, warning: "" }));
    const rules = { timed: true, usesLanes: true, positionLabel: "道次", attemptLabel: "", startLabel: "分道", defaultPerHeat: 8, team: false, multipleAttempts: false, markLabel: "成绩", unit: "" };
    // What Go returns with a heat's times (service.HeatTimes): the own time, else the round's start.
    const shown = (at: string) => (at.startsWith("2026-11-12") ? at.slice(11) : at.replace("T", " "));
    const times = (roundStart: string, at: string, minutes: number | null) => {
      const effectiveAt = at || roundStart;
      return { scheduledAt: at, durationMinutes: minutes, effectiveAt, scheduleInherited: !at && !!roundStart, scheduledText: effectiveAt ? shown(effectiveAt) : "",
        durationText: minutes === null ? "" : `${minutes} 分钟`, endAt: "" };
    };
    // A heat's actual start (service.HeatStart) against its effective time; same-day minutes only.
    const minutesOf = (at: string) => Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16));
    const started = (effectiveAt: string, startedAt: string) => {
      const d = effectiveAt && startedAt ? minutesOf(startedAt) - minutesOf(effectiveAt) : null;
      return { startedAt, startedText: startedAt ? shown(startedAt) : "", startDeltaText: d === null ? "" : d === 0 ? "准时" : `${d > 0 ? "晚" : "早"} ${Math.abs(d)} 分钟` };
    };
    const unstarted = started("", "");
    const detail = { day: "2026-11-12", rules, event, teams: [] as any[], entries, rounds: [{ id: "round", stage: "final", ordinal: 1, name: "", label: "决赛", advance: null, scheduledAt: "", scheduledText: "", complete: false, standings: [] as any[], ties: [] as any[], heats: [{ id: "heat", ordinal: 1, name: "", label: "第1组", ...times("", "2026-11-12T09:00", null), ...unstarted, resultsUpdatedText: "", base: "base", keepReason: "", slots: entries.slice(0, 8).map((a, i) => ({ position: i + 1, athleteId: a.athleteId, competitorId: a.competitorId, result: null })) }] }] };
    if (options.ties) {
      // 预赛: 运动员2 and 运动员4 tie on 12.50 for the one q.
      const marks = ["12.00", "12.50", "12.10", "12.50"];
      Object.assign(detail.rounds[0]!, { stage: "heat", label: "预赛", advance: { byPlace: 1, byMark: 1 }, complete: true });
      detail.rounds[0]!.standings = [0, 2, 1, 3].map((i, n) => ({ rank: n < 2 ? n + 1 : 3, athleteId: `a${i}`, competitorId: `a${i}`, heatLabel: i < 2 ? "第1组" : "第2组", position: i + 1, status: "OK", markText: marks[i], qualify: n < 2 ? "Q" : "q" }));
      detail.rounds[0]!.ties = [{ place: 3, competitorIds: ["a1", "a3"], ruled: false, extra: 1 }];
    }
    if (options.limits) {
      detail.entries.splice(2);
      Object.assign(detail.entries[0]!, { overEvents: true });
    }
    if (options.relay) {
      Object.assign(event, { relayLegCount: 4, participantMode: "team", kind: "relay", name: "男子4×100m", discipline: "4×100m", groupLabel: "" });
      rules.team = true;
      detail.entries.length = 0;
      detail.rounds[0]!.heats.length = 0;
    }
    if (options.eventConfig === "group") {
      Object.assign(event, { discipline: "1500m", name: "男子1500m", startMode: "group" });
      Object.assign(rules, { usesLanes: false, positionLabel: "顺序", startLabel: "不分道", defaultPerHeat: 12 });
      detail.rounds[0]!.heats[0]!.slots = entries.slice(0, 16).map((a, i) => ({ position: i + 1, athleteId: a.athleteId, competitorId: a.competitorId, result: null }));
    }
    if (options.eventConfig === "throw") {
      Object.assign(event, { discipline: "铅球", name: "男子铅球", kind: "distance", startMode: "", distanceMode: "throw" });
      Object.assign(rules, { timed: false, usesLanes: false, positionLabel: "顺序", attemptLabel: "试投", multipleAttempts: true, startLabel: "", defaultPerHeat: 12 });
    }
    if (options.eventConfig === "height") {
      Object.assign(event, { discipline: "跳高", name: "男子跳高", kind: "height", startMode: "", groupLabel: "" });
      Object.assign(rules, { timed: false, usesLanes: false, positionLabel: "顺序", attemptLabel: "试跳", startLabel: "", defaultPerHeat: 12 });
      detail.rounds[0]!.heats[0]!.slots = entries.slice(0, 3).map((a, i) => ({ position: i + 1, athleteId: a.athleteId, competitorId: a.competitorId, result: null }));
      if (options.heightRounds) {
        const second = structuredClone(detail.rounds[0]!);
        second.id = "semi"; second.label = "半决赛"; second.stage = "semifinal"; second.heats[0]!.id = "semi-heat";
        detail.rounds.push(second);
      }
    }
    if (options.eventConfig === "count" || options.eventConfig === "teamCount") {
      Object.assign(event, { discipline: "跳绳", name: "男子跳绳", kind: "count", startMode: "", attemptMode: "best", rankDirection: "desc", attemptCount: 3 });
      Object.assign(rules, { timed: false, usesLanes: false, positionLabel: "顺序", multipleAttempts: true, attemptLabel: "尝试", markLabel: "次数", unit: "次", startLabel: "", defaultPerHeat: 12 });
      if (options.eventConfig === "teamCount") {
        Object.assign(event, { participantMode: "team", teamSize: 2, discipline: "集体跳绳", name: "男子集体跳绳" });
        rules.team = true;
        detail.entries.length = 0;
        detail.rounds[0]!.heats.length = 0;
      }
    }
    if (options.eventConfig === "score") {
      Object.assign(event, { discipline: "技巧评分", name: "男子技巧评分", kind: "score", startMode: "", attemptMode: "single", rankDirection: "desc", scoreDecimals: 2, attemptCount: 1 });
      Object.assign(rules, { timed: false, usesLanes: false, positionLabel: "顺序", multipleAttempts: false, markLabel: "分数", unit: "分", startLabel: "", defaultPerHeat: 12 });
    }
    if (options.emptyBoard) detail.rounds[0]!.heats[0]!.slots = [];
    const presets = [
      { id: "1500m", category: "中长跑", label: "1500m", input: { discipline: "1500m", gender: "男", kind: "track", startMode: "group", laneCount: 8, attemptCount: 3 } },
      { id: "铅球", category: "投掷", label: "铅球", input: { discipline: "铅球", gender: "男", kind: "distance", distanceMode: "throw", laneCount: 8, attemptCount: 3 } },
      { id: "混合4×400m", category: "接力", label: "混合4×400m", input: { discipline: "4×400m", gender: "混合", kind: "relay", startMode: "break", relayLegCount: 4, laneCount: 8, attemptCount: 3 } },
    ];
    (globalThis as any).__eventCalls = [];
    (globalThis as any).__relayCalls = [];
    if (options.schedule) {
      detail.rounds[0]!.heats.push(
        { id: "scored", ordinal: 2, name: "", label: "第2组", ...times("", "2026-11-12T09:07", null), ...started("2026-11-12T09:07", "2026-11-12T09:19"), resultsUpdatedText: "2026-11-12 09:20", base: "scored-base", keepReason: "已有成绩", slots: [] },
        { id: "later", ordinal: 3, name: "", label: "第3组", ...times("", "", null), ...unstarted, resultsUpdatedText: "", base: "later-base", keepReason: "", slots: [] },
      );
    }
    const actions = [["results.saved", "录入成绩", "mcp"], ["heats.scheduled", "排时间", "ui"], ["unit.created", "新建参赛单位", "ui"]] as const;
    const audit = Array.from({ length: 60 }, (_, i) => {
      const [action, actionText, source] = actions[i % 3]!;
      const minute = 59 - i;
      return { id: 60 - i, at: 1_800_000_000_000 - i * 60_000, atText: `2026-11-12 10:${String(minute).padStart(2, "0")}`, source, sourceText: source === "mcp" ? "MCP" : "界面", action, actionText, meetId: "meet", meetName: "秋季运动会", eventId: "", heatId: "", message: `记录${60 - i}` };
    });
    const changed = (kind = "settings", meetId = "", eventId = "") => { for (const fn of listeners) fn({ kind, meetId, eventId }); };
    (globalThis as any).__changeToGroupStart = () => {
      Object.assign(event, { startMode: "group" });
      Object.assign(rules, { usesLanes: false, positionLabel: "顺序", startLabel: "不分道", defaultPerHeat: 12 });
      changed("events", "meet", "event");
    };
    let staleSchedule = options.staleSchedule;
    (globalThis as any).__scheduleCalls = { preview: 0, save: 0 };
    (globalThis as any).__scheduleExternalChange = () => changed("heats", "meet", "event");
    const schedulePreview = {
      previewHash: "schedule-hash", errors: [] as string[], warnings: ["1 组不在赛事日期内"],
      roundChanges: [] as any[],
      changes: [
        { heatId: "heat", label: "第1组", before: "2026-11-12T09:00", after: "2026-11-12T23:58", beforeMinutes: null, afterMinutes: 3, beforeText: "2026-11-12 09:00", afterText: "2026-11-12 23:58 · 3 分钟" },
        { heatId: "later", label: "第3组", before: "", after: "2026-11-13T00:01", beforeMinutes: null, afterMinutes: 3, beforeText: "未安排", afterText: "2026-11-13 00:01 · 3 分钟" },
      ],
      skipped: [{ heatId: "scored", label: "第2组", reason: "已有成绩" }],
      conflicts: [] as any[],
    };
    // The schedule page's timetable (service.Timetable), built from the event
    // detail plus a 跳远 round at 09:00 and an unscheduled 跳高 round. With
    // options.conflicts, 运动员1 is in the 100m 第1组 and the 跳远 heat.
    (globalThis as any).__heatEdits = [];
    const ref = (eventId: string, eventName: string, roundId: string, heatId: string, heatLabel: string, timeText: string) => ({ eventId, eventName, roundId, roundLabel: "决赛", heatId, heatLabel, timeText, text: `${timeText} ${eventName} 决赛 ${heatLabel}` });
    const conflicts = () => options.conflicts ? [{ athleteId: "a0", athleteName: "运动员1", overlap: true, gapMinutes: -5, text: "时间重叠",
      first: ref("event", event.name, "round", "heat", "第1组", "2026-11-12 09:00"), second: ref("jump", "男子跳远", "jump-round", "jump-heat", "第1组", "2026-11-12 09:00") }] : [];
    const heatConflicts = (heatId: string) => conflicts().filter((c) => c.first.heatId === heatId || c.second.heatId === heatId)
      .map((c) => ({ athleteId: c.athleteId, athleteName: c.athleteName, text: c.text, other: c.first.heatId === heatId ? c.second : c.first }));
    const timetableHeat = (h: any) => ({ id: h.id, label: h.label, name: h.name, base: h.base, scheduledAt: h.scheduledAt, durationMinutes: h.durationMinutes, effectiveAt: h.effectiveAt,
      scheduleInherited: h.scheduleInherited, scheduledText: h.scheduledText, durationText: h.durationText, endAt: "", endText: "", ...started(h.effectiveAt, h.startedAt ?? ""), keepReason: h.keepReason, people: h.slots.length, conflicts: heatConflicts(h.id) });
    // 编排 and 成绩 (service.MeetRounds): the event's final, a jump not arranged, a relay the next day.
    const meetRounds = () => {
      const row = (o: Record<string, unknown>) => ({ eventId: "event", eventName: "男子100m", combinedId: "", groupId: "", roundId: "final", roundLabel: "决赛", text: "男子100m",
        first: true, prevLabel: "", nextLabel: "", team: false, startAt: "2026-11-12T09:00", startText: "09:00", timeText: "09:00", heats: 3, heatsDone: 1, people: 24, unplaced: 0,
        arrange: "arranged", results: "doing", source: "报名", canArrange: false, ...o });
      const final = row({});
      const jump = row({ eventId: "jump", eventName: "女子跳远", text: "女子跳远", roundId: "jump-final", startAt: "2026-11-12T10:00", startText: "10:00", timeText: "10:00", heats: 0, heatsDone: 0, people: 0, unplaced: 6, arrange: "todo", results: "", canArrange: true });
      const day2 = row({ eventId: "relay", eventName: "男子4×100m", text: "男子4×100m", roundId: "relay-final", startAt: "2026-11-13T09:00", startText: "09:00", timeText: "2026-11-13 09:00", heats: 1, heatsDone: 1, results: "done", team: true });
      return { rounds: [final, jump, day2], days: [{ day: "2026-11-12", text: "2026-11-12 周四", rounds: [final, jump] }, { day: "2026-11-13", text: "2026-11-13 周五", rounds: [day2] }], unscheduled: [], day: "2026-11-12" };
    };
    const roundStarts: Record<string, string> = {};
    const timetable = () => {
      const r = detail.rounds[0]!;
      const heats = r.heats.map(timetableHeat);
      const startAt = heats.map((h) => h.effectiveAt).filter(Boolean).sort()[0] ?? "";
      const sprint = { eventId: event.id, eventName: event.name, roundId: r.id, roundLabel: r.label, day: startAt.slice(0, 10), scheduledAt: r.scheduledAt, scheduledText: r.scheduledText,
        startAt, startText: startAt ? shown(startAt) : "", heatCount: heats.length, people: heats.reduce((n, h) => n + h.people, 0), peopleEntered: false, heats,
        timeState: heats.every((h) => h.effectiveAt) ? "done" : heats.some((h) => h.effectiveAt) ? "doing" : "todo",
        arrange: "arranged", prevLabel: "", canArrange: false, unplaced: 0, peopleText: `${heats.length} 组 · ${heats.reduce((n, h) => n + h.people, 0)} 人`, conflictPending: false };
      const jumpHeat = { id: "jump-heat", label: "第1组", name: "", base: "jump-base", scheduledAt: "", durationMinutes: 30, effectiveAt: "2026-11-12T09:00", scheduleInherited: true, scheduledText: "09:00",
        durationText: "30 分钟", endAt: "2026-11-12T09:30", endText: "09:30", ...unstarted, keepReason: "", people: 1, conflicts: heatConflicts("jump-heat") };
      const jump = { eventId: "jump", eventName: "男子跳远", roundId: "jump-round", roundLabel: "决赛", day: "2026-11-12", scheduledAt: "2026-11-12T09:00", scheduledText: "09:00",
        startAt: "2026-11-12T09:00", startText: "09:00", heatCount: 1, people: 1, peopleEntered: false, heats: [jumpHeat], timeState: "done", arrange: "arranged", prevLabel: "", canArrange: false, unplaced: 0, peopleText: "1 组 · 1 人", conflictPending: false };
      const high = { eventId: "high", eventName: options.planning ? "男子200m" : "男子跳高", roundId: "high-round", roundLabel: "决赛", day: "", scheduledAt: "", scheduledText: "", startAt: "", startText: "", heatCount: 0, people: options.planning ? 0 : 12, peopleEntered: !options.planning, heats: [],
        timeState: "todo", arrange: options.planning ? "waiting" : "todo", prevLabel: options.planning ? "预赛" : "", canArrange: !options.planning, unplaced: 0, peopleText: options.planning ? "名单待定" : "报名 12 人", conflictPending: true };
      const all = [sprint, jump, high].map((row) => {
        const at = roundStarts[row.roundId];
        return at ? { ...row, scheduledAt: at, scheduledText: shown(at), startAt: at, startText: shown(at), day: at.slice(0, 10), timeState: "done" } : row;
      });
      const days = [...new Set(all.map((x) => x.day).filter(Boolean))].sort().map((day) => ({ day, rounds: all.filter((x) => x.day === day).sort((a, b) => a.startAt.localeCompare(b.startAt)) }));
      return { minRestMinutes: meetSettings.minRestMinutes, pending: all.filter((r) => r.timeState !== "done").length, days, unscheduled: all.filter((x) => !x.day), conflicts: conflicts() };
    };
    const roundPreview = (request: any) => {
      const tt = timetable();
      const all = [...tt.days.flatMap((d) => d.rounds), ...tt.unscheduled];
      const p = { previewHash: "rounds-hash", errors: [], warnings: ["名单未定，冲突待检查"], changes: [], roundChanges: [] as any[], skipped: [], conflicts: [] };
      for (const [i, ref] of request.rounds.entries()) {
        const r = all.find((r) => r.roundId === ref.roundId)!;
        const after = new Date(Date.parse(request.startAt + ":00Z") + i * request.intervalMinutes * 60000).toISOString().slice(0, 16);
        if (r.scheduledAt !== after) p.roundChanges.push({ eventId: r.eventId, roundId: r.roundId, round: `${r.eventName} ${r.roundLabel}`, before: r.scheduledAt, after, beforeText: r.scheduledAt ? shown(r.scheduledAt) : "未安排", afterText: shown(after) });
      }
      return p;
    };
    const error = (message: string) => { const e = new Error(message); e.name = "CallError"; throw e; };
    (globalThis as any).mygo = {
      on: (_: string, fn: (change: unknown) => void) => { listeners.add(fn); return () => listeners.delete(fn); },
      once: () => () => {},
      // Generated clients call callWith; route it through call so tests that
      // replace mygo.call keep intercepting every method.
      callWith: (method: string, args: unknown[]) => (globalThis as any).mygo.call(method, ...args),
      call: async (method: string, ...args: any[]) => {
        switch (method) {
          case "Groups.List": return options.groups ? [{ id: "g1", meetId: "meet", name: "高一", ordinal: 1, events: 0, units: 1, athletes: 0 }] : [];
          case "Groups.Suggestions": return [];
          case "Settings.Preferences": return { ...prefs };
          case "Settings.SavePreferences":
            if (options.slowUpdatePreferences) await new Promise((resolve) => setTimeout(resolve, 250));
            if (options.rejectUpdatePreferences) return error("设置无法保存，请重试");
            prefs = { ...args[0] }; changed(); return null;
          case "Settings.MCPStatus": return { ...mcp };
          case "Settings.ConfigureMCP":
            if (args[1] === 9999) return error("端口无法监听，请更换端口");
            mcp = { enabled: args[0], running: args[0], port: args[1], address: `http://127.0.0.1:${args[1]}/mcp`, error: "" }; changed(); return null;
          case "Settings.RevealToken": return "test-token-only";
          case "Settings.AuditLog": {
            const q = args[0];
            const all = audit.filter((r) => (!q.meetId || r.meetId === q.meetId) && (!q.source || r.source === q.source));
            const start = q.after ? all.findIndex((r) => r.id < q.after.id) : 0;
            const rows = start < 0 ? [] : all.slice(start, start + q.limit);
            const last = rows[rows.length - 1];
            return { rows, next: last && all.indexOf(last) < all.length - 1 ? { at: last.at, id: last.id } : null };
          }
          case "Settings.CopyToken": case "Settings.CopyConnection": return null;
          case "App.Info": return { version: "0.1.0-beta.2", canSelfUpdate: options.selfUpdate !== false,
            updateMessage: options.selfUpdate === false ? "开发运行，请从发布页下载安装" : "", repositoryURL: "https://github.com/stmtc233/SportsMeet" };
          case "App.CheckForUpdates":
            (globalThis as any).__updateChecks = [...((globalThis as any).__updateChecks ?? []), { prereleases: prefs.updatePrereleases, selfUpdate: options.selfUpdate !== false }];
            return null;
          case "App.OpenRepository": (globalThis as any).__repositoryOpened = true; return null;
          case "Meets.List": return options.emptyMeets ? [...createdMeets] : [meet, ...createdMeets];
          case "Meets.Get": return createdMeets.find((m) => m.id === args[0]) ?? meet;
          case "Meets.CreateExample": {
            const calls = (globalThis as any).__exampleCreateCalls = ((globalThis as any).__exampleCreateCalls ?? 0) + 1;
            await new Promise((resolve) => setTimeout(resolve, 250));
            if (options.rejectExampleCreate && calls === 1) return error("示例赛事创建失败，请重试");
            const created = { ...meet, id: `example${createdMeets.length + 1}`, name: "青禾市校园田径运动会（示例）" };
            createdMeets.push(created);
            changed("meets", created.id);
            return created.id;
          }
          case "Meets.Create": {
            const calls = (globalThis as any).__meetCreateCalls = [...((globalThis as any).__meetCreateCalls ?? []), structuredClone(args[0])];
            if (options.rejectMeetCreate && calls.length === 1) return error("来源赛事不存在或已删除");
            const created = { ...meet, ...args[0], id: `meet${createdMeets.length + 1}`, datesText: args[0].startDate };
            createdMeets.push(created);
            changed("meets", created.id);
            return created;
          }
          case "Meets.Settings": return { ...meetSettings };
          case "Meets.SaveSettings": meetSettings = { ...args[1] }; changed("meets", args[0]); return null;
          case "Meets.Overview": return {
            phases: [
              { key: "before", steps: [
                { key: "events", state: "done", done: 1, total: 1, warnings: 0, extra: 0 },
                { key: "units", state: "done", done: 2, total: 2, warnings: options.groups ? 1 : 0, extra: 0 },
                { key: "entries", state: "doing", done: 1, total: 2, warnings: options.limits ? 2 : 0, extra: 0, hint: "二班未报名" },
                { key: "schedule", state: "doing", done: 1, total: 2, warnings: options.conflicts ? 1 : 0, extra: 0 },
                { key: "arrange", state: "done", done: 1, total: 1, warnings: 0, extra: 0 },
              ] },
              { key: "during", steps: [
                { key: "results", state: "doing", done: 0, total: 2, warnings: 0, extra: 1 },
                { key: "advance", state: "todo", done: 0, total: 1, warnings: 1, extra: 1 },
              ] },
              { key: "after", steps: [{ key: "team", state: "off", done: 0, total: 0, warnings: 0, extra: 0 }] },
            ],
            current: "entries",
            badges: { entries: 1, arrange: 0, schedule: timetable().pending, conflicts: options.conflicts ? 1 : 0, results: 1 },
            timeline: (() => {
              // What Go returns (service.OverviewTimeline): rows an hour each, now splitting its hour.
              const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
              type R = { lane: string; start: number; text: string; end?: number; state: string; heats?: number; people?: number; late?: boolean; next?: boolean };
              let n = 0;
              const dayOf = (date: string, text: string, list: R[], now?: number) => {
                const lanes = ["track", "field", "other"].filter((l) => list.some((r) => r.lane === l));
                const round = (r: R) => ({ eventId: r.text === "男子100m" ? "event" : `e${++n}`, roundId: r.text === "男子100m" ? "round" : `r${n}`, text: r.text,
                  startText: hhmm(r.start), timeText: r.end ? `${hhmm(r.start)}–${hhmm(r.end)}` : hhmm(r.start), heats: r.heats ?? 2, people: r.people ?? 16,
                  peopleEntered: (r.heats ?? 2) === 0, state: r.state, late: !!r.late, next: !!r.next });
                const row = (t: string, rs: R[]) => ({ now: false, text: t, cells: lanes.map((l) => rs.filter((r) => r.lane === l).map(round)) });
                const rows: unknown[] = [];
                const sorted = [...list].sort((a, b) => a.start - b.start);
                for (const hour of [...new Set(sorted.map((r) => Math.floor(r.start / 60)))]) {
                  const rs = sorted.filter((r) => Math.floor(r.start / 60) === hour);
                  if (now !== undefined && Math.floor(now / 60) === hour) {
                    const before = rs.filter((r) => r.start < now);
                    if (before.length) rows.push(row(hhmm(hour * 60), before));
                    rows.push({ now: true, text: hhmm(now), cells: [] });
                    const after = rs.filter((r) => r.start >= now);
                    if (after.length) rows.push(row(before.length ? "" : hhmm(hour * 60), after));
                  } else rows.push(row(hhmm(hour * 60), rs));
                }
                return { day: date, text, lanes, rows };
              };
              if (options.denseTimeline) {
                // A school meet's day: short track rounds minutes apart, field rounds half an hour each.
                const track = ["男子100m 初一组 预赛", "女子100m 初一组 预赛", "男子100m 初二组 预赛", "女子100m 初二组 预赛", "男子4×100m 初一组", "女子4×100m 初一组", "男子4×100m 初二组", "女子4×100m 初二组"];
                const field = ["男子跳远 初一组", "女子跳远 初一组", "男子跳远 初二组", "女子跳远 初二组", "男子铅球 初一组", "女子铅球 初一组", "男子铅球 初二组", "女子铅球 初二组"];
                const list: R[] = [
                  ...track.map((t, i) => ({ lane: "track", text: t, start: i < 4 ? 510 + i * 20 : 590 + (i - 4) * 5, state: i < 5 ? "done" : "doing" })),
                  ...field.map((t, i) => ({ lane: "field", text: t, start: 630 + i * 30, end: 655 + i * 30, state: i === 0 ? "doing" : "arranged", next: i === 1 })),
                  { lane: "field", text: "男子跳高 初一组", start: 840, state: "todo", heats: 0 }, { lane: "field", text: "女子跳高 初一组", start: 845, state: "arranged", late: false },
                  ...["男子100m 初一组 决赛", "女子100m 初一组 决赛", "男子100m 初二组 决赛", "女子100m 初二组 决赛"].map((t, i) => ({ lane: "track", text: t, start: 870 + i * 10, state: "arranged" })),
                  ...["男子一分钟跳绳 初一组", "女子一分钟跳绳 初一组", "男子一分钟跳绳 初二组", "女子一分钟跳绳 初二组"].map((t, i) => ({ lane: "other", text: t, start: 930 + i * 10, state: "todo" })),
                ];
                list[7]!.late = true; list[7]!.state = "arranged";
                return { day: "2026-11-12", live: false, unscheduled: 0, days: [dayOf("2026-11-12", "11-12 周四", list, 642)] };
              }
              return {
                day: "2026-11-12", live: false, unscheduled: 1,
                days: [
                  dayOf("2026-11-12", "11-12 周四", [
                    { lane: "track", text: "男子100m", start: 540, end: 580, state: "doing", heats: 3, people: 24 },
                    { lane: "field", text: "男子跳远", start: 510, state: "todo", heats: 0, people: 6, late: true },
                    { lane: "field", text: "女子铅球", start: 525, state: "done", heats: 1, people: 8 },
                    { lane: "field", text: "男子跳高", start: 600, end: 660, state: "arranged", heats: 1, people: 10, next: true },
                  ], 570),
                  dayOf("2026-11-13", "11-13 周五", [{ lane: "other", text: "跳绳", start: 510, state: "todo", heats: 0, people: 0 }]),
                ],
              };
            })(),
            units: 2, athletes: 24, groups: options.groups ? 1 : 0,
            structure: (() => {
              const one = { id: "unit", name: "一班", athletes: 24, entered: true, over: options.limits ? 2 : 0 };
              const two = { id: "unit2", name: "二班", athletes: 0, entered: false, over: 0 };
              const event = { id: "event", combined: false, name: "男子100m", state: "doing" };
              return options.groups
                ? [{ groupId: "g1", name: "高一", athletes: 24, units: [one], events: [event] }, { groupId: "", name: "未分组", athletes: 0, units: [two], events: [] }]
                : [{ groupId: "", name: "", athletes: 24, units: [one, two], events: [event] }];
            })(),
          };
          case "Meets.Update":
            (globalThis as any).__meetCalls = [...((globalThis as any).__meetCalls ?? []), structuredClone(args)];
            Object.assign(meet, args[1]); changed("meets", "meet", ""); return null;
          case "Units.List": return [{ id: "unit", meetId: "meet", name: "一班", shortName: "", groupIds: options.groups ? ["g1"] : [] }];
          // 报名登记表: the first pick has a file from another meet; the second is clean.
          case "Entries.Summary": return {
            units: [
              { unit: { id: "unit", meetId: "meet", name: "一班", shortName: "", groupIds: options.groups ? ["g1"] : [] }, athletes: 24, entries: 24, teams: 0, over: options.limits ? 2 : 0 },
              { unit: { id: "unit2", meetId: "meet", name: "二班", shortName: "", groupIds: [] }, athletes: 0, entries: 0, teams: 0, over: 0 },
            ],
            groups: options.groups ? [
              { id: "g1", name: "高一", units: 1, athletes: 24, entries: 24, members: [{ unitId: "unit", athletes: 24 }] },
              { id: "", name: "未分组", units: 1, athletes: 0, entries: 0, members: [{ unitId: "unit2", athletes: 0 }] },
            ] : [],
            limited: !!options.limits,
          };
          case "Entries.ExportForms": (globalThis as any).__formExports = [...((globalThis as any).__formExports ?? []), args[2] ? "group" : args[1]]; (globalThis as any).__formExportIds = [...((globalThis as any).__formExportIds ?? []), args[1]]; return args[1].length || 1;
          case "Entries.PickForms": {
            const picks = (globalThis as any).__formPicks = ((globalThis as any).__formPicks ?? 0) + 1;
            const form = { file: "一班-报名登记表.xlsx", meet: "秋季运动会", unit: "一班", athletes: [{ line: 4, name: "王五", gender: "男", studentNumber: "", events: ["男子100m 初中组"] }], teams: [{ line: 2, event: "男子4×100m", members: ["王五"] }] };
            return picks === 1 ? [form, { file: "旧表.xlsx", meet: "春季运动会", unit: "一班", athletes: [], teams: [] }] : [form];
          }
          case "Entries.PreviewForms":
          case "Entries.ImportForms": {
            if (method === "Entries.ImportForms") (globalThis as any).__formImports = args[1].length;
            const forms = args[1].map((f: any) => f.meet === "秋季运动会"
              ? { file: f.file, unit: f.unit, rows: [{ line: 4, action: "create", name: "王五", message: "" }], teamRows: [{ line: 2, action: "create", name: "男子4×100m", message: "王五" }] }
              : { file: f.file, unit: f.unit, problem: `这是「${f.meet}」的表`, rows: [], teamRows: [] });
            const errors = forms.filter((f: any) => f.problem).length;
            return { forms, creates: 1, updates: 0, entries: 1, teams: 1, errors };
          }
          case "Athletes.List": return athletes.map((athlete) => ({ athlete, competitionGenderText: "男子", unitName: "一班", entries: 1, placed: true }));
          case "Athletes.Save":
            (globalThis as any).__athleteSaves = [...((globalThis as any).__athleteSaves ?? []), structuredClone(args)];
            return { athlete: { ...(athletes.find((a) => a.id === args[1]) ?? {}), ...args[2], id: args[1] || "new-athlete" }, warnings: [] };
          case "Entries.AthleteOptions": return [
            { eventId: "event", name: "男子100m", matches: args[2] === "男" || args[2] === "", entered: args[1] !== "", placed: args[1] !== "" },
            { eventId: "high", name: "混合跳高", matches: true, entered: false, placed: false },
            { eventId: "female", name: "女子100m", matches: args[2] === "女" || args[2] === "", entered: false, placed: false },
          ];
          case "Entries.SetAthlete":
            (globalThis as any).__athleteEntries = structuredClone(args);
            changed("entries", "meet", ""); return null;
          case "Events.List": return [{ event, autoName: true, rounds: [], formatText: "直接决赛", entries: 24, heats: 1, placed: 8, results: 0, timeText: options.datedList ? "2026-11-12 09:00" : "09:00" }];
          case "Events.Presets": return presets;
          case "Events.Rules": {
            const e = args[0];
            const timed = e.kind === "track" || e.kind === "relay";
            const usesLanes = timed && e.startMode !== "group";
            return { timed, usesLanes, team: e.kind === "relay" || e.participantMode === "team", multipleAttempts: e.kind === "distance" || ((e.kind === "count" || e.kind === "score") && e.attemptMode && e.attemptMode !== "single"), markLabel: e.kind === "count" ? "次数" : e.kind === "score" ? "分数" : "成绩", positionLabel: usesLanes ? "道次" : "顺序", attemptLabel: e.kind === "distance" ? (e.distanceMode === "throw" ? "试投" : "试跳") : "尝试", defaultPerHeat: usesLanes ? e.laneCount : 12 };
          }
          case "Events.TeamWarnings": {
            const n = args[1].length;
            return event.relayLegCount > 0 && event.relayLegCount !== n ? ["棒数与项目建议不符"] : event.teamSize > 0 && event.teamSize !== n ? ["人数与项目建议不符"] : [];
          }
          case "Events.TeamSizeWarning": return args[0].relayLegCount > 0 && args[0].relayLegCount !== args[1] ? "棒数与项目建议不符" : args[0].teamSize > 0 && args[0].teamSize !== args[1] ? "人数与项目建议不符" : "";
          case "Events.Save": {
            (globalThis as any).__eventCalls.push(structuredClone(args));
            Object.assign(event, args[2], { name: args[2].name || `${args[2].gender === "混合" ? "混合" : args[2].gender === "女" ? "女子" : "男子"}${args[2].discipline}` });
            changed("events", "meet", "event"); return structuredClone(event);
          }
          case "Events.Get": return options.brokenEvent ? {} : structuredClone(detail);
          case "Events.SaveTeam": {
            (globalThis as any).__relayCalls.push({ method, args });
            if (options.rejectTeamSave) return error("队伍已有比赛记录，不能改棒次");
            const input = args[2];
            const team = { id: args[1] || `team${detail.teams.length}`, eventId: event.id, ...input,
              sizeWarning: event.relayLegCount > 0 && input.memberIds.length !== event.relayLegCount ? "棒数与项目建议不符" : "", memberNames: input.memberIds.map((id: string) => athletes.find((a) => a.id === id)?.name), entered: false, placed: false, keepReason: "", genderMismatch: false };
            const old = detail.teams.findIndex((t) => t.id === team.id);
            if (old >= 0) detail.teams[old] = { ...detail.teams[old], ...team };
            else detail.teams.push(team);
            changed("teams", "meet", "event"); return structuredClone(team);
          }
          case "Entries.LimitWarnings":
            return options.limits ? args[1].map((id: string) => `「${athletes.find((a) => a.id === id)!.name}」报 3 项，限报 2 项`) : [];
          case "Entries.Add": {
            (globalThis as any).__relayCalls.push({ method, args });
            for (const en of args[1].filter((en: any) => en.athleteId)) {
              const a = athletes.find((a) => a.id === en.athleteId)!;
              detail.entries.push({ athleteId: a.id, competitorId: a.id, name: a.name, competitionGender: "男", competitionGenderText: "男子", bib: a.bib, unitId: "unit", unitName: "一班", seedMark: null, seedText: "", placed: false, warning: "" });
            }
            for (const en of args[1].filter((en: any) => en.teamId)) {
              const team = detail.teams.find((t) => t.id === en.teamId)!;
              team.entered = true;
              detail.entries.push({ athleteId: "", competitorId: team.id, teamId: team.id, name: team.name, gender: "", bib: "", unitId: team.unitId, unitName: "一班", seedMark: null, seedText: "", placed: false, warning: "" } as any);
            }
            changed("entries", "meet", "event"); return null;
          }
          case "Arrange.Plan":
            (globalThis as any).__relayCalls.push({ method, args });
            return [{ slots: detail.entries.map((e, i) => ({ position: (rules.usesLanes ? 4 : 1) + i, competitorId: e.competitorId })) }];
          case "Arrange.Save": {
            (globalThis as any).__relayCalls.push({ method, args });
            detail.rounds[0]!.heats = args[0].rounds[0].added.map((h: any, i: number) => ({ id: `heat${i}`, ordinal: i + 1, name: "", label: `第${i + 1}组`, base: `saved${i}`, keepReason: "", ...times(detail.rounds[0]!.scheduledAt, "", null), ...unstarted, resultsUpdatedText: "", slots: h.slots.map((sl: any) => ({ ...sl, athleteId: rules.team ? "" : sl.competitorId, teamId: rules.team ? sl.competitorId : "", result: null })) }));
            for (const t of detail.teams) t.placed = true;
            changed("heats", "meet", "event"); return structuredClone(detail);
          }
          case "Arrange.HeatPlan": {
            const [roundStart, at, text] = args as [string, string, string];
            const minutes = text.trim() === "" ? null : Number(text);
            if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440)) return error("预计用时须为 1–1440 分钟");
            return times(roundStart, at, minutes);
          }
          case "Arrange.ScheduleWarning": return args[1] && !args[1].startsWith("2026-11-12") ? "时间不在赛事日期内" : "";
          case "Arrange.SetRoundStart": {
            const { roundId, scheduledAt } = args[0];
            (globalThis as any).__roundStarts = [...((globalThis as any).__roundStarts ?? []), scheduledAt];
            const round = detail.rounds.find((r) => r.id === roundId)!;
            Object.assign(round, { scheduledAt, scheduledText: scheduledAt ? shown(scheduledAt) : "" });
            round.heats = round.heats.map((h: any) => ({ ...h, ...times(scheduledAt, h.scheduledAt, h.durationMinutes) }));
            changed("heats", "meet", "event");
            return { warnings: scheduledAt && !scheduledAt.startsWith("2026-11-12") ? ["时间不在赛事日期内"] : [] };
          }
          case "Marks.NormalizeEvent": return args[0].kind === "score" ? Number(args[1]).toFixed(args[0].scoreDecimals ?? 0) : args[1];
          case "Marks.Normalize": return args[1];
          case "Marks.NormalizeHeight": {
            const n = Number(args[0]);
            if (!Number.isFinite(n) || n <= 0 || Math.abs(n * 100 - Math.round(n * 100)) > 0.000001) return error("高度需为正数，精确到厘米");
            return n.toFixed(2);
          }
          case "Results.PreviewHeight": {
            const inputs = args[0];
            const valid = (s: string) => s.length <= 3 && /^(X{0,2}O|X{1,3}|X{0,2}-{1,3})$/.test(s);
            const rows = inputs.map((input: any) => {
              const bars = input.bars.map((b: any) => ({ ...b, trials: b.trials.trim().toUpperCase().replaceAll("0", "O").replaceAll("×", "X") }));
              const invalid = bars.some((b: any) => b.trials && !valid(b.trials));
              const best = Math.max(0, ...bars.filter((b: any) => b.trials.includes("O") && valid(b.trials)).map((b: any) => Number(b.height)));
              return { position: input.position, markText: invalid || input.status ? "" : best ? best.toFixed(2) : bars.some((b: any) => b.trials) ? "未过杆" : "", rank: best && !input.status && !invalid ? 1 : null, error: invalid ? "试跳记录不正确" : "", cells: bars.map((b: any) => ({height: b.height, trials: b.trials, error: b.trials && !valid(b.trials) ? "试跳记录不正确" : "", canSuccess: !input.status && valid(b.trials+"O"), canFailure: !input.status && valid(b.trials+"X"), canPass: !input.status && valid(b.trials+"-")})) };
            });
            // A small copy of Go's jumping order (service/height.go).
            for (const [r, row] of rows.entries()) {
              const last = row.cells.reduce((at: number, c: any, i: number) => c.trials ? i : at, -1);
              let failures = 0;
              for (const [i, c] of row.cells.entries()) {
                const off = inputs[r].status || row.error;
                c.state = off ? "off" : !c.trials && failures >= 3 ? "out" : !c.trials && i < last ? "skipped" : "";
                for (const ch of c.trials) failures = ch === "O" ? 0 : ch === "X" ? failures + 1 : failures;
                if (!c.state) c.state = /[O-]/.test(c.trials) || c.trials.length >= 3 || failures >= 3 ? "done" : "open";
              }
            }
            let next = null as any;
            for (let i = 0; !next && i < (rows[0]?.cells.length ?? 0); i++) for (const [r, row] of rows.entries()) {
              const c = row.cells[i];
              if (c.state === "open" && (!next || c.trials.length + 1 < next.attempt)) next = { position: inputs[r].position, height: c.height, attempt: c.trials.length + 1 };
            }
            const hs = (inputs[0]?.bars ?? []).map((b: any) => Math.round(Number(b.height) * 100));
            const nextHeight = !hs.length ? "" : ((hs.length === 1 ? hs[0] + 5 : 2 * hs.at(-1) - hs.at(-2)) / 100).toFixed(2);
            return { rows, next, nextHeight, valid: rows.every((r: any) => !r.error), canFinish: inputs.length > 0 && rows.every((r: any, i: number) => !r.error && (inputs[i].status || inputs[i].bars.some((b: any) => b.trials.trim()))) };
          }
          case "Results.Save": {
            if (event.kind === "height" && options.rejectHeightSave) return error("保存失败，请重试");
            (globalThis as any).__relayCalls.push({ method, args });
            const h = detail.rounds.flatMap((r) => r.heats).find((h) => h.id === args[0])!;
            for (const input of args[1]) {
              const sl = h.slots.find((sl) => sl.position === input.position)!;
              if (event.kind === "height") {
                const bars = input.bars.filter((b: any) => b.trials.trim()).map((b: any) => ({height: Math.round(Number(b.height)*1000), heightText: b.height, trials: b.trials.trim().toUpperCase()}));
                const mark = Math.max(0, ...bars.filter((b: any) => b.trials.includes("O")).map((b: any) => b.height));
                (sl as any).result = !bars.length && !input.status ? null : { status: input.status || (mark ? "OK" : "NM"), heightPending: !input.heightFinished, mark: mark || null, markText: mark ? (mark/1000).toFixed(2) : "", rank: mark ? 1 : null, qualify: "", attempts: [], bars, note: input.note || "" };
                continue;
              }
              (sl as any).result = { status: "OK", mark: 50120, markText: event.kind === "score" ? Number(input.mark).toFixed(event.scoreDecimals) : event.kind === "count" ? String(Math.max(...(input.attempts ?? []).map(Number).filter(Number.isFinite))) : input.mark, rank: 1, qualify: "", attempts: input.attempts ?? [], bars: [], note: "" };
            }
            if (event.kind === "height") for (const round of detail.rounds) round.complete = round.heats.every((heat) => heat.slots.every((slot: any) => slot.result && !slot.result.heightPending));
            h.keepReason = "已有成绩";
            (h as any).resultsUpdatedText = "2026-11-12 09:31";
            if (!h.startedAt) Object.assign(h, started(h.effectiveAt, "2026-11-12T09:12"));
            for (const t of detail.teams) t.keepReason = "已有成绩";
            changed("results", "meet", "event"); return null;
          }
          case "Results.RuleTies": {
            (globalThis as any).__tieCalls = [...((globalThis as any).__tieCalls ?? []), structuredClone(args[0])];
            const round = detail.rounds.find((r) => r.id === args[0].roundId)!;
            for (const p of args[0].places) Object.assign(round.standings.find((s: any) => s.competitorId === p.competitorId)!, { rank: p.place, qualify: p.place === 3 ? "q" : "" });
            round.standings.sort((a: any, b: any) => a.rank - b.rank);
            round.ties = [{ ...round.ties[0], competitorIds: [...round.ties[0].competitorIds].sort((a: string, b: string) => round.standings.findIndex((s: any) => s.competitorId === a) - round.standings.findIndex((s: any) => s.competitorId === b)), ruled: true, extra: 0 }];
            changed("results", "meet", "event"); return null;
          }
          case "Results.SetStarted": {
            const { heatId, startedAt } = args[0];
            (globalThis as any).__startedCalls = [...((globalThis as any).__startedCalls ?? []), structuredClone(args[0])];
            const h = detail.rounds[0]!.heats.find((h) => h.id === heatId)!;
            Object.assign(h, started(h.effectiveAt, startedAt));
            changed("heats", "meet", "event");
            return { heatId, ...started(h.effectiveAt, startedAt) };
          }
          case "Arrange.PreviewSchedule": {
            (globalThis as any).__scheduleCalls.preview++;
            (globalThis as any).__scheduleCalls.request = structuredClone(args[0]);
            if (options.scheduleErrors) return { previewHash: "", changes: [], roundChanges: [], skipped: [], warnings: [], conflicts: [], errors: ["间隔须为 1–1440 分钟"] };
            if (args[0].mode === "rounds") return roundPreview(args[0]);
            const p = structuredClone(schedulePreview);
            if (args[0].rounds) {
              p.changes = p.changes.map((c: any) => ({ ...c, eventId: event.id, roundId: "round", round: `${event.name} 决赛` }));
              p.skipped = p.skipped.map((c: any) => ({ ...c, eventId: event.id, roundId: "round", round: `${event.name} 决赛` }));
              p.conflicts = conflicts();
              if (p.conflicts.length) p.warnings = [...p.warnings, `排完后有 ${p.conflicts.length} 处时间冲突`];
            }
            return p;
          }
          case "Arrange.MeetSchedule": return timetable();
          case "Arrange.MeetRounds": return meetRounds();
          case "Arrange.PreviewBatch": {
            (globalThis as any).__batchCalls = [...((globalThis as any).__batchCalls ?? []), structuredClone(args)];
            const rows = args[0].rounds.map((r: { eventId: string; roundId: string }) => ({ eventId: r.eventId, roundId: r.roundId, text: r.eventId === "event" ? "男子100m 决赛" : "女子跳远", source: "报名", perHeat: 8, heats: r.eventId === "event" ? 0 : 1, people: r.eventId === "event" ? 0 : 6, error: r.eventId === "event" ? "没有要编排的人" : "" }));
            return { previewHash: "batch", errors: [], rounds: rows, heats: 1, people: 6 };
          }
          case "Arrange.Batch":
            (globalThis as any).__batchSaved = structuredClone(args);
            changed("heats", "meet", ""); return { previewHash: "batch", errors: [], rounds: [], heats: 1, people: 6 };
          case "Arrange.DraftConflicts": {
            // The draft's own heats by key; 运动员1 placed in a heat at 09:00 meets the 跳远 heat.
            (globalThis as any).__draftConflictCalls = ((globalThis as any).__draftConflictCalls ?? 0) + 1;
            if (!options.conflicts) return [];
            const r = detail.rounds[0]!;
            return args[0].heats.filter((h: any) => h.competitors.includes("a0") && (h.scheduledAt || r.scheduledAt || (r.heats.find((x) => x.id === h.key)?.effectiveAt ?? "")) === "2026-11-12T09:00")
              .map((h: any) => ({ heatId: h.key, conflicts: heatConflicts("heat") }));
          }
          case "Arrange.EditHeat": {
            const input = args[0];
            (globalThis as any).__heatEdits.push(structuredClone(input));
            const r = detail.rounds[0]!;
            const heat = r.heats.find((h) => h.id === input.heatId)!;
            if (heat.base !== input.base) return error("E_STALE");
            Object.assign(heat, times(r.scheduledAt, input.scheduledAt, input.durationMinutes), { name: input.name, base: heat.base + "-edited" });
            changed("heats", "meet", "event"); return { base: heat.base, warnings: [], conflicts: [] };
          }
          case "Arrange.Schedule":
            (globalThis as any).__scheduleCalls.save++;
            if (staleSchedule) { staleSchedule = false; return error("E_STALE"); }
            if (args[0].mode === "rounds") {
              const p = roundPreview(args[0]);
              for (const c of p.roundChanges) {
                const r = detail.rounds.find((r) => r.id === c.roundId);
                if (r) {
                  Object.assign(r, { scheduledAt: c.after, scheduledText: shown(c.after) });
                  r.heats = r.heats.map((h) => ({ ...h, ...times(c.after, h.scheduledAt, h.durationMinutes) }));
                } else roundStarts[c.roundId] = c.after;
              }
              changed("heats", "meet", "");
              return p;
            }
            for (const change of schedulePreview.changes) {
              const heat = detail.rounds[0]!.heats.find((h) => h.id === change.heatId)!;
              Object.assign(heat, times(detail.rounds[0]!.scheduledAt, change.after, change.afterMinutes));
              heat.base += "-scheduled";
            }
            changed("heats", "meet", "event");
            return structuredClone(schedulePreview);
          case "Reports.Targets": return [{ id: event.id, name: event.name }];
          case "Reports.CheckInTargets": return {
            days: ["2026-11-12", "2026-11-13"],
            events: [
              { id: event.id, name: event.name, rounds: [{ id: "round", label: "决赛", heatCount: detail.rounds[0]!.heats.length, days: ["2026-11-12"] }] },
              { id: "jump", name: "男子跳远", rounds: [{ id: "jump-round", label: "决赛", heatCount: 1, days: ["2026-11-13"] }] },
            ],
          };
          case "Reports.RenderCheckIn":
            (globalThis as any).__checkInCalls = [...((globalThis as any).__checkInCalls ?? []), structuredClone(args[0])];
            return { html: `<!DOCTYPE html><html><body><h1>检录单</h1><p>${args[0].day || "全部日期"} · ${args[0].roundIds.join(",") || "全部轮次"}</p></body></html>`, warnings: [] };
          case "Reports.RenderRecordSheet":
            return { html: `<!DOCTYPE html><html><body><h1>成绩记录表</h1><p>${args[0].day || "全部日期"} · ${args[0].roundIds.join(",") || "全部轮次"}</p></body></html>`, warnings: [] };
          case "Reports.PrintPages":
            (globalThis as any).__prints = [...((globalThis as any).__prints ?? []), args[1]];
            return null;
          case "Combined.List": return [];
          case "TeamScoring.Get": return { rules: { enabled: false, places: [7, 5, 4, 3, 2, 1], tiePolicy: "average", relayMultiplier: 2, overrides: [] }, targets: [{ eventId: event.id, combinedId: "", name: event.name, gender: "男", groupLabel: "", relay: false }],
            groups: [], rows: [], sources: [], unassigned: [], warnings: [], counted: 0, total: 0, complete: false, state: "未启用" };
          case "Reports.Render": return { html: "<!DOCTYPE html><html><body><h1>秋季运动会</h1><p>秩序册</p></body></html>", warnings: [] };
          // Print styles: the built-in one only; specs that edit styles bring their own.
          case "PrintStyles.List": return [{ id: "default", name: "默认", builtin: true, version: 0, updatedAt: 0, usedBy: 1, hasCustomCss: false, hasTemplates: false }];
          case "PrintStyles.ParamRules": return options.paramRules;
          case "PrintStyles.Assets": return [];
          case "FrontPages.List": return [];
          case "Marks.EventName": return `${args[0] === "混合" ? "混合" : args[0] === "女" ? "女子" : "男子"}${args[1]}${args[2] ? ` ${args[2]}` : ""}`;
          default: return error(`未模拟的方法：${method}`);
        }
      },
    };
  }, { ...options, paramRules });
}

/** Select a printable report in 打印's list. */
export async function selectReport(page: Page, name: string) {
  await page.getByRole("navigation", { name: "报表" }).getByRole("button", { name, exact: true }).click();
}

/** 打印's list shows this report chosen. */
export async function expectReport(page: Page, name: string) {
  await expect(page.getByRole("navigation", { name: "报表" }).getByRole("button", { name, exact: true })).toHaveAttribute("aria-current", "true");
}
