# Minha Loja

Loja digital em português com catálogo, estoque e checkout Pix pela API da Efí. A confirmação é consultada pela API Pix usando certificado mTLS; após confirmar o valor exato, o pedido é marcado como entregue e os indicadores de vendas/estoque são atualizados.

## O que este projeto já inclui

- Catálogo baseado nos sete produtos vistos na loja local.
- Valores em centavos no banco, calculados no servidor.
- Cobrança Pix criada no ambiente de homologação por padrão.
- Consulta da cobrança enquanto o checkout está aberto e checagem periódica pelo Worker.
- Página de pedido que só mostra a instrução de entrega depois da confirmação.
- Credenciais mantidas como secrets no Cloudflare, fora do GitHub.

## Antes de publicar

Os textos de entrega começam como “Entrega ainda não configurada”. Troque cada um pelas instruções ou links reais dos seus produtos depois de configurar o banco. Este modelo entrega um texto/link fixo por produto; códigos únicos por compra precisam de uma tabela de códigos e uma regra de consumo própria.

O projeto está em **homologação**. Não altere para produção até testar criação e confirmação de uma cobrança, valor, estoque e entrega.

## Configurar no Cloudflare

1. Instale Node.js e npm no computador.
2. Abra o terminal dentro desta pasta e rode `npm install`.
3. Rode `npx wrangler login` e autorize o Wrangler na conta Cloudflare.
4. Crie o banco: `npx wrangler d1 create minha-loja-db`.
5. Copie o `database_id` que o comando retornar para `wrangler.jsonc`, substituindo `COLOQUE_AQUI_O_ID_DO_D1`.
6. Crie as tabelas e produtos iniciais: `npm run db:init:remote`.
7. Adicione os secrets, um comando por vez; o Wrangler pede o valor sem gravá-lo no código:

   ```text
   npx wrangler secret put EFI_CLIENT_ID
   npx wrangler secret put EFI_CLIENT_SECRET
   npx wrangler secret put EFI_PIX_KEY
   ```

   Use as credenciais e a chave Pix do mesmo ambiente Efí que estiver configurado em `EFI_ENV`.

8. Converta o certificado `.p12` de homologação em certificado e chave PEM usando um método confiável. Não coloque esses arquivos no repositório.
9. Envie o certificado e a chave privada ao Cloudflare como certificado mTLS:

   ```text
   npx wrangler mtls-certificate upload --cert CAMINHO_DO_CERTIFICADO.pem --key CAMINHO_DA_CHAVE.pem --name efi-homologacao
   ```

10. Copie o ID retornado para `wrangler.jsonc`, adicionando o binding conforme a documentação de mTLS do Workers:

   ```jsonc
   "mtls_certificates": [
     { "binding": "EFI_MTLS", "certificate_id": "ID_DO_CERTIFICADO" }
   ],
   ```

11. Publique com `npm run deploy`. A Cloudflare mostrará o endereço `workers.dev`.

## Configurar entregas

O campo `delivery_text` da tabela `products` deve conter o texto ou link que o comprador recebe após o Pix ser confirmado. Exemplo de atualização para um link de entrega:

```sql
UPDATE products
SET delivery_text = 'Acesse https://exemplo.com/entrega'
WHERE id = 'bot-discord';
```

Execute esse SQL pelo D1 depois de substituir o exemplo pelo seu link real. Não coloque links privados de uso único se todos os compradores puderem receber o mesmo link.

## Arquivos privados

Não envie ao GitHub `Client_Secret`, arquivos `.p12`/`.pfx`, chaves privadas `.pem` ou `.dev.vars`. O `.gitignore` já exclui os arquivos locais comuns desse tipo.

## Referências

- [Credenciais e certificado da API Pix Efí](https://dev.efipay.com.br/docs/api-pix/credenciais/)
- [Cobranças Pix imediatas](https://dev.efipay.com.br/docs/api-pix/cobrancas-imediatas/)
- [Certificado mTLS em Cloudflare Workers](https://developers.cloudflare.com/workers/runtime-apis/bindings/mtls/)
- [Configuração do Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/)
