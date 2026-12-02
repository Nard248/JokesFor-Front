import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { moderationAdapter } from '@/lib/api-adapter'
import type { BlockedUser, ContentReportInput } from '@/lib/api'

export const moderationKeys = {
  all: ['moderation'] as const,
  blocks: () => [...moderationKeys.all, 'blocks'] as const,
}

export function useReportJoke() {
  return useMutation({
    mutationFn: (data: ContentReportInput) => moderationAdapter.report(data),
  })
}

export function useMyBlocks() {
  return useQuery({
    queryKey: moderationKeys.blocks(),
    queryFn: () => moderationAdapter.myBlocks(),
    staleTime: 1000 * 60,
  })
}

export function useBlockUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (user: BlockedUser) => moderationAdapter.block(user),
    onSuccess: () => {
      // Blocking changes feeds, follow state, and profiles — refetch broadly.
      queryClient.invalidateQueries({ queryKey: moderationKeys.blocks() })
      // Mark profiles stale without refetching the one on screen: the blocked
      // profile now 404s, and the page leaves it right after blocking, so an
      // eager refetch only logged a console 404 (3.5).
      queryClient.invalidateQueries({ queryKey: ['creator-profile'], refetchType: 'none' })
      queryClient.invalidateQueries({ queryKey: ['jokes'] })
    },
  })
}

export function useUnblockUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: number) => moderationAdapter.unblock(userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: moderationKeys.blocks() })
      queryClient.invalidateQueries({ queryKey: ['creator-profile'] })
    },
  })
}
