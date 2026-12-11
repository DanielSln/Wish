# Fase 13.0 — Auditoria final, estabilidade e acabamento

10/12/2026, America/Sao_Paulo. Base `41883af474276d053ae9e4b6b9f939022978de1c`, branch `feature/android-preview-splash`, PR #8 em rascunho. **Parecer: BLOQUEADO — CORREÇÕES NECESSÁRIAS**, por dependências vulneráveis da cadeia de desenvolvimento/compilação ainda não atualizadas. As correções de aplicação descritas abaixo não exigem nova migração, dependência, permissão Android ou alteração do formato de backup.

SQLite v7, backup v3 com leitores v1/v2, versão 1.0.0/versionCode 6 e identidade azul-claro preservados. Nenhuma APK, EAS Build, instalação, migração no catálogo real, merge/rebase, serviço externo ou custo. O gateway continua **NO-GO**. Não iniciar outra fase automaticamente.

## 1. Matriz integrada

| Área | Evidência/revisão | Limite/pêndencia |
| --- | --- | --- |
| Cadastro/importação | Link inválido/não suportado, respostas atrasadas, troca/cancelamento, edição manual protegida e save sem preço/imagem nas regressões. Integração nova cadastra URL não suportada manualmente e confere sua persistência no backup. | Fixtures de lojas não são prova de importação real/universal. Sem ampliar hosts, timeouts ou redirects. |
| Desejos/categorias | Busca, filtros, prioridades e listas extensas; produto comprado sai da lista pendente. Fixture nova tem 500 desejos, 100 ofertas, 1.000 eventos e 20 alertas antes de acrescentar outro desejo manual. | Desempenho medido em Chrome/Node, não Android. |
| Onde comprar | Comuns versus condicionais, preço local/frete, disponibilidade desconhecida, exclusões e conflitos de variante. | Sem comparação automática, checkout ou estoque atualizado. |
| Histórico | Eventos transacionais, sequência, origem, anulação append-only e tombstones; 50 pontos iniciais, Mostrar mais e séries separadas. | Nenhum backfill. Relógio local não é fonte de tempo autenticada. |
| Alertas | Contexto pessoal confirmado, fonte opt-in, permissões de pagamento/frete, reconhecimento persistente e suspensão/retomada ao comprar. | Sem push, monitoramento externo ou alerta garantido com app fechado. |
| Configurações/tema | Claro/escuro/automático, preferência persistida e fonte ampliada CSS nas suítes. | CSS/Chrome não comprova fontScale/teclado/leitor de tela Android. |
| Backup | v1/v2/v3, fotos locais, cópia anterior, prévia/consentimento, cancelamento, journal, rollback e reconciliação silenciosa dos alertas. | SAF nativo, perda de energia e pouco espaço reais continuam pendentes. |
| Recuperação | Falha fechada em cópia ausente/inválida, COMMIT incerto e estado divergente, sem reparo destrutivo automático. | Não desinstalar/limpar dados para contornar falhas. |

## 2. Defeitos demonstrados e corrigidos

### A. Proteção de referências na reabertura — severidade alta, corrigido

O caminho sem migração v6/v7 não chamava a função legada que ativa PRAGMA foreign_keys. Em conexão sintética explicitamente aberta com `foreign_keys=0`, initializeCatalogue devolvia o catálogo mantendo a proteção desligada. PRAGMA foreign_key_check apenas verifica registros existentes, não habilita a restrição para as próximas escritas. Não se afirma ter medido o default de um telefone Android.

A inicialização agora configura foreign_keys=ON/journal_mode=WAL também quando não migra, e confirma o valor antes de disponibilizar o catálogo. Falha ao ativar impede a abertura. Versão futura é recusada antes de reconfigurar sua conexão. Sem DDL/mudança de user_version nesta correção.

Regressões: reabertura v6/v7 com estado intacto, rejeição efetiva de FK órfã, driver que recusa a proteção e banco futuro preservado. Caminhos sintéticos completos v1/v2/v4/v5→v7 e repetição também preservam as colunas legadas, IDs, categorias e tema; v5→v7 inclui foto, notas, oferta e comprado. v3 do Supabase continua recusado, sem conversão automática.

### B. Reconciliação de alertas desativados — severidade média, corrigido

Antes, uma passagem forçada por 300 políticas desativadas limpas consultava estado, produto, ofertas, séries e eventos individualmente e atualizava cada linha: **1.801 operações SQL** no trecho medido. A implementação agora lê estados em lote e conserva configurações desativadas já consistentes, sem reescrever avaliação/reconhecimento. Quando precisa avaliar estado desativado/suspenso, não busca ofertas/histórico desnecessários.

Mesmo cenário: **2 consultas**, com catálogo/reconhecimento idênticos. Estados dirty, silenciosamente restaurados ou ativos continuam reconciliados; a otimização não ignora alterações de produto nem reativa políticas. Testes limitam consultas sem impor um tempo artificial para “aprovar” a máquina.

### C. Mensagem/guard de inicialização — severidade média, corrigido

`scripts/start-expo.mjs` ainda examinava o migrador legado e informava SQLite v5. Agora confere o limite aceito pelo inicializador atual e exige v7. O guard continua recusando branch inadequada/esquema incompatível. A fixture de teste mantém um migrador legado v5 como distração, rejeita 2/4/5/6/8 e aceita somente o inicializador v7 nas branches permitidas. Não mudou o fluxo de branch, só corrigiu a identificação que poderia induzir ao uso de código incompatível.

### D. Contagem singular em categoria — severidade baixa, corrigido

A revisão integrada mostrou “1 produtos”. Corrigida somente a flexão para “1 produto”, preservando 0/400 produtos, cores, layout e áreas de toque. A suíte integrada confere separadamente 400 pendentes em Casa e 1 em Tecnologia, sem confundir a contagem por categoria com um total inexistente no cabeçalho.

Nenhuma reformulação visual foi necessária. Correções pequenas e isoladas; sem alterações de regras de preço, schema SQL ou contratos portáteis.

## 3. Banco, backup e persistência

A revisão conjunta manteve a ordem: configuração da conexão → migrações legadas quando necessárias → reconciliação do journal → snapshots/backup portáteis verificados → migrações aditivas v6/v7 → validação integral. Versão futura e v3 divergente são recusadas. Cópias não são restauradas automaticamente sobre o catálogo vivo.

Restauração só declara resultado depois de substituir transacionalmente, comparar catálogo completo e confirmar a limpeza do journal. Exportação só confirma depois de fechar/reler/verificar o arquivo e concluir o destino. Na web, a mensagem diz **download solicitado**, não salvamento confirmado em outro aparelho. Um teste novo faz a releitura de exportação falhar e comprova que não retorna sucesso nem muda catálogo/histórico/alertas. Cópias v3 abrangem reconhecimentos; versões antigas exigem a confirmação e cópia prévia já existentes.

Os testes anteriores cobrem falhas antes/durante/depois do COMMIT, escrita concorrente, interrupção de processo/WAL, corrupção, cancelamento e falta de espaço simulada. O teste integrado novo percorre preço importado sintético → confirmação pessoal → alerta → reconhecimento → compra → backup v3 → restauração, preservando preço desejado independente. Não se extrapola isso para fsync, encerramento do Android ou SAF real.

Fotos antigas/compartilhadas não são apagadas. SHA-256 é integridade, não criptografia/autenticação. Snapshot privado não substitui um arquivo externo guardado pelo proprietário. Backup não faz união de catálogos.

## 4. Medições reais e limites

Resultados de uma execução, com dados sintéticos; não são metas de latência nem benchmarks Android. A máquina executou outras verificações durante parte da sessão.

| Cenário | Medição |
| --- | --- |
| Reconciliação de 300 alertas desativados, trecho Node | Antes: 1.801 operações, 64,31 ms. Depois: 2 consultas, cerca de 2–3 ms nesta sessão. A redução de consultas é determinística; tempos variam com carga/cache. |
| Fixture web integrada | 500 desejos, 100 ofertas no mesmo produto, 1.000 eventos e 20 alertas; arquivo inicial 717.919 bytes. |
| Backup v3 perto de 128 MiB | 133.339.711 bytes, **99,35%** do limite de 134.217.728; 17 PNGs sintéticos válidos de 1.400×1.400, cada um abaixo de 8 MiB. |
| Planejamento / escrita / leitura validada desse arquivo em Node | 591,71 / 815,37 / 640,15 ms, sistema de arquivos local. |
| Responsividade do benchmark Node | 51 amostras de heartbeat; maior intervalo 243,58 ms. Pico de RSS do processo ~333 MiB, **incluindo geração/armazenamento em memória das fixtures**. Isso não é memória do app Android. |

O script remove somente o arquivo grande de teste verificado dentro de .expo/phase130 após ler; não remove nenhuma imagem de usuário. Testes mantêm limites globais/por bloco, sem truncamento de história ou alertas. Não foi introduzida otimização especulativa para o caso de pouca RAM no Android; será necessário medir com catálogos sintéticos grandes em dispositivo, inclusive cancelamento e falta de espaço.

Suíte Chrome integrada: abertura até Backup interativa em contexto novo com servidor dev já ativo **2523,56 ms**; restauração validada **1904,57 ms**; navegação até detalhe **835,39 ms**; expansão de 100 ofertas **541,47 ms**; primeira janela de 50/1.000 eventos **83,20 ms**; exportação/releitura do catálogo de 501 desejos, 100 ofertas, 1.000 eventos e 20 alertas **573,50 ms**. São observações de uma execução, não comparação controlada com Android. O dev server é exclusivamente loopback, sem túnel. A primeira tentativa web começou antes de o servidor aceitar conexões (ERR_CONNECTION_REFUSED) e foi repetida após /status confirmar readiness; isso não foi contado como teste funcional aprovado. O servidor foi limitado a dois workers durante a repetição para reduzir concorrência de ferramentas.

## 5. Segurança e dependências — bloqueio pendente

`npm audit` foi consultado novamente em 10/12/2026 sem instalar/atualizar pacotes: **14 alertas: 1 crítico, 1 alto, 11 moderados e 1 baixo**. Não se repetiu o saldo antigo de oito moderados como se ainda fosse atual.

| Dependência instalada | Risco / caminho principal | Decisão |
| --- | --- | --- |
| cross-spawn 7.0.6 | Crítico: injeção de comando no Windows para batch/shims com argumentos não confiáveis. ESLint, @expo/spawn-async e debugger-shell dependem dela. | Bloqueio para liberar prontidão da cadeia; propor atualização compatível, sem instalar agora. |
| ws 8.22.2 e 7.5.13 | Alto: esgotamento de memória via ping/pong malicioso. Metro, Expo CLI/túnel, middleware/devtools trazem essas versões. | Bloqueio de remediação; manter dev server somente em loopback, sem expô-lo como mitigação parcial. |
| minimatch 10.2.6, terser 5.51.2, uuid 3.4.0 | Moderados em matching/source maps/buffer; fingerprint, parser/lint, minificador e ferramenta ngrok. | Tratar também na manutenção autorizada; sem contorno/override improvisado. |
| node-forge 1.4.3 | Baixo, tratamento específico de chave RSA multiprime; Expo CLI/code-signing. | Registrar e resolver com a manutenção; não gerar/chamar credenciais para testar o advisory. |
| @expo/fingerprint, expo, @expo/ngrok e cinco pacotes @typescript-eslint | Alertas moderados propagados pelos caminhos transitivos acima. | O total é por pacote reportado; não são 14 falhas independentes do código Wish. |

Fontes primárias: [cross-spawn crítico](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [outro advisory cross-spawn, corrigido em 7.1.1](https://github.com/advisories/GHSA-w3gc-668g-rf8f), [ws](https://github.com/advisories/GHSA-37g9-w4hg-h9qr). A ausência de argumentos não confiáveis no fluxo de compras limita a exposição observada; não elimina o risco das ferramentas Windows nem prova que todo uso transitivo seja seguro. Não foram executados exploits.

A auditoria do source map Android não encontrou os módulos Node desses seis pacotes, nem laboratórios 7.x. Isso indica exposição pela cadeia de desenvolvimento/compilação nos caminhos examinados, **não prova de vulnerabilidade remota no runtime da APK** e também não é motivo para ignorar a remediação. O parecer bloqueado é uma decisão conservadora da auditoria sobre liberar a próxima preparação, não uma exigência do npm ou afirmação de comprometimento.

### Proposta concreta para autorização separada

1. Atualizar a árvore afetada de forma controlada, mantendo Expo SDK 58, sem adicionar funcionalidade/permissão, schema ou credencial. Candidatos mínimos pelos advisories: cross-spawn **7.1.1** (cobre também o segundo advisory), ws **7.5.14** e **8.23.0** nos respectivos majors. Confirmar resolução/compatibilidade antes de aplicar e não impor override incompatível.
2. Avaliar as correções de minimatch/terser/node-forge/uuid e seus pais compatíveis. Não usar a sugestão do audit de trocar Expo 58 por **52.0.49**; isso seria incompatível e não foi executado. Sem audit fix --force.
3. Revisar as atualizações SDK 58 recomendadas pelo Doctor; se exigirem mudança fora do escopo autorizado, parar essa parte. Preservar SQLite v7/backup v3/versionCode 6.
4. Publicar diffs de package/lockfile justificados e repetir audit, Node/runtime, web, TS/lint, Doctor e exports. Nenhuma build, instalação ou cobrança implícita nessa proposta.

Nenhuma dependência ou lockfile foi modificada nesta fase. A implementação de correções de pacotes fica aguardando autorização explícita; este relatório não deve ser tratado como aceite desses riscos para publicar APK.

### Expo Doctor atual

19/20; **13 diferenças de versões**, em vez das dez registradas em novembro. Recomendado → instalado: @expo/ui ~58.1.1 →58.0.28; expo ~58.1.2 →58.0.25; expo-web-browser ~58.1.0 →58.0.8; react-native-screens ~4.31.0 →4.30.1; expo-crypto ~58.0.9 →58.0.8; expo-file-system ~58.0.17 →58.0.13; expo-glass-effect ~58.0.6 →58.0.5; expo-image ~58.0.19 →58.0.18; expo-router ~58.0.35 →58.0.31; expo-splash-screen ~58.0.15 →58.0.14; expo-sqlite ~58.0.18 →58.0.17; expo-status-bar ~58.0.6 →58.0.5; react-native 0.88.2 →0.88.1. Sem atualização ou supressão.

## 6. Bundle, Git e EAS

Source map Android final: **1423 fontes**, zero módulos experiments/, zero módulos dos pacotes Node vulneráveis acima examinados e zero padrões pesquisados de chave/endpoint SerpApi/gateway. Não foram adicionados módulos de laboratório. A inspeção dirigida de padrões e grafo não equivale a prova universal de ausência de qualquer segredo. .env, bancos locais, keystores, credentials.json, APKs, .expo, .tools e .local continuam ignorados; nenhum arquivo privado desses tipos foi encontrado na lista versionada examinada. Não se imprimiram valores de chaves/token.

`eas.json`: appVersionSource local, preview/internal, Android APK, developmentClient false, sem autoIncrement. app.json mantém owner danielsln, projectId dea8d846-f32c-41e2-bf98-2a20f6fbe3d1 e package com.danielsln.wish. Sem alteração de perfil, versão, permissão, assinatura ou método de pagamento.

Consulta EAS **somente de metadados públicos**, em 10/12/2026 22:23:31 (São Paulo), confirmou credencial padrão Build Credentials FFwe333Y-s no mesmo projeto/package, criada/atualizada em 19/11/2026. SHA-256 do certificado:

`14028f2c74032b191145bff7206d0c5caae227fa827dd802984e87a682e42103`

Certificado extraído novamente do bloco de assinatura da APK v6 oficial existente localmente: idêntico. Não é SHA do arquivo APK, nem verificação criptográfica integral por apksigner/jarsigner (ferramentas não disponíveis no PATH examinado). Não existe certificado de uma nova APK nesta fase. A identidade é evidência de continuidade esperada, não garantia de preservação física dos dados.

Uma tentativa inicial de comando que também consultaria nomes de variáveis do EAS foi rejeitada pela revisão automática antes de executar; substituída por consulta estritamente limitada à fingerprint/metadados públicos. Não foram lidos conteúdo de keystore, alias, senha ou variáveis remotas. Cota/plano de build não foram consultados nem reservados: reconfirmar gratuidade em autorização futura, sem usar saldo histórico.

## 7. Riscos classificados e prontidão

| Risco | Severidade | Estado / critério de saída |
| --- | --- | --- |
| Ferramentas cross-spawn/ws vulneráveis | Crítico/alto conforme advisories | **Aberto; bloqueio do parecer.** Autorizar manutenção compatível e revalidar antes de liberar preparação/build. |
| FK desligada em conexão reaberta | Alto | Corrigido e coberto em SQLite real. Nenhuma garantia de dados antigos “reparados”; apenas ativação e validação, falha fechada. |
| Migrações e SAF/memória em Android real | Alto impacto potencial, não defeito confirmado | Pendente de teste isolado e autorização de APK. Não testar primeiro no catálogo real. |
| PR #8 extenso e dados v7 incompatíveis com código antigo | Alto impacto de integração/rollback | Revisão por blocos + validação física; sem merge/rebase automático ou downgrade de banco. |
| Doctor 13 versões / demais alertas npm | Médio, alguns dependem do contexto | Manutenção separada, sem mudança incompatível apenas para zerar indicadores. |
| Trabalho repetido em alertas inativos / guard v5 incorreto | Médio | Corrigidos, com regressões. |
| Backup perto do limite, memória/cancelamento nativos | Médio | Medido só em Node; manter limites e validar Android/SAF. Não aumentar capacidade por suposição. |
| Rotas web dev ainda não carregadas offline | Baixo no escopo APK; limitação real web | Servidor dev não é PWA offline; tela genérica pode mencionar banco mesmo em falha de carregamento. Não declarar migração quebrada por esse sintoma isolado. |

**BLOQUEADO — CORREÇÕES NECESSÁRIAS.** Os testes funcionais e ajustes da aplicação não substituem resolver/aceitar de forma explícita o risco de dependências da cadeia. Não está autorizada compilação. Não há correção emergencial de dados nem motivo para limpar o aparelho.

## 8. Organização futura do PR #8

Antes desta fase: 78 commits à frente de origin/main, 329 arquivos e cerca de 15.480 inserções no diff de três pontos. Esse volume aumenta o custo de revisão, mesmo com mergeable=true. Recomenda-se revisar separadamente: (1) banco/migrações/backup, (2) importação e regras de preços, (3) Onde comprar/histórico/alertas, (4) UI/acessibilidade, (5) experimentos/segurança/documentação. Usar os commits e relatórios por fase como roteiro.

Depois de autorização específica, considerar divisão futura de trabalho/PRs ou integração por etapas com testes e revisão independente. **Nenhuma branch foi criada, nenhum commit movido, histórico reescrito ou merge feito nesta auditoria.** Os laboratórios mantêm configurações privadas simuladas e NO-GO; não integrá-los à produção junto com o fechamento do app. PR #5/Supabase e main continuam intocados.

## 9. Resultados finais, evidências e comandos

| Verificação desta sessão | Resultado |
| --- | --- |
| Node/SQLite/domínio/laboratórios Node | **533/533**, zero falhas/skips/cancelamentos. |
| workerd local: runtime/personal/readiness | **46/46 + 37/37 + 22/22**. Total **638/638**, incluindo as 625 anteriores e 13 novas. |
| Web anterior + integração nova | **20/20 + 1/1 = 21/21** no Chrome. |
| TypeScript / ESLint | Aprovados, zero erros/avisos lint. |
| Expo Doctor | **19/20**, 13 diferenças de versões atuais documentadas. |
| Export local web / Android Hermes + map | Aprovados; não são APK/EAS Build. |
| npm audit | **14 alertas pendentes**, conforme seção 5; não aprovado como “sem vulnerabilidades”. |
| Android físico, SAF, pouca RAM/espaço reais | **Não executados**; catálogo real não acessado. |

As 20 suítes existentes executadas: navigation, import-flow, smart-details, store-readiness, expandable-description, phase61, phase62, phase63, phase63-images, phase64, phase65, phase65-cards, tab-labels, phase80, phase80-list, promotions, backup, where-to-buy, price-history, price-alerts. Nova: final-review. Após o pequeno ajuste singular, final-review/phase61/phase80-list foram repetidas no código final. Nenhum teste foi desabilitado, nem timeout global aumentado para mascarar falha.

As preliminares da suíte nova confundiram total com contagem por categoria e desligaram a rede antes de confirmar que a tela de backup estava carregada; foram corrigidas as condições de teste, mantendo a validação dos dados finais e exportação offline da sessão carregada. A primeira fixture de snapshot usou incorretamente handle em vez do caminho exigido por node:sqlite backup; corrigida, sem mudar a API de produção.

Capturas reais sintéticas revisadas, sem mockups: [histórico claro 320 px](evidence/phase-13-0/integrated-history-light-320.png), [alertas escuros/automático](evidence/phase-13-0/integrated-alerts-dark-320.png), [texto ampliado CSS](evidence/phase-13-0/integrated-alerts-scaled-320.png). Não representam dispositivo Android.

Reprodução: comando Node com --require ./experiments/search-gateway/offline-loopback.cjs --experimental-strip-types --test para tests/*.test.mjs e testes gateway/confidence/SerpApi guards; build.mjs normal/personal e as três suítes workerd já instaladas; npm run typecheck; npm run lint; Doctor do cache; CLI Expo local export --platform web e --platform android --source-maps --max-workers 2 com EXPO_OFFLINE/EXPO_NO_DOTENV; scripts tests/ui com Chrome/Playwright existentes e WISH_TEST_URL loopback. Benchmark separado: node --experimental-strip-types tests/benchmarks/final-review.mjs. Nenhuma instalação de ferramenta nova.

Logs/JSON, traces, bancos, arquivos e imagens grandes de teste ficam em .expo/phase130 ou temporários controlados, ignorados pelo Git. Somente código de teste, relatório e três PNGs selecionados foram preparados para publicação. O servidor local foi encerrado após a revisão.

Arquivos de correção: src/data/current-database.ts, src/data/price-alert-store.ts, scripts/start-expo.mjs, src/app/(tabs)/categories.tsx. Regressões: tests/final-review.test.mjs, tests/startup.test.mjs, tests/ui/final-review.cjs e tests/benchmarks/final-review.mjs. Documentação: este relatório, README e evidências. Não houve novas migrações, formatos ou permissões.

## Commits da auditoria

- `94e2496` — proteção de referências na reabertura, reconciliação de inativos, guard v7 e singular de categoria.
- `4e0c739` — regressões, integração e benchmark sintéticos reproduzíveis.
- Relatório, README e três capturas reais acompanham commit documental na mesma branch. Autoria DanielSln; PR #8 em rascunho/sem merge, com bloqueio registrado.

## 10. Checklist para futura APK consolidada

1. Resolver o bloqueio de dependências com autorização separada e revalidar. Depois solicitar nova autorização para preparação de versionCode, cota gratuita, assinatura e uma build; nada disso é executado aqui.
2. Perfil/emulador Android isolado com catálogo **sintético v5** equivalente à APK v6 instalada, além de perfis v6/v7 de teste. Fazer cópia externa antes de atualizar; não usar Expo Go do proprietário nem seu banco real.
3. Validar atualização v5→v6→v7 sem desinstalar, com snapshots/portáteis prévios, desejos, imagens compartilhadas, notas, categorias, ofertas, comprados, tema e IDs preservados. Conferir também reinício/idempotência e journals interrompidos.
4. Testar importação/cancelamento/fallback manual, preço ausente, PIX/cupons/variantes e respostas tardias; sem promessa de importação universal.
5. Histórico extenso, correção/anulação, alerta/reconhecimento, compra/suspensão/reversão e sessão offline. Não esperar monitoramento de lojas/push com app fechado.
6. Backup v3 por SAF, copiar/verificar fora do app; restauração v1/v2 com aviso/cópia v3 e v3 silenciosa. Corrupção, espaço cheio, interrupção e recuperação somente com dados sintéticos.
7. Medir muitas ofertas, desejos e alertas, arquivo grande, memória e cancelamento em Android real. Validar temas, fonte ampliada, leitor de tela, teclado e áreas de toque.
8. Após futura build, conferir manifesto/certificado público/assinatura integral quando possível antes de recomendar instalação. Não confundir número de APK, versionCode e schema SQLite.
9. Só depois da validação isolada, planejar instalação do proprietário mediante autorização, com preservação e cópia externa disponíveis. Não desinstalar/limpar dados nem instalar código antigo sobre banco v7 para contornar erro.

Referências de APIs existentes: [SQLite SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) e [FileSystem SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/). Nenhuma dependência nova, alerta funcional novo ou ampliação de rede.
