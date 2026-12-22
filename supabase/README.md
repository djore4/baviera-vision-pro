# Supabase

## Estrutura

- `migrations/` — fonte de verdade do esquema. Começa em
  `20260926130000_baseline.sql`, que reproduz a produção a 2026-09-26
  (validado: 36 tabelas idênticas em colunas, restrições, índices, triggers e
  políticas RLS). Alterações novas entram como migrações posteriores.
- `migrations_legacy/` — migrações antigas, só para histórico. Não aplicar:
  não criavam várias tabelas (`control_records`, `demos`, `viaturas`, …).
- `seeds/new_client_defaults.sql` — perfis-modelo e ciclo de multas inicial
  para um cliente novo.
- `functions/` — edge functions.

## Permissões (RLS por perfil)

A matriz de permissões (`app_roles.permissions`, tab → `view`/`edit`) é imposta
pela base de dados, não só pela interface. `20261003100000_rls_por_perfil.sql`
define as funções `has_access(tab, nível)`, `has_any_access(tabs, nível)`,
`has_any_tab()` e `is_app_admin()`, e uma política por operação em cada tabela
(ver o mapa tabela → tabs no cabeçalho de cada bloco da migração). O storage
segue a mesma lógica (`can_write_excel_file(nome)` decide por ficheiro).

- Admin = email em `platform_admins` **ou** perfil com `is_admin`: `edit` em tudo.
- **Exceções por email:** tabela `app_access_exceptions` (só eleva, nunca reduz),
  **única fonte** — a RLS usa-a em `access_rank` e a interface lê-a com
  `my_access_exceptions()`. Já não há cópia em `src/clients/<cliente>/config.ts`.
  Para criar uma: `insert into app_access_exceptions (email, tab, level) values
  ('alguem@x.pt', 'stock', 'edit')` (email em minúsculas).
- **Permissões por ação** (`lavagem:reagendar`, `lavagem:iniciar`,
  `lavagem:qualidade`, `lavagem:registos`): chaves `'<tab>:<ação>'` em
  `app_roles.permissions`, geridas na matriz (Utilizadores → Funções). Substituem
  as regras por NOME de função que estavam no código da Lavagem. Definidas em
  `SUB_PERMISSIONS` (`src/lib/permissions.ts`) e impostas pela RLS
  (`20261003140000`). A BD não distingue "iniciar" de "qualidade" dentro de um
  update; a interface sim.
- **Instalações** (`20261027120000`): ocorrências registadas sobre a planta (tabela
  `instalacoes_ocorrencias`, piso + posição x/y em fração 0–1 da imagem). Tab
  `instalacoes`: `view` lê, `edit` regista, altera e apaga. O histórico
  (`instalacoes_historico`: criação, estado, interlocutor) é escrito por trigger e é só
  de leitura para todos. As plantas são ficheiros do cliente
  (`public/clients/<cliente>/plantas`, declarados em `plantas` no config do cliente).
- **Campanha i3** (`20261029120000`, área Vendas VN): oportunidades de contacto de uma
  campanha (`campanha_i3_leads`). O administrador importa (a tabela colada ou Excel/CSV;
  repetir é seguro: a `chave` — email, senão telefone, senão nome — é única) e delega cada
  uma num vendedor (`owner_email`). Tab `campanha-i3`: cada vendedor só vê as suas; com
  `edit` altera apenas o acompanhamento (estado, ponto de situação, observações, próximo
  contacto) — o trigger repõe o resto, mesmo através da consola. Importar, delegar e apagar
  são só do administrador. O histórico (`campanha_i3_historico`) e o aviso ao vendedor ao
  receber oportunidades (um por vendedor e operação, trigger por instrução com tabelas de
  transição) são escritos na base de dados. A migração dá `edit` no tab à função
  'Vendedor VN'; as outras funções atribuem-se na matriz (Utilizadores → Funções).
- **Diário (prospeção):** cada vendedor só vê e altera as suas contas e tarefas
  (`owner_email`, sem distinguir maiúsculas); contactos e interações herdam da
  conta. O administrador (diretor) vê e reatribui tudo (`20261003120000`).
- **End-of-Term:** cada vendedor só vê e altera os contratos que lhe estão afetos
  (`owner_email`, sem distinguir maiúsculas), e não os passa para outro dono; quem
  tem a permissão `end-of-term:todos` (o administrador e o Finance) vê e controla
  todos, incluindo os sem dono, e atribui donos; quem importa o mapa (`dados` com
  `edit`) escreve tudo, porque o upsert por contrato avalia as políticas de select e
  de update. As atividades herdam do contrato (`20261003170000`).
- **Notificações do End-of-Term** (`20261003180000`): criadas na base de dados, por
  trigger, e não no browser — não dependem de a pessoa ter a página aberta nem se
  contornam (inserir em `notifications` continua a ser só do administrador).
  Atribuir um contrato a um vendedor avisa-o (`recipient_email`); quando alguém que
  **não** é administrador regista uma atividade num contrato (tarefa agendada ou
  interação feita), os administradores são avisados (`audience = '@admin'`). Cada aviso
  leva um `link` interno (`/end-of-term?contrato=…`); a interface só segue caminhos
  internos e abre o contrato. Quem vê o quê: avisos dirigidos a uma pessoa, só a ela
  (nem ao administrador); `@admin`, só aos administradores (o Finance, com visão total
  do tab, não); `all` e por área como antes. Não geram aviso: atribuir a si próprio,
  largar o dono, alterar outros campos, atividades de administradores e do service role.
- **Demos — custo e margem só para o administrador** (`20261012120000`): a
  `viaturas` é partilhada com a Caetano Sales Force, que escreve `inputs` e `stats`
  (MGB, ESF, PAC, DEM, SUP, depreciações, margem), por isso os dados ficam na tabela.
  A leitura direta de `viaturas` é só do administrador (e da Sales Force, pela sua
  política); a plataforma lê por `demos_viaturas()`, que a quem não é administrador
  devolve `inputs` e `stats` apenas com as chaves de preço (lista branca). Aplicar a
  migração **depois** de o código novo estar em produção.
- **Demos — gestão de preços pelo responsável local** (`20261109211555` + `20261109211610`):
  a tabela mostra as mesmas colunas a todos; os economics (custo, descontos, margem) vivem na
  janela da viatura, que abre ao clicar na linha para o administrador e para quem tem a permissão
  fina `demos:precos` (edit) nas viaturas do **seu local**. Esses recebem de `demos_viaturas()` os
  13 valores de `inputs` dessas viaturas (os restantes, só a lista branca de preços de venda e a
  lista branca de `stats`). Gravam por `demos_gravar_precos()` (valida chaves, números e
  percentagens; grava `inputs`, recalcula `stats` com as fórmulas da Sales Force — Preço Mín. com
  BSI — e regista em `historico`). `20261109211610` retira a parametrização de colunas por função
  de `20261109211555` (funções `demos_dep_colunas`/`demos_inputs_permitidos` e chaves
  `demos:col:*`). 
- **Demos — gestão da frota** (`20261109213230`): `demos_criar_viatura` (administrador, ou
  `demos:inserir-viaturas` nos seus locais), `demos_arquivar_viatura` / `demos_vendidas` /
  `demos_repor_viatura` (administrador, ou `demos:precos` nas viaturas do seu local). O arquivo é a
  tabela `viaturas_vendidas` da Sales Force: arquivar cristaliza preço e estatísticas, move a viatura
  e regista em `historico`. A política `auth_rw_viaturas_vendidas` (qualquer autenticado lia e escrevia
  o arquivo, com custos e margens) foi substituída por `salesforce_users`.
- **Demos — preço por publicar no site** (`20261221100000`): quando o PVP Final (`inputs.pvp_desc`)
  de um demo muda (janela de preços, viatura nova ou sincronização da Sales Force), um trigger em
  `viaturas` marca-o como pendente em `demos_publicacao_site` (`preco` ≠ `preco_site`). Quem gere os
  preços (administrador, ou `demos:precos` no seu local) confirma com `demos_confirmar_publicacao`.
  Pendências com mais de 24 h geram um aviso `@admin` (`demos_avisos_publicacao`, pg_cron de hora a
  hora). Na instalação, os demos que já existiam ficaram como publicados ao preço desse momento.
- **Outras aplicações no mesmo projeto:** a Caetano Sales Force partilha este
  projeto e tem as suas próprias políticas (`salesforce_users*` em `historico`,
  `viaturas`, `utilizadores`; ver `20260930141317`). As políticas somam-se (OR) e
  `apply_rls` só apaga as que a plataforma gere — nunca as de outra aplicação.
- **Login partilhado, perfis separados:** o login (`auth.users`) é único por email no projeto,
  mas os perfis e as matrizes de permissões são independentes (`app_users`/`app_roles` aqui,
  `utilizadores` na Sales Force) e cada app só dá acesso a quem tem perfil na sua tabela.
  A edge function `admin-users` respeita isto: **criar** com um email que já tem login
  (p.ex. da Sales Force) reutiliza-o sem alterar a password (`existing_login: true`);
  **eliminar** só apaga o login se o email não estiver em `utilizadores`; **repor a password**
  de um login partilhado é recusado (mudaria também o acesso à outra app). Precisa de deploy:
  `supabase functions deploy admin-users`.
- O botão **Importar** (WIP, Produção e Carteira, só administradores) junta o antigo
  Sincronizar (agora «Sincronizar email») e a importação por **imagem, PDF ou Excel**: cola
  (Ctrl+V) um print do mapa «Mapas de Retail - Veículos Novos» (ou de faturas) e a edge
  function `importar-extrair` lê-o (precisa de `ANTHROPIC_API_KEY` e de
  `supabase functions deploy importar-extrair`). **Grátis:** copiar a tabela do portal (Ctrl+C) e colar (Ctrl+V) é lido sem IA (HTML da tabela); só imagem/PDF gastam crédito da API. Casa por chassis (7 últimos) ou encomenda,
  mostra o que muda e só grava depois de confirmar: estado → Retail, `date298` (Data de 298),
  `dmat`, matrícula (só se vazia) e completa o VIN. Faturas usam as mesmas regras do controlo
  de faturas (DFAT/DMAT).
- A edge function `sync-anuncios` procura os demos em caetano.pt (matrícula, depois chassis) e guarda link,
  fotos e preço anunciado em `demos_anuncios` (migração `20261228100000`). Corre duas vezes por dia e sempre
  que se abre a ficha de uma viatura. Precisa de deploy (`supabase functions deploy sync-anuncios`) e, uma vez
  por projeto, de `select public.sync_anuncios_agendar('https://<ref>.supabase.co');`. Lê a API pública que o
  próprio site usa (`api.gsci.pt`), sem contrato: se mudar, a função falha sem apagar o que está gravado.
- A edge function `sync-matriculas` (botão **Sincronizar email**, dentro de Importar) lê do Outlook as respostas ao pedido de matrícula: "matrícula
  pedida" grava `control_records.mat_pedida_em` (migração `20261104120000`) e a matrícula
  atribuída preenche `mat` (só se vazia e com o pedido confirmado). Precisa de deploy
  (`supabase functions deploy sync-matriculas`) e dos segredos `MS_TENANT_ID`,
  `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_MAILBOX` (e opcional `MS_MAIL_FOLDER`): app Azure
  com a permissão de aplicação `Mail.Read`, limitada à caixa de Aveiro. Sem eles, o botão
  mostra "Sincronização não configurada". Um import do Excel (substitui `control_records`)
  apaga `mat_pedida_em`; uma nova sincronização repõe-no (janela de 30 dias).
  O botão mostra primeiro o que vai mudar e só grava depois de confirmar (a função aceita
  `{ simular: true }` e não grava nada). Lê também o email diário **"Matriculas - Aveiro"**
  (tabela do stand): emparelha pela encomenda (sem zeros à esquerda) ou pelo chassis e
  preenche `mat`, completa o `chas` (VIN inteiro) e acerta a `dmat` (data real da matrícula);
  nunca sobrescreve uma matrícula ou chassis diferentes (ficam "por tratar") e não muda o
  estado do negócio. Para aceitar esse email só de quem o envia, definir o segredo opcional
  `MS_PLATES_SENDERS` (emails separados por vírgula). O email tem de estar na pasta lida
  (`MS_MAIL_FOLDER`, por omissão a Caixa de Entrada).
- Ao acrescentar uma tabela nova: ativar RLS e dar-lhe políticas explícitas
  (sem políticas só o service role acede). Ao acrescentar um tab: dizer em que
  tabelas lê e escreve, e acrescentar o caso a `tests/rls.test.sql`.
- Quem tem `view` num tab **não** escreve nas tabelas dele (sem a permissão por
  ação correspondente, nas áreas que as têm).

### Importações atómicas

- `replace_rows(tabela, linhas jsonb, p_allow_empty)` (`20261003110000`) substitui
  todas as linhas de `control_records`, `control_records_vu` ou `angariacoes_vu`
  numa única transação: ou entra tudo, ou fica tudo como estava.
- `import_control_excel(control, orcamento, resp)` (`20261003150000`) faz o mesmo
  para o Excel de control inteiro: registos **e** objetivos na mesma transação
  (uma falha nos objetivos desfaz também os registos).
- Ambas são `security invoker`: as políticas RLS decidem quem importa. A app usa-as
  através de `src/lib/replace-rows.ts` e `src/lib/control-records.ts`. 20 mil
  linhas demoram cerca de 1 s; o limite prático é o tamanho do pedido HTTP.
- **Compatibilidade enquanto as migrações não estão aplicadas:** se a função não
  existir (`PGRST202`), a app recorre ao caminho antigo (apagar + inserir em
  lotes), **sem atomicidade**, e regista um aviso na consola. Remover esse
  recurso (`legacyReplace` e o ramo `isMissingRpc`) quando as migrações estiverem
  aplicadas em todos os ambientes.
- Não há histórico dos snapshots anteriores: reverter uma importação *correta
  mas errada* só é possível a partir do Excel de backup.

### Compatibilidade enquanto as migrações não estão aplicadas

O código foi feito para funcionar com a base de dados **antes e depois** das
migrações, para que o deploy do frontend não dependa da ordem em que se aplicam.
São três recursos temporários, todos a remover quando as migrações estiverem
aplicadas em todos os ambientes:

| O quê | Sem a migração | Com a migração | Remover |
| --- | --- | --- | --- |
| Importar o Excel (`replace_rows`, `import_control_excel`) | caminho antigo (apagar + inserir em lotes), **sem atomicidade**, com aviso na consola | uma transação | `legacyReplace` e o ramo `isMissingRpc` em `src/lib/replace-rows.ts` e `src/lib/control-records.ts` |
| Exceções por email (`my_access_exceptions`) | cópia em `legacyTabAccessExceptions` do config do cliente | tabela `app_access_exceptions` | `legacyTabAccessExceptions` (config e tipo) e o ramo `PGRST202` de `getMyAccessExceptions` |
| Permissões da Lavagem (`app_capabilities`) | regras antigas por nome de função (Lavador, Preparador, APV) | permissões por ação na matriz | o ramo `legacy` de `src/lib/lavagem-access.ts`; passa a mostrar sempre as permissões por ação em `RolesPanel` |
| Visão total no End-of-Term (`app_capabilities`) | regra antiga por nome de função (`Finance`) | permissão `end-of-term:todos` | o ramo `legacy` e `EOT_FULL_ACCESS_ROLES` em `src/lib/eot-access.ts` |

A Lavagem e o End-of-Term decidem pelo marcador `app_capabilities()` (criado na migração
`20261003140000` e estendido na `20261003170000`) e não pelos dados, para que um administrador que remova todas
as chaves `lavagem:*` de uma função não reative sem querer as regras por nome.
Os testes `src/test/lavagem-access.test.ts` garantem que, com a base antiga, as
permissões são exatamente as do código anterior para todas as funções.

### Testes e tipos

```sh
supabase/tests/run.sh          # RLS, importações e migração de dados
supabase/tests/gen-types.sh    # regenera src/integrations/supabase/types.ts
```

`run.sh` cria um Postgres temporário (sem Supabase), aplica `migrations/*.sql` e o
seed, e corre `rls.test.sql` (cada perfil: admin, vendedor, CV, finance, lavador,
APV, Sales Force, estranho, anon…), `import.test.sql` (atomicidade e validações) e
`lavagem.test.sql` (migração de dados). Falha se alguma política deixar de se
comportar como esperado. Corre também no CI, tal como `tsc` e a verificação de
que `types.ts` está em dia com as migrações (`gen-types.sh` + `git diff`).

### Histórico de migrações (produção)

O repositório e o histórico remoto (`supabase_migrations.schema_migrations`) têm
de usar as mesmas versões, senão o `supabase db push` tenta reaplicar migrações.
Estado a 2026-10-03 (projeto `yifxgiwmibjaornighvt`):

| Versão | Migração | Em produção |
| --- | --- | --- |
| `20260926130000` | `baseline` | reproduz a produção (não consta do histórico remoto: `repair`, abaixo) |
| `20260927174306` | `is_platform_admin` | aplicada |
| `20260930141317` | `acesso_salesforce_sem_crm` | aplicada (copiada do histórico remoto) |
| `20261002203833` | `eot_temperatura` | aplicada |
| `20261003100000` … `20261003150000` | RLS por perfil, RPCs, Diário, exceções, Lavagem | aplicadas (pelo editor SQL; falta registá-las no histórico) |
| `20261003160000` | `responsavel_interno` (Empréstimos, arquivada) | não aplicada de propósito |
| `20261003170000` | End-of-Term por vendedor | **por aplicar** |
| `20261003180000` | Notificações do End-of-Term (com link) | **por aplicar** |
| `20261109211511` | Demos por local (tab Demos aberto fora de Aveiro, com âmbito de linha) | aplicada |
| `20261109211555` | Demos: demos_gravar_precos (as colunas por função foram retiradas em `…211610`) | aplicada |
| `20261109211610` | Demos: gestão de preços só na janela da viatura | aplicada |
| `20261109213230` | Demos: adicionar viaturas, arquivar como vendidas, consultar/recuperar o arquivo; fecha a política aberta de `viaturas_vendidas` | aplicada |

Ao aplicar as últimas com o MCP/dashboard, o histórico remoto regista a versão
com a hora da aplicação, não a do ficheiro: depois, renomear os ficheiros locais
para essas versões (ou `supabase migration repair`).

`20260711140000_demo_emprestimos_responsavel_interno` (legada) **nunca foi
aplicada**: a página Empréstimos escreve `responsavel_interno` e falhava ao
guardar. A migração `20261003160000` acrescenta a coluna.

## Sincronizar com o email: entrar com a conta Microsoft (sem IT)

O botão **Sincronizar** (WIP, Produção, Carteira; só administradores) pode ler o email **de quem
está a usar a plataforma**, no próprio browser, com o consentimento dessa pessoa (Microsoft Graph,
permissão delegada `Mail.Read`, só leitura). Não precisa de segredo, de política do Exchange nem de
consentimento de administrador, se o tenant deixar cada utilizador registar/consentir a app.
Os emails não passam por nenhum servidor nosso: lêem-se no browser e só os campos atualizados
(matrícula, chassis, DMAT, pedido confirmado) vão para a base de dados.

Registar a app uma vez (portal Microsoft Entra, https://entra.microsoft.com):

1. *Identity → Applications → App registrations → New registration*. Nome livre; "Accounts in this
   organizational directory only". Em *Redirect URI* escolher **Single-page application (SPA)** e
   indicar `https://<endereço-do-site>/ms-redirect.html` (o mesmo endereço que se usa no browser;
   para testar em local, `http://localhost:8080/ms-redirect.html`). Se o endereço estiver errado,
   a plataforma mostra qual é o que tem de estar registado.
2. Em *Overview*, copiar o **Application (client) ID** e o **Directory (tenant) ID**.
3. *API permissions → Add a permission → Microsoft Graph → Delegated → `Mail.Read`*.
4. Indicar os dois valores (públicos, não são segredos) em `emailSync.microsoft` no
   `src/clients/<cliente>/config.ts`, ou nas variáveis de build `VITE_MS_CLIENT_ID` e
   `VITE_MS_TENANT_ID`.

Na primeira vez a Microsoft abre uma janela para iniciar sessão e aceitar a leitura do email; se o
browser bloquear pop-ups é preciso permiti-los. Se o tenant exigir aprovação da IT (mensagem
"A tua organização exige aprovação da IT"), esta via não funciona sem ela e fica a alternativa do
servidor (função `sync-matriculas`, acima). Sem `emailSync.microsoft` o botão usa a função.

## Criar um cliente novo

Um projeto Supabase por cliente (região UE).

1. Criar o projeto no dashboard (ou `supabase projects create`).
2. Aplicar o esquema:
   ```sh
   supabase link --project-ref <ref>
   supabase db push
   ```
3. Dados iniciais e primeiro administrador: no SQL Editor, colar o conteúdo
   de `seeds/new_client_defaults.sql` e depois
   ```sql
   insert into public.platform_admins (email) values ('admin@cliente.pt');
   ```
4. Edge functions: `supabase functions deploy` (`admin-users` usa
   `verify_jwt = false`, já definido em `config.toml`).
5. Auth: desligar "Allow new users to sign up" e ligar "Leaked password
   protection". Criar o utilizador do administrador em Authentication.
6. Frontend: configuração do cliente em `src/clients/<id>/config.ts` (nome,
   logótipo, cores, tipo de letra, tabs desativados, destinatários da
   matrícula) e novo projeto Vercel ligado ao mesmo
   repositório, com `VITE_CLIENT=<id>`, `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_PUBLISHABLE_KEY` e `VITE_SUPABASE_PROJECT_ID` do projeto.
   Sem `VITE_CLIENT` a instalação é a Baviera.

### Ainda não parametrizado (bloqueia um segundo cliente)

- Notificações push da Prospeção: as chaves VAPID são lidas de `cs_config`,
  tabela de outra aplicação que partilha o projeto atual, e a chave pública
  está fixa em `src/lib/prospecPush.ts`. O agendamento (`pg_cron`,
  `prospec-push-15m`) é criado à mão com o URL e a chave do projeto.
- Regras do cliente atual no esquema: `objetivos_orcamento.tipo` só aceita
  `'GSC'`/`'BMW'` (e os ecrãs de Objetivos, Produção e Retails usam esses
  nomes).
- Módulos da Baviera ainda no núcleo: Bónus BMW (ficha de margem), "Link
  Caetano" no Stock, importação dos Excel do DMS da Caetano.

## Produção atual (Baviera)

O esquema corresponde à baseline mais as três migrações aplicadas depois dela
(ver a tabela em «Histórico de migrações»). Faltam aplicar as de
`20261003100000` em diante, **por ordem de versão** (as seguintes dependem das
funções e da tabela criadas pela RLS por perfil). Só `replace_rows` (`…110000`) e
`responsavel_interno` (`…160000`) são independentes e aditivas, e podem ir já.
As que restringem acesso (RLS por perfil, Diário, Lavagem) devem ser verificadas
com utilizadores reais logo a seguir. O histórico de migrações remoto tem versões antigas que não existem
localmente. Antes de usar `supabase db push` contra este projeto, alinhar o
histórico:

```sh
supabase migration list                      # ver versões só remotas
supabase migration repair --status reverted <versões antigas>
supabase migration repair --status applied 20260926130000
```
