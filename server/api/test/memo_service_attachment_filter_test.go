package test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	apipb "github.com/usememos/memos/proto/gen/api"
	"github.com/usememos/memos/store"
)

func TestListMemosAttachmentFilters(t *testing.T) {
	ctx := context.Background()
	ts := NewTestService(t)
	defer ts.Cleanup()
	owner, err := ts.CreateRegularUser(ctx, "attachment-filters")
	require.NoError(t, err)
	ownerCtx := ts.CreateUserContext(ctx, owner.ID)
	for i, mime := range []string{"", "application/pdf", "image/png"} {
		memo, err := ts.Store.CreateMemo(ctx, &store.Memo{
			UID: fmt.Sprintf("filter-%d", i), CreatorID: owner.ID,
			Content: "no inline image", Visibility: store.Private,
		})
		require.NoError(t, err)
		if mime != "" {
			_, err = ts.Store.CreateAttachment(ctx, &store.Attachment{
				UID: fmt.Sprintf("filter-att-%d", i), CreatorID: owner.ID,
				MemoID: &memo.ID, Type: mime,
			})
			require.NoError(t, err)
		}
	}
	for _, tc := range []struct {
		filter string
		names  []string
	}{
		{"has_attachments", []string{"memos/filter-1", "memos/filter-2"}},
		{"has_image", []string{"memos/filter-2"}},
		{"has_attachments && !has_image", []string{"memos/filter-1"}},
	} {
		t.Run(tc.filter, func(t *testing.T) {
			resp, err := ts.Service.ListMemos(ownerCtx, &apipb.ListMemosRequest{Filter: tc.filter, PageSize: 50})
			require.NoError(t, err)
			names := make([]string, 0, len(resp.Memos))
			for _, memo := range resp.Memos {
				names = append(names, memo.Name)
			}
			require.ElementsMatch(t, tc.names, names)
		})
	}
}

// A diary created earlier can appear in this month's update-based photo list.
// The end of the month is exclusive even when the next memo has a photo.
func TestListMemosUpdatedMonthWithPhotoFilter(t *testing.T) {
	ctx := context.Background()
	ts := NewTestService(t)
	defer ts.Cleanup()
	owner, err := ts.CreateRegularUser(ctx, "updated-month-photos")
	require.NoError(t, err)

	zone := time.FixedZone("JST", 9*60*60)
	start := time.Date(2025, time.December, 1, 0, 0, 0, 0, zone).Unix()
	end := time.Date(2026, time.January, 1, 0, 0, 0, 0, zone).Unix()
	for _, tc := range []struct {
		uid       string
		updatedTs int64
		mime      string
	}{
		{"month-start", start, "image/jpeg"},
		{"month-end", end, "image/jpeg"},
		{"pdf-in-month", end - 1, "application/pdf"},
	} {
		memo, err := ts.Store.CreateMemo(ctx, &store.Memo{
			UID: tc.uid, CreatorID: owner.ID, Visibility: store.Private,
			Content: "diary entry", CreatedTs: start - 1, UpdatedTs: tc.updatedTs,
		})
		require.NoError(t, err)
		_, err = ts.Store.CreateAttachment(ctx, &store.Attachment{
			UID: tc.uid + "-attachment", CreatorID: owner.ID, MemoID: &memo.ID, Type: tc.mime,
		})
		require.NoError(t, err)
	}

	response, err := ts.Service.ListMemos(ts.CreateUserContext(ctx, owner.ID), &apipb.ListMemosRequest{
		Filter: fmt.Sprintf("(updated_ts >= timestamp(%d) && updated_ts < timestamp(%d)) && (has_image_attachment)", start, end),
	})
	require.NoError(t, err)
	require.Len(t, response.Memos, 1)
	require.Equal(t, "memos/month-start", response.Memos[0].Name)
}
