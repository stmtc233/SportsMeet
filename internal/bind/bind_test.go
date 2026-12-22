package bind

import "testing"

func TestTableText(t *testing.T) {
	const want = "姓名,学号\n张伟,1"
	gbk := "\xd0\xd5\xc3\xfb,\xd1\xa7\xba\xc5\n\xd5\xc5\xce\xb0,1"
	for _, in := range []string{want, gbk} {
		if got, err := tableText([]byte(in)); err != nil || got != want {
			t.Errorf("tableText(%q) = %q, %v", in, got, err)
		}
	}
}
