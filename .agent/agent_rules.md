# Diretrizes e Regras do Projeto BookCollection

## 1. Informações Básicas e Alojamento
- **Nome da Aplicação**: BookCollection
- **Tipo de Projeto**: Progressive Web App (PWA) responsiva para gestão e catalogação de livros.
- **Repositório Git**: `https://github.com/vpnb2017-debug/book-collection.git`
- **Branch Principal**: `main`
- **Endereço Público (GitHub Pages)**: `https://vpnb2017-debug.github.io/book-collection/`
- **Execução Local (Desenvolvimento)**:
  - Servidor HTTP local em PowerShell (`.\server.ps1`) acessível em `http://localhost:8080`.
  - **ATENÇÃO**: Nunca abrir a app como ficheiro local (`file:///`), pois os navegadores bloqueiam módulos JS (`type="module"`) e Service Workers por regras de CORS.
- **Autenticação e Credenciais Git**:
  - As credenciais de autorização de escrita para publicar no Git devem estar guardadas localmente no ficheiro privado `.git/config` da máquina do programador (fora do histórico público do Git por motivos de segurança).


## 2. Regra de Versionamento por Publicação no Git
- **Incremento Obrigatório de Versão**:
  - Sempre que for efetuada uma nova publicação / commit no Git, a versão da app **DEVE ser incrementada** (ex: `v115` -> `v116`).
- **Locais a Atualizar em Cada Versão**:
  - `index.html`: Versão no `<title>` e no script de controlo de cache (`app_v`, `?v=XXX`).
  - `js/app.js`: Versão nos `import` dos serviços e na propriedade `version` da exportação para a Nuvem.
- **Motivo**: Garantir que o Service Worker da PWA invalida a cache anterior no navegador do utilizador e descarrega o código atualizado imediatamente.

## 3. Regra de Atualização do Histórico
- **OBRIGATÓRIO**: Sempre que uma nova versão for implementada (local ou publicada no Git), o ficheiro `.agent/historico.md` **DEVE ser atualizado** com:
  - Número da versão e data.
  - Lista de novas funcionalidades adicionadas.
  - Lista de correções efetuadas.
  - Lista de ficheiros criados e modificados.
- **Localização**: `.agent/historico.md` na raiz do projeto.
- **Formato**: Seguir o formato Markdown existente no ficheiro (secções por versão em ordem decrescente).

## 4. Arquitetura e Serviços de Dados
- **Armazenamento Local**: IndexedDB (`bookCollectionDB`, v5) para persistência offline e imagens em Base64.
- **Sincronização Cloud**: Sincronização bidirecional automática e manual via GitHub Gist privado.

## 5. Diretrizes Comportamentais do Agente
- Ler obrigatoriamente este ficheiro (`.agent/agent_rules.md`) no início de cada sessão.
- Garantir sempre o cumprimento estrito das regras de versão antes de fazer commits no repositório.
- **Atualizar obrigatoriamente o ficheiro `.agent/historico.md`** sempre que uma nova versão for implementada.
- Manter o código limpo, sem dependências desnecessárias de frameworks pesadas, utilizando ES Modules nativos e CSS Vanilla.
