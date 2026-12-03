import Link from "next/link";
import { Brand } from "@/components/ui/Brand";

export function AdminSessionUnavailable({ path }: { path: "/adm" | "/adm/entrar" }) {
  return <main className="admin-login-shell">
    <section className="admin-login-intro">
      <Brand />
      <div><h1>Administração</h1></div>
      <Link href="/">Voltar para o site</Link>
    </section>
    <section className="admin-login-form">
      <div>
        <h2>Não foi possível verificar a sessão</h2>
        <p>O serviço de autenticação está temporariamente indisponível. Tente novamente em instantes.</p>
        <form action={path} method="get">
          <button type="submit" className="admin-button admin-button-primary">Tentar novamente</button>
        </form>
      </div>
    </section>
  </main>;
}
