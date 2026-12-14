# Histórico de Versões — BookCollection

## v16 (2026-12-14)
### Novas Funcionalidades
- A página principal mostra a editora de cada livro junto ao título/autor, nas vistas de grelha e lista.

### Correções
- Substituído o indicador de estado de leitura pela editora; livros sem essa informação mostram Sem editora.

### Ficheiros Criados / Modificados
- Modificado: `index.html`, `js/app.js`, `sw.js`, `tests/sync.test.mjs`, `.agent/historico.md`

## v15 (2026-12-14)
### Novas Funcionalidades
- Seleção de várias fotografias da galeria e adição sucessiva de fotografias da câmara ao mesmo scan.
- Lista de miniaturas com remoção individual, limpeza e estado de análise por fotografia.
- Análise sequencial com progresso e lista conjunta de livros, identificados pela fotografia de origem.

### Correções
- Falhas numa fotografia não descartam os resultados das outras; a repetição processa apenas as fotografias que falharam.
- Novas fotografias são adicionadas à lista sem substituir as anteriores ou repetir análises já concluídas.
- Fotografias concluídas e resultados libertados após guardar os livros; fotografias pendentes ou com erro são mantidas para análise posterior.

### Ficheiros Criados / Modificados
- Criado: `tests/scan.test.mjs`
- Modificado: `index.html`, `js/app.js`, `css/styles.css`, `sw.js`, `tests/sync.test.mjs`, `.agent/historico.md`

## v14 (2026-12-14)
### Novas Funcionalidades
- Ordenação visível na página principal, com título, autor, editora, estante, ano, avaliação, páginas e datas de adição/alteração.
- Preferência de ordenação guardada neste dispositivo e restaurada ao abrir a app.

### Correções
- Ordenação alfabética portuguesa com números em ordem natural e campos desconhecidos no fim.
- Separadas as datas de adição e alteração; desempates resolvidos pelo título.

### Ficheiros Criados / Modificados
- Criado: `js/services/bookSortService.js`, `tests/sort.test.mjs`
- Modificado: `index.html`, `js/app.js`, `css/styles.css`, `sw.js`, `tests/sync.test.mjs`, `.agent/historico.md`

## v13 (2026-12-14)
### Novas Funcionalidades
- Resumo com indicadores de leitura, favoritos, autores, editoras, páginas e avaliação média.
- Distribuições por autor, editora, estante, estado de leitura, avaliação, dimensão, década e idioma.
- Filtros combináveis por autor/editora/estante/estado e favoritos, incluindo seleção ao tocar nas barras.
- Completude dos dados (capa, ISBN, autor, editora, páginas e ano) e últimas adições à coleção.

### Correções
- Médias calculadas apenas com páginas/avaliações válidas e campos ausentes identificados explicitamente.
- Agrupamento de autores/editoras/estantes ignora diferenças de espaços e maiúsculas.
- Datas de adição não são usadas para inferir datas de leitura; coautorias agrupadas como registadas.

### Ficheiros Criados / Modificados
- Criado: `js/services/statsService.js`, `tests/stats.test.mjs`
- Modificado: `index.html`, `js/app.js`, `css/styles.css`, `sw.js`, `tests/sync.test.mjs`, `.agent/historico.md`

## v12 (2026-12-14)
### Novas Funcionalidades
- Botão Exportar Excel (.xlsx) nas Definições, com toda a coleção guardada, independentemente dos filtros da estante.
- Uma coluna por campo do livro, incluindo campos adicionais de backups importados, e folha Campos com a correspondência dos nomes.
- Valores longos, incluindo imagens Base64, preservados integralmente por partes numa folha Valores longos.

### Correções
- ISBNs mantidos como texto para preservar zeros iniciais; textos que começam por = não são tratados como fórmulas.
- Exportação Excel disponível offline, sem bibliotecas externas ou serviços adicionais.

### Ficheiros Criados / Modificados
- Criado: `js/services/excelExportService.js`, `tests/excel.test.mjs`
- Modificado: `index.html`, `js/app.js`, `sw.js`, `tests/sync.test.mjs`, `.agent/historico.md`

## v11 (2026-12-14)
### Novas Funcionalidades
- N/A.

### Correções
- Removida a opção Escolher capa, incluindo a grelha, pesquisa específica de capas, estilos e testes associados.
- Mantidos o botão Wook, o campo URL da imagem, o carregamento de fotografias e a pesquisa geral de livros.

### Ficheiros Criados / Modificados
- Modificado: `index.html`, `js/app.js`, `js/services/bookLookupService.js`, `css/styles.css`, `sw.js`, `tests/cover.test.mjs`, `tests/sync.test.mjs`, `.agent/historico.md`

## v10 (2026-12-14)
### Novas Funcionalidades
- Botão Wook junto à capa do livro abre um novo separador com a pesquisa do título atual do formulário.

### Correções
- Títulos com acentos, espaços e caracteres especiais são codificados corretamente no link de pesquisa.
- Se o título estiver vazio, a app pede para o preencher antes de abrir a pesquisa.

### Ficheiros Criados / Modificados
- Modificado: `index.html`, `js/app.js`, `sw.js`, `tests/sync.test.mjs`, `.agent/historico.md`

## v9 (2026-12-14)
### Novas Funcionalidades
- Botão Escolher capa com pesquisa automática pelo título/autor e grelha de capas Google Books/Open Library.
- Selecionar uma capa de um livro existente guarda imediatamente apenas o URL e agenda a sincronização automática.
- Pesquisa ajustável por título, autor ou ISBN e identificação da edição/fonte junto das imagens.

### Correções
- A escolha de capa preserva os outros dados já guardados do livro e remove a imagem Base64 anterior.
- Resultados de pesquisas fechadas/anteriores são ignorados; imagens indisponíveis não podem ser selecionadas.
- Nos livros novos, a capa selecionada é aplicada ao formulário e gravada com o livro.

### Ficheiros Criados / Modificados
- Modificado: `index.html`, `js/app.js`, `js/services/bookLookupService.js`, `css/styles.css`, `sw.js`, `tests/cover.test.mjs`, `tests/sync.test.mjs`, `.agent/historico.md`

## v8 (2026-12-14)
### Novas Funcionalidades
- Campo identificado como URL da imagem da capa, com instruções para copiar o endereço da Wook ou de outro site.
- Capas por URL são guardadas como referência e sincronizadas com o livro, sem descarregar a imagem para Base64.

### Correções
- Alterar o URL ou escolher outra capa na pesquisa limpa a imagem Base64 anterior, que ocultava a nova capa.
- Carregar uma fotografia da capa remove o URL anterior.
- Validação de URLs HTTPS e indicação quando é colado um link da ficha Wook em vez do endereço da imagem.

### Ficheiros Criados / Modificados
- Criado: `tests/cover.test.mjs`
- Modificado: `index.html`, `js/app.js`, `sw.js`, `tests/sync.test.mjs`, `.agent/historico.md`

## v7 (2026-12-14)
### Novas Funcionalidades
- Ecrã de arranque que aguarda a sincronização inicial antes de mostrar e permitir editar a biblioteca.

### Correções
- Removido o atraso de 800 ms da sincronização inicial e a apresentação prematura de dados locais.
- Sem configuração, sem ligação ou com falha de sincronização, a app abre com os dados locais; mantém as novas tentativas automáticas.

### Ficheiros Criados / Modificados
- Modificado: `index.html`, `js/app.js`, `css/styles.css`, `sw.js`, `tests/sync.test.mjs`, `.agent/historico.md`

## v6 (2026-12-14)
### Novas Funcionalidades
- Sincronização automática após adicionar, editar, eliminar livros, guardar lotes e criar estantes.
- Receção de alterações ao abrir/regressar à app, recuperar a ligação e a cada 30 segundos enquanto visível.
- Botão para guardar a configuração e indicação de sincronização pendente ou concluída.

### Correções
- Registo persistente de eliminações para impedir que livros apagados reapareçam noutros dispositivos.
- Mesclagem antes do envio, incluindo nos botões manuais, e transação local que preserva edições durante pedidos de rede.
- Leitura do conteúdo completo de Gists truncados por conterem imagens grandes.
- Alterações offline preservadas e retomadas automaticamente com a app aberta.

### Ficheiros Criados / Modificados
- Criado: `tests/sync.test.mjs` (8 testes de mesclagem, sincronização e recuperação de falhas; executar com `node --test tests/sync.test.mjs`).
- Modificado: `js/services/dbService.js`, `js/services/gistSyncService.js`, `js/app.js`, `index.html`, `sw.js`, `.agent/historico.md`

## v5 (2026-12-14)
### Novas Funcionalidades
- Migração automática das definições Gemini antigas guardadas no navegador para `gemini-3.5-flash-lite`.

### Correções
- Modelos Gemini 1.5 e 2.0 guardados deixam de ser usados ao analisar imagens ou abrir/guardar definições.
- Normalização do prefixo `models/` para evitar URLs inválidos na API.
- Atualização da versão e da cache da PWA para v5.

### Ficheiros Criados / Modificados
- Modificado: `js/services/aiVisionService.js`, `js/app.js`, `index.html`, `sw.js`, `.agent/historico.md`

## v4 (2026-12-14)
### Novas Funcionalidades
- Descoberta dinâmica de modelos Gemini disponíveis (`listAvailableFlashModels`) caso os modelos configurados estejam em sobrecarga ou descontinuados.
- Atualização do modelo padrão Gemini para `gemini-3.5-flash-lite`.

### Correções
- Removidos modelos descontinuados (`gemini-2.0-flash` e `gemini-2.0-flash-lite`) da lista de fallback.

### Ficheiros Criados / Modificados
- Modificado: `js/services/aiVisionService.js`, `js/app.js`, `index.html`, `sw.js`, `.agent/historico.md`

## v3 (2026-12-14)
### Novas Funcionalidades
- Fallback automático entre modelos Gemini (`gemini-2.5-flash` → `gemini-2.0-flash` → `gemini-2.5-flash-lite` → `gemini-2.0-flash-lite`) quando ocorre sobrecarga temporária (`503` / `429` / `high demand`).

### Correções
- Evitada a falha imediata de leitura de lombadas em picos de procura no modelo principal do Gemini.

### Ficheiros Criados / Modificados
- Modificado: `js/services/aiVisionService.js`, `js/app.js`, `index.html`, `sw.js`, `.agent/historico.md`

## v2 (2026-12-14)
### Novas Funcionalidades
- Criação da PWA **BookCollection** responsiva (mobile-first e desktop) com ES Modules nativos e CSS Vanilla.
- **Leitura de Lombadas por Câmara / Galeria com IA (BYOK)**: suporte configurável para Google Gemini (`gemini-2.5-flash`) e OpenAI Vision (`gpt-4o-mini`), com compressão automática de imagem no browser e ecrã de revisão em lote antes de guardar.
- **Enriquecimento e Pesquisa Online**: integração com Google Books API e Open Library API para obtenção automática de capas, ISBN, ano, páginas e sinopse.
- **Persistência Offline**: base de dados IndexedDB (`bookCollectionDB`, v5) para livros, estantes, metadados e capas em Base64, além de Service Worker (`sw.js`) e `manifest.webmanifest`.
- **Estante, Filtros e Estatísticas**: pesquisa, filtros por estado de leitura/estante/favoritos, vista grelha/lista, tema claro/escuro e painel de resumo.
- **Sincronização Cloud & Backup**: sincronização bidirecional com GitHub Gist privado e exportação/importação JSON.
- Servidor local de desenvolvimento em PowerShell (`server.ps1`).

### Correções
- Correção do nome da aplicação (`BookCollection`) e atualização do domínio para coleção de livros em `.agent/agent_rules.md`.

### Ficheiros Criados / Modificados
- Criado: `index.html`, `manifest.webmanifest`, `sw.js`, `server.ps1`
- Criado: `icons/icon.svg`, `css/styles.css`
- Criado: `js/app.js`, `js/services/dbService.js`, `js/services/aiVisionService.js`, `js/services/bookLookupService.js`, `js/services/gistSyncService.js`
- Modificado: `.agent/agent_rules.md`, `.agent/historico.md`

## v1 (2026-12-14)
### Novas Funcionalidades
- Inicialização do repositório e configuração base do projeto.
- Definição das diretrizes e regras do projeto em `.agent/agent_rules.md`.
- Criação do registo de histórico de versões em `.agent/historico.md`.

### Correções
- N/A (versão inicial).

### Ficheiros Criados / Modificados
- Criado: `.agent/agent_rules.md`
- Criado: `.agent/historico.md`
