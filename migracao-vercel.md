# BzGym na Vercel

Esta pasta contém a cópia local do código do BzGym e a configuração de deploy do frontend Vite. Nesta etapa, login, banco, funções, arquivos e integrações continuam no Base44. O frontend na Vercel encaminha as chamadas de API para o app original. Ao autenticar na cópia, alterações feitas pela interface usam os dados reais do app existente.

## Publicar o frontend

1. Crie um repositório privado novo e independente no GitHub. Envie somente o conteúdo da pasta `bzgym-vercel`, preservando os arquivos ocultos fornecidos. O ZIP do banco fica na pasta superior e contém dados de alunos. Mantenha-o fora do repositório.
2. Na Vercel, entre em **Add New → Project**, selecione o repositório novo e use a raiz dele como **Root Directory**. O preset Vite, o comando `npm run build` e a saída `dist` estão definidos em `vercel.json`. O identificador e o endereço públicos do Base44 estão configurados no `.env` público que acompanha a cópia. Guarde quaisquer credenciais futuras em `.env.local` ou nas configurações privadas da Vercel.
3. Clique em **Deploy**. Antes de divulgar a URL ou mover o domínio, valide o login por e-mail e pelos provedores que usa, o retorno à URL da Vercel, as páginas internas por link direto e o acesso de um aluno e de um professor com contas de teste. Se o provedor de login exigir um domínio autorizado, configure a URL da Vercel antes de prosseguir.

Para rodar no PC, use Node.js 22 ou 24, execute `npm ci` e depois `npm run dev`. A dependência do Base44 continua nesta etapa e os custos dos dois serviços devem ser considerados.

- [Deploy de Vite na Vercel](https://vercel.com/docs/frameworks/frontend/vite)
- [Importação de repositórios Git](https://vercel.com/docs/git)

## O que fazer com o ZIP do banco

Para o primeiro deploy acima, guarde o backup. O site continua consultando os dados do Base44 automaticamente.

Para retirar a dependência do Base44, a ordem é provisionar um Postgres em ambiente de teste, importar os dados, conectar e validar o novo backend e só então trocar o domínio de produção. A Vercel permite conectar um Postgres gerenciado pelo Marketplace, como Neon ou Supabase. [Postgres na Vercel](https://vercel.com/docs/postgres)

O conversor local abaixo lê o ZIP original, valida as entidades, contagens e IDs e gera SQL com acesso restrito por padrão. Ele preserva os registros e os relacionamentos no JSON, usando a entidade e o ID original como chave. Reexecutar o mesmo SQL atualiza os registros existentes sem duplicá-los. O schema `bzgym_import` serve como área privada de migração.

Na pasta `bzgym-vercel`, com Python 3 e o cliente `psql` instalados, execute:

```bash
python3 scripts/migracao/backup_para_postgres.py \
  ../bzgym-base44-backup-2026-11-28T23-27-41-439Z.zip \
  ../bzgym-import.sql

# Cole a URL de conexão do banco de teste quando o terminal pedir.
read -rs -p 'URL de conexão Postgres: ' BZGYM_MIGRATION_DATABASE_URL
printf '\n'
psql "$BZGYM_MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -f ../bzgym-import.sql
psql "$BZGYM_MIGRATION_DATABASE_URL" -c \
  'SELECT entity, COUNT(*) FROM bzgym_import.records GROUP BY entity ORDER BY entity;'
unset BZGYM_MIGRATION_DATABASE_URL
```

O teste local restaurou 4.642 registros, incluindo 28 contas e 32 cadastros de alunos. O esquema de preparação contém as entidades com registros. A relação completa das 59 entidades, incluindo as vazias, consta no manifesto do ZIP. Guarde o SQL com o mesmo cuidado que o ZIP.

### Antes da troca definitiva

O aplicativo precisa de uma API que leia e grave no novo Postgres, autenticação com ativação de senhas para as contas migradas, regras de acesso por usuário, armazenamento para os anexos, funções e automações equivalentes. O código de referência das funções, dos workflows e dos esquemas está em `base44/`. O ZIP preserva as referências aos arquivos armazenados separadamente. Para retirar o Base44, será preciso copiar os arquivos acessíveis para o novo armazenamento e atualizar essas referências.

Valide o isolamento entre alunos e professores, o vínculo das contas com seus históricos, os fluxos de agenda e pagamentos e as integrações essenciais. Antes do corte definitivo, gere uma nova exportação para incluir os registros criados desde o backup atual. A URL do Postgres deve ser configurada no backend, como variável privada, quando ele estiver implementado.
