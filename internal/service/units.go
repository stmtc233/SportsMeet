package service

import (
	"context"
	"slices"
	"strings"

	"github.com/egoist/mygo/plugins/sqlite"
	"github.com/stmtc233/sportsmeet/internal/domain"
	"github.com/stmtc233/sportsmeet/internal/store"
)

// UnitInput creates or updates a 参赛单位.
type UnitInput struct {
	GroupIDs  []string `json:"groupIds,omitempty"`
	Name      string   `json:"name"`
	ShortName string   `json:"shortName,omitempty"`
}

// ListUnits returns a meet's units.
func (s *Service) ListUnits(ctx context.Context, meetID string) ([]domain.Unit, error) {
	return s.store.ListUnits(ctx, meetID)
}

// SaveUnit creates a unit (id "") or updates one. Names are unique in a
// meet, compared loosely.
func (s *Service) SaveUnit(ctx context.Context, src store.Source, meetID, id string, in UnitInput) (*domain.Unit, error) {
	u := domain.Unit{ID: id, MeetID: meetID, Name: strings.TrimSpace(in.Name), ShortName: strings.TrimSpace(in.ShortName), GroupIDs: append([]string{}, in.GroupIDs...)}
	if u.Name == "" {
		return nil, invalid("请填写单位名称")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.GetMeet(ctx, meetID); err != nil {
		return nil, err
	}
	units, err := s.store.ListUnits(ctx, meetID)
	if err != nil {
		return nil, err
	}
	found := id == ""
	for _, o := range units {
		if o.ID == id {
			found = true
		} else if domain.NormalizeText(o.Name) == domain.NormalizeText(u.Name) {
			return nil, invalid("已有同名单位「%s」", o.Name)
		}
	}
	if !found {
		return nil, invalid("参赛单位不存在或已删除")
	}
	if err := s.validateGroupIDs(ctx, meetID, u.GroupIDs); err != nil {
		return nil, err
	}
	a := store.Audit{Source: src, Action: "unit.updated", MeetID: meetID, Message: u.Name}
	stmt := store.Stmt(`UPDATE units SET name = ?, short_name = ? WHERE id = ? AND meet_id = ?`, u.Name, u.ShortName, id, meetID)
	if id == "" {
		u.ID = newID()
		a.Action = "unit.created"
		stmt = store.Stmt(`INSERT INTO units(id, meet_id, name, short_name) VALUES (?, ?, ?, ?)`, u.ID, meetID, u.Name, u.ShortName)
	}
	stmts := []sqlite.Statement{stmt, store.Stmt(`DELETE FROM unit_groups WHERE unit_id=?`, u.ID)}
	for _, gid := range u.GroupIDs {
		stmts = append(stmts, store.Stmt(`INSERT INTO unit_groups(unit_id,group_id) VALUES (?,?)`, u.ID, gid))
	}
	if id != "" {
		follow, err := s.followUnitGroups(ctx, meetID, unitsWith(units, u))
		if err != nil {
			return nil, err
		}
		stmts = append(stmts, follow.stmts...)
	}
	if err := s.write(ctx, a, Change{Kind: "units", MeetID: meetID}, stmts...); err != nil {
		return nil, err
	}
	return &u, nil
}

// followUnitGroups moves the athletes of the units whose groups change to
// the groups units lists for them.
func (s *Service) followUnitGroups(ctx context.Context, meetID string, units []domain.Unit) (groupFollow, error) {
	old, err := s.store.ListUnits(ctx, meetID)
	if err != nil {
		return groupFollow{}, err
	}
	athletes, err := s.store.ListAthletes(ctx, meetID)
	if err != nil {
		return groupFollow{}, err
	}
	groups, err := s.store.ListGroups(ctx, meetID)
	if err != nil {
		return groupFollow{}, err
	}
	changed := map[string]bool{}
	for _, u := range units {
		i := slices.IndexFunc(old, func(o domain.Unit) bool { return o.ID == u.ID })
		if i < 0 || !sameGroups(old[i].GroupIDs, u.GroupIDs) {
			changed[u.ID] = true
		}
	}
	return followGroups(groups, units, athletes, changed, nil), nil
}

func sameGroups(a, b []string) bool {
	a, b = slices.Clone(a), slices.Clone(b)
	slices.Sort(a)
	slices.Sort(b)
	return slices.Equal(a, b)
}

// DeleteUnit removes a unit; its athletes stay, without a unit.
func (s *Service) DeleteUnit(ctx context.Context, src store.Source, meetID, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	units, err := s.store.ListUnits(ctx, meetID)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(units, func(u domain.Unit) bool { return u.ID == id })
	if i < 0 {
		return invalid("参赛单位不存在或已删除")
	}
	return s.write(ctx,
		store.Audit{Source: src, Action: "unit.deleted", MeetID: meetID, Message: units[i].Name, Detail: map[string]string{"unitId": id}},
		Change{Kind: "units", MeetID: meetID},
		store.Stmt(`DELETE FROM units WHERE id = ? AND meet_id = ?`, id, meetID))
}
