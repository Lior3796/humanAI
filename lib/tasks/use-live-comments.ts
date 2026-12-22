"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/client";
import { taskQueryKey } from "./query";

/**
 * Refetches the task when someone (a person in another tab, or an agent)
 * adds, edits or deletes one of its comments. Supabase Realtime sends the
 * change; row level security decides who gets it.
 */
export function useLiveComments(taskId: string, number: number) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!getSupabaseEnv()) return;
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    void (async () => {
      // The session lives in cookies; without handing its token to Realtime
      // the channel joins as anon and RLS filters every change out.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`task-comments:${taskId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "comments",
            filter: `task_id=eq.${taskId}`,
          },
          () => {
            void queryClient.invalidateQueries({
              queryKey: taskQueryKey(number),
            });
          },
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [queryClient, taskId, number]);
}
