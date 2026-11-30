# Fase 12.1 — Implementação dos alertas locais

29/11/2026, America/Sao_Paulo. Autorização conjunta após [auditoria 12.0](PHASE-12-0-LOCAL-ALERTS.md), commit `ead1a79`. Branch `feature/android-preview-splash`, PR #8 em rascunho, sem merge. Implementação local, sem APK/EAS Build, instalação ou catálogo real. Versão 1.0.0, versionCode 6, package e dependências preservados.

## 1. Entrega e funcionamento

Detalhes do desejo → **Alerta local de preço** → configurar alvo positivo em reais, ativação, fonte e condições permitidas. Fonte padrão **ofertas salvas**; referência do desejo exige escolha explícita. Comum vem permitido; PIX, cupom, PIX+cupom e outras condições são opções independentes. O limite pode considerar somente produto (sem frete) ou produto com frete explicitamente conhecido. O preço desejado permanece independente; não preenche o alvo automaticamente.

**Configurações → Alertas locais de preços** abre a lista compacta na navegação existente, sem nova aba. Mostra desejo, alvo, estado, fonte responsável, preço elegível, condição, frete, disponibilidade informada, procedência/data e ações abrir desejo/loja e reconhecer. Apresenta até 50 alertas por vez, com Mostrar mais; não carrega o histórico de todos os demais produtos para desenhar a página.

Aviso permanente: “Preços salvos por você. Sem atualização automática; confirme condições na loja.” Sem push, toast automático repetitivo, pesquisa externa, atualização de estoque ou avaliação garantida com aplicativo fechado. Funciona com dados locais e sem conta. Endereço/foto remota continua dependendo de rede para abrir/carregar.

### Estados

- **Preço-alvo atingido:** candidato local elegível com valor <= alvo, inclusive igualdade.
- **Alvo ainda não atingido:** existe candidato elegível acima do alvo.
- **Sem preço elegível:** ausência/insuficiência/conflito de evidência; não é preço zero.
- **Desativado:** configuração conservada e avaliação não notificável.
- **Suspenso:** desejo comprado/removido, sem apagar o alerta.
- **Aguardando avaliação:** estado inicial interno. Alterações invalidam persistentemente a avaliação; telas reavaliam antes de apresentar resultados e não conservam resultado antigo em caso de erro de carga.

Desativar/editar requer ação explícita. Não há alertas criados automaticamente na migração. Um preço desejado antigo não vira alvo, nem preço antigo gera observação retroativa.

## 2. SQLite v7 e migração

`alert-schema.ts` adiciona somente:

- `price_alerts`: UUID, produto FK e UNIQUE (um registro de configuração por desejo, inclusive desativado), alvo em centavos, enabled, fonte, cinco permissões, política de frete, revisão, criação/atualização/deleted_at.
- `price_alert_state`: alerta FK/PK, revisão da política, versão da regra 1, estado, referências à oferta/série/evento quando há candidato, valor comparado, fingerprint atual, fingerprint reconhecida, flags pending/dirty/silent e instante de avaliação.
- Índice de configuração ativa e triggers de invalidação persistente para alterações relevantes no produto, criação/edição de oferta e inserção de evento histórico (inclusive anulação/encerramento).

Há restrições de centavos inteiros, domínio de flags/enums/revisões, unicidade e chaves estrangeiras. Validação do contrato portátil complementa o SQL e rejeita propriedades, tipos, referências e versões desconhecidas. `deleted_at` é reservado no contrato; remover produto conserva seu tombstone e suspende a configuração, sem apagar estado/histórico.

O inicializador atual preserva os caminhos legados v5 e v6. Recupera/verifica journal antes de avançar; v6 íntegro recebe backup portátil **v2 completo verificado** e snapshot SQLite **v6** independente, via API de backup e comparação integral das tabelas relevantes. Confere capacidade do formato v3 ainda vazio antes do DDL. Dentro de transação adiciona tabelas/índices/triggers, referências locais às cópias prévias em app_settings e user_version 7, verificando preservação do catálogo e arrays novos vazios. Repetição em v7 não recria alertas nem cópias.

Produto, oferta, histórico, notas, tema, categorias, fotos, IDs, datas e tombstones são preservados. Falha antes/durante DDL mantém v6; após COMMIT há v7 completo. Resultado incerto de inicialização impede abertura normal e mantém as cópias; sem downgrade, limpeza ou restauração destrutiva automática. Banco acima de v7 é recusado. Código antigo v6 não deve abrir v7.

As funções legadas continuam disponíveis para testes/recuperação de contratos antigos. Produção fornece os três callbacks de snapshot e conclui v7; testes legados não passam automaticamente a usar outro esquema e mantêm as asserções anteriores.

## 3. Elegibilidade, procedência e semântica

`alertCandidates` reutiliza `compareOffers` como primeiro filtro; exclusão, indisponibilidade informada, erro de metadados, parcela isolada e conflito de modelo/variante impedem elegibilidade. Disponibilidade desconhecida aparece como desconhecida, nunca estoque confirmado.

Exige uma **observação pessoal explicitamente confirmada** com vendedor, variante, unidade e pagamento suficientes e coerentes com o estado atual. Configuração de alvo não fabrica essa observação. Quando falta, a tela orienta usar Histórico de preços → Registrar preço atual. Ofertas legadas/automáticas com contexto desconhecido podem ser salvas normalmente, mas não disparam alerta até essa confirmação. O nome de marketplace não identifica o vendedor.

Seleciona a observação de preço/encerramento mais recente pela ordem determinística de registro, para a fonte atual. Ignora eventos `void` como candidato e confere se o preço selecionado foi anulado. Se a última observação pertinente foi anulada, não recua para um evento antigo conveniente; exige nova observação válida. Produto/oferta, valor, nome/URL, contexto comercial, vendedor/variante/unidade, frete e disponibilidade precisam ser coerentes com a fonte atual. Dados históricos não comprovam estoque nem checkout atuais.

Referência não se mistura com ofertas. Comum não é acionado por PIX/cupom; termos contendo restrições adicionais/conflitantes ficam inelegíveis para permissões mais estreitas. Cupons/outras condições exigem descrição explícita no contexto confirmado. Descontos não são calculados. Um valor estrangeiro, inválido, ausente ou parcela sem total não vira preço integral. Zero real de referência é permitido, mas o alvo configurável é positivo; ofertas continuam exigindo valor positivo.

Frete unknown/null não vira zero: modo produto compara somente o preço e informa frete à parte; modo total exige frete conhecido, soma centavos explícitos com checagem de capacidade e não modifica o valor original. Apenas candidatos locais elegíveis são ordenados por preço, com desempate estável. Nenhuma alegação de melhor preço da internet ou verificação independente é feita.

## 4. Transação, invalidação e reconhecimento

Alterações de preço/histórico continuam em BEGIN IMMEDIATE. Os triggers marcam `dirty=1` **na mesma transação** da alteração da fonte; rollback desfaz também a invalidação. Não depende de callback em memória para retomar. Eventos de remoção/anulação também invalidam. Mudança de status suspende/retoma a configuração por avaliação do produto atual.

Leituras de alerta reconciliam estados dirty em transação antes de retorná-los. A abertura/retorno ao foreground reavalia o catálogo local via AppState e o mesmo gate de operações; não cria timer de rede ou tarefa em segundo plano. Revisão esperada impede uma edição ou reconhecimento obsoleto de sobrescrever estado novo. Configuração idêntica não incrementa revisão nem rearma aviso. Nova revisão deliberada reavalia sua política.

Fingerprint SHA-256 é identidade semântica da regra/revisão, fonte/ID do candidato, valor e contexto comercial. Exclui event_id, data da abertura, data da observação, origem manual/link e nonce de agrupamento. Registrar novamente valor/contexto iguais ou alterar relógio não repete o mesmo aviso. Não faz normalização agressiva de textos comerciais/códigos: uma mudança explícita de condição pode constituir outra semântica e exigir novo reconhecimento.

O resultado é um **item persistente**, não um toast com promessa de entrega exatamente uma vez. `pending=1` indica atingido ainda não reconhecido; o botão Reconhecer grava a fingerprint reconhecida. Reabrir preserva a decisão; uma falha antes do reconhecimento pode deixar o mesmo item pendente, sem gerar cópias. Ficar temporariamente sem candidato não apaga a última fingerprint reconhecida. Um candidato comercialmente diferente pode produzir outro aviso; não é um histórico ilimitado de todas as mensagens já exibidas.

Falha de gravação reverte estado e política. Busy/locked tem tentativas curtas e limitadas, sem fallback não transacional. COMMIT/ROLLBACK incerto coloca a conexão em quarentena e orienta reabrir; não duplica configuração automaticamente. Avaliação e reconhecimento também validam os limites antes de confirmar. Após erro de leitura, a UI não apresenta o resultado antigo como confirmado.

## 5. Backup v3 e recuperação

| Formato | Contrato |
| --- | --- |
| v1 / schema5 / WISHBK01 | Leitor original mantido; sem histórico e alertas. |
| v2 / schema6 / WISHBK02 | Mantém histórico; sem configurações/estados de alertas. |
| v3 / schema7 / WISHBK03 | Catálogo completo, histórico, séries, alertas, estados, reconhecimentos, tombstones, fotos e tema. |

Exportação de banco v7 lê todas as tabelas e gera exclusivamente v3; não há opção de descartar alertas exportando formato antigo. Substituição direta por catálogo de esquema incompatível é recusada. Leitor exige pares formato/schema/magic coerentes e valida todos os blocos antes da mutação.

Restaurar v1/v2 em v7 mostra os dados ausentes e exige confirmação adicional. v1 substitui histórico e alertas; v2 preserva o histórico contido no arquivo e substitui alertas por vazio. Primeiro é criada, relida e verificada uma cópia **v3 completa** do estado anterior. Cancelar antes da confirmação mantém tudo. Não converte preço desejado, gera eventos retroativos nem reduz user_version.

Até uma restauração v3 é normalizada com pending=0/dirty=1/silent=1 nos estados restaurados. A próxima reconciliação recompõe candidatos a partir de dados locais atuais e reconhece silenciosamente a fingerprint recomposta. É supressão persistente de reapresentação após restauração, não apenas variável em memória. Configurações e reconhecimento são incluídos no arquivo; nenhuma mensagem antiga é reproduzida como nova. Regras desconhecidas são rejeitadas.

Journal 3 e hashes canônicos incluem todos os estados/alertas; a hash esperada de pós-restauração corresponde ao catálogo normalizado. Recuperação verifica estado completo anterior/esperado e a cópia prévia antes de liberar escritas. Falhas de pós-COMMIT tentam rollback integral; incerteza ou cópia ausente/corrompida bloqueia em vez de adivinhar. Journal 1/2 continuam compatíveis com os esquemas anteriores. Fotos imutáveis são instaladas antes de substituir, sem remover arquivos antigos/compartilhados.

SHA-256 é integridade, **não criptografia/autenticação do arquivo**. Arquivos continuam legíveis e precisam de guarda protegida. Não há garantia anti-tamper do SQLite nem anti-rollback autenticado de backup nesta fase.

### Limites efetivos

- Até 10.000 configurações e igual número de estados, uma por desejo, inclusive tombstones; bloco `{alerts,alert_states}` limitado a **4 MiB UTF-8**.
- Catálogo completo v3 limitado a **16 MiB**, base a 8 MiB, histórico a 8 MiB/20.000 eventos/2.000 séries. Os máximos individuais não podem ser todos usados simultaneamente: vale o primeiro limite atingido.
- Arquivo completo 128 MiB, cabeçalho 256 KiB, até 512 fotos; 8 MiB/20 MP por imagem e controles de formato/origem anteriores preservados.
- Capacidade não é ampliada automaticamente. Falha reverte a alteração; sem descarte/GC silencioso. Desativar uma configuração pode reduzir seu estado derivado, mas não apaga histórico.

O teste preenche o orçamento real de 4 MiB com milhares de pares válidos, exporta/lê e recusa atomicamente a próxima configuração. Outro teste comprova que o catálogo de 16 MiB é recusado mesmo quando base, histórico e alertas isoladamente cabem. 10.001 configurações são rejeitadas por contagem. São limites fechados, não promessa de que 10.000 pares completos caibam em 4 MiB. Ainda é preciso medir desempenho e espaço de cópias em Android perto desses limites.

## 6. Verificações e capturas

| Verificação | Resultado final |
| --- | --- |
| Node/SQLite/domínio e laboratórios Node | **520/520**, incluindo **63 novos** nesta fase; zero falhas/cancelamentos/skips. |
| workerd local: runtime / personal / readiness | **46/46 + 37/37 + 22/22**. Total **625/625** (562 regressões anteriores + 63 novos). Nenhum recurso remoto/credencial real foi usado. |
| Chrome, 19 suítes anteriores + alertas nova | **20/20** aprovadas. |
| TypeScript / ESLint | Aprovados, sem erros/avisos lint na execução final. |
| Expo Doctor 1.21.8 existente | **19/20**, pelas 10 divergências conhecidas; sem upgrades, instalação ou supressão. |
| Exports locais web / Android Hermes + source map | Aprovados; não são APK ou EAS Build. |
| Auditoria do bundle Android | **1423 fontes**, zero módulos experiments/ e zero padrões de chave/endpoint SerpApi/gateway pesquisados. Auditoria dirigida, não prova universal de ausência de segredo. |
| Android físico, migrações nativas/SAF | **Não executados**, catálogo real não acessado. |

As 19 suítes web anteriores executadas: navigation, import-flow, smart-details, store-readiness, expandable-description, phase61, phase62, phase63, phase63-images, phase64, phase65, phase65-cards, tab-labels, phase80, phase80-list, promotions, backup, where-to-buy e price-history. Nova: price-alerts. Cada suíte abre contexto novo do Chrome; a nova bloqueia toda saída não-loopback. Fixtures não comprovam suporte a lojas reais.

A suíte nova percorre alvo independente do preço desejado, confirmação pessoal de oferta, igualdade e double tap, reconhecimento/reabertura, edição/desativação, lista já carregada offline, temas automático/claro/escuro, 320 px/texto CSS ampliado, exportação v3, prévia/cancelamento/confirmação adicional v2, substituição sem alertas e restauração v3 silenciosa, compra/suspensão/retorno. Testes Node abrangem políticas PIX/cupons/frete, variantes, fonte ausente/anulada, revisão obsoleta, concorrência, rollback/COMMIT incerto, snapshots/journals, corrupção, pouco espaço e limites.

Há término real de subprocesso Node dentro de transação WAL v7 de preço/estado de alerta, seguido de reabertura e confirmação de todas as linhas/reconhecimento anteriores. Falhas simuladas antes/durante/depois da migração não deixam esquema parcial. Isso não comprova queda de energia, fsync ou SAF em Android.

Preliminares e correções: oferta com parcela isolada já era recusada pelo validador, então o teste passou a verificar essa recusa e também uma linha legada sintética; seletores foram ajustados para a transição entre telas empilhadas. A lista inicialmente não atualizava visualmente após reconhecer, embora a escrita SQLite tivesse ocorrido; agora relê diretamente o estado após a ação, com suíte passando e persistência confirmada. Nenhuma asserção de preservação foi retirada nem limite ampliado para passar.

Limitação demonstrada: Expo web em desenvolvimento carrega rotas sob demanda. Tentar abrir /alerts pela primeira vez já offline falhou ao buscar alerts.bundle e caiu na boundary genérica de erro, sem provar falha do banco. O teste final carrega a rota online e executa o reconhecimento/lista da sessão carregada offline, depois reabre online para conferir persistência. Não declara site/PWA com arranque offline nem validação Android autônoma. Fonte CSS ampliada também não equivale a fontScale/teclado/leitor de tela Android.

Doctor preservado: expo 58.0.25 (~58.1.0 esperado), expo-web-browser 58.0.8 (~58.1.0), @expo/ui 58.0.28 (~58.0.30), expo-crypto 58.0.8 (~58.0.9), expo-file-system 58.0.13 (~58.0.15), expo-glass-effect 58.0.5 (~58.0.6), expo-image 58.0.18 (~58.0.19), expo-router 58.0.31 (~58.0.33), expo-splash-screen 58.0.14 (~58.0.15) e expo-sqlite 58.0.17 (~58.0.18).

Logs, bancos, cópias sintéticas, traces de diagnóstico e exports ficam em .expo/phase121/ ou temporários controlados, ignorados pelo Git. Comandos principais:

```powershell
node --require ./experiments/search-gateway/offline-loopback.cjs --experimental-strip-types --test experiments/search-gateway/gateway.test.mjs experiments/product-confidence/engine.test.mjs experiments/serpapi-poc/guards.test.cjs tests/*.test.mjs
npm run typecheck
npm run lint
node experiments/cloudflare-gateway/build.mjs
node --require ./experiments/search-gateway/offline-loopback.cjs --test experiments/cloudflare-gateway/runtime.test.mjs
node experiments/cloudflare-gateway/build.mjs personal
node --require ./experiments/search-gateway/offline-loopback.cjs --test experiments/cloudflare-gateway/personal.test.mjs
node --require ./experiments/search-gateway/offline-loopback.cjs --test experiments/cloudflare-gateway/readiness.test.mjs
```

Doctor foi executado do cache existente, sem instalar. Exports: CLI local Expo export --platform web e --platform android --source-maps --max-workers 2, com EXPO_OFFLINE/EXPO_NO_DOTENV. Chrome/Playwright já disponíveis, WISH_TEST_URL=http://127.0.0.1:8141, servidor de desenvolvimento exclusivamente --localhost, sem túnel, encerrado no fim. Nenhum EAS Build.

Capturas reais de catálogos sintéticos, revisadas visualmente:

- [Detalhe claro em 320 px](evidence/phase-12-1/alerts-light-320.png).
- [Lista escura/tema automático](evidence/phase-12-1/alerts-dark-320.png).
- [Lista com texto ampliado CSS](evidence/phase-12-1/alerts-scaled-320.png).
- [Confirmação adicional de backup v2](evidence/phase-12-1/alerts-v2-confirmation.png).

Nenhuma captura representa aparelho físico ou mockup de função não implementada.

## 7. Arquivos e revisão

- Domínio: `src/domain/price-alerts.ts` (contrato/validação/candidatos/fingerprint).
- Dados: `alert-schema.ts`, `alert-migration.ts`, `price-alert-store.ts`, integração do repository, inicializador, snapshot e compatibilidade do capturador histórico com v7.
- Backup: format/database/service/recovery; pares v3/v7, tabelas novas, normalização silenciosa e journal 3; tela de backup com confirmação informada v1/v2.
- UI: `price-alert.tsx`, `alert-reconciler.tsx`, rota `src/app/alerts.tsx`, detalhes/Configurações/Stack.
- Testes: `tests/price-alerts.test.mjs`, `tests/ui/price-alerts.cjs` e atualização da suíte histórica web para exportação atual v3/schema7, mantendo suas asserções de preservação do histórico e leitura v1.
- Documentação: este relatório, vínculo na auditoria 12.0, README e capturas reais sintéticas selecionadas.

Não foram alterados dependências/lockfile, versionName, versionCode, assets de identidade, importador de rede, preço desejado, main, PR #5 ou laboratórios. Gateway/SerpApi/Supabase não foram integrados; NO-GO preservado. PR #8 permanece em rascunho, sem merge/rebase. Nenhuma nova fase iniciada.

## Commits da implementação

- `6c68a97` — implementação coordenada de alertas, SQLite v7, backup v3 e interface.
- `ade496e` — testes de políticas/recuperação/capacidade/interface (hash conferido na publicação).
- A documentação, README e quatro capturas reais acompanham commit documental separado na mesma branch. Autoria DanielSln; nenhum merge.

## 8. Checklist físico futuro — ambiente isolado

1. Solicitar autorização separada antes de qualquer build/instalação; APK v6 do proprietário e catálogo real permanecem intocados. Não abrir esta branch pelo Expo Go do proprietário.
2. Em perfil/emulador separado, preparar v6 sintético com desejos/comprados, categorias, fotos compartilhadas, notas, ofertas, histórico/anulações e tema. Exportar/copiá-lo para lugar seguro antes de atualizar.
3. Atualizar esse ambiente para código v7 sem desinstalação. Conferir cópias prévias v6/v2 verificadas, IDs/dados preservados, histórico intacto e zero alertas novos. Reiniciar e confirmar idempotência. Migrações históricas e SAF não são aprovadas pelos testes Node.
4. Configurar alvo independente do preço desejado. Testar abaixo/igual/acima, referência opt-in, ofertas e contexto insuficiente; confirmar manualmente antes de elegibilidade. Conferir PIX/cupom separados, frete desconhecido versus zero/valor explícito e indisponibilidade.
5. Reconhecer, fechar/reabrir e trocar relógio; não repetir registro semântico idêntico. Editar/desativar, anular observação, alterar/remover oferta, comprar/reverter/remover desejo e conferir suspensão/retomada.
6. Em modo avião, testar configuração, lista, reconhecimento e reconciliação no retorno ao foreground. Abrir loja/foto remota exige rede, sem promessa de monitoramento com app fechado.
7. Exportar v3 por SAF, copiar/verificar fora do app, restaurar silenciosamente; testar v1/v2 com aviso e confirmação adicional e recuperação pela cópia v3, preservando fotos/tema/notas/histórico. Somente dados sintéticos para corrupção, interrupção, pouco espaço, concorrência e rollback.
8. Claro/escuro/automático, telas estreitas, fontScale Android, leitor de tela, teclado, rolagem e ações. Registrar resultados físicos separadamente. Não limpar/reinstalar catálogo real para testar.

Referências de API consultadas: [Expo SQLite SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/), [Expo Crypto SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/) e [React Native AppState](https://reactnative.dev/docs/appstate). Não há API externa de preços ou dependência nova.
