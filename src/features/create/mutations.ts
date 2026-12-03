import { useMutation, useQueryClient } from '@tanstack/react-query'
import { contentAdapter } from './adapter'
import { createKeys } from './queries'
import type { ContentDraft, FormatSlug, MediaKind } from './types'

// The editor handles offline itself (autosave shows "Save failed — you're
// offline" and retries on 'online'; submit/delete toast the failure). With
// TanStack's default networkMode 'online' these mutations would instead PAUSE
// silently while offline, leaving "…" or "Submitting…" on screen with no
// explanation (QA-003). 'always' lets the request fail so the UI can say so.
const FAIL_WHEN_OFFLINE = 'always' as const

export function useCreateDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (format: FormatSlug) => contentAdapter.createDraft(format),
    networkMode: FAIL_WHEN_OFFLINE,
    onSuccess: () => {
      // Do NOT seed the detail cache with the (empty) create response: the
      // editor keeps typing into local state, so that entry would go stale and
      // a same-session reopen would show a blank draft (UXC-002). Autosave
      // writes each PATCH response into the detail cache instead.
      // Refresh the list so the new draft appears
      queryClient.invalidateQueries({ queryKey: createKeys.drafts.list })
    },
  })
}

export function usePatchDraft(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (patch: Partial<ContentDraft>) => contentAdapter.patchDraft(id, patch),
    onMutate: async (patch) => {
      // Cancel any in-flight refetch so it doesn't overwrite our optimistic update
      await queryClient.cancelQueries({ queryKey: createKeys.drafts.detail(id) })
      // Snapshot the previous value for rollback
      const previous = queryClient.getQueryData<ContentDraft>(createKeys.drafts.detail(id))
      // Optimistically merge the patch into the cache
      if (previous) {
        queryClient.setQueryData<ContentDraft>(createKeys.drafts.detail(id), {
          ...previous,
          ...patch,
        })
      }
      return { previous }
    },
    onError: (_err, _patch, context) => {
      // Roll back to the snapshot on error
      if (context?.previous) {
        queryClient.setQueryData<ContentDraft>(createKeys.drafts.detail(id), context.previous)
      }
    },
    onSettled: () => {
      // Always re-sync from the server after settle; the Studio list shows the
      // excerpt and last-edited time, so it is refreshed too.
      queryClient.invalidateQueries({ queryKey: createKeys.drafts.detail(id) })
      queryClient.invalidateQueries({ queryKey: createKeys.drafts.list, exact: true })
    },
  })
}

export function useSubmitDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => contentAdapter.submitDraft(id),
    networkMode: FAIL_WHEN_OFFLINE,
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: createKeys.drafts.list })
      queryClient.invalidateQueries({ queryKey: createKeys.drafts.detail(id) })
      queryClient.invalidateQueries({ queryKey: ['profile'] })
    },
  })
}

export function useDeleteDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => contentAdapter.deleteDraft(id),
    networkMode: FAIL_WHEN_OFFLINE,
    onSuccess: (_data, id) => {
      // Leave the deleted draft's detail entry alone (only stop a fetch in
      // flight). The editor that issued the delete is still mounted on it:
      // invalidating refetched GET /my-drafts/<id>/, and removing it made that
      // mounted observer rebuild the entry on its next render and fetch it
      // again; both logged a 404. Once the editor unmounts the entry is
      // inactive and garbage-collected; reopening the id refetches on mount.
      void queryClient.cancelQueries({ queryKey: createKeys.drafts.detail(id), exact: true })
      queryClient.invalidateQueries({ queryKey: createKeys.drafts.list, exact: true })
    },
  })
}

export function useUploadMedia() {
  return useMutation({
    mutationFn: ({ file, kind, onProgress }: { file: File; kind: MediaKind; onProgress?: (pct: number) => void }) =>
      contentAdapter.uploadMedia(file, kind, onProgress),
  })
}
