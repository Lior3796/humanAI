import { NextResponse } from "next/server";
import { loadSidebarForCurrentUser } from "@/lib/sidebar/load";

/** The sidebar's data (`SidebarData`) for the signed-in user. */
export async function GET() {
  const data = await loadSidebarForCurrentUser();
  return data
    ? NextResponse.json(data)
    : NextResponse.json({ error: "signed_out" }, { status: 401 });
}
