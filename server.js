require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const COOKIE_NAME = "bella_admin";
const DURACAO_SESSAO_SEGUNDOS = 2 * 60 * 60;
const DATA_DIR = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(__dirname, "data");
const ARQUIVO_SOLICITACOES = path.join(DATA_DIR, "solicitacoes-whatsapp.jsonl");
const DIRETORIO_PUBLICO = path.join(__dirname, "public");

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(ARQUIVO_SOLICITACOES)) {
    fs.writeFileSync(ARQUIVO_SOLICITACOES, "", { mode: 0o600 });
}

if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
app.use(express.json({ limit: "10kb" }));

function segredoSessao() {
    if (process.env.SESSION_SECRET || process.env.JWT_SECRET) {
        return process.env.SESSION_SECRET || process.env.JWT_SECRET;
    }
    return process.env.NODE_ENV === "production"
        ? ""
        : "bella-nails-admin-development-secret";
}

function credenciaisAdmin() {
    const usuario = process.env.ADMIN_USERNAME || process.env.ADMIN_USUARIO;
    const senha = process.env.ADMIN_PASSWORD || process.env.ADMIN_SENHA;
    if (process.env.NODE_ENV !== "production" && (!usuario || !senha)) {
        return {
            usuario: usuario || "admin",
            senha: senha || "admin123"
        };
    }
    return { usuario, senha };
}

function assinatura(valor) {
    return crypto.createHmac("sha256", segredoSessao()).update(valor).digest();
}

function criarSessaoAdmin() {
    const payload = Buffer.from(JSON.stringify({
        sub: "admin",
        exp: Math.floor(Date.now() / 1000) + DURACAO_SESSAO_SEGUNDOS
    })).toString("base64url");
    return `${payload}.${assinatura(payload).toString("base64url")}`;
}

function lerCookie(req, nome) {
    const cookies = (req.get("cookie") || "").split(";");
    for (const cookie of cookies) {
        const separador = cookie.indexOf("=");
        if (separador < 0) continue;
        if (cookie.slice(0, separador).trim() === nome) {
            return cookie.slice(separador + 1).trim();
        }
    }
    return "";
}

function adminLogado(req) {
    const segredo = segredoSessao();
    if (!segredo) return false;

    try {
        const partes = lerCookie(req, COOKIE_NAME).split(".");
        if (partes.length !== 2) return false;
        const assinaturaRecebida = Buffer.from(partes[1], "base64url");
        const assinaturaEsperada = assinatura(partes[0]);
        if (
            assinaturaRecebida.length !== assinaturaEsperada.length ||
            !crypto.timingSafeEqual(assinaturaRecebida, assinaturaEsperada)
        ) {
            return false;
        }
        const sessao = JSON.parse(Buffer.from(partes[0], "base64url").toString("utf8"));
        return sessao.sub === "admin" &&
            typeof sessao.exp === "number" &&
            sessao.exp > Date.now() / 1000;
    } catch {
        return false;
    }
}

function exigirAdmin(req, res, next) {
    if (adminLogado(req)) return next();
    return res.status(401).json({ erro: "Sessão expirada. Entre novamente." });
}

function iguais(a, b) {
    const hash = valor => crypto.createHash("sha256").update(String(valor)).digest();
    return crypto.timingSafeEqual(hash(a), hash(b));
}

function validarOrigem(req, res, next) {
    const origem = req.get("origin");
    if (!origem) return next();
    try {
        const urlOrigem = new URL(origem);
        const host = req.get("host");
        if (urlOrigem.host !== host) {
            return res.status(403).json({ erro: "Origem não permitida." });
        }
    } catch {
        return res.status(403).json({ erro: "Origem não permitida." });
    }
    return next();
}

function lerSolicitacoes() {
    const conteudo = fs.readFileSync(ARQUIVO_SOLICITACOES, "utf8");
    return conteudo.split(/\r?\n/).filter(Boolean).map((linha, indice) => {
        try {
            return JSON.parse(linha);
        } catch (erro) {
            throw new Error(`Registro inválido na linha ${indice + 1}.`, { cause: erro });
        }
    });
}

function texto(valor, padrao = "") {
    return typeof valor === "string" ? valor.trim() : padrao;
}

function dataValida(valor) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
    const [ano, mes, dia] = valor.split("-").map(Number);
    const data = new Date(Date.UTC(ano, mes - 1, dia));
    return data.getUTCFullYear() === ano &&
        data.getUTCMonth() === mes - 1 &&
        data.getUTCDate() === dia;
}

app.post("/api/solicitacoes", validarOrigem, (req, res) => {
    const dados = req.body;
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) {
        return res.status(400).json({ erro: "Envie os dados do agendamento." });
    }

    const nome = texto(dados.nome);
    const telefone = texto(dados.telefone);
    const data = texto(dados.data);
    const horario = texto(dados.horario);
    const adicional = texto(dados.adicional, "Nenhum") || "Nenhum";
    const observacoes = texto(dados.observacoes);
    const servicos = Array.isArray(dados.servicos)
        ? dados.servicos.filter(item => typeof item === "string")
            .map(item => item.trim()).filter(Boolean).slice(0, 4)
        : [];

    if (nome.length < 3 || nome.length > 80) {
        return res.status(400).json({ erro: "Nome inválido." });
    }
    if (telefone.length > 20 || !/^\d{10,13}$/.test(telefone.replace(/\D/g, ""))) {
        return res.status(400).json({ erro: "WhatsApp inválido." });
    }
    if (!servicos.length || servicos.some(item => item.length > 120)) {
        return res.status(400).json({ erro: "Selecione pelo menos um serviço." });
    }
    if (!dataValida(data)) {
        return res.status(400).json({ erro: "Data inválida." });
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(horario) || horario < "14:00" || horario > "18:00") {
        return res.status(400).json({ erro: "Horário inválido." });
    }
    if (adicional.length > 120 || observacoes.length > 300) {
        return res.status(400).json({ erro: "Dados muito longos." });
    }

    const solicitacao = {
        id: crypto.randomUUID(),
        nome,
        telefone,
        servicos,
        adicional,
        data,
        horario,
        observacoes,
        criadoEm: new Date().toISOString()
    };

    try {
        fs.appendFileSync(
            ARQUIVO_SOLICITACOES,
            `${JSON.stringify(solicitacao)}\n`,
            { encoding: "utf8", mode: 0o600 }
        );
        return res.status(201).json({ id: solicitacao.id, criadoEm: solicitacao.criadoEm });
    } catch (erro) {
        console.error("Erro ao registrar solicitação do WhatsApp:", erro);
        return res.status(500).json({ erro: "Não foi possível registrar a solicitação." });
    }
});

app.post("/api/admin/login", validarOrigem, (req, res) => {
    const { usuario: usuarioConfigurado, senha: senhaConfigurada } = credenciaisAdmin();
    if (!segredoSessao() || !usuarioConfigurado || !senhaConfigurada) {
        return res.status(503).json({ erro: "Configure o acesso administrativo no servidor." });
    }

    const { usuario, senha } = req.body || {};
    if (
        typeof usuario !== "string" ||
        typeof senha !== "string" ||
        !iguais(usuario.trim(), usuarioConfigurado) ||
        !iguais(senha, senhaConfigurada)
    ) {
        return res.status(401).json({ erro: "Usuário ou senha incorretos." });
    }

    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader(
        "Set-Cookie",
        `${COOKIE_NAME}=${criarSessaoAdmin()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${DURACAO_SESSAO_SEGUNDOS}${secure}`
    );
    return res.json({ mensagem: "Login realizado." });
});

app.post("/api/admin/logout", exigirAdmin, (req, res) => {
    res.setHeader(
        "Set-Cookie",
        `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`
    );
    return res.json({ mensagem: "Sessão encerrada." });
});

app.get("/api/admin/sessao", exigirAdmin, (req, res) => {
    res.json({ autenticado: true });
});

app.get("/api/admin/solicitacoes", exigirAdmin, (req, res) => {
    try {
        const solicitacoes = lerSolicitacoes().sort(
            (a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm)
        );
        return res.json(solicitacoes);
    } catch (erro) {
        console.error("Erro ao ler solicitações do WhatsApp:", erro);
        return res.status(500).json({ erro: "Não foi possível carregar as solicitações." });
    }
});

app.delete("/api/admin/solicitacoes/:id", validarOrigem, exigirAdmin, (req, res) => {
    try {
        const solicitacoes = lerSolicitacoes();
        const encontradas = solicitacoes.filter(item => item.id === req.params.id);
        if (!encontradas.length) {
            return res.status(404).json({ erro: "Solicitação não encontrada." });
        }
        const restantes = solicitacoes.filter(item => item.id !== req.params.id);
        fs.writeFileSync(
            ARQUIVO_SOLICITACOES,
            restantes.length ? `${restantes.map(item => JSON.stringify(item)).join("\n")}\n` : "",
            { encoding: "utf8", mode: 0o600 }
        );
        return res.json({ mensagem: "Solicitação removida." });
    } catch (erro) {
        console.error("Erro ao remover solicitação:", erro);
        return res.status(500).json({ erro: "Não foi possível remover a solicitação." });
    }
});

app.delete("/api/admin/solicitacoes", validarOrigem, exigirAdmin, (req, res) => {
    try {
        fs.writeFileSync(ARQUIVO_SOLICITACOES, "", { encoding: "utf8", mode: 0o600 });
        return res.json({ mensagem: "Todas as solicitações foram removidas." });
    } catch (erro) {
        console.error("Erro ao limpar solicitações:", erro);
        return res.status(500).json({ erro: "Não foi possível remover as solicitações." });
    }
});

app.get("/admin", (req, res) => {
    res.sendFile(path.join(DIRETORIO_PUBLICO, "admin.html"));
});

app.get(["/painel", "/DashAdm.html"], (req, res) => {
    if (!adminLogado(req)) return res.redirect("/admin");
    return res.sendFile(path.join(DIRETORIO_PUBLICO, "DashAdm.html"));
});

app.use("/fotos", express.static(path.join(__dirname, "fotos")));
app.use(express.static(DIRETORIO_PUBLICO));

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Bella Nails rodando na porta ${PORT}`);
});
