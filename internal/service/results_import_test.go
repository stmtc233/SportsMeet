package service

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stmtc233/sportsmeet/internal/interchange"
)

func resultsFile(t *testing.T, meetID, heatID string, results ...interchange.HeatResult) []byte {
	t.Helper()
	started := "2026-11-12T09:30"
	if results == nil {
		results = []interchange.HeatResult{}
	}
	b, err := json.Marshal(interchange.ResultsFile{Format: interchange.ResultsFormat, Version: 1, ExportedAt: "2026-11-12T10:00:00+08:00",
		Generator: &interchange.Generator{Name: "test", Version: "1"}, MeetID: meetID,
		Heats: []interchange.ResultsHeat{{HeatID: heatID, StartedAt: &started, Results: results}}})
	must(t, err)
	return b
}

func ms(v int64) *int64 { return &v }

func TestImportResults(t *testing.T) {
	f := newFixture(t, 4, track())
	f.enter(f.athletes...)
	f.addHeat(0, f.athletes...)
	heat := f.detail().Rounds[0].Heats[0].ID

	data := resultsFile(t, f.meet, heat,
		interchange.HeatResult{Position: 1, AthleteID: f.athletes[0], Status: "OK", Mark: ms(12340)},
		interchange.HeatResult{Position: 2, AthleteID: f.athletes[1], Status: "DNS"},
		interchange.HeatResult{Position: 3, AthleteID: "gone", Check: &interchange.ResultCheck{Bib: " 003 "}, Status: "OK", Mark: ms(12500)},
		interchange.HeatResult{Position: 1 + 4, AthleteID: f.athletes[3], Status: "OK", Mark: ms(11000)},
	)
	p, err := f.svc.PreviewResultsImport(f.ctx, data, f.meet)
	must(t, err)
	if len(p.Errors) != 0 || p.Heats != 1 || p.ResultsNew != 4 || p.ResultsOverwritten != 0 || len(p.Warnings) != 2 {
		t.Fatalf("preview = %+v", p)
	}
	if _, err := f.svc.ImportResults(f.ctx, ui, data, f.meet, "stale"); err != ErrStale {
		t.Fatalf("stale hash: err = %v", err)
	}
	_, err = f.svc.ImportResults(f.ctx, ui, data, f.meet, p.Hash)
	must(t, err)

	h := f.detail().Rounds[0].Heats[0]
	if h.StartedAt != "2026-11-12T09:30" {
		t.Fatalf("startedAt = %q", h.StartedAt)
	}
	wantRanks := []int{2, 0, 3, 1} // places come from scoring; DNS has none
	for i, sl := range h.Slots {
		r := sl.Result
		if r == nil {
			t.Fatalf("slot %d has no result", i+1)
		}
		got := 0
		if r.Rank != nil {
			got = *r.Rank
		}
		if got != wantRanks[i] {
			t.Fatalf("slot %d rank = %d, want %d", i+1, got, wantRanks[i])
		}
	}

	// Again with one mark changed: one overwrite, the rest unchanged.
	data = resultsFile(t, f.meet, heat,
		interchange.HeatResult{Position: 1, AthleteID: f.athletes[0], Status: "OK", Mark: ms(10990)},
		interchange.HeatResult{Position: 2, AthleteID: f.athletes[1], Status: "DNS"},
	)
	p, err = f.svc.PreviewResultsImport(f.ctx, data, f.meet)
	must(t, err)
	if p.ResultsOverwritten != 1 || p.ResultsUnchanged != 1 || len(p.Overwrites) != 1 || p.Overwrites[0].After == "" {
		t.Fatalf("second preview = %+v", p)
	}
	_, err = f.svc.ImportResults(f.ctx, ui, data, f.meet, p.Hash)
	must(t, err)
	if r := f.detail().Rounds[0].Heats[0].Slots[0].Result; r.Rank == nil || *r.Rank != 1 {
		t.Fatalf("rescored rank = %+v", r)
	}
}

// The check fields never give one athlete the mark of another.
func TestImportResultsNamesakes(t *testing.T) {
	f := newFixture(t, 2, track())
	_, err := f.svc.SaveAthlete(f.ctx, ui, f.meet, f.athletes[0], AthleteInput{Name: "张伟", Gender: "男", StudentNumber: "S1", Bib: "001"})
	must(t, err)
	f.addHeat(0, f.athletes...)
	heat := f.detail().Rounds[0].Heats[0].ID
	for _, c := range []struct {
		name  string
		check interchange.ResultCheck
		want  int
	}{
		{"other student number", interchange.ResultCheck{StudentNumber: "S2", Name: "张伟"}, 0},
		{"other bib", interchange.ResultCheck{Bib: "009", Name: "张伟"}, 0},
		{"new bib, same student number", interchange.ResultCheck{StudentNumber: "s1", Bib: "009"}, 1},
		{"name only", interchange.ResultCheck{Name: "张伟"}, 1},
	} {
		p, err := f.svc.PreviewResultsImport(f.ctx, resultsFile(t, f.meet, heat,
			interchange.HeatResult{Position: 1, AthleteID: "gone", Check: &c.check, Status: "OK", Mark: ms(12000)}), f.meet)
		must(t, err)
		if len(p.Errors) != 0 || p.ResultsNew != c.want || len(p.Warnings) != 1 {
			t.Errorf("%s: %+v", c.name, p)
		}
	}
	// 张伟 has a result by id; the namesake who left the heat does not replace it.
	p, err := f.svc.PreviewResultsImport(f.ctx, resultsFile(t, f.meet, heat,
		interchange.HeatResult{Position: 3, AthleteID: "gone", Check: &interchange.ResultCheck{Name: "张伟"}, Status: "OK", Mark: ms(12000)},
		interchange.HeatResult{Position: 1, AthleteID: f.athletes[0], Status: "OK", Mark: ms(11000)}), f.meet)
	must(t, err)
	if len(p.Errors) != 0 || p.ResultsNew != 1 || len(p.Warnings) != 1 {
		t.Fatalf("namesake with a result: %+v", p)
	}
}

// Marks a millisecond apart are different results, though both show 12.35.
func TestImportResultsMilliseconds(t *testing.T) {
	f := newFixture(t, 2, track())
	f.addHeat(0, f.athletes...)
	heat := f.detail().Rounds[0].Heats[0].ID
	must(t, f.svc.SaveResults(f.ctx, ui, heat, []ResultInput{{Position: 1, Mark: "12.350"}, {Position: 2, Mark: "12.345"}}))
	data := resultsFile(t, f.meet, heat,
		interchange.HeatResult{Position: 1, AthleteID: f.athletes[0], Status: "OK", Mark: ms(12341)},
		interchange.HeatResult{Position: 2, AthleteID: f.athletes[1], Status: "OK", Mark: ms(12345)})
	p, err := f.svc.PreviewResultsImport(f.ctx, data, f.meet)
	must(t, err)
	if p.ResultsOverwritten != 1 || p.ResultsUnchanged != 1 || p.Overwrites[0].Before != "12.350" || p.Overwrites[0].After != "12.341" {
		t.Fatalf("preview = %+v", p)
	}
	_, err = f.svc.ImportResults(f.ctx, ui, data, f.meet, p.Hash)
	must(t, err)
	if r := f.detail().Rounds[0].Heats[0].Slots[0].Result; *r.Mark != 12341 || *r.Rank != 1 {
		t.Fatalf("result = %+v", r)
	}

	// The same through a meet file.
	file, err := f.svc.ExportMeet(f.ctx, f.meet)
	must(t, err)
	file.Events[0].Rounds[0].Heats[0].Slots[0].Result.Mark = ms(12349)
	data, err = interchange.Encode(file)
	must(t, err)
	mp, err := f.svc.PreviewImport(f.ctx, data, f.meet)
	must(t, err)
	if mp.ResultsOverwritten != 1 || mp.Overwrites[0].After != "12.349" {
		t.Fatalf("meet preview = %+v", mp)
	}
}

func TestImportResultsRefusals(t *testing.T) {
	f := newFixture(t, 2, track())
	f.enter(f.athletes...)
	f.addHeat(0, f.athletes...)
	heat := f.detail().Rounds[0].Heats[0].ID

	cases := map[string][]byte{
		"不属于本赛事": resultsFile(t, "other", heat),
		"mark":   resultsFile(t, f.meet, heat, interchange.HeatResult{Position: 1, AthleteID: f.athletes[0], Status: "OK"}),
		"重复":     resultsFile(t, f.meet, heat, interchange.HeatResult{Position: 1, AthleteID: f.athletes[0], Status: "DNS"}, interchange.HeatResult{Position: 1, AthleteID: f.athletes[1], Status: "DNS"}),
		"升级":     []byte(`{"format":"sportsmeet-results","version":3}`),
		"format": []byte(`{"format":"sportsmeet-interchange","version":1}`),
	}
	for want, data := range cases {
		p, err := f.svc.PreviewResultsImport(f.ctx, data, f.meet)
		must(t, err)
		if !strings.Contains(strings.Join(p.Errors, "\n"), want) {
			t.Fatalf("%s: errors = %v", want, p.Errors)
		}
		_, err = f.svc.ImportResults(f.ctx, ui, data, f.meet, p.Hash)
		wantInvalid(t, err, "文件有误")
	}

	// A heat elsewhere is skipped with a warning, not an error.
	p, err := f.svc.PreviewResultsImport(f.ctx, resultsFile(t, f.meet, "missing", interchange.HeatResult{Position: 1, AthleteID: f.athletes[0], Status: "DNS"}), f.meet)
	must(t, err)
	if len(p.Errors) != 0 || len(p.Warnings) != 1 || p.ResultsNew != 0 {
		t.Fatalf("missing heat = %+v", p)
	}
}
