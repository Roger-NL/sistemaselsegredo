# Checklist da administração BasedSpeak

A área de operação é **/adm**. O [Briefing da Basedspeak](codex://threads/01a1f48e-731a-7810-a2a3-5a16d531d488) orienta as métricas de First Day. As regras de acesso, reservas e avisos estão na [documentação administrativa](ADMINISTRACAO.md), na [agenda](AULA-AO-VIVO.md) e nos [avisos operacionais](NOTIFICACOES.md).

| Nº | Critério | Conferência executada |
|---:|---|---|
| 01 | Entrada privada e painel único | A rota redireciona visitantes. Uma sessão autenticada de gestor abre /adm. As páginas administrativas ficam excluídas da indexação. |
| 02 | Papéis e sessões | Login local emitiu cookie HTTP-only. Aluno, gestor pendente e uma sessão cuja claim foi removida perderam acesso às rotas de gestão. |
| 03 | Segurança de mutações | Origem externa e UID divergente foram recusados pelos handlers. |
| 04 | Criar conta com link de senha | Criamos uma identidade Auth e um perfil pendente por HTTP. A resposta trouxe um link de acesso para a conta temporária. |
| 05 | Editar conta e observações | Nome e e-mail foram gravados em Auth e Firestore. As observações persistiram e os campos financeiros foram preservados. |
| 06 | Aprovar e reprovar | Ambas as decisões gravaram o estado correto. A tentativa de interromper o próprio acesso de gestor foi recusada. |
| 07 | Suspender e reativar | A suspensão invalidou a sessão. A reativação permitiu entrar de novo. |
| 08 | Redefinir senha | A rota gerou um link e revogou sessões. O link ficou fora do histórico administrativo. |
| 09 | Reiniciar o progresso | O reset removeu o percurso, incrementou a revisão, recusou uma gravação antiga e preservou a aula existente. |
| 10 | Acompanhar centenas de contas | Validamos 220 alunos adicionais. A API retornou as 238 contas do ambiente sem UIDs duplicados e excluiu um perfil órfão. A lista da agenda foi testada com paginação. |
| 11 | Preservar o maior progresso | A ficha passou por 0%, início, 35 de 36 fólios, retorno à capa e conclusão. O avanço máximo continuou salvo. |
| 12 | Filtrar e abrir fichas | No navegador, os filtros de faixa 0%, marco 100% e período alteraram os resultados. **Ver conta** abriu o cadastro correspondente. |
| 13 | Registrar última ação e tempos | A API apresentou início, última ação e conclusão. Testamos a soma de intervalos ativos, a exclusão de pausas acima de 90 segundos e a ausência de estimativas retroativas. |
| 14 | Ver os pedidos e quem ainda não marcou | Os atalhos abriram a agenda filtrada. A tela discriminou solicitações e pessoas sem agendamento, com elegibilidade e horário do pedido disponíveis. |
| 15 | Consultar a disponibilidade | O endpoint privado retornou horários livres. O mesmo horário aceitou uma única reserva concorrente. |
| 16 | Confirmar a aula e compartilhar o acesso | A confirmação pela tela da ADM salvou o link e o estado na conta do aluno. Uma decisão baseada em revisão antiga foi recusada. |
| 17 | Cancelar e registrar aula realizada | O cancelamento pela tela da ADM salvou o motivo e liberou a vaga. A conclusão após o horário foi persistida nos dois históricos e recusou reabertura. |
| 18 | Trocar mensagens nos dois sentidos | A mensagem do aluno apareceu na caixa da gestão, a resposta voltou à mesma conversa e uma nova mensagem chegou sem recarregar as telas. |
| 19 | Identificar leitura, resposta e encerramento | Marcadores persistiram por participante, o reenvio idempotente manteve uma mensagem e a conversa encerrada bloqueou nova resposta do aluno. Outro UID teve seu acesso recusado. |
| 20 | Histórico, avisos e uso no celular | A gestão pesquisou os registros persistidos, salvou o destino e a preferência de avisos e consultou os eventos da fila. Os controles administrativos foram conferidos em telas de 320 e 390 px. |

A validação usou os handlers da aplicação com os emuladores oficiais de Auth e Firestore, duas sessões independentes de navegador e a suíte automatizada, com 794 testes aprovados. Google OAuth, Google Calendar e a entrega externa pelo Resend ficaram fora do teste isolado.
