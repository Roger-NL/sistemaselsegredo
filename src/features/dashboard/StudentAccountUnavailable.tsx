"use client";

export function StudentAccountUnavailable() {
  return <main className="demo-shell legal-shell">
    <article className="legal" aria-labelledby="student-account-unavailable">
      <h1 id="student-account-unavailable">Sua conta está temporariamente indisponível</h1>
      <p>Tente novamente em instantes para continuar com o progresso da sua conta.</p>
      <button type="button" className="primary mt-4" onClick={() => window.location.reload()}>Tentar novamente</button>
    </article>
  </main>;
}
