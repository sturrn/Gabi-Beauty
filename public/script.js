if (window.AOS) {
  window.AOS.init({
    duration: 1800,
    once: true
  });
}

if (window.gsap) {
  if (window.ScrollTrigger) {
    window.gsap.registerPlugin(window.ScrollTrigger);
  }

  window.gsap.to(".letreiro", {
    xPercent: -50,
    duration: 15,
    ease: "none",
    repeat: -1
  });
}

//MENU 

function toggleMenu() {
  const menu = document.getElementById("menuLateral");
  if (!menu) return;
  const aberto = menu.classList.toggle("aberto");
  menu.setAttribute("aria-hidden", aberto ? "false" : "true");
}

//agendar
var NUMERO = "553591742273";
 
var form = document.getElementById("formAgendamento");
 
if (form) {
  var campoData = document.getElementById("data");
  if (campoData) {
    var hoje = new Date();
    var ano = hoje.getFullYear();
    var mes = String(hoje.getMonth() + 1).padStart(2, "0");
    var dia = String(hoje.getDate()).padStart(2, "0");
    campoData.min = ano + "-" + mes + "-" + dia;
  }
 
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
 
    function valor(id) {
      var el = document.getElementById(id);
      return el ? el.value.replace(/[<>{}\\`]/g, "").trim() : "";
    }
 
    function opcao(id) {
      var s = document.getElementById(id);
      return s && s.value ? s.options[s.selectedIndex].text : "";
    }
 
    var nome = valor("nome");
    var telefone = valor("telefone");
    var data = valor("data");
    var horario = valor("horario");
    var obs = valor("observacoes");
    var adicional = opcao("adicionais");
 
    var servicos = [opcao("servico"), opcao("servico2"), opcao("servico3"), opcao("servico4")]
      .filter(function (s) { return s !== ""; });
 
    if (nome.length < 3) { alert("Informe seu nome."); return; }
    if (telefone.replace(/\D/g, "").length < 10) { alert("Telefone inválido."); return; }
    if (servicos.length === 0) { alert("Escolha pelo menos um serviço."); return; }
    if (!data || !horario) { alert("Informe a data e o horário."); return; }
    if (horario < "14:00" || horario > "18:00") {
      alert("Escolha um horário entre 14:00 e 18:00.");
      return;
    }
    if (campoData && campoData.min && data < campoData.min) {
      alert("Escolha uma data a partir de hoje.");
      return;
    }
 
    var p = data.split("-");
    var texto = "*Novo agendamento - Bella Nails*\n\n" +
      "*Nome:* " + nome + "\n" +
      "*WhatsApp:* " + telefone + "\n" +
      "*Serviços:*\n- " + servicos.join("\n- ") + "\n";
 
    if (adicional && adicional !== "Nenhum") texto += "*Adicional:* " + adicional + "\n";
    texto += "*Data:* " + p[2] + "/" + p[1] + "/" + p[0] + "\n" +
      "*Horário:* " + horario;
    if (obs) texto += "\n*Observações:* " + obs;
 
    var agendamento = {
      nome: nome,
      telefone: telefone,
      servicos: servicos,
      adicional: adicional,
      data: data,
      horario: horario,
      observacoes: obs
    };

    var novaJanela = window.open("", "_blank");
    if (novaJanela) {
      novaJanela.document.write("<title>Abrindo WhatsApp...</title><p style=\"font-family:sans-serif\">Abrindo o WhatsApp...</p>");
    }
    try {
      var resposta = await fetch("/api/solicitacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(agendamento)
      });
      var resultado = await resposta.json().catch(function () { return {}; });
      if (!resposta.ok) {
        throw new Error(resultado.erro || "Não foi possível registrar a solicitação.");
      }

      var url = "https://wa.me/" + NUMERO + "?text=" + encodeURIComponent(texto);
      if (novaJanela) {
        novaJanela.location.href = url;
      } else {
        window.location.href = url;
      }
      form.reset();
    } catch (erro) {
      if (novaJanela) novaJanela.close();
      alert(erro.message || "Não foi possível enviar o agendamento. Tente novamente.");
    }
  });
}