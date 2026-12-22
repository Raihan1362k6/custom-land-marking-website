import { redirect } from "next/navigation";
import MapLoader from "@/components/MapLoader";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/login");
  return <MapLoader role={session.role} username={session.username} />;
}
