# Projeto-RH-Unibf-

Interface da assistente de RH Lucia, integrada ao webhook de produção da UNIBF.

Abra `Index.html` por um servidor estático (por exemplo, a extensão Live Server do VS Code). Não há dependências de execução ou etapa de compilação.

- **Enviar** ou **Enter** envia a pergunta; **Shift+Enter** insere uma quebra de linha.
- Os cartões, assuntos laterais e assuntos adicionais enviam perguntas à assistente.
- **Falar com o RH** consulta a assistente sobre os canais oficiais de atendimento humano; não abre um chamado nem transfere a conversa.
- **Nova conversa** limpa a conversa exibida e cancela a espera por respostas pendentes. A API não fornece uma rota para apagar o histórico do servidor.
- O menu **Mais opções** também disponibiliza nova conversa e contato com o RH em telas pequenas.

A integração está em `assets/chat.js`: `POST https://flow.unibf.tech/webhook/pergunta-ia`, com `Content-Type: application/json`, sem autenticação. Envia `{ "texto": "pergunta", "user_id": "identificador" }` e lê `{ "status": "sucesso", "resposta": "texto da resposta" }`, formato atual conferido no endpoint de produção. Também aceita o campo `output`, usado anteriormente pela API. Respostas vazias ou sem um desses campos de texto continuam sendo tratadas como erro.

O `user_id` é um identificador anônimo gerado por aba e mantido em `sessionStorage` durante os recarregamentos. Não identifica um colaborador autenticado. Um futuro login deverá fornecer o identificador real conforme o contrato do backend. As mensagens não são gravadas no armazenamento do navegador. Reenvios após falhas podem repetir uma pergunta já processada pelo servidor, pois o contrato não oferece uma chave de idempotência.

O cliente aguarda até 90 segundos por resposta e preserva a pergunta em caso de erro de rede, HTTP, tempo esgotado ou resposta inválida. O webhook deve continuar permitindo CORS para a origem onde a interface for hospedada.

Para investigar uma falha intermitente, abra **F12 → Console** e **Rede/Network** no navegador. O console registra `[Lucia] Falha ao consultar o serviço de RH.` com o status HTTP (quando disponível), tempo decorrido e erro original, sem registrar a pergunta nem o `user_id`. Uma falha de `fetch` sem status não permite distinguir, por si só, erro de rede e bloqueio de CORS; confira também a mensagem gerada pelo navegador e a requisição `pergunta-ia` em Network. Erros 5xx indicam falha no serviço ou gateway e precisam ser investigados no servidor do webhook.

## Documentos PDF

Quando a resposta da Lucia inclui um link HTTPS para um PDF, a interface exibe um botão **Baixar PDF**.

Links de PDF terminados em `.pdf` e a rota `baixar-contrato` são reconhecidos diretamente. A interface também reconhece outras URLs HTTPS quando a resposta menciona PDF. O endpoint do arquivo deve responder com `Content-Disposition: attachment` para instruir o navegador a baixar o documento.
