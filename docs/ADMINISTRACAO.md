# Administração e experiência do aluno

A área única `/adm` usa Firebase Authentication e Firestore reais. Não há contas ilustrativas, armazenamento administrativo em `localStorage` ou operações simuladas. `/dashboard` reúne história, avanço, atividades e contato com professor, usando a mesma base.

## Acesso e contas

`/adm/entrar` oferece e-mail/senha, Google e recuperação de senha. A sessão é um cookie HTTP-only verificado no servidor, inclusive revogação. Cada API administrativa exige a claim verificada `admin: true`, confere a claim atual no Firebase e exige conta ativa. A permissão inicial do titular foi configurada conforme o e-mail indicado pelo usuário. A rota não aparece nos menus públicos, tem `noindex, nofollow` e está excluída do sitemap e do robots; a autorização é feita independentemente dessas medidas de descoberta.

As métricas e a lista usam contas de Firebase Auth, combinadas por UID com perfis e progresso. Perfis órfãos não aumentam o total. Contas antigas com perfil, sem `accountStatus`, mantêm acesso ativo. Novas contas e identidades sem perfil começam como pendentes. Um erro de consulta aparece como erro, sem preencher exemplos nem apresentar zero como se fosse uma leitura bem-sucedida.

## Operações

- Criar conta cria um login real no Firebase e um perfil pendente. O link de definição de senha é exibido para compartilhamento com o titular; essa operação não envia e-mail.
- Editar atualiza nome/e-mail no Firebase Auth, nome/e-mail/observações no perfil e a claim de manager quando aplicável. Campos financeiros permanecem preservados.
- Aprovar registra a revisão cadastral. Contas pendentes já podem estudar. Reprovar e suspender desabilitam o login e revogam sessões. Reativar habilita o login novamente. O manager não pode suspender, rebaixar ou redefinir o próprio login pelo painel.
- Redefinir login gera um link real de senha e revoga os refresh tokens. O link não é salvo no histórico nem no banco. A recuperação solicitada pelo próprio titular na tela de login usa o envio padrão do Firebase.
- Zerar progresso apaga os snapshots de conversa/estudo e incrementa a revisão. Escritas antigas recebem 409, descartam as pendências da época anterior e recarregam a conta. O histórico registra o reset sem apagar as atividades anteriores.
- Atividade mostra os últimos 150 registros de gestão persistidos, com titular, autor e horário. O aluno vê os últimos 100 registros de sua própria atividade.

Mutações de uma mesma conta são serializadas por uma trava no Firestore, com expiração. Firebase Auth e Firestore não compartilham transação; quando uma gravação de perfil falha, o serviço tenta restaurar a identidade anterior e nunca confirma uma gravação não persistida. Uma falha parcial não compensada é apresentada para revisão.

## First Day, leitores e conversas

`first_day_readings/{uid}` é a fonte de progresso do First Day. A ficha mostra a página atual, o maior número de fólios concluídos, o percentual máximo, o início, a conclusão e a última ação registrada. As revisões conservam o máximo. A aba **Alunos** conta cada UID uma vez, inclui 0% e permite filtrar por cadastro ou atividade, faixa de progresso, marco e etapa. Gestores ficam fora do total padrão. Os atalhos da ficha abrem a conta, as conversas ou a agenda da pessoa.

O servidor registra os horários das novas ações. A estimativa de tempo ativo soma intervalos de até 90 segundos entre ações salvas até a primeira conclusão observada. Alterações de preferências ficam fora da medição. Leituras antigas ou importadas preservam o progresso conhecido e exibem como indisponíveis as datas e durações que não puderam ser medidas. O tempo até concluir usa o intervalo entre início e conclusão quando ambos foram observados. O reset administrativo limpa a leitura, incrementa a revisão e conserva a reserva.

Mensagens e respostas permanecem em `teacher_conversations`. Com a caixa aberta e a aba visível, a ADM verifica a versão da caixa a cada cinco segundos, ao ganhar foco ou ao reconectar. Só carrega as conversas quando a versão muda. Os marcadores de leitura são por participante, independentemente de uma conversa aguardar resposta. Repetir o mesmo envio após falha de conexão mantém uma única mensagem. O gestor também pode encerrar a conversa ao responder.

## Agenda da aula gratuita

A agenda separa pedidos, aulas confirmadas, canceladas, realizadas e alunos sem agendamento. **Podem agendar** identifica quem pode pedir uma aula, inclusive quem já pode remarcar após um cancelamento. O detalhe exibe horário, fuso, data do pedido, atualização, histórico e link quando houver. A gestão pode confirmar, editar o acesso, cancelar com motivo ou marcar a aula como realizada. Horários livres consideram o expediente, as reservas internas e o calendário conectado quando configurado.

Uma conta ativa ou pendente pode solicitar a aula gratuita após concluir os 36 fólios de First Day com progresso salvo. Créditos antigos e reservas existentes são preservados. [Regras da aula ao vivo](AULA-AO-VIVO.md).

## API e persistência

Contratos em `src/contracts/workspace.ts` e `src/contracts/management.ts`. Serviços em `src/server/workspace` e `src/server/management`; interfaces em `src/features/dashboard` e `src/features/admin`.

- `GET /api/admin/workspace`: contas, progresso, histórico e conversas reais.
- `POST /api/admin/users`: criação, edição, decisões e resets.
- `GET /api/admin/conversations`: caixa de entrada, com filtro opcional por aluno e cursor de atualização.
- `POST` e `PATCH /api/admin/conversations/[id]/messages`: resposta e marcação de leitura do professor.
- `GET` e `POST /api/admin/live-classes`: consulta mensal de disponibilidade, recuperação da data de pedidos antigos e gestão da reserva.
- `GET /api/student/workspace`: dados do próprio aluno.
- `GET` e `PUT /api/student/first-day`: leitura e progresso do First Day, validados com revisão.
- `GET` e `POST /api/student/conversations`: consulta e criação de conversas do aluno.
- `POST` e `PATCH /api/student/conversations/[id]/messages`: resposta e marcação de leitura do aluno.

Respostas de workspace são privadas e sem cache. Mutações exigem mesma origem usando o Host real; não se confia em `x-forwarded-host`. Novas coleções são acessíveis somente pelo servidor. As novas funções usam Node e região `iad1`, na América do Norte, próxima à base Firestore `nam5`. As regras publicadas no Firestore usam claims e negação por padrão; usuários não podem criar o próprio perfil nem escrever aprovação, progresso, histórico ou conversas diretamente pelo SDK. Leitura do próprio perfil e edição limitada de campos pessoais foram preservadas.

## Validação

A [checklist de aceitação](ADMINISTRACAO-CHECKLIST.md) descreve os 20 fluxos atuais. A validação das alterações usou os emuladores oficiais de Auth e Firestore.

### Verificações históricas

Testes de unidade e integração cobrem autorização, origem, UID, validação, criação/compensação, suspensão, revisão de progresso, histórico, propriedade de mensagens e sincronização no cliente. A verificação no navegador usa Firebase real e uma conta temporária removida ao finalizar; não deixa exemplos na base. A integração conjunta aprovou 354 testes em 51 arquivos, lint, TypeScript e build de produção. No build de produção local, a verificação autenticada confirmou login real por senha definida pelo link gerado, aprovação, exercício de estudo persistido/visível no ADM, início e retomada da conversa após reload, contato/resposta, reset por revisão, revogação, suspensão/reativação e logout. Requisições diretas de um aluno ao perfil de outra pessoa ou à própria aprovação foram recusadas pelas regras publicadas. Desktop e mobile foram conferidos. O OAuth completo do Google depende da interação do titular e não foi automatizado nesta verificação.

Referências de integração: [gerenciamento de usuários](https://firebase.google.com/docs/auth/admin/manage-users), [links de ação de e-mail](https://firebase.google.com/docs/auth/admin/email-action-links), [revogação de sessões](https://firebase.google.com/docs/auth/admin/manage-sessions) e [publicação de regras](https://firebase.google.com/docs/reference/rules/rest/v1/projects.releases/patch).
