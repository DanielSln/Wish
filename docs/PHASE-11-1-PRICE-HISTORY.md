# Fase 11.1 — Histórico persistente de preços

29/11/2026, America/Sao_Paulo. Alternativa B autorizada após o plano `3bd826a`. Branch `feature/android-preview-splash`, PR #8 em rascunho, sem merge. **Implementado; validação física Android pendente.** A APK v6 existente não contém esta fase. Não foi gerada outra APK nem executado EAS Build.

## Migração e preservação

O inicializador de produção passa por `current-database.ts`: reconcilia o journal legado antes de migrar, valida o catálogo v5, cria um backup portátil v1 completo/verificado e um snapshot SQLite v5 independente e verificado. A cópia usa a API de backup SQLite, não uma cópia isolada do arquivo principal que ignoraria WAL. Confere integridade, versão, chaves estrangeiras e conteúdo de todas as tabelas relevantes. Também prova que o catálogo cabe no formato v2 antes de modificar o esquema.

A transação adiciona somente `price_series`, `price_events`, índices, referências locais às cópias prévias em `app_settings` e `PRAGMA user_version=6`. Produtos, categorias, ofertas, fotos, preferências, IDs, timestamps, notas e tombstones legados permanecem intactos. As duas tabelas começam **vazias**; preços antigos, preços desejados e `updated_at` não são convertidos em observações. Repetir a migração em v6 não cria outros eventos.

Uma falha antes/durante DDL mantém v5; após COMMIT o esquema é v6 completo, sem downgrade automático. Cópias ficam preservadas. Journal inválido ou recuperação não confirmada bloqueia alterações e impede a migração. Se a recuperação de um banco v5 precisar da decisão do usuário na tela de backup, é necessário reabrir o aplicativo após resolver a recuperação para concluir o upgrade.

`migrations.ts` continua sendo o caminho legado até v5, inclusive para testes de compatibilidade. O inicializador atual não chama seu guard v5 contra banco v6. O repositório mantém compatibilidade v5 para recuperação e testes antigos; a inicialização normal conclui v6 antes de disponibilizar o catálogo. **Código antigo v5 não deve abrir um banco v6.** Não foi acessado o banco do proprietário nem iniciado Expo Go no celular.

## Modelo e contrato de eventos

- `price_series`: UUID; produto; oferta opcional; escopo referência/oferta; contexto JSON validado e SHA-256; unicidade produto/escopo/oferta/contexto. Contexto conserva nome, URLs, loja, vendedor, variante, unidade/kit, BRL, pagamento, termos, frete e disponibilidade quando conhecidos.
- `price_events`: UUID; série; sequência por série; ordem global determinística; ação; centavos ou NULL; instante UTC do registro; origem manual/link/desconhecida; operação/hash/índice; referência ao evento anulado; indicador de relógio fora de ordem. Chaves estrangeiras, índices e restrições SQL complementam as validações de domínio.
- Ações: `price`, `clear`, `offer_removed`, `product_removed`, `void`. Remover valor não cria preço zero. Zero real é permitido na referência; ofertas continuam exigindo preço positivo.
- Criar/alterar preço atual e anexar seu evento usam **a mesma transação BEGIN IMMEDIATE**. O gate coordena a conexão; outros escritores recebem tratamento limitado de busy/locked, nunca escrita sem transação. Falha reverte preço e histórico juntos. COMMIT incerto bloqueia a conexão até reabertura/recuperação.
- Salvar preço igual ou editar somente nome, categoria, notas, imagem ou status não cria ponto. Alteração comercial de uma oferta registra seu preço no contexto pertinente. Campos de preço não tocados preservam eventual preço mais recente, evitando que edição de notas invente uma reversão.
- IDs estáveis da operação e unicidade de índice impedem repetição de eventos em double tap/retry; reaproveitar ID com outro comando é erro. Não há promessa de fila durável para operações sem evento.
- **Registrar preço atual** cria uma observação intencional, na data atual, sem consultar a loja nem alterar o preço. Revalida o valor esperado antes de gravar.
- **Anular registro** acrescenta `void`, mantendo valor, origem e data do original. Não muda preço atual. Para corrigir um preço atual, editar o preço e registrar uma nova observação; sem backdating. Anulados saem dos cálculos.
- Remoção de oferta/produto mantém séries e eventos, registra encerramento e conserva tombstones. Em Configurações → Históricos de desejos removidos, a consulta é somente leitura. Restaurar backup não passa pelo capturador nem fabrica eventos.

### Comparabilidade e procedência

Referência nunca se mistura com ofertas; cada oferta/URL/vendedor/variante/unidade/pagamento conserva contexto próprio. O nome da plataforma **não identifica o vendedor**. Para série comparável, vendedor, variante, unidade e condição devem estar informados e confirmados pelo usuário. O editor de ofertas oferece esses campos opcionais em seção recolhida; não são obrigatórios para salvar uma oferta.

Contexto insuficiente recebe nonce por operação e permanece desconhecido, sem tendência; não se agrupam dados desconhecidos por conveniência. Importação por link continua rotulada **sem verificação independente**. A confirmação é pessoal, não validação de estoque ou checkout. Cupons/PIX + cupom/outras condições precisam de descrição para confirmação comparável; sem ela o contexto permanece desconhecido. Uma oferta condicionada não pode ser registrada como preço comum. Alterar contexto incompatível inicia outra série. Dados antigos não são reinterpretados.

Menor/maior/último são calculados por série; variação exige pelo menos dois preços válidos comparáveis, sem relógio fora de ordem ou encerramento. Base zero não produz percentual. Não há média entre lojas, previsão, alerta, pesquisa periódica ou gráfico fictício. Relógio do dispositivo não é uma fonte de tempo autenticada; a sequência permite consultar eventos fora de ordem cronológica.

## Backup v2 e recuperação

| Contrato | Comportamento |
| --- | --- |
| v1 / schemaVersion 5 / WISHBK01 | Leitor original mantido; catálogo sem histórico. |
| v2 / schemaVersion 6 / WISHBK02 | Catálogo completo com séries/eventos, correções e tombstones, fotos deduplicadas, categorias, ofertas e tema. |
| Exportação do banco v6 | Sempre v2 completo. Não há opção v1 que descarte histórico. |
| Restauração v1 → v6 | Prévia avisa perda do histórico ativo e exige confirmação adicional; primeiro cria e relê cópia v2 completa. Depois substitui catálogo com histórico vazio, sem downgrade/backfill. Cancelar preserva tudo. |
| Restauração v2 → v6 | Valida envelope, hash, tipos, referências, contextos, ordem, operações, anulações e fotos antes de substituir. |
| Formato futuro, corrupto ou v2 → v5 | Recusado sem modificar catálogo. |
| Journal/rollback | Journal 1 para v5 e 2 para v6; hashes canônicos abrangem todas as tabelas do respectivo formato. Recuperação após reinício compara estados completos e verifica cópia anterior. Cópia ausente/corrupta bloqueia, não adivinha estado nem libera escritas. |

Fotos têm referências imutáveis por conteúdo; restauração instala antes da transação e **não remove fotos anteriores, compartilhadas ou não referenciadas**. Cancelamento, falta de espaço e falhas persistentes conservam a cópia anterior; nenhum coletor automático foi introduzido. A restauração substitui o catálogo ativo, não faz união. O catálogo e a cópia prévia podem conter informações pessoais: guardar em local protegido.

SHA-256 detecta alterações/inconsistências, **não cifra nem autentica a autoria do arquivo**. Quem reescrever o arquivo e seus hashes não é impedido por assinatura criptográfica; o leitor continua validando semântica e capacidade. Não existe anti-rollback de histórico de preços ou proteção contra edição externa do SQLite prometida nesta fase. Append-only vale para operações normais do aplicativo; uma restauração autorizada substitui o conjunto inteiro.

### Limites fechados

| Limite | Valor |
| --- | --- |
| Séries de todo o catálogo, inclusive removidos | 2.000 |
| Eventos de todo o catálogo, inclusive void/tombstones | 20.000 |
| Histórico serializado UTF-8 `{series,events}` | 8 MiB |
| Contexto serializado de cada série | 64 KiB |
| Catálogo base / catálogo v2 com histórico | 8 MiB / 16 MiB |
| Arquivo completo / cabeçalho | 128 MiB / 256 KiB |
| Fotos locais | 512; até 8 MiB por foto, 20 MP; controles anteriores de formato e origem preservados |

Vale o primeiro limite atingido. Não há descarte ou compressão silenciosa de eventos: uma captura que exceder capacidade desfaz a alteração inteira e explica o erro. Fotos/catálogo podem atingir seus próprios limites antes do histórico; não há promessa de que todo catálogo concebível caiba em um backup. A exportação falha fechada. Não foi adicionado expurgo para liberar espaço; eventual política de retenção exige outra decisão.

Testes preenchem 2.000 séries válidas e o limite real de bytes com mais de 10.000 observações válidas, exportam/leem esses dados e comprovam rollback da próxima captura. Também rejeitam 20.001 eventos e dados acima dos limites. A validação cede execução periodicamente e verifica cancelamento, inclusive após hashing assíncrono.

## Interface e evidências

Detalhes → **Histórico de preços** recolhido por padrão. Lista decrescente por ordem de registro, seleção de série, filtro de origem, contexto, preço, data e ações. Exibe 50 eventos/séries por vez, com Mostrar mais. Usa componentes/temas/diálogos de teclado existentes, sem biblioteca gráfica. Valores desconhecidos não viram tendência. A anulação explica expressamente que o preço atual permanece igual.

Capturas reais do Chrome, catálogo sintético, largura 320 px:

- [Claro](evidence/phase-11-1/history-light-320.png).
- [Escuro/automático](evidence/phase-11-1/history-dark-320.png).
- [Confirmação extra v1](evidence/phase-11-1/history-v1-warning.png).
- [Histórico de desejo removido](evidence/phase-11-1/history-removed.png).
- [Texto ampliado no navegador](evidence/phase-11-1/history-scaled-320.png).

Escala CSS de texto no Chrome **não equivale a fontScale/teclado nativo Android**, leitor de tela, SAF, falta de energia ou armazenamento físico cheio. Somente browser e Node/runtime locais foram usados; não há declaração de validação física.

## Verificações executadas

| Verificação | Resultado |
| --- | --- |
| Node/SQLite/domínio e laboratórios Node | **457/457**, incluindo **54 novos** nesta fase; zero falhas/cancelamentos/skips. |
| workerd local: runtime / personal / readiness | **46/46 + 37/37 + 22/22**; total **562/562** com Node, preservando as 508 regressões anteriores. |
| Web anterior / histórico novo | **18/18 + 1/1 = 19/19** no Chrome. |
| TypeScript / ESLint | Aprovados; zero erros/avisos lint na execução final. |
| Expo Doctor 1.21.8 | **19/20**; somente as 10 diferenças de versões já conhecidas, sem upgrades/supressões. |
| Exports locais web / Android Hermes + source map | Aprovados; **não são APK nem EAS Build**. |
| Auditoria do bundle Android | 1.416 fontes no source map, zero módulos experiments/ e zero referências de chave/endpoint SerpApi/gateway pesquisadas. Não é prova criptográfica genérica de ausência de qualquer segredo; configurações/dependências e isolamento também foram revisados. |
| Android físico | **Não executado**; catálogo real não acessado. |

Doctor: expo 58.0.25 (~58.1.0 esperado), expo-web-browser 58.0.8 (~58.1.0), @expo/ui 58.0.28 (~58.0.30), expo-crypto 58.0.8 (~58.0.9), expo-file-system 58.0.13 (~58.0.15), expo-glass-effect 58.0.5 (~58.0.6), expo-image 58.0.18 (~58.0.19), expo-router 58.0.31 (~58.0.33), expo-splash-screen 58.0.14 (~58.0.15) e expo-sqlite 58.0.17 (~58.0.18). Nenhuma dependência foi instalada ou alterada.

As 18 regressões web: navigation, import-flow, smart-details, store-readiness, expandable-description, phase61, phase62, phase63, phase63-images, phase64, phase65, phase65-cards, tab-labels, phase80, phase80-list, promotions, backup e where-to-buy. Nova: price-history. Executadas com WISH_TEST_URL em loopback, Chrome/Playwright já disponíveis, contexto novo por suíte. O servidor foi encerrado após as verificações.

A fixture SQL da lista extensa usava IDs/datas deliberadamente simplificados, incompatíveis com a validação completa agora feita na reabertura: foi atualizada para UUID/ISO válidos, mantendo 500 itens, 400 pendentes/100 comprados, persistência e limites de renderização. O teste de backup foi atualizado para aguardar a prévia e conferir/aceitar a nova confirmação v1 antes de restaurar, mantendo todas as asserções de preservação. Não foram removidas proteções para passar testes.

A regressão de lista extensa renderizou inicialmente 10 de 400 cards, com 134 ms entre navegação e lista no Chrome desta máquina. A fixture de capacidade serializa/valida milhares de eventos e seu teste mais pesado levou cerca de 12,7 s com outras suítes concorrentes; isso é custo do teste, não latência de uso ou benchmark Android. Ainda é necessário medir memória e tempo de gravação em dispositivo perto da capacidade, pois a verificação transacional consulta o histórico completo limitado a 8 MiB.

Comandos Node e ferramentas sem instalação de dependências:

```powershell
node --require ./experiments/search-gateway/offline-loopback.cjs --experimental-strip-types --test experiments/search-gateway/gateway.test.mjs experiments/product-confidence/engine.test.mjs experiments/serpapi-poc/guards.test.cjs tests/*.test.mjs
npm run typecheck
npm run lint
```

As suítes `runtime`, `personal` e `readiness` do experimento Cloudflare foram executadas no workerd local com fixtures/provedores simulados; sem credencial real, conta, recurso remoto ou consulta SerpApi. Nenhum arquivo dos experimentos foi alterado. Mantido o **NO-GO da Fase 7.5**.

Os testes novos incluem migração idempotente, snapshot bruto verificado, falhas pré/durante/pós-COMMIT, journal legado reconciliado, criação/edição/limpeza de preço, separação de ofertas/PIX/cupom/variantes, tombstones, clock rollback, anulação append-only, duplicação, dois escritores SQLite, resposta COMMIT incerta, cancelamento, capacidade, fotos compartilhadas e backups v1/v2. Há término real de subprocesso Node durante transação WAL de preço/evento e durante DDL; reabertura comprova estado anterior íntegro. Isso não comprova fsync/power-loss no Android.

No Chrome, a suíte nova salva referência, registra observações comparáveis e double tap, edita preço, confere variação, anula sem alterar preço, cria oferta, usa sessão já carregada offline, exporta v2, cancela/restaura v1 com consentimento, recupera v2 integral pela cópia anterior, remove produto, consulta arquivo somente leitura e recarrega. Contextos novos de navegador, armazenamento separado do proprietário e bloqueio de rede externa na suíte nova/backup. Fixtures de lojas nos testes antigos não demonstram suporte real às lojas.

Ocorreram falhas preliminares de fixtures de capacidade/tempo, seletor web de rota empilhada e import de tipo duplicado durante edição; foram corrigidas antes das verificações finais. Nenhum teste foi desabilitado nem limite de segurança aumentado para obter sucesso. Após o endurecimento final de condições, histórico, Onde comprar, backup e phase61 foram repetidos no código final.

## Arquivos e revisão

- Domínio: `src/domain/price-history.ts`.
- Dados: `history-schema.ts`, `current-database.ts`, `price-history-store.ts`, `history-notifications.ts`, inicialização/snapshot/repositório/use-products.
- Backup: format/database/service/recovery e tela de backup.
- UI: PriceHistory, rotas history/removed e history/[id], detalhes, captura no formulário/importação/ofertas, entrada de históricos removidos em Configurações.
- Testes: `tests/helpers/history-fixture.mjs`, `tests/price-history.test.mjs`, `tests/ui/price-history.cjs` e confirmação adicional no teste web de backup e UUIDs/datas reais na fixture da lista extensa.
- Documentação: este relatório, README e capturas sintéticas selecionadas. Assets de identidade, dependências, importador de rede, EAS, package, versão 1.0.0 e versionCode 6 permanecem preservados.

O PR #8 acumula fases anteriores. Recomenda-se revisão por blocos (migração/contrato → captura/transações → backup/recuperação → interface/evidências), usando os commits desta fase; nenhuma divisão de branch, rebase, reescrita ou merge foi feita. PR #5 e main permanecem separados.

## Commits da fase

- `3490c64` — implementação coordenada de histórico, migração v6, backup e interface.
- `b48d6c5` — 54 testes Node novos, nova suíte web e adaptação das regressões ao contrato v6/v2.
- A documentação e as cinco capturas reais acompanham um commit documental separado na mesma branch, com autoria DanielSln.

## Checklist Android futuro — somente ambiente isolado

1. Nova autorização antes de qualquer build/instalação. Não usar Expo Go do proprietário para testar a migração. Manter APK v6 estável e catálogo real intactos.
2. Em emulador/perfil Android isolado, criar catálogo sintético v5 com fotos compartilhadas, tema, categorias, notas, ofertas, comprados e tombstones. Exportar/copiá-lo para outro local seguro.
3. Atualizar esse ambiente sem desinstalação; conferir backup pré-v6 e histórico vazio, IDs e dados preservados. Reabrir e repetir inicialização. Não abrir v6 com código antigo.
4. Testar novos preços/referências/ofertas, limpar preço, alterações sem preço, séries de vendedor/variante/unidade/pagamento distintos, PIX/cupom, clock rollback, double tap e anulações.
5. Exportar v2 por SAF, copiar, verificar e restaurar offline com fotos/notas/tema/histórico. Testar v1: cancelar, negar confirmação, confirmar com cópia v2 e recuperá-la depois.
6. Somente dados sintéticos: interrupção, arquivo corrompido, falta de espaço, concorrência e recuperação de journal. Conferir cópias preservadas e falha fechada; sem remoção manual do catálogo real.
7. Claro/escuro/automático, telas estreitas, fonte Android ampliada, leitor de tela, teclado e rolagem. Confirmar acesso aos contextos e ausência de sobreposição.
8. Registrar resultados separadamente de testes locais. Migrações históricas v4→v5, v5→v6 e backup nativo continuam **sem aprovação física** nesta entrega.

Referências oficiais consultadas para APIs existentes: [Expo SQLite SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) e [Expo Crypto SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/). Sem novas dependências, integrações, autenticação obrigatória ou serviços. Fase 12.0 não iniciada.
