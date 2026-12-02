const API_ADMIN = "/api/admin";

async function requisicao(url, opcoes = {}) {
  let resposta;
  try {
    resposta = await fetch(url, {
      credentials: "same-origin",
      ...opcoes,
      headers: { "Content-Type": "application/json", ...(opcoes.headers || {}) }
    });
  } catch (erro) {
    if (erro instanceof TypeError) {
      throw new Error("Não foi possível conectar ao servidor. Inicie o projeto com npm start e acesse pelo endereço do servidor, não pelo Live Server ou arquivo local.");
    }
    throw erro;
  }

  const dados = await resposta.json().catch(() => ({}));

  if (resposta.status === 401 && document.getElementById("lista")) {
    window.location.href = "/admin";
  }
  if (!resposta.ok) {
    throw new Error(dados.erro || "Não foi possível concluir a operação.");
  }
  return dados;
}

function mostrarErro(mensagem) {
  const elemento = document.getElementById("erro");
  if (!elemento) return;
  elemento.textContent = mensagem;
  elemento.hidden = !mensagem;
}

const formLogin = document.getElementById("formLogin");

if (formLogin) {
  const senha = document.getElementById("senha");
  const mostrarSenha = document.getElementById("mostrarSenha");
  if (mostrarSenha) {
    mostrarSenha.addEventListener("change", () => {
      senha.type = mostrarSenha.checked ? "text" : "password";
    });
  }

  requisicao(`${API_ADMIN}/sessao`)
    .then(() => { window.location.href = "/painel"; })
    .catch(() => {});

  formLogin.addEventListener("submit", async evento => {
    evento.preventDefault();
    mostrarErro("");
    const botao = document.getElementById("btnEntrar");
    botao.disabled = true;

    try {
      await requisicao(`${API_ADMIN}/login`, {
        method: "POST",
        body: JSON.stringify({
          usuario: document.getElementById("usuario").value.trim(),
          senha: senha.value
        })
      });
      window.location.href = "/painel";
    } catch (erro) {
      mostrarErro(erro.message);
    } finally {
      botao.disabled = false;
    }
  });
}

const lista = document.getElementById("lista");

if (lista) {
  function criarElemento(tag, classe, conteudo) {
    const elemento = document.createElement(tag);
    if (classe) elemento.className = classe;
    if (conteudo !== undefined) elemento.textContent = conteudo;
    return elemento;
  }

  function formatarData(valor) {
    const partes = valor.split("-");
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  function renderizar(solicitacoes) {
    lista.replaceChildren();
    document.getElementById("resumo").textContent =
      `${solicitacoes.length} solicitação(ões) registrada(s).`;

    if (!solicitacoes.length) {
      lista.appendChild(criarElemento("p", "adm-vazio", "Nenhuma solicitação recebida ainda."));
      return;
    }

    solicitacoes.forEach(item => {
      const card = criarElemento("article", "adm-item");
      const cabecalho = criarElemento("div", "adm-item-topo");
      const identificacao = criarElemento("div");
      identificacao.appendChild(criarElemento("span", "adm-id", `SOLICITAÇÃO #${item.id.slice(0, 8)}`));
      identificacao.appendChild(criarElemento("h2", "", item.nome));
      cabecalho.appendChild(identificacao);
      cabecalho.appendChild(criarElemento("span", "adm-data", `${formatarData(item.data)} · ${item.horario}`));
      card.appendChild(cabecalho);

      const detalhes = criarElemento("div", "adm-detalhes");
      [
        ["WhatsApp", item.telefone],
        ["Serviços", item.servicos.join(", ")],
        ["Adicional", item.adicional || "Nenhum"],
        ["Observações", item.observacoes || "Nenhuma"]
      ].forEach(([rotulo, valor]) => {
        const campo = criarElemento("div", "adm-campo");
        campo.appendChild(criarElemento("span", "", rotulo));
        campo.appendChild(criarElemento("p", "", valor));
        detalhes.appendChild(campo);
      });
      card.appendChild(detalhes);

      const rodape = criarElemento("div", "adm-item-rodape");
      const recebidoEm = new Date(item.criadoEm).toLocaleString("pt-BR");
      rodape.appendChild(criarElemento("small", "", `Registrado em ${recebidoEm}`));

      const telefone = item.telefone.replace(/\D/g, "").replace(/^55/, "");
      const whatsapp = criarElemento("a", "adm-btn adm-whats", "Conversar no WhatsApp ↗");
      whatsapp.href = `https://wa.me/55${telefone}`;
      whatsapp.target = "_blank";
      whatsapp.rel = "noopener noreferrer";
      const remover = criarElemento("button", "adm-btn adm-remover", "Remover");
      remover.type = "button";
      remover.addEventListener("click", async () => {
        if (!window.confirm(`Remover a solicitação de ${item.nome}?`)) return;
        remover.disabled = true;
        try {
          await requisicao(`${API_ADMIN}/solicitacoes/${encodeURIComponent(item.id)}`, {
            method: "DELETE",
            body: "{}"
          });
          await carregarSolicitacoes();
        } catch (erro) {
          mostrarErro(erro.message);
          remover.disabled = false;
        }
      });
      const acoes = criarElemento("div", "adm-acoes-item");
      acoes.appendChild(whatsapp);
      acoes.appendChild(remover);
      rodape.appendChild(acoes);
      card.appendChild(rodape);
      lista.appendChild(card);
    });
  }

  async function carregarSolicitacoes() {
    mostrarErro("");
    document.getElementById("resumo").textContent = "Atualizando...";
    try {
      renderizar(await requisicao(`${API_ADMIN}/solicitacoes`));
    } catch (erro) {
      mostrarErro(erro.message);
    }
  }

  document.getElementById("btnAtualizar").addEventListener("click", carregarSolicitacoes);
  document.getElementById("btnLimpar").addEventListener("click", async () => {
    const botao = document.getElementById("btnLimpar");
    if (!window.confirm("Remover todas as solicitações? Essa ação não pode ser desfeita.")) return;
    botao.disabled = true;
    try {
      await requisicao(`${API_ADMIN}/solicitacoes`, {
        method: "DELETE",
        body: "{}"
      });
      await carregarSolicitacoes();
    } catch (erro) {
      mostrarErro(erro.message);
    } finally {
      botao.disabled = false;
    }
  });
  document.getElementById("btnSair").addEventListener("click", async () => {
    try {
      await requisicao(`${API_ADMIN}/logout`, { method: "POST", body: "{}" });
      window.location.href = "/admin";
    } catch (erro) {
      mostrarErro(erro.message);
    }
  });

  carregarSolicitacoes();
}
