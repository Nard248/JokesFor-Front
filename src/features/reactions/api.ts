import { refreshCommunitiesAfterSignal } from '@/features/communities/api'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { reactionsApi, type ReactionResponse, type ReactionSlug } from '@/lib/api'

export const reactionsKeys = {
  all: ['reactions'] as const,
  joke: (jokeId: number) => [...reactionsKeys.all, jokeId] as const,
}

/** GET /jokes/{id}/reactions/ — counts + my_reaction. */
export function useReactions(jokeId: number, enabled = true) {
  return useQuery({
    queryKey: reactionsKeys.joke(jokeId),
    queryFn: () => reactionsApi.get(jokeId).then((r) => r.data),
    enabled,
    staleTime: 1000 * 30,
  })
}

/**
 * The state the server will return for `reaction`, applied locally: the same
 * reaction toggles off, a different one switches (mirrors the API contract).
 */
export function applyReaction(prev: ReactionResponse, reaction: ReactionSlug): ReactionResponse {
  const counts = { ...prev.counts }
  if (prev.my_reaction === reaction) {
    counts[reaction] = Math.max(0, (counts[reaction] ?? 0) - 1)
    return { my_reaction: null, counts }
  }
  if (prev.my_reaction) {
    counts[prev.my_reaction] = Math.max(0, (counts[prev.my_reaction] ?? 0) - 1)
  }
  counts[reaction] = (counts[reaction] ?? 0) + 1
  return { my_reaction: reaction, counts }
}

/**
 * POST /jokes/{id}/react/ — toggle/switch reaction.
 *
 * Optimistic (UXR-011): the cached reaction state flips immediately so the
 * tile responds within a frame even on a slow network, rolls back to the
 * previous state if the request fails, and is re-fetched once it settles.
 * Only an already-cached state is updated: without known counts there is
 * nothing truthful to show early (the feed card keeps its own local
 * optimistic highlight for that case).
 */
export function useReactToJoke(jokeId: number) {
  const queryClient = useQueryClient()
  const key = reactionsKeys.joke(jokeId)
  return useMutation({
    mutationFn: (reaction: ReactionSlug) =>
      reactionsApi.react(jokeId, reaction).then((r) => r.data),
    onMutate: async (reaction: ReactionSlug) => {
      // Stop an in-flight GET from overwriting the optimistic state.
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<ReactionResponse>(key)
      if (previous) {
        queryClient.setQueryData<ReactionResponse>(key, applyReaction(previous, reaction))
      }
      return { previous }
    },
    onError: (_error, _reaction, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
    },
    onSuccess: (data) => {
      queryClient.setQueryData(key, data)
      // A laugh or save is a community signal: refresh formation state and affinity.
      refreshCommunitiesAfterSignal(queryClient)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: key })
    },
  })
}
