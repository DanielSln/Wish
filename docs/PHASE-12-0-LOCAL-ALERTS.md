# Fase 12.0 — Alertas locais de preços: auditoria e proposta

**Atualização:** o proprietário autorizou expressamente a implementação conjunta na Fase 12.1. [Implementação, contratos e validação local](PHASE-12-1-LOCAL-ALERTS.md). O diagnóstico abaixo é o registro histórico anterior à autorização.

29/11/2026, America/Sao_Paulo. Base auditada: `80b57649b1e787b063b5e871dfdc0787fcc54bc4`, branch `feature/android-preview-splash`. PR #8 aberto/em rascunho e sem merge na entrega anterior; estado conferido novamente nesta etapa. **B. NOVA MIGRAÇÃO NECESSÁRIA — AGUARDANDO AUTORIZAÇÃO.**

Não foram implementados alertas, tela de alertas, avaliador, migração v7 ou backup v3. O pedido autoriza a auditoria e exige autorização específica antes de novo armazenamento. Esta entrega documenta a alteração mínima coordenada proposta; código de produção, SQLite v6, backup v2 e versionCode 6 permanecem inalterados. A APK instalada v6 continua sem as Fases 9–11. Nenhum catálogo do proprietário foi aberto.

## 1. Evidências da auditoria

| Componente existente | Evidência / implicação |
| --- | --- |
| `src/domain/product.ts`, `src/components/product-form.tsx`, `src/data/migrations.ts` | `desired_price_cents` é o preço desejado editável, preservado no backup. Não há consentimento de alerta, escopo, condição autorizada, estado ativo ou deduplicação. Não é um preço-alvo de alerta. |
| `src/data/current-database.ts`, `history-schema.ts` | Inicialização atual termina em SQLite v6; esquema acrescenta apenas `price_series` e `price_events`. Banco futuro é recusado. Migração já possui snapshot bruto e portátil verificados, journal prévio e transação sem backfill. |
| `src/data/price-history-store.ts`, `src/domain/price-history.ts` | Referências e ofertas separadas; contexto de vendedor/variante/unidade/pagamento; origem manual/link/desconhecida; ordem determinística, anulação append-only, encerramentos/tombstones e captura transacional. Eventos não são estado de assinatura de alertas nem prova de preço/estoque atual. |
| `src/domain/offer-comparison.ts` | `compareOffers` separa comuns, condicionais, indisponíveis e em revisão. Rejeita valores inválidos, exclusões, parcelas isoladas e conflitos explícitos de variante. A ausência de conflito não verifica identidade. É reutilizável como primeira classificação, não como prova de disponibilidade na loja. |
| `src/domain/offer-details.ts` | Envelope atual guarda texto, frete nullable, disponibilidade e origem manual/link. `null` não é frete zero. Condições PIX/cupons/assinatura/cashback etc. não podem acionar um alerta comum por mero valor menor. Não há campos persistentes para política de alerta. |
| `src/backup/format.ts` | Contratos fechados v1/schema5 e v2/schema6. `Catalog` v2 tem categories/products/offers/settings/series/events; campos e tipos exatos, limites e hashes canônicos. Preferências exportadas aceitam somente `appearance`. Um campo de alerta novo não será preservado por este contrato. |
| `src/backup/database.ts`, `service.ts`, `recovery.ts` | Snapshot, substituição, journal 1/2, rollback e recuperação comparam as tabelas do contrato atual. Uma chave arbitrária em `app_settings` ficaria fora da cópia portátil/restauração; não serve como atalho. |
| `src/components/price-history.tsx`, `product-offers.tsx`, `disclosure.tsx`, `keyboard-dialog.tsx`, `ui.tsx` | Lista compacta, disclosures, diálogo com teclado, validação, botões e temas já existem. A interface é viável sem biblioteca nova, depois de aprovado o armazenamento. Não haverá botão que prometa função indisponível nesta entrega. |

### Por que não implementar sem nova migração

Um alerta precisa persistir ao menos alvo, ativação, escolha de referência/ofertas, condições permitidas e reconhecimento do resultado já apresentado. Nenhuma entidade atual tem esse contrato. Reinterpretar `desired_price_cents` violaria a exigência de consentimento e não resolveria os demais estados. Usar notes, personal_notes, condition, offer_details, price_events ou um JSON improvisado em app_settings alteraria sua finalidade ou perderia dados no backup.

Um cálculo transitório sem assinatura persistente também não atende: esqueceria desativação e repetiria avisos ao reiniciar. Não foi entregue como “alerta simplificado”. A existência de SQLite local não elimina a necessidade de versionar seu esquema e contrato portátil.

### Demonstração executada em SQLite sintético

Além da leitura do código, uma fixture SQLite v6 real do Node foi criada e descartada nesta sessão. Confirmou seis tabelas (app_settings, categories, price_events, price_series, product_offers, products), preço desejado de teste preservado e catálogo portátil com as seis chaves exatas atuais. Acrescentar uma chave alerts ao catálogo foi rejeitado pelo validador.

Uma chave artificial de diagnóstico em app_settings, somente nessa fixture descartável, não entrou no snapshot portátil e permaneceu local após replaceCatalog: portanto não seria exportada nem restaurada, podendo ficar indevidamente associada ao catálogo substituído. Isso demonstra por que esse atalho não satisfaz o contrato. Nenhuma chave de alerta foi criada em produção; o resultado local está em .expo/phase120/persistence-audit.json, ignorado pelo Git. Essa demonstração é auditoria de persistência, não teste de funcionalidade de alertas.

## 2. Alteração proposta — NÃO EXECUTADA

Solicitar autorização **conjunta** para SQLite **v6→v7** aditivo e `.wishbackup` **v2→v3**, preservando leitores v1/v2. Os números são proposta, não configuração atual. Manter versão 1.0.0, versionCode 6, package e dependências.

### Duas tabelas novas

| Tabela proposta | Responsabilidade e campos conceituais |
| --- | --- |
| `price_alerts` | UUID, product_id FK, um alerta por desejo, target_cents inteiro positivo, enabled, source (`offers` padrão ou `reference` escolhido explicitamente), permissões comuns/PIX/cupom/PIX+cupom/outra condição, regra de frete, revision, timestamps UTC e deleted_at. Regras/enums fechados e CHECKs; sem reutilizar preços desejados. |
| `price_alert_state` | alert_id FK/PK, versão da regra de avaliação, revision avaliada, resultado atual, oferta/série/evento responsável quando existente, impressão digital semântica do candidato atual, última impressão digital apresentada/reconhecida e estado pendente de apresentação, timestamps e sinal de reconciliação silenciosa após restauração quando necessário. Sem snapshots ilimitados de mensagens. |

O desenho é conceitual: DDL, enumerações finais e serialização devem ser revisados e testados na implementação autorizada. Uma linha de estado por alerta mantém capacidade limitada e não cria histórico paralelo de preços. IDs referenciam produtos/ofertas/eventos existentes sem excluir seus tombstones. Uma oferta removida invalida a elegibilidade; não apaga o registro anterior do alerta.

Proposta de capacidade: no máximo 10.000 configurações e 10.000 estados, inclusive tombstones, e 4 MiB serializados para o bloco completo. Quantidades devem caber nos limites globais já existentes (10.000 produtos, catálogo completo limitado a 16 MiB, arquivo 128 MiB, 512 fotos). Os limites são simultâneos: base, histórico e alertas não poderão atingir todos os seus máximos individuais se isso exceder 16 MiB; valerá o primeiro limite atingido. Mesmo arrays novos vazios podem exigir pequena margem em catálogo já no limite, a ser comprovada antes do DDL. Antes de fixar o contrato v3, preencher limites com dados válidos e medir tamanho/tempo; recusar transação que não caiba, sem expurgo silencioso. Estes limites **não foram implementados nem validados**. Se o limite global exigir outra decisão, interromper antes de aumentá-lo.

### Ativação explícita

Nenhum alerta será criado na migração. O preço desejado permanece intocado e não é importado como alvo. Detalhes → configurar alerta exige informar e confirmar o alvo; editar preço desejado continua operação separada. Fonte ofertas como padrão; referência apenas após escolha explícita. Permissões condicionais começam desativadas, com condição resumida visível antes de ativá-las. Produtos comprados/removidos ficam suspensos na avaliação, sem apagar configuração; retorno a pendente reconcilia sem repetir resultado já reconhecido.

### Transação e reconciliação

A futura captura de preço/oferta e avaliação do alerta afetado devem usar o mesmo gate/escritor/transação ou uma marca persistente de reconciliação gravada atomicamente com a alteração, nunca apenas callback em memória. Anular evento, remover oferta/produto, alterar disponibilidade/condição e editar/desativar alerta também invalidam o resultado. Registrar novamente um preço reavalia, sem implicar novo aviso para valor/condição idênticos.

Na abertura, após recuperar journal e validar catálogo, reconciliar os alertas ativos com estado **atual** local antes de apresentá-los. Usar revisão otimista da configuração e identidade da operação para concorrência; resultado de uma revisão antiga não pode reativar alerta desativado. Preço e alerta não devem divergir em falha/COMMIT incerto. Mantêm-se falha fechada e cópias verificadas.

## 3. Avaliação e proteção contra conclusões falsas

1. Consultar produto vivo/pendente e alerta ativo; escolher apenas a fonte autorizada. Não usar preço desejado como preço observado.
2. Para ofertas, reutilizar `compareOffers` como filtro inicial. Removidos, indisponíveis, valor ausente/inválido, metadados malformados, parcelas isoladas e variante explicitamente conflitante são inelegíveis. Disponibilidade desconhecida deve aparecer como desconhecida, nunca “em estoque”.
3. Exigir contexto comercial suficiente para a política habilitada. Ausência de conflito não confirma vendedor/modelo/unidade; dados legados ou com identidade/condição desconhecida exigirão confirmação pessoal explícita por registro atual antes de elegibilidade automática. Essa confirmação já pode ser feita pelo fluxo existente de Registrar preço atual; não gerar evento escondido ao criar o alvo.
4. Vincular observação à oferta/referência atual pelo ID, valor e contexto correspondente. Usar a ordem de registro, não `updated_at` como observação de preço. Conferir anulações e encerramentos. Se a observação pertinente mais recente foi anulada, não procurar um evento antigo conveniente para disparar: aguardar novo registro válido. Alteração de vendedor/variante/URL/condição que invalide a evidência exige nova confirmação. Nunca derivar disponibilidade atual de histórico antigo.
5. Referência só entra se escolhida e confirmada como observação local atual com condição compatível. Não representa uma oferta comprável por si só; a ação é abrir o desejo, e link de loja só existe se houver URL válida salva.
6. Comum só atende permissão comum. PIX, cupom, PIX+cupom e outras condições precisam de permissão específica e condições identificadas. Não calcular desconto, cupom, parcelas ou checkout. Caso classificador textual e metadados divirjam, manter em revisão, não assumir comum.
7. Comparar centavos inteiros por `valor <= alvo` (igual também atinge). Padrão proposto: **preço do produto sem frete**, rotulado assim; frete desconhecido é mostrado à parte. Se o usuário escolher limite com frete, exigir frete conhecido e somar somente valores explícitos, sem alterar o preço original. Valores condicionais continuam separados. A interface não anunciará “melhor preço da internet”.
8. Selecionar o melhor candidato apenas entre registros locais elegíveis da política, com desempate determinístico. Mostrar a oferta responsável, origem manual/por link sem verificação independente, data do registro e condição; abrir o endereço salvo, sem consulta de validação remota.

A confirmação proposta é pessoal e não independente. O objetivo é avisar **“um preço salvo atende ao seu alvo”**, nunca “a loja baixou o preço”. Não há TTL arbitrário que torne um valor recente automaticamente confiável. Mudança de relógio não deve rearmar o aviso.

### Estados e deduplicação propostos

| Estado | Apresentação / transição |
| --- | --- |
| Ativo, sem atingir | Há candidato elegível acima do alvo. |
| Atingido | Candidato atual elegível igual/abaixo do alvo, com condição e procedência visíveis. |
| Desativado | Mantém alvo e reconhecimento, sem avaliação notificável. |
| Sem oferta elegível | Não inventar preço zero nem usar referência implicitamente. |
| Evidência invalidada | Oferta anterior removida/indisponível, variante/conteúdo alterado ou observação anulada; resultado atingido deixa de valer. |
| Suspenso | Desejo comprado/removido ou configuração incompatível. |

A impressão digital deve considerar revisão da política, ID da fonte, valor, vendedor/variante/unidade, condição, frete quando aplicável e disponibilidade informada; não usar só horário de abertura nem novo event_id para repetir o mesmo preço. Persistir o reconhecimento junto à avaliação. Reabrir ou registrar valor idêntico não repete aviso. Mesmo candidato já reconhecido não deve ser reapresentado apenas porque deixou de ser elegível e retornou sem mudança semântica. Configuração explicitamente editada cria nova revisão e mostra o novo resultado sem spam de mensagens.

Não prometer entrega exatamente uma vez de um toast: há janela de falha entre COMMIT e desenho da tela. Preferir item persistente de alerta com reconhecimento transacional, sem toast repetido automático; só ações deliberadas do usuário reconhecem o item. Uma falha pode deixar um item ainda não reconhecido visível após reinício, não gerar cópias. Restauração não deve reproduzir notificações antigas.

## 4. Backup, recuperação e migração propostos

- Antes da migração: reconciliar journal v2, validar v6 inteiro, gerar/verificar snapshot SQLite v6 e backup portátil v2 completo; confirmar capacidade do futuro formato antes de alterar esquema.
- Transação v6→v7 cria tabelas/índices vazios e atualiza user_version somente com sucesso. Sem alertas retroativos, alteração de preço desejado ou observações artificiais; preservar todas as tabelas/fotos/preferências e cópias anteriores. Repetição idempotente.
- Exportação v7 deve ser v3 completa, incluindo configurações, estados, reconhecimentos, histórico e tombstones. Não oferecer v2 que descarte alertas.
- Leitores v1/v2 mantidos; importação em v7 avisa perda de configurações/estados não contidos no arquivo e exige confirmação adicional com cópia v3 completa/verificada antes da substituição. v2 conserva o histórico contido; v1 continua sem histórico. Não converter preços desejados nem executar downgrade.
- Formato futuro/incompatível/corrompido falha antes de alterar catálogo. Canonicalização, SHA-256, enums, limites, FKs, revisões e fingerprints devem ser validados conjuntamente.
- Journal v3, snapshots, assertCatalog, substituição, rollback e recuperação após reinício devem abranger **todas** as tabelas novas; não marcar catálogo íntegro comparando apenas preços. Sem liberação de escrita quando cópia/estado não puderem ser confirmados.
- Recuperação/restauração conserva reconhecimento e reconcilia silenciosamente candidatos locais antes de mostrar o estado, sem repetir avisos arquivados. Revisão de regra desconhecida falha fechada. Esse comportamento precisa fazer parte persistente do contrato v3, não de uma variável em memória.
- Fotos anteriores/compartilhadas continuam intocadas. SHA-256 é integridade, não criptografia nem autenticação. Sem conta, rede, serviço remoto ou login obrigatório.

Não é seguro aprovar só a tabela de alvo sem a evolução conjunta do backup/recuperação. **Aguardar autorização para o conjunto SQLite v7 + backup v3 + avaliação/interface/testes.**

## 5. Interface planejada — não implementada

Usar Disclosure/KeyboardDialog, controles e temas existentes. Nos detalhes, seção compacta com alvo, ativo/desativado, fonte, permissões e regra de frete. Lista local de alertas com estado, alvo, melhor oferta elegível e ações abrir desejo/loja. Sem nova aba obrigatória, ícone de função indisponível ou dependência nova.

Texto permanente curto: “Preços salvos por você. Sem atualização automática; confirme condições na loja.” Desconhecidos ficam explícitos. Alertas só são avaliados com o app em execução/abertura; sem push, monitoramento, tarefa externa periódica ou aviso garantido com app fechado. Capturas da Fase 11.1 representam somente o histórico existente; não são mockups nem evidência de uma interface de alertas.

## 6. Matriz de aceite futura — não executada para alertas

| Grupo | Cenários obrigatórios |
| --- | --- |
| Alvo | Abaixo, igual, acima; centavos/limites; preço ausente; alvo independente do desejado. |
| Política | Comum, PIX, cupom/PIX+cupom explicitamente permitidos, termo ausente/conflitante, parcela isolada, desconto não calculado. |
| Identidade | Vendedor, variante, unidade/kit, geração, cor e anúncio incompatíveis; legado sem confirmação; sem misturar séries. |
| Estado atual | Oferta removida/indisponível, produto comprado/removido, evento anulado/encerrado/substituído, frete desconhecido versus zero conhecido. |
| Ações | Criar/editar/desativar alvo, registrar referência opt-in, criar/editar oferta, repetir preço atual sem duplicar aviso. |
| Persistência | Reabrir offline, reconhecimento, troca de relógio, escrita concorrente, revisão obsoleta, falha de COMMIT/rollback e retomada. |
| Backup | v3 completo, v1/v2 com confirmação/cópia v3, cancelamento, corrupção, capacidade, falta de espaço, interrupção, fotos e recuperação anterior. |
| UI | Claro/escuro/automático, 320 px, fonte ampliada, leitor de tela/teclado/ações, oferta responsável e avisos de procedência. |

Executar esses casos somente após implementar o contrato autorizado, com SQLite sintético e fixtures web. Testes físicos de migração/SAF/backup continuam pendentes; não usar catálogo real nem Expo Go do proprietário para migrar durante desenvolvimento.

## 7. Verificações desta entrega documental

Estas verificações foram reexecutadas nesta sessão sobre o código **v6 existente**, sem alterações. Não comprovam alertas, que não existem ainda; a matriz da seção 6 permanece planejada e não executada.

| Verificação | Resultado desta sessão |
| --- | --- |
| Node/SQLite/domínio e laboratórios Node | **457/457**, zero falhas/skips/cancelamentos. |
| workerd local: runtime / personal / readiness | **46/46 + 37/37 + 22/22**; total geral **562/562**. Ferramentas já instaladas, provedores sintéticos e saída remota bloqueada. |
| Web Chrome | **19/19** suítes anteriores, contextos novos e catálogos sintéticos; nenhum perfil do proprietário reutilizado. |
| TypeScript / ESLint | Aprovados, sem erros/avisos de lint. |
| Expo Doctor 1.21.8 já disponível | **19/20**, pelas 10 divergências de versões conhecidas; sem upgrades, instalações ou supressões. |
| Export local web / Android Hermes + map | Aprovados; não são APK/EAS Build. |
| Isolamento do bundle Android | 1.416 fontes no map; nenhum módulo experiments/ e nenhuma referência aos padrões de chave/endpoint SerpApi/gateway pesquisados. Auditoria direcionada, não prova universal de ausência de segredos. |
| Demonstração SQLite da seção 1 | Confirma ausência de contrato persistente/portátil de alertas; separada da contagem de testes. |
| Alertas / interface de alertas / Android físico | **Não implementados/não testados**; sem APK ou acesso ao catálogo real. |

As 19 suítes web: navigation, import-flow, smart-details, store-readiness, expandable-description, phase61, phase62, phase63, phase63-images, phase64, phase65, phase65-cards, tab-labels, phase80, phase80-list, promotions, backup, where-to-buy e price-history. Elas cobrem a interface atual, temas, texto ampliado CSS, 320 px, persistência, histórico, ofertas e backup. CSS/Chrome não equivale a fonte, teclado, SAF ou dispositivo Android. Não foram produzidas capturas de alertas inexistentes.

Doctor: expo 58.0.25 (~58.1.0 esperado), expo-web-browser 58.0.8 (~58.1.0), @expo/ui 58.0.28 (~58.0.30), expo-crypto 58.0.8 (~58.0.9), expo-file-system 58.0.13 (~58.0.15), expo-glass-effect 58.0.5 (~58.0.6), expo-image 58.0.18 (~58.0.19), expo-router 58.0.31 (~58.0.33), expo-splash-screen 58.0.14 (~58.0.15) e expo-sqlite 58.0.17 (~58.0.18). Nenhuma correção de pacote foi executada.

Comandos: Node --experimental-strip-types --test sobre tests/*.test.mjs e os testes gateway/confidence/SerpApi guards, com o preloader offline-loopback existente; build.mjs do laboratório (normal/personal), seguido das suítes runtime.test.mjs, personal.test.mjs e readiness.test.mjs em workerd local; npm run typecheck; npm run lint; expo-doctor do cache existente; export --platform web e export --platform android --source-maps --max-workers 2, em diretórios ignorados. Web usou Playwright e Chrome já disponíveis, WISH_TEST_URL=http://127.0.0.1:8140 e servidor --web --localhost, sem túnel, encerrado ao fim.

Logs/resultados locais em .expo/phase120/ são ignorados e não publicados. Nenhum teste foi desabilitado ou alterado para obter os resultados; não houve mudanças de código/tests nesta etapa.

## 8. Escopo publicado e decisão

Somente este relatório foi preparado para o commit documental desta etapa. Sem alteração de produção, esquema, backup, preferências, dependências, package, versionName 1.0.0 ou versionCode 6; sem APK/EAS Build, instalação, consultas a lojas/SerpApi, recursos Cloudflare/Supabase, cobrança ou dados reais. Os laboratórios 7.x são usados somente para regressões locais e mantêm o parecer **NO-GO**. main e PR #5 preservados; PR #8 em rascunho, sem merge/rebase.

**Decisão B: nova migração necessária.** A autorização pendente é específica para implementar SQLite v7 e backup v3 conjuntamente, sem backfill/conversão automática do preço desejado, com estados/deduplicação de alertas, recuperação, interface e testes. Nenhuma dessas alterações foi executada. Não iniciar outra fase nem build automaticamente.
