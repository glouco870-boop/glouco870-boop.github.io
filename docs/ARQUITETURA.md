# Arquitetura — Gestor Financeiro Familiar

## Visão geral

```
┌──────────────────────── Interface (React + Tailwind + Recharts + Lucide) ────────────────────────┐
│  pages/            Telas: Visão geral, Receitas, Despesas, Contas, Caixinha, Planejamento,       │
│                    Aposentadoria, Relatórios, Configurações                                      │
│  components/       ui/ (botões, modais, campos), layout/ (menu, ação rápida), forms/, charts/    │
└───────────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                                │ hooks (useFinance)
┌───────────────────────────────────────────────▼──────────────────────────────────────────────────┐
│  store/finance.ts   Estado em memória (zustand) + ações (criar/editar/excluir) que validam,       │
│                     gravam no repositório e só então atualizam a tela                            │
└───────────────┬───────────────────────────────────────────────────────────────┬──────────────────┘
                │ regras de negócio (funções puras, testadas)                    │ acesso a dados
┌───────────────▼───────────────────────┐                     ┌─────────────────▼─────────────────┐
│ domain/                               │                     │ data/repository.ts (interface)    │
│  balances   saldos contas e caixinha  │                     │  ├─ supabaseRepository  (produção)│
│  recurrence ocorrências recorrentes   │                     │  └─ localRepository (modo local)  │
│  installments parcelamentos           │                     └─────────────────┬─────────────────┘
│  summary    totais do mês/comparações │                                       │
│  planning   orçamento, alertas        │                     ┌─────────────────▼─────────────────┐
│  retirement projeção de aposentadoria │                     │ Supabase: Postgres + Auth + RLS   │
│  reports    filtros e agregações      │                     │ supabase/migrations/*.sql         │
│  validation validação de lançamentos  │                     └───────────────────────────────────┘
└───────────────────────────────────────┘
```

## Modelo de dados

Todos os valores monetários são **inteiros em centavos** (`amount_cents`), eliminando erros de arredondamento.

| Tabela | Função |
|---|---|
| `households` | A família: nome, moeda, meta mensal de economia, meta da Caixinha, código de convite |
| `household_members` | Usuários (Supabase Auth) que compartilham a família — preparado para duas pessoas |
| `accounts` | Contas (corrente, poupança, Nubank, carteira…) com saldo inicial |
| `categories` | Categorias de receita e despesa (padrões + personalizadas) |
| `transactions` | **Livro-caixa único** (ver abaixo) |
| `budgets` | Limite mensal por categoria (personalizável) |
| `retirement_scenarios` | Cenários salvos da calculadora de aposentadoria |

### Livro-caixa único (`transactions.kind`)

| kind | Efeito no saldo das contas | Efeito na Caixinha | Entra em relatórios de receita/despesa? |
|---|---|---|---|
| `income` | + conta de destino | — | Sim (receita) |
| `expense` | − conta utilizada (somente se **paga**) | — | Sim (despesa) |
| `transfer` | − origem, + destino | — | **Não** |
| `reserve_deposit` | − conta de origem | + | **Não** |
| `reserve_withdrawal` | + conta de destino | − | **Não** |

Como depósitos/retiradas e transferências nunca são `income`/`expense`, não há como duplicarem ou
distorcerem os relatórios. Saldo das contas e saldo da Caixinha são calculados separadamente.

### Recorrências sem duplicação automática

Um lançamento recorrente é armazenado **uma vez** (o "modelo"). As próximas ocorrências são
calculadas virtualmente e aparecem como *previstas* (calendário, alertas, planejamento). Só viram
lançamento real quando alguém clica em **Lançar** — e o banco garante unicidade por
`(recurrence_parent_id, occurrence_date)`, impedindo que a mesma ocorrência seja lançada duas vezes.

### Parcelamentos

Uma compra parcelada gera N parcelas explícitas (`installment_group`, `installment_number/total`),
com o valor total dividido em centavos (o resto vai para a 1ª parcela, sem perder 1 centavo).

## Segurança

- Supabase Auth (e-mail + senha). Nenhuma senha bancária, cartão ou credencial do Nubank é armazenada.
- RLS em **todas** as tabelas: só membros da família (`is_household_member`) leem ou gravam.
- Entrada em uma família apenas por **código de convite** via função `join_household` (security definer).
- Modo local (sem Supabase configurado): dados ficam no `localStorage` deste navegador, com aviso visível.

## Decisões e justificativas

- **Dados carregados em memória por família**: o volume de uma família (milhares de lançamentos) é
  pequeno; cálculos no cliente com funções puras ficam idênticos nos dois modos e são testáveis.
- **IDs gerados no cliente (UUID)**: permite o mesmo código para Supabase e modo local.
- **Status "paga/pendente"**: totais do mês consideram o que foi lançado (competência); o saldo das
  contas considera apenas o que foi efetivamente pago/recebido.
- **Dados de demonstração** são marcados com `is_demo = true`, sinalizados com aviso e removíveis com um clique.
