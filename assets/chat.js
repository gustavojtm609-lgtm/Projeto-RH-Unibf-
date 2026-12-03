(() => {
  'use strict';

  const API_URL = 'https://flow.unibf.tech/webhook/pergunta-ia';
  const REQUEST_TIMEOUT_MS = 90000;
  const USER_ID_KEY = 'lucia-rh-user-id';
  const input = document.querySelector('.message-input');
  const form = document.querySelector('.composer');
  const sendButton = document.querySelector('.send-button');
  const welcome = document.querySelector('.welcome');
  const conversation = document.querySelector('.conversation');
  const messages = document.querySelector('.messages');
  const replyStatus = document.querySelector('.reply-status');
  const errorBox = document.querySelector('.request-error');
  const errorMessage = document.querySelector('.error-message');
  const retryButton = document.querySelector('.retry-button');
  const optionsToggle = document.querySelector('.options-toggle');
  const optionsPanel = document.querySelector('.options-panel');
  const app = document.querySelector('.app');
  const sidebar = document.querySelector('.sidebar');
  const sidebarToggle = document.querySelector('.mobile-menu-toggle');
  const sidebarBackdrop = document.querySelector('.sidebar-backdrop');
  const mobileViewport = window.matchMedia('(max-width: 780px)');
  const themeToggle = document.querySelector('.theme-toggle');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const topicButtons = [...document.querySelectorAll('.topic-card, .topic-chip, .nav-item:not(.is-current), .help-button, [data-action="human-help"]')];
  let activeRequest = null;
  const userId = getUserId();

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const isDark = theme === 'dark';
    themeToggle.setAttribute('aria-label', isDark ? 'Ativar tema claro' : 'Ativar tema escuro');
    themeToggle.setAttribute('title', isDark ? 'Ativar tema claro' : 'Ativar tema escuro');
    themeMeta.setAttribute('content', isDark ? '#001522' : '#edf4f8');
  }

  function setSidebarOpen(open, restoreFocus = true) {
    const shouldOpen = open && mobileViewport.matches;
    app.classList.toggle('has-open-sidebar', shouldOpen);
    sidebarToggle.setAttribute('aria-expanded', String(shouldOpen));
    sidebarToggle.setAttribute('aria-label', shouldOpen ? 'Fechar menu' : 'Abrir menu');
    sidebar.setAttribute('aria-hidden', String(mobileViewport.matches && !shouldOpen));
    sidebar.inert = mobileViewport.matches && !shouldOpen;
    if (shouldOpen) {
      sidebar.querySelector('button').focus();
    } else if (restoreFocus && document.activeElement !== sidebarToggle) {
      sidebarToggle.focus();
    }
  }

  function getUserId() {
    // Identificador anônimo desta aba; não representa uma identidade autenticada.
    const generated = `colaborador-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
    try {
      const stored = sessionStorage.getItem(USER_ID_KEY);
      if (stored) return stored;
      sessionStorage.setItem(USER_ID_KEY, generated);
    } catch {
      // A conversa também funciona quando o navegador bloqueia o armazenamento.
    }
    return generated;
  }

  function updateSendButton() {
    sendButton.disabled = Boolean(activeRequest) || !input.value.trim();
  }

  function setBusy(busy) {
    input.readOnly = busy;
    form.setAttribute('aria-busy', String(busy));
    replyStatus.hidden = !busy;
    sendButton.textContent = busy ? 'Enviando…' : 'Enviar';
    topicButtons.forEach(button => { button.disabled = busy; });
    updateSendButton();
  }

  function showConversation() {
    const hasMessages = messages.childElementCount > 0;
    welcome.hidden = hasMessages;
    conversation.hidden = !hasMessages;
  }

  function scrollToLatest() {
    const main = document.querySelector('.main');
    main.scrollTop = main.scrollHeight;
  }

  function addMessage(text, role) {
    const message = document.createElement('article');
    message.className = `message message--${role}`;
    const author = document.createElement('span');
    author.className = 'message-author';
    author.textContent = role === 'user' ? 'Você' : 'Lucia';
    const pdfLinks = role === 'assistant' ? getPdfLinks(text) : [];
    const displayText = pdfLinks.reduce((reply, link) => reply.replace(link.match, ''), text).trim();
    message.append(author);
    if (displayText) {
      const content = document.createElement('p');
      content.className = 'message-text';
      content.textContent = displayText;
      message.append(content);
    }
    pdfLinks.forEach((link, index) => {
      const download = document.createElement('a');
      download.className = 'message-download';
      download.href = link.url;
      download.download = '';
      download.target = '_blank';
      download.rel = 'noopener noreferrer';
      download.textContent = pdfLinks.length > 1 ? `Baixar PDF ${index + 1}` : 'Baixar PDF';
      message.append(download);
    });
    messages.append(message);
    showConversation();
    scrollToLatest();
    return message;
  }

  function getPdfLinks(text) {
    const mentionsPdf = /\bpdf\b/i.test(text);
    return [...text.matchAll(/https?:\/\/[^\s<>"']+/gi)].flatMap(match => {
      const candidate = match[0].replace(/[),.;!?]+$/g, '');
      let url;
      try {
        url = new URL(candidate);
      } catch {
        return [];
      }
      if (url.protocol !== 'https:') return [];
      const isPdfLink = /\.pdf$/i.test(url.pathname)
        || /(?:^|\/)(?:baixar-contrato|download(?:-pdf)?)(?:\/|$)/i.test(url.pathname)
        || mentionsPdf;
      return isPdfLink ? [{ match: match[0], url: url.href }] : [];
    });
  }

  async function readReply(response) {
    const raw = await response.text();
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new Error('A Lucia retornou uma resposta inválida. Tente novamente em instantes.');
    }
    // O webhook atual usa "resposta"; versões anteriores retornavam "output".
    const reply = [body?.resposta, body?.output].find(value => typeof value === 'string' && value.trim());
    if (!reply) {
      throw new Error('A Lucia retornou uma resposta vazia ou inválida. Tente novamente em instantes.');
    }
    return reply.trim();
  }

  async function sendMessage(text) {
    const question = text.trim();
    if (!question || activeRequest) return;

    errorBox.hidden = true;
    const userMessage = addMessage(question, 'user');
    input.value = '';
    const controller = new AbortController();
    activeRequest = controller;
    const startedAt = Date.now();
    let responseStatus = null;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);
    setBusy(true);
    scrollToLatest();

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: question, user_id: userId }),
        signal: controller.signal,
      });
      responseStatus = response.status;
      if (!response.ok) {
        throw new Error(response.status === 429
          ? 'Há muitas solicitações no momento. Aguarde um pouco e tente novamente.'
          : response.status >= 500
            ? `O serviço da Lucia está indisponível no momento (erro ${response.status}). Tente novamente em instantes.`
            : `Não foi possível consultar a Lucia (erro ${response.status}). Tente novamente em instantes.`);
      }
      const reply = await readReply(response);
      if (activeRequest !== controller) return;
      addMessage(reply, 'assistant');
    } catch (error) {
      if (activeRequest !== controller) return;
      // Não inclui a pergunta nem o identificador do colaborador no diagnóstico.
      console.error('[Lucia] Falha ao consultar o serviço de RH.', {
        endpoint: API_URL,
        httpStatus: responseStatus,
        elapsedMs: Date.now() - startedAt,
        online: navigator.onLine,
        timedOut,
        error,
      });
      // Restaura a pergunta para permitir edição e reenvio sem duplicar mensagens.
      userMessage.remove();
      input.value = question;
      showConversation();
      errorMessage.textContent = timedOut
        ? 'A Lucia demorou para responder. Sua pergunta foi mantida; tente novamente.'
        : error instanceof TypeError
          ? navigator.onLine === false
            ? 'Você está sem conexão com a internet. Sua pergunta foi mantida; reconecte e tente novamente.'
            : 'Não foi possível receber a resposta do serviço da Lucia. Sua pergunta foi mantida; tente novamente em instantes.'
          : error.message;
      errorBox.hidden = false;
    } finally {
      clearTimeout(timeout);
      if (activeRequest === controller) {
        activeRequest = null;
        setBusy(false);
        input.focus();
        scrollToLatest();
      }
    }
  }

  function closeOptions() {
    optionsPanel.hidden = true;
    optionsToggle.setAttribute('aria-expanded', 'false');
  }

  function newConversation() {
    const previousRequest = activeRequest;
    activeRequest = null;
    previousRequest?.abort();
    messages.replaceChildren();
    input.value = '';
    errorBox.hidden = true;
    setBusy(false);
    showConversation();
    closeOptions();
    input.focus();
  }

  function askHumanHelp() {
    closeOptions();
    // Solicita os canais oficiais à API, sem inventar um contato de RH.
    void sendMessage('Como posso entrar em contato com a equipe de RH da UNIBF para falar com uma pessoa?');
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    void sendMessage(input.value);
  });
  input.addEventListener('input', () => {
    errorBox.hidden = true;
    updateSendButton();
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  retryButton.addEventListener('click', () => form.requestSubmit());
  document.querySelector('.new-chat').addEventListener('click', newConversation);
  document.querySelector('[data-action="new-chat"]').addEventListener('click', newConversation);
  document.querySelector('.nav-item.is-current').addEventListener('click', () => input.focus());

  document.querySelectorAll('.topic-card').forEach(button => {
    button.addEventListener('click', () => {
      void sendMessage(button.querySelector('.topic-description').textContent);
    });
  });
  document.querySelectorAll('.topic-chip, .nav-item:not(.is-current)').forEach(button => {
    button.addEventListener('click', () => {
      void sendMessage(`Quero tirar uma dúvida sobre ${button.textContent.trim().toLocaleLowerCase('pt-BR')}. Como você pode me ajudar?`);
    });
  });
  document.querySelectorAll('.help-button, [data-action="human-help"]').forEach(button => {
    button.addEventListener('click', askHumanHelp);
  });
  sidebarToggle.addEventListener('click', () => {
    setSidebarOpen(sidebarToggle.getAttribute('aria-expanded') !== 'true');
  });
  sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
  sidebar.addEventListener('click', event => {
    if (mobileViewport.matches && event.target.closest('button')) {
      setSidebarOpen(false);
    }
  });
  mobileViewport.addEventListener('change', () => {
    const focusWasInSidebar = sidebar.contains(document.activeElement);
    setSidebarOpen(false, false);
    if (mobileViewport.matches && focusWasInSidebar) sidebarToggle.focus();
  });
  optionsToggle.addEventListener('click', () => {
    const opening = optionsPanel.hidden;
    optionsPanel.hidden = !opening;
    optionsToggle.setAttribute('aria-expanded', String(opening));
    if (opening) optionsPanel.querySelector('button').focus();
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.options')) closeOptions();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && app.classList.contains('has-open-sidebar')) {
      setSidebarOpen(false);
      return;
    }
    if (event.key === 'Escape' && !optionsPanel.hidden) {
      closeOptions();
      optionsToggle.focus();
    }
  });
  themeToggle.addEventListener('click', () => {
    const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    try {
      localStorage.setItem('lucia-rh-theme', nextTheme);
    } catch {
      // O tema continua funcionando quando o navegador bloqueia o armazenamento.
    }
  });

  setSidebarOpen(false, false);
  applyTheme(document.documentElement.dataset.theme || 'dark');
  updateSendButton();
})();
