# Aula gratuita da cafeteria

No painel, “Minha aula ao vivo” aparece no espaço de estudo e no menu. A conta ativa ou pendente pode solicitar sua aula após concluir os 36 fólios do First Day, com o progresso salvo na conta. Quem já havia conquistado o direito na aula anterior conserva o crédito. A navegação de teste pelo Percurso não conta como leitura concluída.

A agenda recebe pedidos de uma hora no mês atual e nos dois seguintes. O painel exibe o fuso de `LIVE_CLASS_TIMEZONE`, depois `GOOGLE_CALENDAR_TIMEZONE`, com `Europe/Lisbon` como padrão. Horas passadas e horas locais inexistentes na mudança de horário ficam fora.

Para limitar os pedidos ao expediente, configure `LIVE_CLASS_WORKDAYS` (0 para domingo a 6 para sábado), `LIVE_CLASS_WORKDAY_START_HOUR` e `LIVE_CLASS_WORKDAY_END_HOUR` (fim exclusivo, até 24). Sem essa janela, a aplicação usa o expediente configurado em `GOOGLE_CALENDAR_WORKDAYS` e `GOOGLE_CALENDAR_WORKDAY_{START,END}_HOUR`, no fuso do professor. Sem nenhum expediente definido, a agenda interna aceita preferências de horário futuro para confirmação. Uma configuração parcial de expediente impede consultar horários.

Quando o Google Calendar está conectado, a aplicação consulta os intervalos ocupados para montar a lista e verifica novamente a hora solicitada antes de criar o pedido. Uma falha nessa consulta interrompe a oferta. A ação do aluno grava somente a solicitação no BasedSpeak.

O aluno escolhe dia/horário e solicita a aula. O pedido persistido aparece em ADM → Agenda, com aluno, e-mail, horário, fuso e status. A gestão pode confirmar e fornecer link HTTPS da sala, atualizar o link, cancelar com motivo ou registrar a aula como realizada após seu horário de término. Sem link, a interface orienta enviar instruções pelo contato existente. Nenhuma sala de vídeo é criada automaticamente, nem são enviados e-mails ou convites externos.

A agenda da gestão permite buscar por aluno e filtrar pedidos, confirmações, cancelamentos, aulas realizadas e contas sem agendamento. O filtro **Podem agendar** inclui quem pode pedir a primeira aula ou solicitar outro horário depois de um cancelamento. Cada agendamento apresenta o horário completo, as datas do pedido e da última atualização e os eventos recentes da gestão. Em reservas antigas, a data do pedido pode ser consultada no histórico do aluno. **Consultar horários livres** cruza o expediente com as reservas no BasedSpeak e a ocupação do calendário conectado.

A confirmação, o motivo de cancelamento e o link ficam disponíveis no mesmo cartão do aluno. Agenda e status atualizam ao retomar a janela e a cada 30 segundos, com atualização manual na ADM e pelo painel. O calendário mostra dias/horas realmente disponíveis; horários passados e já reservados não são selecionáveis.

Cada UID possui um único registro em `demo_live_classes`. Repetições do mesmo pedido são idempotentes; uma reserva pendente, confirmada ou realizada impede outra aula. Cancelar libera o horário e permite uma nova escolha no mesmo registro. Reiniciar o estudo ou zerar o progresso não apaga reservas nem cria outro direito; após um cancelamento, a conclusão do estudo é novamente exigida para reservar.

As reservas de horário usam documentos em `demo_live_class_slots`, criados na mesma transação do pedido. Uma disputa concorrente pelo mesmo horário tem um único vencedor. As decisões usam revisão para recusar formulários antigos e não podem reabrir uma aula realizada. Pedidos e decisões geram atividade para o aluno e para a gestão na mesma transação. As coleções novas são acessadas apenas pelo servidor e já estão cobertas pela negação por padrão das regras existentes.

Rotas privadas, Node, região iad1:

- `GET /api/student/live-class?month=YYYY-MM`: progresso conferido, estado da aula e disponibilidade da própria conta.
- `POST /api/student/live-class` com `{ start }`: solicita uma reserva; sessão, origem, UID e conta ativa conferidos; rate limit aplicado.
- `GET /api/admin/live-classes`: agenda real, exclusiva para manager ativo. Com `?month=YYYY-MM`, retorna os horários livres do mês no fuso da agenda. Com `?month=`, usa o mês atual.
- `POST /api/admin/live-classes` com `{ id, revision, decision, reason?, meetingUrl? }`: confirma, cancela ou conclui; mesma origem e autorização administrativa.

As coleções da aula gratuita e os registros Premium históricos continuam separados. A consulta de ocupação usa o calendário conectado do professor. A gestão dos pedidos da aula gratuita continua na ADM do BasedSpeak.

Validação: 373 testes em 54 arquivos, lint e build de produção aprovados. Testes de elegibilidade, reservas/repetições, colisão, cancelamento/remarcação, confirmação, revisão, consumo do benefício e mudança de horário. QA com Firebase/Auth reais e rotas HTTP: 23/24 bloqueado, requisição direta recusada, 24/24 liberado, UID/origem inválidos recusados, aluno sem acesso à ADM, dois alunos concorrendo pelo mesmo horário com um vencedor, pedido visível na ADM, confirmação no aluno e liberação após cancelamento. Evidências locais em `output/live-class-qa/` (ignoradas pelo Git); identidades de QA são temporárias e removidas ao final. No Chrome, conferidos cartão bloqueado, agenda mobile, pedido enviado, recebimento na ADM e confirmação, em 1440×900, 390×844 e 320×568 sem overflow horizontal nos estados medidos.
