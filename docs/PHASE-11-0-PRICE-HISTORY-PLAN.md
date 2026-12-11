# Fase 11.0 — Plano de histórico de preços

29/11/2026, America/Sao_Paulo. Base auditada: `a1fc2ce6a5cbb13250a715e2b56f1f3d5cc63299`, branch `feature/android-preview-splash`, PR #8 aberto/em rascunho, sem conflitos ou merge na consulta inicial.

**Decisão: MIGRAÇÃO NECESSÁRIA — AGUARDANDO AUTORIZAÇÃO.** Recomenda-se SQLite v6 com eventos persistentes e evolução explícita do backup para formato v2. **Nenhuma dessas mudanças foi implementada.** Esta entrega é exclusivamente documental.

## 1. Diagnóstico verificável

| Fonte examinada | O que existe / consequência |
| --- | --- |
| [migrations.ts](../src/data/migrations.ts) | SQLite v5: somente categories, products, product_offers e app_settings. Sem tabela de eventos/versões de preços. Código atual recusa banco acima de v5; não abrir futuro v6 com código v5. |
| [repository.ts](../src/data/repository.ts), save | INSERT de um produto ou UPDATE do mesmo id, substituindo price_cents e updated_at. Preço anterior não é preservado. |
| Mesmo arquivo, saveOffer | UPDATE do mesmo id substitui price_cents, condição, loja, URL, recorded_at e updated_at. created_at sobrevive, mas não identifica quando o preço atual passou a valer. |
| saveImage/savePersonalNotes/setStatus | Também alteram updated_at sem mudança de preço. Essa coluna **não é um evento de preço**. |
| remove/removeOffer | Tombstone preserva a última linha. Não conserva os estados anteriores nem todas as observações que antecederam a exclusão. |
| [product-form.tsx](../src/components/product-form.tsx) | Converte preço digitado para centavos e salva estado atual. Texto de evidência de importação pode ser conservado, mas não é uma sequência íntegra e tipada de eventos. |
| [offer-editor.tsx](../src/components/offer-editor.tsx) | Captura manual/por link e informações atuais da oferta; origem por link não equivale a verificação independente. |
| [offer-details.ts](../src/domain/offer-details.ts) | Envelope opcional no campo condition, limitado a 1.000 caracteres: texto, frete, disponibilidade e origem atual. Não contém histórico e pode ser substituído na edição. |
| [offer-comparison.ts](../src/domain/offer-comparison.ts) | Ordena/classifica estados atuais comuns/condicionais/indisponíveis. Várias lojas não constituem uma série temporal do mesmo anúncio. |
| [backup/format.ts](../src/backup/format.ts) | Formato 1, schemaVersion 5, catálogo com chaves exatas categories/products/offers/settings. Não aceita tabela/chave histórica adicional. |
| [backup/database.ts](../src/backup/database.ts) | Snapshot e comparação canônica incluem somente essas tabelas/colunas e exigem v5. Restauração substitui o catálogo de forma transacional. |
| [backup/service.ts](../src/backup/service.ts), [recovery.ts](../src/backup/recovery.ts) | Cópia anterior e journal com hashes canônicos dos estados anterior/esperado. Não contemplam eventos novos: evoluir tudo em conjunto antes de migrar. |
| package.json e módulos locais | Nenhuma biblioteca gráfica declarada; react-native-svg, victory-native, react-native-chart-kit e recharts não foram encontradas. Views/textos/disclosures e temas existentes podem sustentar lista acessível sem dependências novas. |

### Demonstração isolada executada

Usamos o mesmo migrate/repository/snapshotCatalog com **SQLite real do Node em memória**, UUIDs e datas sintéticos; nenhum banco/backup do proprietário foi aberto.

1. Criar produto com referência R$ 100,00 e editar para R$ 80,00: permanece **uma linha**, somente 8.000 centavos.
2. Editar somente a nota em outro instante: updated_at avança, preço permanece 8.000.
3. Criar oferta a R$ 90,00 e editar para R$ 70,00: permanece **uma linha**; recorded_at é substituído, created_at permanece.
4. Remover oferta: snapshot ainda contém essa linha como excluída, com somente 7.000 centavos. O preço 9.000 não pode ser recuperado da linha.
5. Tabelas confirmadas: app_settings/categories/product_offers/products. Catálogo exportável tem somente categories/products/offers/settings; esquema permanece v5.

Asserções aprovadas; evidência sintética sanitizada em `.expo/phase110/audit.json`, ignorada pelo Git. Isso comprova sobrescrita do estado, **não um histórico oculto**. WAL, arquivos pré-migração e cópias de recuperação não são um ledger de observações; não extrairemos preços de arquivos privados ou tentaremos reconstruí-los.

## 2. Alternativas A e B

| Critério | A — sem migração | B — eventos persistentes, recomendada |
| --- | --- | --- |
| Dados verdadeiros disponíveis | Última referência e último estado de cada oferta; tombstones. Não existe histórico de alterações. | Eventos a partir de ações futuras explícitas, com snapshot do contexto e origem. |
| Correção | Pode mostrar **estado salvo atual**, já coberto pelo Onde comprar. Não suporta gráfico de evolução ou variação histórica verdadeira. | Valores em centavos, instante de registro e sequência; não inventa passado. |
| Reinício | Preserva apenas o último estado, como hoje. | Série/eventos persistem no mesmo SQLite offline. |
| Vários vendedores | Linhas atuais separadas; não interpretar datas de lojas diferentes como trajetória de preço. | Séries distintas por oferta/loja/contexto, separadas da referência do desejo. |
| Backup | V1 preserva o estado atual; inexiste histórico para carregar. | Necessita exportar/importar eventos, séries, correções e vínculos. Backup v1 sozinho é insuficiente. |
| Complexidade | Baixa, porém não entrega o objetivo; adicionar outra visão do mesmo estado seria redundante. | Moderada: migração, serviço transacional, agrupamento, UI, backup e recuperação coordenados. |
| Segurança/recuperação | Mantém proteções atuais; não resolve perda de valores anteriores. | Estado atual e evento na mesma transação; cópia anterior completa e recuperação abrangem histórico. Exige testes novos. |
| Offline/custos | Funciona localmente; custo obrigatório zero. | Também local, sem servidor/login/API; sem custo recorrente e sem nova dependência proposta. |

**Alternativa A não foi implementada como um “histórico limitado”: não há eventos históricos suficientes.** O Onde comprar já apresenta os dados que existem. Não criar gráfico com pontos de ofertas distintas, usar updated_at/created_at como data de preço nem fabricar uma sequência a partir de preço atual e desejado.

Também não armazenar uma lista crescente em notes/offer_details/condition/app_settings para evitar a migração: isso reaproveitaria campos com outra finalidade, criaria limites/edições destrutivas ocultos, romperia as validações do backup e não asseguraria integridade transacional/relacional. Nenhum desses atalhos foi aplicado.

## 3. Arquitetura B proposta — ainda não implementada

Migração aditiva v5→v6: conservar as tabelas existentes e acrescentar **price_series** e **price_events**, índices e restrições. Nomes/campos abaixo são proposta de contrato, não DDL executado. Sem novas bibliotecas, serviços, alertas ou consultas automáticas.

### Séries: separar coisas comparáveis

price_series:
- id UUID; product_id; escopo reference/offer; offer_id opcional.
- Contexto imutável: identidade/variante confirmada ou desconhecida, nome/URL/loja/vendedor como registrados, moeda BRL, unidade/quantidade/estado, condição de pagamento/elegibilidade.
- Chave de contexto canônica e versão desse contrato, sem eliminar parâmetros de identificação das URLs ou inferir equivalência entre lojas.
- Séries novas nascem somente na primeira ação de registro pertinente. Não é necessário preencher essas tabelas na migração.

price_events:
- id UUID; series_id; tipo; preço em centavos quando o tipo representar um preço; captured_at UTC explícito do relógio local; sequence monotônica por série.
- operation_id estável durante uma tentativa/repetição e event_index, com unicidade conjunta; identificação canônica do comando para rejeitar repetição do id com conteúdo diferente.
- Origem manual/link/unknown, distinguindo origem do dado da ação de adotá-lo. Link nunca significa validação independente/checkout confirmado. Legado desconhecido não é reclassificado por heurística.
- Snapshot das condições comerciais, disponibilidade e procedência pertinentes ao evento; sem depender de uma linha mutável para explicar um preço antigo.
- Referência opcional ao evento anulado/corrigido, quando aplicável; eventos de exclusão/contexto não criam um ponto de preço fictício.

Tipos iniciais propostos: preço registrado/alterado, referência removida (null), confirmação explícita do mesmo preço, oferta removida, produto removido e anulação de registro. Exigir valores inteiros e limites compatíveis com as validações atuais: referência pode aceitar zero explicitamente informado como hoje; ofertas continuam positivas. Null nunca vira zero no gráfico/estatísticas. Outros campos têm limites explícitos e validação antes da escrita/importação.

Não há campo existente que forneça identidade completa de variante. A implementação futura precisa de contexto explícito ao registrar e de confirmação quando nome/URL/loja/condições indicarem possível troca de identidade; não deduzir modelo exato a partir de texto insuficiente. Essa informação pode residir nas séries novas, sem reinterpretar silenciosamente produtos antigos.

### Regras de captura

| Ação futura | Regra proposta |
| --- | --- |
| Produto novo com referência preenchida | Evento inicial no instante do salvamento, com a origem/contexto capturados nesse fluxo. |
| Mudar preço de referência | Comparar estado persistido e gravar novo valor + evento na mesma transação. Não misturar com preço desejado. |
| Salvar nome/nota/imagem/categoria/status sem mudança de preço/contexto | Nenhum evento de preço. updated_at pode mudar sem gerar um ponto. |
| Oferta nova / mudar preço | Série da oferta e evento correspondente, sem atualizar referência do produto. |
| Importar preço | Registrar somente após adoção/salvamento explícito pelo usuário; nenhuma resposta assíncrona cria evento sozinha. |
| Repetir Salvar com o mesmo estado | Nenhum evento extra. Idempotência protege cliques concorrentes/retry. |
| Confirmar novamente um mesmo preço intencionalmente | Ação separada “Registrar preço atual”; novo evento, data atual e origem explícita. Não confundir com Salvar comum. |
| Limpar referência | Evento sem valor numérico, mantendo o passado; não desenhar zero ou preencher lacuna. |
| Mudar loja/vendedor/variante/condição comercial | Encerrar a continuidade comparável e iniciar outra série após confirmação; não ligar os pontos como se fossem o mesmo contexto. |
| Excluir oferta/produto | Tombstone atual e evento de remoção transacionais; preservar séries/eventos e snapshots. Sem cascade apagando histórico. |
| Restaurar backup ou migrar | Escrita de manutenção, **sem disparar novos eventos de observação**. Restaurar eventos originais exatamente; legado sem eventos fica vazio. |

**Migração sem backfill:** produtos/ofertas existentes começam sem histórico. Nenhum valor é datado retroativamente usando created_at/updated_at/recorded_at. Se o proprietário escolher registrar o preço atual de um item legado, a observação ocorre agora e indica a origem que realmente pode ser afirmada; não declara quando aquele preço surgiu no passado.

### Transações, concorrência e correções

- Um serviço de domínio coordena validação, leitura do estado, atualização e append dos eventos **na mesma transação SQLite**. Inventariar todos os caminhos de gravação de referência/oferta: formulário, Desejar/importação, editor de oferta e operações de exclusão. Nenhum caminho público de atualização pode pular o histórico.
- Reutilizar catalog-gate para manutenção/serialização; adicionar unicidade de operação e sequência no banco. Gate JavaScript sozinho não basta para múltiplas conexões: testar disputa real de escrita, rollback e SQLITE_BUSY com retry limitado usando o mesmo operation_id.
- Falha ao gravar evento deve desfazer a mudança de preço, e vice-versa. Se não for possível registrar integralmente, falhar de forma explícita; nunca “salvar sem histórico” silenciosamente.
- Não criar fila remota nem retry automático após reinício. Repetir uma mudança já confirmada com estado igual não cria observação extra; novo registro intencional do mesmo preço é nova ação identificada. Registrar duplicação/ordem com testes de fechamento após commit e antes de confirmação da UI.
- Eventos não são editados/apagados pelo repositório normal. Corrigir dado digitado errado exige anulação append-only com vínculo ao original; o valor original continua inspecionável como anulado. Um novo preço correto é registrado com data atual, sem fingir observação passada.
- Anular registro não muda automaticamente o preço atual; se necessário, o usuário deve alterá-lo explicitamente. Restauração completa é uma operação de manutenção excepcional que substitui conjuntos completos, com cópia de segurança e confirmação.
- Não prometer inviolabilidade do banco ou auditoria criptográfica: imutabilidade é a regra do aplicativo, não uma proteção contra quem controla seus arquivos.
- Horário vem do aparelho, sem fonte externa confiável. Empates/relógio retrocedendo usam sequence para ordem de registro; preservar o timestamp e sinalizar anomalia, sem inventar data. Suprimir gráfico temporal enganoso nesses casos e manter a lista. Não afirmar cronologia absoluta garantida offline.

## 4. Comparabilidade e estatísticas

- **Referência do desejo separada de preços por oferta/loja**; não usar uma como continuação da outra.
- Gráfico/variação entre eventos da mesma série: mesmo produto/variante, vendedor/anúncio, moeda, unidade e condição comercial/elegibilidade. PIX, cupom, PIX+cupom, comum e contexto desconhecido não formam uma série única por simples igualdade de valor.
- Cupom específico/requisitos/quantidade/estado diferentes quebram a comparabilidade, mesmo que o total coincida. Não inferir condições estruturadas de texto legado; exigir contexto ou deixar desconhecido. Metadados de consulta/data não devem ser confundidos com mudança de condição comercial.
- Frete permanece separado, como em Onde comprar. Não criar total entregue entre CEPs/métodos desconhecidos, nem calcular descontos de percentual de cupom.
- Indisponibilidade, null e registros anulados não entram automaticamente em menor/maior/variação de uma série comercial disponível; a lista conserva esses fatos com rótulo. Disponibilidade desconhecida é exibida como desconhecida, não confirmada.
- Menor/maior significam **preços realmente registrados nessa série**, não extremos do mercado. Origem manual/link permanece visível e pode ser filtrada; nunca aumenta o nível de confiança automaticamente.
- Variação absoluta/percentual somente com dois eventos válidos comparáveis. Base zero impede percentual, em vez de Infinity/0%; preço igual produz variação zero apenas quando houve duas observações reais. Um único ponto não prova estabilidade.

## 5. Evolução do backup — autorização conjunta obrigatória

Não é seguro adicionar eventos ao SQLite sem cobri-los em exportação, pré-estado, rollback e recuperação. O backup v1 rejeita schemaVersion 6 e chaves novas; os hashes atuais não incluem histórico.

**Recomendação: formato .wishbackup v2, separado e explicitamente versionado**, mantendo leitor v1 e evolução coordenada do armazenamento para SQLite v6. Arquivo ainda pode usar a mesma extensão, mas magic/versão/manifesto devem distinguir v1/v2 sem ambiguidade. Não escrever dados históricos escondidos em campos v1.

| Situação | Tratamento proposto |
| --- | --- |
| Exportar banco v6 | V2 obrigatório: catálogo, fotos, séries, eventos e correções completos. Nenhum modo v1 que descarte histórico silenciosamente. |
| Ler arquivo v1 existente | Validar pelo contrato v1 original, em memória/staging; mapear catálogo para banco v6 com séries/eventos vazios, sem fabricar observações. Banco vivo permanece v6: isso não é downgrade. |
| Restaurar v1 sobre catálogo v6 com eventos | Avisar que v1 não contém histórico e a substituição o retirará do catálogo ativo; exigir confirmação adicional e cópia anterior **v2** completa/verificada. Permitir cancelar sem alteração. Nenhuma mesclagem silenciosa. |
| Ler/restaurar v2 | Validar formato/schema, limites de bytes/contagens, tipos/centavos/datas, UUIDs, sequências, operação/event_index, FKs, contexto e vínculos de correção/remoção. Hashes abrangem todas as seções; SHA-256 continua integridade, não criptografia/autoria. |
| Código antigo v5 / backup v2 | Recusar de forma clara. Nunca reduzir user_version, apagar eventos nem induzir instalação de APK antiga para abrir v6. |
| Versão futura/desconhecida | Rejeitar antes de mutação, sem tentativa de interpretar parcialmente. |

O snapshot consistente deve ler as novas tabelas na mesma transação/WAL e fotos imutáveis. canonicalCatalog/assertCatalog, validação do manifesto, sumário, contagem de registros, cópia anterior, journal e reconciliação pós-reinício precisam incluir **séries e eventos**, inclusive de produtos/ofertas excluídos. Inserir pais antes dos filhos, remover dependentes primeiro e confirmar tudo na mesma transação; não disparar hooks de captura durante restauração.

Se houver journal v1 pendente, resolver com o fluxo v5 compatível **antes de migrar**. Não migrar um estado que já esteja em quarentena. Registrar/restaurar falhas de migração com snapshot v5 consistente e verificado antes da transação aditiva; não alterar o número de versão fora da transação. Queda de processo antes/depois do commit deve produzir estado v5 ou v6 completo. Sem downgrade automático como rollback após migração já concluída; recuperação assistida é distinta e exige decisão do proprietário.

Dimensionar contagens/tamanhos por seção com fixtures antes de codificar o contrato final v2. Proposta conserva limite global fechado, valida todas as seções antes de mutação e verifica espaço para staging + cópia anterior + dados novos. Não aumentar arbitrariamente os limites v1 ou prometer histórico infinito. Ao atingir capacidade, informar e recusar operação que não possa registrar/exportar integralmente, sem apagar eventos antigos para caber. Limites finais e estratégia de admissão precisam constar da revisão da implementação.

**Pré-condição de liberação física:** backup nativo atual segue sem validação no Android. Ensaios de migração/restauração devem usar catálogo sintético isolado. Não abrir código migrador v6 contra o catálogo real pelo Expo Go; não usar o único catálogo como laboratório. Validar SAF/cópia externa/recuperação antes de recomendar atualização real. A autorização de código não autoriza APK/EAS Build.

## 6. Interface proposta — não adicionada nesta fase

Detalhes → seção compacta e expansível **Histórico de preços**, mesma identidade azul-claro e temas claro/escuro/automático.

- Vazio: “Nenhum preço registrado no histórico. Os próximos registros aparecerão aqui.” Sem marcador criado a partir do preço atual. Ação futura “Registrar preço atual” exige confirmação/contexto.
- Uma observação: lista com valor, condição, origem e data de registro; sem gráfico de tendência/percentual.
- Duas ou mais observações comparáveis: resumo último/menor/maior salvo, delta válido e gráfico opcional; lista cronológica sempre acessível como representação principal.
- Filtros simples Referência / Loja ou oferta; condição/origem quando úteis. Séries distintas não são conectadas por uma única linha. Removidas podem ser incluídas para consulta, com rótulo explícito.
- Para produto excluído, consulta do histórico preservado requer rota/repositório próprios de leitura de tombstones; o get atual não o expõe. Planejar acesso read-only a registros removidos sem ressuscitar produto nem abrir edição normal.
- Correções/anulações e trocas de contexto são indicadas na lista; não escondidas para produzir um gráfico “limpo”. Preço registrado não é preço disponível agora.
- Sem biblioteca gráfica nova. Primeira entrega pode ser somente lista/estatísticas e um gráfico leve opcional com Views existentes após prova de acessibilidade/desempenho. Se houver necessidade real de pacote nativo/SVG, solicitar autorização separada; não foi instalado nem adotado.

## 7. Matriz de testes a preparar após autorização

| Cenário | Aceite |
| --- | --- |
| Legado sem histórico / migração | Zero eventos, preços/IDs/fotos/ofertas/notas/tema intactos, v6 apenas após sucesso. |
| Produto novo sem preço / um preço / vários | Sem ponto para null; um evento por ação efetiva; quantidade/valores/data corretos. |
| Referência editada / nota ou imagem editada | Novo evento só no preço/contexto pertinente; referência e ofertas não se contaminam. |
| Oferta comum/PIX/cupom/PIX+cupom | Contexto/origem preservados; agrupamento e variação sem misturar condições. |
| Várias lojas/ofertas/vendedores | Identidades e séries próprias, sem trajetória fictícia juntando lojas. |
| Variante/kit/medida/condições alteradas | Confirmação e série nova quando necessário; eventos anteriores imutáveis. |
| Mesmo valor | Salvar comum não duplica; confirmação intencional cria observação nova; delta zero somente entre registros reais. |
| Datas iguais / relógio retrocedendo / fuso | Ordem determinística por sequência, datas explícitas e tratamento visível de anomalia. |
| Centavos / null / zero / inválidos | Validadores por tipo/escopo, sem arredondamento monetário incorreto, divisão por zero ou parcela como total. |
| Dois cliques / duas conexões / retry | Operação idempotente, chave única/ordem estável; estado e evento nunca parcialmente confirmados. |
| Falha entre UPDATE e INSERT de evento | Rollback de ambos; nenhum novo preço sem histórico nem evento de operação falha. |
| Processo encerrado / reinício | Estado anterior ou confirmado integral, inclusive após commit sem confirmação visual. |
| Oferta/produto removido | Tombstone + evento corretos; histórico permanece exportável/consultável em modo leitura. |
| Anulação/correção | Registro original retido, vínculo validado, estatísticas efetivas corretas; sem falsificar data passada. |
| Backup v2 round-trip | Igualdade canônica de todo o catálogo/séries/eventos/fotos, inclusive tombstones e correções. |
| V1 antigo em v6 | Confirmação da ausência de histórico, safety v2 verificada, sem downgrade/backfill. Cancelamento preserva tudo. |
| Journal/arquivo corrupto, versão futura, falta de espaço | Falha fechada, cópia anterior preservada, nenhum descarte parcial de eventos. |
| Limites/concorrência com backup | Exportação consistente e UI responsiva, sem perder eventos ou apagar para liberar espaço. |
| UI/temas/offline | Lista acessível, sem dados fictícios, 320 px/fontes ampliadas, claro/escuro/automático, estado vazio e rede desligada. |

Executar o conjunto de regressões existente, novos testes Node/SQLite, workerd local preservado, suítes web, TypeScript, ESLint, Doctor e exports locais durante a futura implementação. Validar fisicamente em ambiente isolado antes de recomendar migração no aparelho real. Não declarar estes cenários futuros aprovados agora.

## 8. O que foi executado nesta entrega

- Auditoria somente leitura de esquema, gravações, UI, bibliotecas, formato, rollback e journal.
- Demonstração com asserções em SQLite real **em memória**, sem produção e sem esquema novo.
- TypeScript e ESLint reexecutados: **aprovados, exit 0**.
- Revisão da mudança documental e estado Git/PR.

Nenhum código de produção ou teste executável versionado foi alterado. As 508 aprovações e 18 suítes web da Fase 10.0 são evidência anterior, **não uma nova execução desta fase documental**; não há implementação nova a submeter a regressões de interface/runtime. Testes de migração/histórico/backup v2 são somente o plano acima e não foram executados. Não houve Doctor/export/Android físico novos nesta fase.

## 9. Autorizações e bloqueios

Para implementar B, solicitar autorização explícita e conjunta para:

1. Migração aditiva **SQLite v5→v6**, com snapshot prévio validado e ensaios isolados.
2. Evolução para **.wishbackup v2** e adaptação de snapshot, canonicalização, restauração, cópia anterior/journal e recuperação, preservando leitura de backups v1 conforme as regras acima.
3. Serviço transacional de eventos, metadados/contextos, regras de captura/correção e UI propostas, com testes e sem dependências novas.

Essas autorizações **não foram dadas por este pedido de planejamento**. Não começar a migração nem adaptar silenciosamente o formato. Se limites, contexto de referência ou recuperação exigirem outra decisão durante implementação, apresentar antes de sair do contrato aprovado.

Somente este documento será publicado com autoria DanielSln na branch existente. PR #8 permanece em rascunho, sem merge. Manter 1.0.0 / versionCode 6, SQLite v5 e backup v1 atuais. APK v7 continua adiada; sem EAS Build/APK, dependências, serviços, login, alertas, main, PR #5, cobranças ou alteração do NO-GO do gateway.

**MIGRAÇÃO NECESSÁRIA — AGUARDANDO AUTORIZAÇÃO. Nenhum histórico artificial foi implementado.**
