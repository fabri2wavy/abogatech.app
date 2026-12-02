import { redirect } from "next/navigation";
import { requireRole } from "@/infrastructure/backend/context";
import { serverContext } from "@/infrastructure/backend/server";
import RepositorioView from "@/components/repositorio/RepositorioView";

export default async function RepositorioPage() {
  try {
    const { ctx } = await serverContext();
    requireRole(ctx, ["admin", "asociado_senior", "abogado"]);
  } catch {
    redirect("/dashboard");
  }
  return <RepositorioView />;
}
