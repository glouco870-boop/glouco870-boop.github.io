# Finanças da Família — Gestor Financeiro Familiar

Aplicação web para controlar receitas, despesas, contas, a Caixinha da Família, planejamento mensal,
aposentadoria e relatórios. React + TypeScript + Tailwind + Supabase + Recharts + Lucide.

Arquitetura e decisões: [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Rodar localmente

```bash
npm install
npm run dev
```

Abra http://localhost:5173.

Sem configurar o Supabase, o app funciona em **Modo local**: os dados ficam salvos apenas no navegador
(localStorage), sem login. Bom para experimentar; para uso real da família, configure o Supabase.

## Configurar o Supabase (login + dados compartilhados por duas pessoas)

1. Crie um projeto em https://supabase.com.
2. No **SQL Editor**, execute todo o arquivo `supabase/migrations/0001_init.sql`
   (tabelas, relacionamentos, RLS e funções de criação/entrada na família).
3. Em **Authentication → URL Configuration**, coloque a URL do app (ex.: `http://localhost:5173`) em *Site URL*.
4. Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`
   (Project Settings → API).
5. Reinicie `npm run dev`.

Primeiro acesso: a primeira pessoa cria a conta e a família. Em **Configurações → Membros** aparece o
**código de convite**; a segunda pessoa cria a conta dela e escolhe “Tenho um convite”.

> Se quiser levar os dados do Modo local para o Supabase: em Configurações, baixe o backup no modo local
> e restaure-o depois de entrar com o Supabase configurado.

## Instalar no celular

O app é um **PWA**: abre pelo navegador do celular e pode ser instalado na tela inicial, com ícone próprio,
em tela cheia e funcionando sem internet. Não precisa de loja de aplicativos.

1. **Publique o app** num endereço com `https://` (obrigatório para instalar). Opções gratuitas:
   - **Netlify**: crie uma conta em https://app.netlify.com, rode `npm run build` e arraste a pasta `dist/`
     para a área "Deploy manually". O arquivo `public/_redirects` já faz as rotas funcionarem.
   - **Vercel** ou **Cloudflare Pages**: conecte a pasta/repositório; comando de build `npm run build`,
     pasta de saída `dist`.
2. **No celular**, abra o endereço publicado:
   - **Android (Chrome)**: menu ⋮ → **Instalar app** (ou o botão "Instalar" em Configurações).
   - **iPhone (Safari)**: botão **Compartilhar** → **Adicionar à Tela de Início**.

Para **os dois verem os mesmos dados**, configure o Supabase (seção acima) antes de publicar e coloque as
duas variáveis `VITE_SUPABASE_*` no painel do Netlify/Vercel. Sem o Supabase, cada celular guarda os
próprios dados separadamente.

Para um teste rápido na mesma rede Wi-Fi (sem instalar): `npm run dev -- --host` e abra no celular o endereço
`http://<IP-do-computador>:5173` que aparecer no terminal.

## Escanear notas fiscais (leitura no próprio aparelho)

Em **Despesas → Escanear nota** (ou no botão **+**), a câmera abre dentro do app: enquadre a nota na moldura,
toque no botão redondo e em **Usar foto** (a foto é recortada na moldura; há lanterna quando o aparelho permite
e o botão **Galeria** para usar uma foto já tirada). Se o navegador não liberar a câmera ao vivo (endereço sem
`https`), o app abre a câmera do próprio celular no lugar.
O app lê o texto **no próprio celular** (Tesseract, em português) — sem API, sem custo, sem enviar a foto
para lugar nenhum — e encontra valor total, data, vencimento, estabelecimento, forma de pagamento e categoria.
Você confere no formulário antes de salvar. Avisa também de possível duplicidade e de fatura de cartão.

- Na primeira leitura o aparelho baixa o leitor (~5 MB, do próprio app); depois funciona offline.
- Funciona melhor com foto reta, próxima e bem iluminada. PDF ainda não: envie um print da conta.
- Código: `src/lib/ocr.ts` (leitura) e `src/domain/receiptParse.ts` (interpretação do texto, com testes).
## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm test` | Testes das regras de cálculo (saldos, Caixinha, recorrências, planejamento, aposentadoria) |
| `npm run build` | Verificação de tipos + build de produção em `dist/` |

## Publicar

`npm run build` gera arquivos estáticos em `dist/` que podem ser hospedados em Vercel, Netlify ou
Cloudflare Pages (configure as duas variáveis `VITE_SUPABASE_*` no painel e adicione a URL publicada
em *Site URL* do Supabase). Configure o servidor para redirecionar todas as rotas para `index.html`.

## Segurança

- Login por e-mail e senha (Supabase Auth); RLS garante que só membros da família acessam os dados.
- O app **não** armazena senhas bancárias, dados de cartão nem credenciais do Nubank, e não movimenta
  dinheiro em nenhum banco — a Caixinha é um controle interno, atualizado manualmente.
