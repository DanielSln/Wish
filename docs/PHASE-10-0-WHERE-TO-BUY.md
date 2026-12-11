# Fase 10.0 — Onde comprar

Implementação iniciada em 22/11/2026; retomada e encerramento em 29/11/2026. Base auditada: `be99988a759a41f9f926be72da44162cc83b1beb`, branch `feature/android-preview-splash`, PR #8 em rascunho. **Implementação e validação local; Android físico pendente.** A compilação da APK v7 foi **adiada por decisão do proprietário**. Mantidos 1.0.0, versionCode 6, Expo SDK 58 e SQLite v5. Nenhum EAS Build/APK, dependência nova ou serviço externo.

## Auditoria e reaproveitamento

| Existente | Decisão |
| --- | --- |
| `product_offers` v5 | Reutilizada sem migração. UUID, produto, loja, preço inteiro positivo, URL, condições, indicador condicional, datas e tombstone. |
| `repository.saveOffer/removeOffer/offers` | Preservadas operações parametrizadas; acrescentada rejeição de duplicação exata dentro do gate serializado existente. Nenhuma chamada a save do produto. |
| Ofertas nos detalhes | Já havia CRUD, confirmação da variante e separação comum/condicional. Evoluiu para Onde comprar; sem seção paralela redundante. |
| Importador | Reutilizado `importProduct`, `linkImportPlan`, política de hosts, mensagens de falha e seleção do preço final explícito. Sem ampliar hosts, timeouts, redirecionamentos ou contornar lojas. |
| Controle assíncrono | Reutilizado `ImportSession`: gerações, AbortSignal, cancelamento e invalidação ao salvar/desmontar. Os campos da oferta têm proteção própria de edição manual. |
| Variantes | `import-identity` já verifica coerência dos metadados com o link consultado. Comparação com o desejo acrescenta somente sinais literais conservadores; não importa motor experimental 7.x. |
| UI | `KeyboardDialog`, `Disclosure`, `ExpandableText`, botões/ícones e temas existentes. Chip recebeu opção disabled acessível, mantendo comportamento padrão anterior. |
| Backup v1 | `condition` já era texto opaco de até 1.000 caracteres. Dados novos usam esse campo sem alterar contêiner, manifesto, colunas ou versão do SQLite. |

A tabela exige preço positivo: **ofertas sem preço permanecem como rascunho editável**, com mensagem ao tentar salvar. Não criamos preço zero fictício, não cadastramos um valor desconhecido e não alteramos o esquema para permitir isso. O desejo original pode continuar sem preço, como antes.

## Experiência implementada

Nos detalhes, **Onde comprar → +** abre um editor único, por link ou manual. O preço de referência, nome, imagem, categoria, prioridade, notas e estado de compra do desejo original não são alterados.

- Lista compacta, agrupada em comuns, condicionadas, indisponíveis e informações a conferir.
- Melhor preço salvo refere-se **ao preço do produto entre ofertas comuns salvas**, sem somar frete. Não é preço de mercado/checkout garantido. Valores iguais mantêm ordenação determinística por data/id.
- Linha com preço/loja, frete informado ou desconhecido, condições expansíveis, Ver na loja, Editar e Remover. Dados adicionais mostram procedência, data do registro e disponibilidade informada/desconhecida.
- O frete só é exibido como grátis quando **0 foi informado explicitamente**. Campo vazio significa desconhecido. Não usamos frete para criar um suposto total comparável entre CEPs.
- Disponibilidade é informada pelo usuário, não consulta de estoque. Indisponível fica fora da classificação. A data exibida é **data do registro/edição**, não garantia de atualização pela loja.
- Ofertas removidas continuam tombstones para preservar a arquitetura existente; cancelamento da confirmação não remove nada.
- Consultas não são obrigatórias para salvar manualmente. Campos ficam acessíveis durante a consulta; links não suportados/bloqueados mantêm edição manual.

### Fluxo por link

1. Colar link público HTTPS; URLs compartilhadas com um único endereço são reconhecidas pelo leitor existente. Escolher **Buscar oferta pelo link**. Não há busca automática no mercado.
2. Quando a página disponibilizar evidência, preencher loja, preço final explícito e condições. `importPriceSummary` reutiliza a seleção de preço comum, PIX, cupom e PIX+cupom já implementada; não calcula percentuais presumidos.
3. Campos que o usuário tocou não são sobrescritos pela resposta. Trocar o link cancela/invalida a geração anterior, limpa dados automáticos anteriores, frete/estoque herdados de outra loja e conserva campos editados manualmente; exige nova confirmação do produto/variante.
4. Cancelar a consulta conserva o formulário. Cancelar/fechar o editor invalida callbacks. Salvar invalida a consulta antes de persistir; resposta antiga não reabre editor nem altera desejo/oferta salva.
5. Conferir modelo, variante, kit e estado. Se houver incompatibilidade explícita, o aviso aparece e Salvar fica indisponível; corrigir link/condições. Ausência de conflito **não é comprovação de identidade**.
6. Preencher preço total ausente e confirmar. Falha de validação/gravação mantém o rascunho para nova tentativa. Dois cliques no mesmo ciclo são bloqueados; repetição idêntica persistida também é rejeitada.

Não há importação de frete/estoque por inferência. O importador atual não expõe evidência inequívoca desses campos — um dos avisos combina indisponibilidade com outra variante. Eles continuam desconhecidos até informação explícita manual. Preço não confirmado continua vazio; a classificação não inventa valores.

## Comparação e identidade conservadoras

- Valores comuns válidos ordenados em centavos; preços nulos/zero/inválidos/excluídos não recebem destaque.
- `conditional=1` ou menção conservadora a PIX, cupom, boleto, cashback, assinatura/clube etc. separa a oferta. A interface mantém esse indicador visível quando o texto contém uma condição.
- Texto que apresenta parcela sem total explícito é rejeitado em novo cadastro/edição; registros legados ambíguos são exibidos para conferência, fora da classificação. Não multiplicamos parcelas nem deduzimos um preço integral.
- Cupons percentuais sem final explícito não geram novo preço. Quando o usuário informa total manual, permanece um registro de conferência pessoal.
- Disponibilidade negativa, metadados inválidos/futuros ou condição com variante explicitamente conflitante excluem a oferta da classificação comum, sem reescrever/apagar o registro.
- Sinais de variante: capacidade/medida com a mesma unidade, modelo/geração literal, cores explícitas, acessórios ou kits apresentados em lugar do produto. Numerais romanos/arábicos equivalentes são normalizados. Ambiguidade de múltiplas medidas não é usada para declarar correspondência.
- Essas regras são **heurísticas limitadas**, não identificação universal por GTIN/ASIN ou equivalência entre lojas. Tamanho de roupa, revisões, regiões, estado/usado, kits complexos e descrições insuficientes ainda dependem de conferência humana. Um falso conflito pode exigir corrigir o texto/link; não há botão para ignorar automaticamente a evidência.
- Nomes legíveis reconhecidos por hostname exato/subdomínio: Amazon/a.co, Mercado Livre, KaBuM!, Shopee, AliExpress, Magalu, Casas Bahia e Youcom. Domínio parecido com sufixo malicioso não é reconhecido. Nome manual é preservado, inclusive vendedor de marketplace.
- Reconhecimento do nome é apenas apresentação: não autoriza consulta automática. Qualquer loja pública HTTPS válida pode ter oferta manual, mantendo as restrições contra credenciais, rede local e portas não padrão.
- Sem logos baixados, marcas copiadas, ofertas fictícias ou ações de pesquisa externa inexistentes em produção.

## Persistência e compatibilidade do backup

`src/domain/offer-details.ts` é um codec pequeno, sem I/O. Condição manual simples permanece texto legado. Quando há frete, disponibilidade ou origem por link, serializamos:

```text
[wish-offer:v1]{"text":"PIX + cupom final explícito","shipping":1500,"availability":"available","source":"link"}
```

- `shipping`: centavos ou null; `availability`: unknown/available/unavailable; `source`: manual/link. Origem por link não significa preço automaticamente verificado; continua conferência pessoal, mesmo após ajustes manuais.
- Limite continua **1.000 caracteres para todo o campo**, incluindo envelope. Não truncamos condições/evidências para forçar salvamento; o usuário recebe erro e pode resumir. Texto manual legado de 1.000 caracteres continua editável quando não exige envelope adicional.
- JSON usa chaves/tipos/valores estritos. Conteúdo inválido ou versão futura fica fora da classificação. Texto literal que começa com prefixo reservado é envelopado como texto, sem execução de código.
- `recorded_at`/updated_at seguem o comportamento existente em edição explícita. Nenhuma migração, alteração silenciosa de preço antigo ou histórico novo foi criada.
- `.wishbackup` **continua formato 1/SQLite v5**. Exporta/restaura condition literalmente; testes verificam igualdade canônica de todos os dados e fotos junto das ofertas novas/legadas. Código do backup não foi modificado.
- Backups antigos continuam aceitos. Versões antigas do aplicativo que não conhecem o codec podem mostrar o envelope como texto de condições; para exibir os novos campos, usar código desta fase ou posterior. Não instalar APK antiga como teste de restauração.

Deduplicação compara produto, URL canônica sem retirar parâmetros/fragmentos, loja normalizada, preço, indicador condicional e conteúdo comercial/frete/disponibilidade; desconsidera apenas a origem manual/link. Dentro da conexão coordenada, consultas e gravações são serializadas. Não há índice novo, deduplicação retroativa ou fusão de anúncios de vendedores/variantes diferentes. URLs diferentes por tracking podem continuar como registros distintos; preferir editar o registro existente.

## Offline e arquitetura futura

CRUD, comparação e leitura das ofertas salvas funcionam com SQLite local, sem login/internet. Consulta de metadados e abertura de loja exigem conexão; essas operações não são necessárias para consultar o catálogo. Nenhum servidor, job de atualização, histórico de preço, alerta, assinatura, gateway, SerpApi ou Supabase foi integrado. O codec/comparador estão separados da UI/repositório para evoluções futuras autorizadas; não foi criada infraestrutura experimental adicional.

## Validação executada

Somente produtos/lojas/imagens/bancos sintéticos. Nenhum catálogo real acessado. Testes de lojas usam fixtures interceptadas; **não demonstram compatibilidade com a loja real**.

| Verificação | Resultado |
| --- | --- |
| Node/SQLite + confiança/gateway/guards | **403/403**: 372 anteriores + 31 novos |
| workerd runtime / personal / readiness | **46/46 + 37/37 + 22/22**, apenas runtime local/fixtures |
| Total automatizado Node/runtime | **508/508**, incluindo as 477 regressões anteriores |
| Suítes web anteriores | **17/17**, incluindo backup e os 72 cenários geométricos da navegação |
| Onde comprar, nova suíte Chrome | **1/1**; total web **18/18** |
| Regressões de ofertas após ajustes finais | phase61 e phase65 reexecutadas/aprovadas |
| TypeScript e ESLint | Aprovados; sem avisos de lint |
| Expo Doctor | **19/20**, dez divergências de versão na consulta de 29/11, sem atualizar pacotes |
| Exports locais web e Android/Hermes/source map | Aprovados; não são APK/EAS Build |
| Gateway experimental | Auditoria mantém **NO_GO**, sem integração |

Novos testes Node: ordenação/empates, preços ausentes/inválidos, frete desconhecido/zero, condições PIX/cupons/boleto/cashback, parcela sem total, indisponíveis, codec legado/limites/versão futura, nomes de lojas/lookalikes, conflitos de modelo/capacidade/cor/acessório/kit, gerações equivalentes, reutilização do controle assíncrono, salvamentos concorrentes duplicados, edição sem alterar produto e backup v1 com ofertas novas/legadas. O último cenário garante igualdade integral do catálogo após restauração e SQLite v5 preservado.

Chrome novo: manual/por link, campos disponíveis durante consulta, edição manual preservada, link cancelado/trocado e resposta atrasada, variante importada/manual incompatível, preço ausente não salvo, duplicação persistida e dois cliques consecutivos no mesmo ciclo, frete/estoque informado, condicionais separadas, preço de referência intacto, edição/exclusão offline, confirmação/cancelamento de remoção, persistência após reload, temas claro/escuro seguindo sistema, 320 px e texto CSS ampliado. Não é teste de teclado/fontScale/TalkBack no Android.

Falhas preliminares foram corrigidas, sem desativar asserções: escape de regex no teste novo; mensagem de erro duplicada; teste aguardava troca do título para Salvando em vez do fechamento real; botão ainda não refletia conflito manual embora o handler já impedisse salvar. As execuções finais aprovadas incluem essas correções. Um teste anterior teve o seletor Ver oferta atualizado para **Ver na loja**, mantendo as verificações de abertura/URL/CRUD.

Doctor em 29/11/2026: expo 58.0.25 (esperado ~58.1.0), expo-web-browser 58.0.8 (~58.1.0), @expo/ui 58.0.28 (~58.0.30), expo-crypto 58.0.8 (~58.0.9), expo-file-system 58.0.13 (~58.0.15), expo-glass-effect 58.0.5 (~58.0.6), expo-image 58.0.18 (~58.0.19), expo-router 58.0.31 (~58.0.33), expo-splash-screen 58.0.14 (~58.0.15), expo-sqlite 58.0.17 (~58.0.18). Em 22/11 havia seis divergências; as recomendações oficiais mudaram durante a pausa. Nenhum upgrade ou supressão foi feito.

Retomada de 29/11: reexecutados Node/SQLite, runtime local, TypeScript/ESLint, nova suíte Onde comprar, regressões phase61/phase65/backup, Doctor e exports. As 17 suítes web completas foram executadas antes da pausa; as quatro suítes ligadas ao ajuste final foram repetidas na retomada. Ao trocar o link, frete e estoque herdados são limpos; escolhas editadas manualmente são preservadas, com regressão no navegador. O lint inicialmente falhou porque faltava um arquivo da instalação local de eslint-plugin-react 7.37.5. Foi restaurado apenas esse arquivo, do pacote oficial com SHA-512 idêntico ao lockfile; sem npm install, novos pacotes ou mudanças de package/lockfile, e o lint completo passou sem desativar regras.

Comandos: mesmos testes Node/SQLite/laboratórios documentados na Fase 9.0, com `tests/*.test.mjs`; os três testes workerd foram executados sequencialmente com `offline-loopback.cjs`. `npm run typecheck`, `npm run lint`, Expo Doctor já em cache e CLI Expo existente `export --platform web` / `export --platform android --source-maps --max-workers 2`. Servidores somente localhost; Playwright e Chrome já instalados. Sem instalação de ferramentas novas. O source map Android final da retomada contém 1.408 fontes, zero fontes dos experimentos e zero marcadores de credenciais SerpApi/gateway. Saídas em `.expo/phase100/`, ignoradas, além das capturas sintéticas selecionadas abaixo.

## Capturas reais

Chrome local, 320×740, catálogo sintético. Telas com rolagem; não são mockups nem Android físico.

![Onde comprar — claro](evidence/phase-10-0/where-to-buy-light.png)
![Onde comprar — escuro](evidence/phase-10-0/where-to-buy-dark.png)
![Condicionadas e indisponíveis separadas](evidence/phase-10-0/conditional-offers-dark.png)
![Fonte ampliada](evidence/phase-10-0/where-to-buy-dark-scaled.png)
![Aviso de variante](evidence/phase-10-0/offer-variant-warning.png)

## Arquivos e publicação

- `src/domain/offer-details.ts`: codec compatível e sinais de condições/parcelamento.
- `src/domain/offer-comparison.ts`: classificação/ordenação, nomes de lojas e sinais de incompatibilidade.
- `src/components/offer-editor.tsx`: editor manual/por link com estado assíncrono protegido.
- `src/components/product-offers.tsx`: seção Onde comprar e ações reutilizadas.
- `src/components/ui.tsx`: estado disabled opcional/acessível do Chip.
- `src/domain/offers.ts`, `src/data/repository.ts`: validação e deduplicação coordenada.
- `tests/where-to-buy.test.mjs`, `tests/ui/where-to-buy.cjs`, regressões de offers/backup e phase61.
- README/roadmap, este relatório e capturas selecionadas.

Commits na branch existente, autoria DanielSln: `f5ebb164b584776b5e23549b725b6fdcff1c3b0b` (implementação), `fec9616a58a49b5c107079f01d2e0e4da0ee457d` (testes), e o commit documental que contém este relatório. PR #8 permanece em rascunho/sem merge. app.json/eas.json, package/lockfile, SQLite/migrações, código do backup, políticas do importador e experimentos 7.x preservados. Sem alteração em main ou PR #5.

## Checklist futuro Android — sem build nesta fase

- [ ] Atualização somente após autorização e conferência do artefato/assinatura; preservar o catálogo e não desinstalar.
- [ ] Criar desejo sintético em mais de uma categoria, adicionar ofertas comuns/PIX/cupom e conferir menor preço salvo/empates/separação.
- [ ] Conferir preço total, frete desconhecido/zero/informado, estoque desconhecido/indisponível e data de registro; não confundir com checkout/estoque atual.
- [ ] Colar links de lojas reconhecidas e desconhecidas, conferir fallback manual, cancelar/trocar durante consulta, editar campos antes da resposta e salvar com toques consecutivos.
- [ ] Confirmar aviso/bloqueio de modelo/capacidade/cor/kit incompatível; não assumir que ausência de aviso valida identidade.
- [ ] Editar/remover/cancelar, voltar aos detalhes e reabrir app; nome/imagem/categoria/prioridade/preço de referência/notas/comprados devem permanecer intactos.
- [ ] Modo avião: consultar, editar e remover oferta sintética; conferir persistência. Abrir loja/importar precisa de rede.
- [ ] Testar teclado, rolagem, tela pequena, fontes nativas ampliadas, TalkBack e temas claro/escuro/automático.
- [ ] Backup físico continua pendente: primeiro exportar e guardar cópia segura do catálogo, testes destrutivos **somente com dados sintéticos isolados**, conforme Fase 9.1. Incluir ofertas comuns/condicionadas, frete, disponibilidade e origem por link no round-trip.

**A APK v7 permanece adiada por decisão do proprietário.** Não alterar versionCode 6 nem compilar sem nova autorização. Não iniciar Fase 11.0 automaticamente. Gateway permanece NO-GO.
