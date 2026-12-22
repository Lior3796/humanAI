import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BoardSkeleton, BoardView } from "@/components/board/board-view";
import { loadBoardForCurrentUser } from "@/lib/board/load";
import { boardQueryKey } from "@/lib/board/query";

// Screen 05 (design/screens/05-board-kanban.html). The board is read on the
// server and handed to TanStack Query; moves are optimistic and Supabase
// Realtime refetches it when the project's tasks change elsewhere.
export default function BoardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <PrefetchedBoard params={params} />
    </Suspense>
  );
}

async function PrefetchedBoard({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await io();
  const result = await loadBoardForCurrentUser(id);
  if (result.status === "signed_out") redirect("/login");
  if (result.status !== "ok") notFound();

  const queryClient = new QueryClient();
  queryClient.setQueryData(boardQueryKey(id), result.data);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <BoardView projectId={id} />
    </HydrationBoundary>
  );
}
