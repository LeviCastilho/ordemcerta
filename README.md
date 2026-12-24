# OrdemCerta

Ordem de serviço para oficina mecânica: o cliente aprova o orçamento por um link, e cada pessoa da equipe vê só o que precisa.

![Painel do OrdemCerta na visão do dono, com indicadores e a lista de ordens](docs/painel.webp)

> Projeto de portfólio. A Oficina Quatro Vias, a equipe e os clientes são fictícios.

**Quer testar?** Os e-mails e senhas de cada perfil estão em [Contas de demonstração](#contas-de-demonstração).

## O problema

Quando o orçamento é aprovado por áudio ou telefone, dias depois ninguém lembra o que foi combinado. O cliente liga para saber se o carro ficou pronto, e o mecânico não tem certeza do que foi autorizado.

No OrdemCerta, a aprovação tem nome, data, hora e os itens exatos. Depois dela, nada muda sem o cliente aprovar de novo.

## O que ele faz

**No painel da oficina**

- Busca rápida por placa, nome ou telefone, em qualquer tela.
- Cadastro de clientes e veículos, com placa antiga ou Mercosul.
- Ordem com relato do cliente, diagnóstico, mecânico, peças, mão de obra e descontos.
- Orçamento em PDF e em versão para impressão.
- Fotos de antes, durante e depois do serviço. O balcão escolhe quais o cliente vê.
- Histórico de quem mudou o status e os itens, e quando.
- Para o dono: ordens abertas, aguardando aprovação, prontas para retirada e faturamento do mês.

**Na página do cliente, sem criar conta**

- Andamento do serviço, itens, total e fotos liberadas.
- Aprovar ou recusar o orçamento digitando o nome.

![Página do cliente depois da resposta, com o carimbo que traz nome, data e hora da aprovação](docs/cliente.webp)

## Quem vê o quê

O sistema segue o talão de papel em quatro vias: cada cargo tem a sua cor e a sua parte da informação.

|                               | Dono (amarela) | Atendente (azul) | Mecânico (rosa) | Cliente (branca) |
| ----------------------------- | -------------- | ---------------- | --------------- | ---------------- |
| Ordens                        | todas          | todas            | só as dele      | só a do link     |
| Preços e total                | sim            | sim              | não             | sim              |
| Custo interno e margem        | sim            | não              | não             | não              |
| Contato do cliente            | sim            | sim              | não             | não              |
| Fotos                         | todas          | todas            | das ordens dele | só as liberadas  |
| Aprovar o orçamento           | não            | não              | não             | sim              |
| Indicadores, equipe e oficina | sim            | não              | não             | não              |

**Quem aplica essa tabela é a API, não a tela.** O atendente não recebe custo escondido: o campo não existe na resposta dele. O mecânico não recebe valor nenhum, nem no histórico, e a ordem de outro mecânico responde "não encontrada". Se o atendente mandar um custo direto para a API, ele é ignorado.

## Stack

| Parte             | Tecnologias                                                           |
| ----------------- | --------------------------------------------------------------------- |
| Site (`apps/web`) | React 19, TypeScript, Vite, Tailwind CSS, TanStack Query              |
| API (`apps/api`)  | Node, Express 5, Zod, JWT em cookie httpOnly, Argon2id, Sharp, PDFKit |
| Banco             | MySQL 8.4 com Prisma 7                                                |
| Testes            | Vitest, Supertest e Testing Library                                   |

## Como rodar

Você precisa de Node 22.22 ou mais novo e de Docker, usado só para o MySQL.

```bash
npm install
cp .env.example .env
```

Preencha o `JWT_SECRET` no `.env`. O próprio arquivo traz o comando que gera um valor. Depois:

```bash
npm run db:up        # sobe o MySQL
npm run db:migrate   # cria as tabelas
npm run db:seed      # monta a oficina de demonstração
npm run dev          # API e site juntos
```

- Painel: <http://localhost:5177/entrar>
- Página do cliente: o `db:seed` mostra no terminal o link de um orçamento que está esperando resposta.

### Contas de demonstração

| Perfil    | E-mail                   | Senha (só demonstração)  |
| --------- | ------------------------ | ------------------------ |
| Dono      | `dono@demo.example`      | `demo-dono-oficina`      |
| Atendente | `atendente@demo.example` | `demo-atendente-oficina` |
| Mecânico  | `mecanico@demo.example`  | `demo-mecanico-oficina`  |

A tela de login tem um botão para entrar em cada uma. Ele só aparece quando a conta existe no banco, então uma instalação de verdade, sem o `db:seed`, não mostra nenhum.

Essas contas não podem trocar e-mail nem senha, e não podem mudar o WhatsApp da oficina. A regra está na API, não só na tela. Rita Falcão e Beto Camargo existem para haver ordens de mais mecânicos: a senha deles não é conhecida.

### Resetar a demonstração

```bash
npm run demo:reset
```

Apaga tudo, inclusive as fotos enviadas, recria a oficina em volta da data de hoje e mostra um link novo para a página do cliente. O comando se recusa a rodar com `NODE_ENV=production` ou quando o banco não está na própria máquina.

Rodar `npm run db:seed` de novo não apaga nem duplica nada.

### Testes e verificações

```bash
npm test            # precisa do MySQL no ar
npm run lint
npm run typecheck
npm run build
```

Os testes da API usam um banco próprio (`ordemcerta_test`) e nunca encostam no de desenvolvimento.

### Variáveis de ambiente

| Variável              | Para que serve                             | Padrão             |
| --------------------- | ------------------------------------------ | ------------------ |
| `DATABASE_URL`        | Conexão com o MySQL                        | obrigatória        |
| `JWT_SECRET`          | Assina a sessão, com 32 caracteres ou mais | obrigatória        |
| `WEB_ORIGIN`          | Endereço do site, o único liberado no CORS | obrigatória        |
| `API_PORT`            | Porta da API                               | `4003`             |
| `TRUST_PROXY`         | Quantos proxies existem na frente da API   | `0`                |
| `UPLOAD_DIR`          | Pasta das fotos, completa ou com `~/`      | `apps/api/uploads` |
| `MIGRATE_ON_START`    | Com `true`, cria as tabelas ao iniciar     | desligado          |
| `DEMO`                | Com `true`, recria a demonstração todo dia | desligado          |
| `PORT`                | Porta dada pela hospedagem                 | `API_PORT`         |
| `SHADOW_DATABASE_URL` | Banco auxiliar para criar migrations novas | só em dev          |

## Arquitetura

```
      apps/web                             apps/api                       guarda em

página do cliente ──► /api/public ────┐
                                      ├──► orders.ts ──► trava a ordem,  ──► MySQL
painel ─────────────► /api, com ──────┘    │             confere e grava
                      sessão               │
                                           ├── status.ts   quem leva de um status a outro
                                           ├── money.ts    a conta do total e da margem
                                           ├── present.ts  o que cada cargo recebe
                                           └── photos.ts ──► storage.ts ──► pasta ou S3
```

- [`orders.ts`](apps/api/src/orders.ts) é o único lugar que muda uma ordem. O painel e a página do cliente chamam as mesmas funções.
- [`status.ts`](apps/api/src/status.ts) é uma tabela: de cada status, para onde dá para ir e quem pode levar. O que não está nela é recusado, e a tela só desenha os botões que a API liberou.
- [`present.ts`](apps/api/src/present.ts) monta a resposta de cada cargo, campo por campo.
- [`storage.ts`](apps/api/src/storage.ts) tem três funções: guardar, ler e apagar. Trocar a pasta local por um serviço compatível com S3 é escrever outra versão delas.
- O site importa da API só os tipos das respostas e os formatadores de texto. Mudar uma resposta sem ajustar a tela quebra o `typecheck`.

## O link do cliente

O cliente não tem conta, então o link é a chave. Estas são as regras dele:

1. **O endereço não dá para adivinhar.** São 256 bits aleatórios, sem o número da ordem. Há limite de consultas por minuto, e endereço errado responde "não existe".
2. **O banco guarda só o hash.** Quem tiver acesso ao banco não consegue abrir a página de ninguém. Por isso o painel mostra o link uma vez, na hora em que ele é criado.
3. **Vale um por vez, com prazo.** Gerar outro desativa o anterior na hora. Também dá para só desativar.
4. **Só o cliente aprova.** Nenhum cargo da oficina tem esse botão. No balcão, basta abrir o link e entregar o aparelho para o cliente responder.
5. **Ele aprova o que está lendo.** Cada mudança nos itens sobe a versão do orçamento, e a resposta leva a versão da tela. Se a oficina mudou algo no meio, a API recusa e a página mostra o orçamento novo.
6. **A resposta vale uma vez.** Fica gravada com nome, data, hora e total. Dois toques ao mesmo tempo viram uma aprovação só.
7. **Aprovado, os itens travam.** Para mudar, a ordem volta para "aguardando aprovação" e a resposta anterior deixa de valer.

As regras 5, 6 e 7 dependem de uma trava: toda mudança começa com `SELECT ... FOR UPDATE` na ordem e confere tudo de novo com a trava na mão. A transação usa `READ COMMITTED`, porque no padrão do MySQL quem esperou na fila continuaria vendo a ordem como ela era antes. Os testes disparam aprovações simultâneas, e aprovação contra mudança de preço, em um MySQL de verdade.

## Outras decisões técnicas

- **Dinheiro em centavos e quantidade em centésimos.** Só números inteiros, do banco até a tela. O total sai do servidor, e o arredondamento acontece uma vez por item.
- **A foto enviada nunca é guardada como veio.** A API confere os primeiros bytes, redesenha a imagem em WebP e grava com nome aleatório. O nome original, a localização do GPS e qualquer código escondido ficam para trás.
- **Foto não tem endereço público.** Ela passa pela API, que confere quem está pedindo. Limites: 10 MB por foto, 6 por envio e 20 por ordem.
- **Pedir aprovação é uma operação só.** Status, validade e link saem juntos, ou nada muda.
- **Orçamento vencido não pode ser aprovado**, mas ainda pode ser recusado.
- **O dono completa o custo mesmo depois da aprovação**, porque o cliente não vê esse campo.
- **O histórico guarda o nome de quem fez.** Mudar ou desativar a conta depois não altera o registro.
- **Mecânico com ordem em aberto não pode ser desativado.** Primeiro as ordens passam para outra pessoa.
- **Sessão conferida a cada requisição.** Desativar um acesso ou trocar o cargo vale na hora.
- **Limite por IP:** 10 senhas erradas em 15 minutos e 60 consultas por minuto na página do cliente.
- **O WhatsApp abre por link `wa.me`**, com a mensagem pronta. Nada é enviado sozinho.

## Publicação

Em produção, a API também entrega o site. É uma aplicação só, em um endereço só, mais um banco MySQL ou MariaDB e uma pasta para as fotos.

| O quê           | Valor                                 |
| --------------- | ------------------------------------- |
| Node            | 24                                    |
| Instalação      | `npm ci`                              |
| Build           | `npm run build`                       |
| Arquivo inicial | `apps/api/dist/server.js`             |
| Raiz do projeto | a raiz do repositório, não `apps/api` |

Variáveis de ambiente:

```bash
NODE_ENV=production      # cookie seguro (exige HTTPS) e site servido pela API
DATABASE_URL=mysql://usuario:senha@127.0.0.1:3306/banco
JWT_SECRET=              # gere um só para produção
WEB_ORIGIN=https://oficina.exemplo.com
TRUST_PROXY=1            # quantos proxies existem na frente
UPLOAD_DIR=~/ordemcerta-fotos
MIGRATE_ON_START=true    # cria as tabelas que faltam ao iniciar
DEMO=true                # só na demonstração
```

- **`UPLOAD_DIR`** precisa ficar fora da pasta do projeto, que muitas hospedagens apagam a cada publicação. `~/` é a pasta pessoal da conta. Em uma oficina de verdade, essa pasta entra no backup junto com o banco.
- **`MIGRATE_ON_START`** existe para hospedagem sem terminal. Com terminal, dá para deixar desligado e rodar `npm run db:migrate`.
- **`DEMO`** monta a oficina fictícia e, uma vez por dia, **apaga tudo e recria**, inclusive as fotos enviadas. Isso acontece quando a aplicação liga ou, se ela já estiver ligada, em até uma hora depois da meia-noite. Também recria se as fotos sumirem. Se existir um único usuário que não seja de demonstração, ele não mexe em nada. Nunca ligue no banco de um negócio real.
- **Senha do banco:** símbolos como `@`, `#` e `/` precisam ser codificados na `DATABASE_URL`. Uma senha longa só com letras e números evita o problema.
- **O build roda sozinho no fim da instalação** quando `NODE_ENV=production`. Se a hospedagem não oferecer o comando para escolher, deixe o campo vazio.
- As ferramentas de build ficam em `dependencies` de propósito: há hospedagem que não instala `devDependencies`.

### Na Hostinger

1. Em **Websites → Add website**, crie um site do tipo **Web app** no subdomínio e importe este repositório do GitHub.
2. Use o framework **Other** e o arquivo inicial da tabela. Deixe a pasta de saída vazia. O campo de build pode ficar em **None**, desde que `NODE_ENV=production` esteja nas variáveis.
3. Crie o banco em **Databases** e preencha as variáveis. No endereço do banco, use `127.0.0.1`, não `localhost`.
4. Publique. A primeira abertura demora alguns segundos, enquanto as tabelas e as ordens são criadas.

Cada push na `main` publica de novo. Se a tela abrir com erro, o motivo está no log da aplicação.

## Fora do escopo

Nota fiscal, controle completo de estoque, pagamento online, API oficial do WhatsApp e várias oficinas no mesmo sistema.
