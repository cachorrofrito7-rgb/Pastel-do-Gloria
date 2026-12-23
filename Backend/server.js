const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const DATA_DIR = process.env.DATA_DIR || (
  fs.existsSync(path.join(__dirname, 'backend', 'data'))
    ? path.join(__dirname, 'backend', 'data')
    : path.join(__dirname, 'data')
);
const DATA_FILE = path.join(DATA_DIR, 'store.json');
const UPLOAD_DIR = path.join(DATA_DIR.endsWith('data') ? __dirname : DATA_DIR, 'uploads');

const ADMIN_USER = String(process.env.ADMIN_USER || 'gloria').trim();
const ADMIN_PASS = String(process.env.ADMIN_PASS || '1234');


const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');

function hashSenha(senha, salt = null) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(senha), s, 64).toString('hex');
  return `${s}:${hash}`;
}

function verificarSenha(senha, armazenada) {
  if (!armazenada || !String(armazenada).includes(':')) return false;
  const [salt, hashHex] = String(armazenada).split(':');
  const atual = crypto.scryptSync(String(senha), salt, 64);
  const esperado = Buffer.from(hashHex, 'hex');
  if (atual.length !== esperado.length) return false;
  return crypto.timingSafeEqual(atual, esperado);
}

function carregarAdminAuth() {
  const padrao = {
    usuario: ADMIN_USER,
    senhaHash: hashSenha(ADMIN_PASS),
    dica: 'Padrão inicial da loja',
    atualizadoEm: new Date().toISOString()
  };
  try {
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8'));
      if (parsed && parsed.usuario && parsed.senhaHash) {
        return { ...padrao, ...parsed };
      }
    }
  } catch {}
  try {
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(padrao, null, 2), 'utf8');
  } catch {}
  return padrao;
}

function salvarAdminAuth(authObj) {
  try {
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(authObj, null, 2), 'utf8');
  } catch {}
}

let adminAuth = carregarAdminAuth();

const ADMIN_SECRET =
  process.env.ADMIN_SECRET ||
  crypto.createHash('sha256').update(`${ADMIN_USER}:${ADMIN_PASS}:pastel-do-gloria`).digest('hex');

const LOJA_ORIGEM = {
  nome: 'Pastel do Glória',
  endereco: 'Rua Manduca Nunes, 160 - Glória, Porto Alegre - RS',
  lat: Number(process.env.LOJA_LAT || -30.0685),
  lon: Number(process.env.LOJA_LON || -51.2275)
};

const DIAS_PADRAO = {
  0: { nome: 'Domingo', aberta: true, abre: '18:00', fecha: '23:00' },
  1: { nome: 'Segunda-Feira', aberta: false, abre: '18:00', fecha: '23:00' },
  2: { nome: 'Terça-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
  3: { nome: 'Quarta-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
  4: { nome: 'Quinta-Feira', aberta: true, abre: '18:00', fecha: '23:15' },
  5: { nome: 'Sexta-Feira', aberta: true, abre: '18:00', fecha: '23:00' },
  6: { nome: 'Sábado', aberta: true, abre: '18:00', fecha: '23:20' }
};

const PRODUTOS_PADRAO = [
  { id: 'combo-familia', nome: 'Combo família', categoria: 'combos', descricao: 'Combo família completo para compartilhar.', imagem: 'carne-panela.jpg', ativo: true, disponivel: true, precoUnico: 79 },
  { id: 'combo-casal', nome: 'Combo casal', categoria: 'combos', descricao: 'Combo casal para dois.', imagem: 'frango-catupiry.jpg', ativo: true, disponivel: true, precoUnico: 48 },
  { id: 'combo-individual', nome: 'Individual', categoria: 'combos', descricao: 'Combo individual.', imagem: 'calabresa-cheddar.jpg', ativo: true, disponivel: true, precoUnico: 26 },

  { id: '0', nome: '0 - Carne e queijo', categoria: 'salgados', pertoDeNumero: 1, posicaoRelativa: -0.5, descricao: 'Carne e queijo derretido.', imagem: '0.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '1', nome: '1 - Carne com ovo', categoria: 'salgados', descricao: 'Carne com ovo.', imagem: '1.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '2', nome: '2 - Carne, ovo e queijo', categoria: 'salgados', descricao: 'Carne, ovo e queijo.', imagem: '2.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '3', nome: '3 - Carne completo', categoria: 'salgados', descricao: 'Ovo, azeitonas e queijo.', imagem: '3.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '4', nome: '4 - Frango com ovo', categoria: 'salgados', descricao: 'Frango com ovo.', imagem: '4.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '5', nome: '5 - Frango, ovo e queijo', categoria: 'salgados', descricao: 'Frango, ovo e queijo.', imagem: '5.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '6', nome: '6 - Frango Completo', categoria: 'salgados', descricao: 'Ovo, azeitonas e queijo.', imagem: '6.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '7', nome: '7 - Frango com queijo mussarela', categoria: 'salgados', descricao: 'Frango com queijo mussarela.', imagem: '7.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '8', nome: '8 - Frango 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: '8.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '9', nome: '9 - Calabresa, ovo e queijo', categoria: 'salgados', descricao: 'Calabresa, ovo e queijo.', imagem: '9.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '10', nome: '10 - Calabresa completo', categoria: 'salgados', descricao: 'Ovo, azeitona e queijo.', imagem: '10.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '11', nome: '11 - Calabresa 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: '11.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '12', nome: '12 - Calabresa com cheddar', categoria: 'salgados', descricao: 'Calabresa com cheddar.', imagem: '12.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '13', nome: '13 - Queijo mussarela', categoria: 'salgados', descricao: 'Queijo mussarela.', imagem: '13.jpg', ativo: true, disponivel: true, tamanhos: { medio: 20, big: 27 } },
  { id: '14', nome: '14 - Palmito com mussarela', categoria: 'salgados', descricao: 'Palmito com mussarela.', imagem: '14.jpg', ativo: true, disponivel: true, tamanhos: { medio: 17, big: 24 } },
  { id: '15', nome: '15 - Carne de panela com mussarela', categoria: 'salgados', descricao: 'Carne de panela com mussarela.', imagem: '15.jpg', ativo: true, disponivel: true, tamanhos: { medio: 22, big: 30 } },
  { id: '16', nome: '16 - Carne de panela 2 queijos', categoria: 'salgados', descricao: 'Cheddar e mussarela.', imagem: '16.jpg', ativo: true, disponivel: true, tamanhos: { medio: 22, big: 30 } },
  { id: '17', nome: '17 - Carne de panela', categoria: 'salgados', descricao: 'Catupiry e mussarela.', imagem: '17.jpg', ativo: true, disponivel: true, tamanhos: { medio: 25, big: 33 } },
  { id: '18', nome: '18 - Alcatra com gorgonzola', categoria: 'salgados', descricao: 'Alcatra com gorgonzola.', imagem: '18.jpg', ativo: true, disponivel: true, tamanhos: { medio: 32, big: 39 } },
  { id: '19', nome: '19 - Frango Catupiry', categoria: 'salgados', descricao: 'Frango com Catupiry.', imagem: '19.jpg', ativo: true, disponivel: true, tamanhos: { medio: 23, big: 29 } },
  { id: '20', nome: '20 - Pizza', categoria: 'salgados', descricao: 'Queijo, tomate e orégano.', imagem: '20.jpg', ativo: true, disponivel: true, tamanhos: { medio: 21, big: 27 } },
  { id: '21', nome: '21 - 3 queijos', categoria: 'salgados', descricao: 'Mussarela, catupiry, cheddar e oregano.', imagem: '21.jpg', ativo: true, disponivel: true, tamanhos: { medio: 22, big: 28 } },
  { id: '22', nome: '22 - 4 queijos', categoria: 'salgados', descricao: 'Mussarela, catupiry, cheddar e gorgonzola.', imagem: '22.jpg', ativo: true, disponivel: true, tamanhos: { medio: 24, big: 31 } },
  { id: '23', nome: '23 - Coração com queijo', categoria: 'salgados', descricao: 'Coração com queijo.', imagem: '23.jpg', ativo: true, disponivel: true, tamanhos: { medio: 22, big: 30 } },
  { id: '24', nome: '24 - Coração 2 queijos', categoria: 'salgados', descricao: 'Coração com 2 queijos.', imagem: '24.jpg', ativo: true, disponivel: true, tamanhos: { medio: 22, big: 30 } },
  { id: '25', nome: '25 - Coração, ovo, azeitonas e queijo', categoria: 'salgados', descricao: 'Coração, ovo, azeitonas e queijo.', imagem: '25.jpg', ativo: true, disponivel: true, tamanhos: { medio: 22, big: 30 } },
  { id: '26', nome: '26 - Camarão com mussarela', categoria: 'salgados', descricao: 'Camarão com mussarela.', imagem: '26.jpeg', ativo: true, disponivel: true, tamanhos: { medio: 31, big: 38 } },
  { id: '27', nome: '27 - Camarão com catupiry', categoria: 'salgados', descricao: 'Camarão com catupiry.', imagem: '27.jpeg', ativo: true, disponivel: true, tamanhos: { medio: 35, big: 41 } },
  { id: '28', nome: '28 - Camarão, ovo, azeitona, queijo', categoria: 'salgados', descricao: 'Camarão, ovo, azeitona e queijo.', imagem: '28.jpeg', ativo: true, disponivel: true, tamanhos: { medio: 31, big: 38 } },

  { id: '29', nome: '29 - Chocolate branco néstle', categoria: 'doces', descricao: 'Chocolate branco Nestlé.', imagem: '29.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '30', nome: '30 - Chocolate preto néstle', categoria: 'doces', descricao: 'Chocolate preto Nestlé.', imagem: '30.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '31', nome: '31 - Meio a Meio', categoria: 'doces', descricao: 'Chocolate preto e branco.', imagem: '31.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '32', nome: '32 - Ouro branco com choc branco', categoria: 'doces', descricao: 'Ouro branco com chocolate branco.', imagem: '32.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '33', nome: '33 - Ouro branco com choc preto', categoria: 'doces', descricao: 'Ouro branco com chocolate preto.', imagem: '33.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '34', nome: '34 - Stikadinho meio a meio', categoria: 'doces', descricao: 'Stikadinho meio a meio.', imagem: '34.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '35', nome: '35 - Stikadinho choc preto', categoria: 'doces', descricao: 'Stikadinho com chocolate preto.', imagem: '35.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '36', nome: '36 - M&Ms com chocolate preto', categoria: 'doces', descricao: 'M&Ms com chocolate preto.', imagem: '36.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '37', nome: '37 - M&ms com chocolate branco', categoria: 'doces', descricao: 'M&Ms com chocolate branco.', imagem: '37.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '38', nome: '38 - Prestigio', categoria: 'doces', descricao: 'Chocolate preto e coco ralado.', imagem: '38.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '39', nome: '39 - Beijinho', categoria: 'doces', descricao: 'Chocolate branco com coco ralado.', imagem: '39.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '40', nome: '40 - Doce de leite mumu com banana', categoria: 'doces', descricao: 'Doce de leite Mumu com banana.', imagem: '40.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 20, medio: 28, big: 38 } },
  { id: '42', nome: '42 - Romeu e Julieta', categoria: 'doces', descricao: 'Romeu e Julieta.', imagem: '42.jpg', ativo: true, disponivel: true, tamanhos: { medio: 21, big: 25 } },
  { id: '43', nome: '43 - Nutella com Banana', categoria: 'doces', descricao: 'Nutella com banana.', imagem: '43.jpg', ativo: true, disponivel: true, tamanhos: { medio: 30 } },
  { id: '44', nome: '44 - Nutella', categoria: 'doces', descricao: 'Nutella.', imagem: '44.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 23 } },
  { id: '45', nome: '45 - Nutella com leite ninho', categoria: 'doces', descricao: 'Nutella com leite Ninho.', imagem: '45.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 25 } },
  { id: '46', nome: '46 - Churros', categoria: 'doces', descricao: 'Doce de leite, açúcar e canela por fora.', imagem: '46.jpg', ativo: true, disponivel: true, tamanhos: { pequeno: 19 } },

  { id: 'beb-coca-2l', nome: 'Coca-cola 2L', categoria: 'bebidas', descricao: 'Refrigerante 2 litros.', imagem: 'refri-2l.jpg', ativo: true, disponivel: true, precoUnico: 14 },
  { id: 'beb-coca-zero-2l', nome: 'Coca-cola zero 2L', categoria: 'bebidas', descricao: 'Refrigerante zero 2 litros.', imagem: 'refri-2l.jpg', ativo: true, disponivel: true, precoUnico: 14 },
  { id: 'beb-fruki-2l', nome: 'Fruki guarana 2L', categoria: 'bebidas', descricao: 'Guaraná Fruki 2 litros.', imagem: 'fruki.jpg', ativo: true, disponivel: true, precoUnico: 11 },
  { id: 'beb-coca-lata', nome: 'Coca-cola lata', categoria: 'bebidas', descricao: 'Lata 350ml.', imagem: 'coca-lata.jpg', ativo: true, disponivel: true, precoUnico: 6 },
  { id: 'beb-coca-zero-lata', nome: 'Coca-cola zero lata', categoria: 'bebidas', descricao: 'Lata 350ml.', imagem: 'coca-lata.jpg', ativo: true, disponivel: true, precoUnico: 6 },
  { id: 'beb-fruki-lata', nome: 'Fruki guarana lata', categoria: 'bebidas', descricao: 'Lata 350ml.', imagem: 'guarana-lata.jpg', ativo: true, disponivel: true, precoUnico: 6 },
  { id: 'beb-budweiser', nome: 'Cerveja Budweiser latão', categoria: 'bebidas', descricao: 'Latão gelado.', imagem: 'coca-lata.jpg', ativo: true, disponivel: true, precoUnico: 10 },
  { id: 'beb-heineken', nome: 'Cerveja Heineken latão', categoria: 'bebidas', descricao: 'Latão gelado.', imagem: 'coca-lata.jpg', ativo: true, disponivel: true, precoUnico: 10 },
  { id: 'beb-agua', nome: 'Água', categoria: 'bebidas', descricao: 'Água mineral sem gás.', imagem: 'agua-500ml.jpg', ativo: true, disponivel: true, precoUnico: 3.5 },
  { id: 'beb-agua-gas', nome: 'Água com gás', categoria: 'bebidas', descricao: 'Água mineral com gás.', imagem: 'agua-500ml.jpg', ativo: true, disponivel: true, precoUnico: 3.5 }
];

const ADICIONAIS_PADRAO = [
  { id: 'sal-catupiry', nome: 'Catupiry', tipo: 'salgado', preco: 5, ativo: true, disponivel: true, imagem: 'quatro-queijos.jpg' },
  { id: 'sal-cheddar', nome: 'Cheddar', tipo: 'salgado', preco: 5, ativo: true, disponivel: true, imagem: 'calabresa-cheddar.jpg' },
  { id: 'sal-bacon', nome: 'Bacon', tipo: 'salgado', preco: 6, ativo: true, disponivel: true, imagem: 'carne-panela.jpg' },
  { id: 'sal-ovo', nome: 'Ovo', tipo: 'salgado', preco: 3, ativo: true, disponivel: true, imagem: 'carne-moida-queijo-ovo.jpg' },
  { id: 'doce-nutella', nome: 'Nutella', tipo: 'doce', preco: 7, ativo: true, disponivel: true, imagem: 'nutella-banana.jpg' },
  { id: 'doce-ninho', nome: 'Leite Ninho', tipo: 'doce', preco: 5, ativo: true, disponivel: true, imagem: 'ouro-branco.jpg' },
  { id: 'doce-coco', nome: 'Coco ralado', tipo: 'doce', preco: 4, ativo: true, disponivel: true, imagem: 'chocolate-coco.jpg' },
  { id: 'doce-banana', nome: 'Banana', tipo: 'doce', preco: 3, ativo: true, disponivel: true, imagem: 'doce-mumu.jpg' }
];

function normalizarHora(valor, fallback) {
  const s = String(valor || '').trim();
  return /^\d{2}:\d{2}$/.test(s) ? s : fallback;
}

function horaParaMinutos(hhmm) {
  const m = String(hhmm || '').trim().match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function normalizarHorariosFuncionamento(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const diasSrc = src.dias && typeof src.dias === 'object' ? src.dias : {};
  const dias = {};

  for (let i = 0; i <= 6; i++) {
    const padrao = DIAS_PADRAO[i];
    const atual = diasSrc[i] || diasSrc[String(i)] || {};
    dias[i] = {
      nome: String(atual.nome || padrao.nome),
      aberta: atual.aberta !== undefined ? Boolean(atual.aberta) : padrao.aberta,
      abre: normalizarHora(atual.abre, padrao.abre),
      fecha: normalizarHora(atual.fecha, padrao.fecha)
    };
  }

  const pausas = Array.isArray(src.pausas)
    ? src.pausas
        .filter((p) => p && /^\d{4}-\d{2}-\d{2}$/.test(String(p.data || '').trim()))
        .map((p, idx) => ({
          id: String(p.id || `pausa-${p.data}-${idx + 1}`),
          data: String(p.data).trim(),
          motivo: String(p.motivo || 'Pausa programada').trim()
        }))
        .sort((a, b) => a.data.localeCompare(b.data))
    : [];

  return { dias, pausas };
}

function obterStatusLoja(loja, agora = new Date()) {
  const hf = normalizarHorariosFuncionamento(loja.horariosFuncionamento);
  const brDate = new Date(agora.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const ano = brDate.getFullYear();
  const mes = String(brDate.getMonth() + 1).padStart(2, '0');
  const diaMes = String(brDate.getDate()).padStart(2, '0');
  const dataIso = `${ano}-${mes}-${diaMes}`;
  const diaSemana = brDate.getDay();
  const minutos = brDate.getHours() * 60 + brDate.getMinutes();

  const pausaHoje = hf.pausas.find((p) => p.data === dataIso);
  if (pausaHoje) {
    return {
      aberta: false,
      motivo: pausaHoje.motivo,
      texto: `Loja fechada • ${pausaHoje.motivo}`
    };
  }

  const regraDia = hf.dias[diaSemana];
  if (!regraDia || !regraDia.aberta) {
    return {
      aberta: false,
      motivo: 'dia_fechado',
      texto: `Loja fechada • ${regraDia?.nome || 'hoje'}`
    };
  }

  const abreMin = horaParaMinutos(regraDia.abre);
  const fechaMin = horaParaMinutos(regraDia.fecha);

  if (abreMin !== null && fechaMin !== null) {
    if (minutos >= abreMin && minutos <= fechaMin) {
      return {
        aberta: true,
        motivo: 'horario_funcionamento',
        texto: 'Loja aberta agora'
      };
    }
    return {
      aberta: false,
      motivo: minutos < abreMin ? 'antes_abertura' : 'apos_fechamento',
      texto: minutos < abreMin ? `Loja fechada • Abre às ${regraDia.abre}h` : 'Loja fechada agora'
    };
  }

  return {
    aberta: Boolean(loja.lojaAberta),
    motivo: 'fallback',
    texto: loja.lojaAberta ? 'Loja aberta agora' : 'Loja fechada no momento'
  };
}

function criarEstadoInicial() {
  return {
    loja: {
      nome: LOJA_ORIGEM.nome,
      whatsapp: '5551933002005',
      enderecoCurto: '📍 R. Manduca Nunes, 160 - Glória, POA',
      enderecoCompleto: LOJA_ORIGEM.endereco,
      horario: '🕒 Ter a Dom: 18h às 23:30',
      tempoEntrega: 'de 45 minutos a 70 minutos',
      entregaAtiva: true,
      lojaAberta: true,
      raioMaximoKm: 30,
      faixaBaseKm: 2,
      valorPorKm: 7,
      taxaMinima: 7,
      faixasEntrega: [],
      banner: { ativo: false, imagem: '', texto: '' },
      upsell: {
        ativo: true,
        filtroPadrao: 'todos',
        fraseDoces: 'Que tal adicionar um pastel doce para fechar com chave de ouro?',
        fraseAdicionais: 'Que tal adicionar {adicional} extra no seu pastel?',
        fraseBebidas: 'Que tal adicionar um refrigerante bem gelado para acompanhar?',
        maxCards: 4
      },
      horariosFuncionamento: normalizarHorariosFuncionamento({ dias: DIAS_PADRAO, pausas: [] })
    },
    produtos: JSON.parse(JSON.stringify(PRODUTOS_PADRAO)),
    adicionais: JSON.parse(JSON.stringify(ADICIONAIS_PADRAO)),
    pedidos: [],
    fluxoCaixa: []
  };
}

let persistenciaEmMemoria = false;

function salvarEstado(estadoAtual, opcoes = {}) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const conteudo = JSON.stringify(estadoAtual, null, 2);
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, conteudo, 'utf8');
    fs.renameSync(tmp, DATA_FILE);
    persistenciaEmMemoria = false;
  } catch (err) {
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify(estadoAtual, null, 2), 'utf8');
      persistenciaEmMemoria = false;
    } catch {
      persistenciaEmMemoria = true;
      console.warn('[store] Falha ao gravar em disco, mantendo estado em memória:', err?.message || err);
    }
  }
  try {
    sincronizarBancoAtivo(estadoAtual, 'salvarEstado', 'snapshot');
  } catch (_) {}
  if (!opcoes.skipPg && typeof persistirPostgres === 'function') {
    persistirPostgres(estadoAtual).catch(() => {});
  }
}

function carregarEstado() {
  const inicial = criarEstadoInicial();
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(DATA_FILE)) {
      salvarEstado(inicial);
      return inicial;
    }

    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const produtosSalvos = Array.isArray(raw.produtos) && raw.produtos.length > 0
      ? raw.produtos
      : inicial.produtos;
    const adicionaisSalvos = Array.isArray(raw.adicionais) && raw.adicionais.length > 0
      ? raw.adicionais
      : inicial.adicionais;

    const estadoCarregado = {
      loja: {
        ...inicial.loja,
        ...(raw.loja || {}),
        valorPorKm: Number(raw.loja?.valorPorKm ?? 7),
        taxaMinima: Number(raw.loja?.taxaMinima ?? raw.loja?.valorPorKm ?? 7),
        horariosFuncionamento: normalizarHorariosFuncionamento(raw.loja?.horariosFuncionamento)
      },
      produtos: produtosSalvos,
      adicionais: adicionaisSalvos,
      pedidos: Array.isArray(raw.pedidos) ? raw.pedidos : [],
      fluxoCaixa: Array.isArray(raw.fluxoCaixa) ? raw.fluxoCaixa : []
    };

    if (!Array.isArray(raw.produtos) || raw.produtos.length === 0 || !Array.isArray(raw.adicionais) || raw.adicionais.length === 0) {
      salvarEstado(estadoCarregado);
    }

    return estadoCarregado;
  } catch (err) {
    console.warn('[store] Usando estado inicial em memória:', err?.message || err);
    return inicial;
  }
}

let estado = carregarEstado();

// === BANCO DE DADOS ATIVO (SQLite nativo node:sqlite + espelho JSON atômico) ===
let DatabaseSync = null;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch (_) {
  DatabaseSync = null;
}

const DB_FILE = path.join(DATA_DIR, 'pastel_gloria.db');
let dbAtivo = null;
let dbModo = 'json-only';

function inicializarBancoAtivo() {
  if (!DatabaseSync) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    dbAtivo = new DatabaseSync(DB_FILE);
    dbAtivo.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS meta_estado (
        chave TEXT PRIMARY KEY,
        valor TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pedidos (
        id TEXT PRIMARY KEY,
        cliente_nome TEXT,
        telefone TEXT,
        tipo_entrega TEXT,
        total REAL DEFAULT 0,
        status TEXT DEFAULT 'novo',
        payload TEXT NOT NULL,
        criado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS fluxo_caixa (
        id TEXT PRIMARY KEY,
        tipo TEXT,
        valor REAL DEFAULT 0,
        payload TEXT NOT NULL,
        criado_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        origem TEXT NOT NULL,
        acao TEXT NOT NULL,
        entidade_id TEXT,
        criado_em TEXT NOT NULL
      );
    `);
    dbModo = 'sqlite+json';
  } catch (err) {
    dbAtivo = null;
    dbModo = 'json-only';
    console.warn('[db] SQLite indisponível, mantendo JSON atômico:', err?.message || err);
  }
}

function registrarAudit(origem, acao, entidadeId = '') {
  if (!dbAtivo) return;
  try {
    const stmt = dbAtivo.prepare(
      'INSERT INTO audit_log (origem, acao, entidade_id, criado_em) VALUES (?, ?, ?, ?)'
    );
    stmt.run(String(origem || 'sistema'), String(acao || 'update'), String(entidadeId || ''), new Date().toISOString());
  } catch (_) {}
}

function sincronizarBancoAtivo(estadoAtual, origem = 'sistema', acao = 'salvar_estado', entidadeId = '') {
  if (!dbAtivo) return;
  try {
    const agora = new Date().toISOString();
    const upsertMeta = dbAtivo.prepare(`
      INSERT INTO meta_estado (chave, valor, atualizado_em)
      VALUES (?, ?, ?)
      ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em
    `);
    upsertMeta.run('loja', JSON.stringify(estadoAtual.loja || {}), agora);
    upsertMeta.run('produtos', JSON.stringify(estadoAtual.produtos || []), agora);
    upsertMeta.run('adicionais', JSON.stringify(estadoAtual.adicionais || []), agora);

    const upsertPedido = dbAtivo.prepare(`
      INSERT INTO pedidos (id, cliente_nome, telefone, tipo_entrega, total, status, payload, criado_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        cliente_nome = excluded.cliente_nome,
        telefone = excluded.telefone,
        tipo_entrega = excluded.tipo_entrega,
        total = excluded.total,
        status = excluded.status,
        payload = excluded.payload,
        atualizado_em = excluded.atualizado_em
    `);
    for (const p of (Array.isArray(estadoAtual.pedidos) ? estadoAtual.pedidos : [])) {
      if (!p || !p.id) continue;
      upsertPedido.run(
        String(p.id),
        String(p.clienteNome || p.cliente || ''),
        String(p.telefone || ''),
        String(p.tipoEntrega || ''),
        Number(p.total || 0),
        String(p.status || 'novo'),
        JSON.stringify(p),
        String(p.criadoEm || agora),
        agora
      );
    }

    const upsertCaixa = dbAtivo.prepare(`
      INSERT INTO fluxo_caixa (id, tipo, valor, payload, criado_em)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        tipo = excluded.tipo,
        valor = excluded.valor,
        payload = excluded.payload
    `);
    for (const c of (Array.isArray(estadoAtual.fluxoCaixa) ? estadoAtual.fluxoCaixa : [])) {
      if (!c || !c.id) continue;
      upsertCaixa.run(
        String(c.id),
        String(c.tipo || ''),
        Number(c.valor || 0),
        JSON.stringify(c),
        String(c.criadoEm || c.data || agora)
      );
    }

    registrarAudit(origem, acao, entidadeId);
  } catch (err) {
    console.warn('[db] Falha ao sincronizar SQLite:', err?.message || err);
  }
}

inicializarBancoAtivo();

sincronizarBancoAtivo(estado, 'boot', 'carregar_estado');

// === BANCO POSTGRESQL ATIVO (DATABASE_URL) + fallback SQLite/JSON ===
let PgPool = null;
try {
  ({ Pool: PgPool } = require('pg'));
} catch (_) {
  PgPool = null;
}

const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();
let pgPool = null;
let pgConectado = false;

async function inicializarPostgres() {
  if (!DATABASE_URL || !PgPool) return;
  try {
    const useSsl = process.env.PGSSL === 'false'
      ? false
      : (DATABASE_URL.includes('render.com') || DATABASE_URL.includes('neon.tech') || DATABASE_URL.includes('supabase') || process.env.PGSSL === 'true'
          ? { rejectUnauthorized: false }
          : false);
    pgPool = new PgPool({ connectionString: DATABASE_URL, ssl: useSsl });
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS pg_store_snapshot (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        estado_json JSONB NOT NULL,
        versao BIGINT NOT NULL DEFAULT 1,
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS pg_pedidos (
        id TEXT PRIMARY KEY,
        cliente_nome TEXT,
        telefone TEXT,
        tipo_entrega TEXT,
        total NUMERIC(12,2) DEFAULT 0,
        payload JSONB NOT NULL,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS pg_fluxo_caixa (
        id TEXT PRIMARY KEY,
        tipo TEXT,
        valor NUMERIC(12,2) DEFAULT 0,
        data_ref TEXT,
        payload JSONB NOT NULL,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const res = await pgPool.query('SELECT estado_json, versao FROM pg_store_snapshot WHERE id = 1');
    if (res.rows.length > 0 && res.rows[0].estado_json) {
      const remoto = res.rows[0].estado_json;
      const remotoProdutos = Array.isArray(remoto.produtos) ? remoto.produtos.filter((p) => p && String(p.nome || '').trim()) : [];
      const remotoAdicionais = Array.isArray(remoto.adicionais) ? remoto.adicionais.filter((a) => a && String(a.nome || '').trim()) : [];
      estado = {
        ...estado,
        loja: { ...estado.loja, ...(remoto.loja || {}) },
        produtos: remotoProdutos.length ? remotoProdutos : (estado.produtos.length ? estado.produtos : JSON.parse(JSON.stringify(PRODUTOS_PADRAO))),
        adicionais: remotoAdicionais.length ? remotoAdicionais : (estado.adicionais.length ? estado.adicionais : JSON.parse(JSON.stringify(ADICIONAIS_PADRAO))),
        pedidos: Array.isArray(remoto.pedidos) ? remoto.pedidos : estado.pedidos,
        fluxoCaixa: Array.isArray(remoto.fluxoCaixa) ? remoto.fluxoCaixa : estado.fluxoCaixa
      };
      estadoVersao = Number(res.rows[0].versao || Date.now());
      salvarEstado(estado, { skipPg: true });
    } else {
      await persistirPostgres(estado);
    }
    pgConectado = true;
    console.log('[pg] Conectado ao PostgreSQL ativo.');
  } catch (err) {
    pgConectado = false;
    console.warn('[pg] Falha ao conectar no PostgreSQL, mantendo fallback local:', err?.message || err);
  }
}

let estadoVersao = Date.now();

async function persistirPostgres(estadoAtual) {
  if (!pgPool) return;
  estadoVersao = Date.now();
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO pg_store_snapshot (id, estado_json, versao, atualizado_em)
       VALUES (1, $1::jsonb, $2, NOW())
       ON CONFLICT (id) DO UPDATE SET
         estado_json = EXCLUDED.estado_json,
         versao = EXCLUDED.versao,
         atualizado_em = NOW()`,
      [JSON.stringify(estadoAtual), estadoVersao]
    );

    for (const p of (Array.isArray(estadoAtual.pedidos) ? estadoAtual.pedidos.slice(0, 200) : [])) {
      if (!p || !p.id) continue;
      await client.query(
        `INSERT INTO pg_pedidos (id, cliente_nome, telefone, tipo_entrega, total, payload, criado_em)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::timestamptz)
         ON CONFLICT (id) DO UPDATE SET
           cliente_nome = EXCLUDED.cliente_nome,
           total = EXCLUDED.total,
           payload = EXCLUDED.payload`,
        [
          String(p.id),
          String(p.clienteNome || ''),
          String(p.telefone || ''),
          String(p.tipoEntrega || ''),
          Number(p.total || 0),
          JSON.stringify(p),
          p.criadoEm || new Date().toISOString()
        ]
      );
    }

    for (const c of (Array.isArray(estadoAtual.fluxoCaixa) ? estadoAtual.fluxoCaixa.slice(0, 500) : [])) {
      if (!c || !c.id) continue;
      await client.query(
        `INSERT INTO pg_fluxo_caixa (id, tipo, valor, data_ref, payload, criado_em)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::timestamptz)
         ON CONFLICT (id) DO UPDATE SET
           tipo = EXCLUDED.tipo,
           valor = EXCLUDED.valor,
           payload = EXCLUDED.payload`,
        [
          String(c.id),
          String(c.tipo || ''),
          Number(c.valor || 0),
          String(c.data || ''),
          JSON.stringify(c),
          c.criadoEm || new Date().toISOString()
        ]
      );
    }
    await client.query('COMMIT');
    pgConectado = true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn('[pg] Falha ao gravar no PostgreSQL:', err?.message || err);
  } finally {
    client.release();
  }
}


function assinarToken(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verificarToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const esperado = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('base64url');
  if (sig.length !== esperado.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado))) return null;

  try {
    const dados = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!dados.exp || Date.now() > dados.exp) return null;
    return dados;
  } catch {
    return null;
  }
}

function exigirAdmin(req, res, next) {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const sessao = verificarToken(token);
  if (!sessao) {
    return res.status(401).json({ error: 'Não autorizado.' });
  }
  req.admin = sessao;
  return next();
}

function distanciaHaversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

app.disable('x-powered-by');
app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: '10mb' }));
const FRONTEND_DIR = fs.existsSync(path.join(__dirname, 'frontend', 'index.html'))
  ? path.join(__dirname, 'frontend')
  : (fs.existsSync(path.join(__dirname, 'Frontend', 'index.html'))
      ? path.join(__dirname, 'Frontend')
      : __dirname);

app.use(express.static(FRONTEND_DIR));
if (FRONTEND_DIR !== __dirname) {
  app.use(express.static(__dirname));
}

function resolverArquivoFrontend(nomeArquivo) {
  const candidatos = [
    path.join(FRONTEND_DIR, nomeArquivo),
    path.join(__dirname, nomeArquivo),
    path.join(__dirname, 'frontend', nomeArquivo),
    path.join(__dirname, 'Frontend', nomeArquivo)
  ];
  for (const c of candidatos) {
    if (fs.existsSync(c)) return c;
  }
  return candidatos[0];
}

app.get('/', (req, res) => {
  res.sendFile(resolverArquivoFrontend('index.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(resolverArquivoFrontend('admin.html'));
});

app.get('/admin.html', (req, res) => {
  res.sendFile(resolverArquivoFrontend('admin.html'));
});
app.use('/uploads', express.static(UPLOAD_DIR));

app.post('/api/upload', exigirAdmin, (req, res) => {
  try {
    const nomeOriginal = String(req.body?.nome || 'foto.jpg');
    const dataUrl = String(req.body?.base64 || '');
    const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);

    if (!match) {
      return res.status(400).json({ error: 'Formato inválido. Use JPG, PNG ou WEBP.' });
    }

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    const maxBytes = 4 * 1024 * 1024;

    if (!buffer.length || buffer.length > maxBytes) {
      return res.status(400).json({ error: 'Imagem vazia ou maior que 4 MB.' });
    }

    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const baseLimpo = path
      .basename(nomeOriginal, path.extname(nomeOriginal))
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .slice(0, 32) || 'item';

    const arquivo = `${baseLimpo}-${Date.now()}.${ext}`;
    const destino = path.join(UPLOAD_DIR, arquivo);
    fs.writeFileSync(destino, buffer);

    return res.status(201).json({
      ok: true,
      imagem: `uploads/${arquivo}`
    });
  } catch (err) {
    console.error('[upload]', err?.message || err);
    return res.status(500).json({ error: 'Falha ao salvar a imagem.' });
  }
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    servico: 'pastel-do-gloria-api',
    persistenciaEmMemoria
  });
});

app.post('/api/admin/login', (req, res) => {
  const usuario = String(req.body?.usuario || req.body?.user || '').trim();
  const senha = String(req.body?.senha || req.body?.password || '');

  const usuarioOk = usuario === adminAuth.usuario || (usuario === ADMIN_USER && verificarSenha(senha, hashSenha(ADMIN_PASS, adminAuth.senhaHash.split(':')[0])));
  const senhaOk = verificarSenha(senha, adminAuth.senhaHash) || (usuario === ADMIN_USER && senha === ADMIN_PASS);

  if (!usuarioOk || !senhaOk) {
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
  }

  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const token = assinarToken({ usuario: adminAuth.usuario, exp });
  return res.json({ token, exp, usuario: adminAuth.usuario, dica: adminAuth.dica || '' });
});

app.get('/api/admin/conta', exigirAdmin, (req, res) => {
  return res.json({
    ok: true,
    usuario: adminAuth.usuario,
    dica: adminAuth.dica || '',
    atualizadoEm: adminAuth.atualizadoEm || null
  });
});

app.post('/api/admin/conta', exigirAdmin, (req, res) => {
  const novoUsuario = String(req.body?.usuario || '').trim();
  const novaSenha = String(req.body?.novaSenha || '');
  const dica = String(req.body?.dica || '').trim();

  if (novoUsuario && novoUsuario.length < 2) {
    return res.status(400).json({ error: 'Usuário deve ter pelo menos 2 caracteres.' });
  }
  if (novaSenha && novaSenha.length < 4) {
    return res.status(400).json({ error: 'A nova senha deve ter pelo menos 4 caracteres.' });
  }

  if (novoUsuario) adminAuth.usuario = novoUsuario;
  if (novaSenha) adminAuth.senhaHash = hashSenha(novaSenha);
  if (req.body?.dica !== undefined) adminAuth.dica = dica;
  adminAuth.atualizadoEm = new Date().toISOString();
  salvarAdminAuth(adminAuth);

  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const token = assinarToken({ usuario: adminAuth.usuario, exp });
  return res.json({
    ok: true,
    token,
    exp,
    usuario: adminAuth.usuario,
    dica: adminAuth.dica || ''
  });
});

app.post('/api/admin/recuperar', (req, res) => {
  const usuario = String(req.body?.usuario || '').trim();
  const whatsappLoja = String(req.body?.whatsapp || '').replace(/\D/g, '');
  const codigoMestre = String(req.body?.codigoMestre || '').trim();
  const novaSenha = String(req.body?.novaSenha || '');

  const whatsCadastrado = String(estado.loja?.whatsapp || '').replace(/\D/g, '');
  const codigoEsperado = String(process.env.ADMIN_RECOVERY_CODE || 'GLORIA2026').trim();

  const bateUsuario = !usuario || usuario === adminAuth.usuario || usuario === ADMIN_USER;
  const bateWhats = whatsappLoja && whatsCadastrado && whatsappLoja.slice(-8) === whatsCadastrado.slice(-8);
  const bateCodigo = codigoMestre && codigoMestre === codigoEsperado;

  if (!bateUsuario || (!bateWhats && !bateCodigo)) {
    return res.status(403).json({
      error: 'Dados de verificação não conferem.',
      dica: adminAuth.dica || ''
    });
  }

  if (!novaSenha) {
    return res.json({
      ok: true,
      verificado: true,
      usuario: adminAuth.usuario,
      dica: adminAuth.dica || ''
    });
  }

  if (novaSenha.length < 4) {
    return res.status(400).json({ error: 'A nova senha deve ter pelo menos 4 caracteres.' });
  }

  adminAuth.senhaHash = hashSenha(novaSenha);
  adminAuth.atualizadoEm = new Date().toISOString();
  salvarAdminAuth(adminAuth);

  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const token = assinarToken({ usuario: adminAuth.usuario, exp });
  return res.json({
    ok: true,
    token,
    exp,
    usuario: adminAuth.usuario,
    dica: adminAuth.dica || ''
  });
});

app.get('/api/status-loja', (req, res) => {
  const statusLoja = obterStatusLoja(estado.loja);
  res.json({
    ...statusLoja,
    entregaAtiva: Boolean(estado.loja.entregaAtiva),
    horariosFuncionamento: estado.loja.horariosFuncionamento
  });
});

app.get('/api/horarios', (req, res) => {
  const horariosFuncionamento = normalizarHorariosFuncionamento(estado.loja.horariosFuncionamento);
  res.json({
    horariosFuncionamento,
    statusLoja: obterStatusLoja(estado.loja)
  });
});

app.post('/api/horarios', exigirAdmin, (req, res) => {
  const entrada = req.body?.horariosFuncionamento ?? req.body;
  const horariosFuncionamento = normalizarHorariosFuncionamento(entrada);
  const statusLoja = obterStatusLoja({ ...estado.loja, horariosFuncionamento });

  estado.loja.horariosFuncionamento = horariosFuncionamento;
  estado.loja.lojaAberta = statusLoja.aberta;
  salvarEstado(estado);

  res.json({
    ok: true,
    horariosFuncionamento,
    statusLoja
  });
});

app.get('/api/cardapio', (req, res) => {
  const statusLoja = obterStatusLoja(estado.loja);
  res.json({
    loja: {
      ...estado.loja,
      lojaAberta: statusLoja.aberta
    },
    statusLoja,
    produtos: estado.produtos,
    adicionais: estado.adicionais
  });
});

app.post('/api/cardapio', exigirAdmin, async (req, res) => {
  if (req.body?.loja && typeof req.body.loja === 'object') {
    const hf = req.body.loja.horariosFuncionamento
      ? normalizarHorariosFuncionamento(req.body.loja.horariosFuncionamento)
      : estado.loja.horariosFuncionamento;
    const bannerAtual = estado.loja.banner || { ativo: false, imagem: '', texto: '' };
    const bannerNovo = req.body.loja.banner && typeof req.body.loja.banner === 'object'
      ? {
          ativo: req.body.loja.banner.ativo !== undefined ? Boolean(req.body.loja.banner.ativo) : Boolean(bannerAtual.ativo),
          imagem: req.body.loja.banner.imagem !== undefined ? String(req.body.banner.imagem || '').trim() : (bannerAtual.imagem || ''),
          texto: req.body.loja.banner.texto !== undefined ? String(req.body.banner.texto || '').trim() : (bannerAtual.texto || '')
        }
      : bannerAtual;

    const upsellAtual = estado.loja.upsell || {
      ativo: true,
      filtroPadrao: 'todos',
      fraseDoces: 'Que tal adicionar um pastel doce para fechar com chave de ouro?',
      fraseAdicionais: 'Que tal adicionar {adicional} extra no seu pastel?',
      fraseBebidas: 'Que tal adicionar um refrigerante bem gelado para acompanhar?',
      maxCards: 4
    };
    const upsellNovo = req.body.loja.upsell && typeof req.body.loja.upsell === 'object'
      ? {
          ativo: req.body.loja.upsell.ativo !== undefined ? Boolean(req.body.loja.upsell.ativo) : Boolean(upsellAtual.ativo),
          filtroPadrao: ['todos', 'doces', 'adicionais', 'bebidas'].includes(req.body.loja.upsell.filtroPadrao)
            ? req.body.loja.upsell.filtroPadrao
            : (upsellAtual.filtroPadrao || 'todos'),
          fraseDoces: String(req.body.loja.upsell.fraseDoces ?? upsellAtual.fraseDoces ?? '').trim() || upsellAtual.fraseDoces,
          fraseAdicionais: String(req.body.loja.upsell.fraseAdicionais ?? upsellAtual.fraseAdicionais ?? '').trim() || upsellAtual.fraseAdicionais,
          fraseBebidas: String(req.body.loja.upsell.fraseBebidas ?? upsellAtual.fraseBebidas ?? '').trim() || upsellAtual.fraseBebidas,
          maxCards: Math.max(1, Math.min(8, Number(req.body.loja.upsell.maxCards ?? upsellAtual.maxCards ?? 4) || 4))
        }
      : upsellAtual;

    const raioMaximoKmNovo = Number.isFinite(Number(req.body.loja.raioMaximoKm))
      ? Math.max(1, Math.min(50, Number(req.body.loja.raioMaximoKm)))
      : Number(estado.loja.raioMaximoKm ?? 30);
    const faixaBaseKmNovo = Number.isFinite(Number(req.body.loja.faixaBaseKm))
      ? Math.max(0, Math.min(20, Number(req.body.loja.faixaBaseKm)))
      : Number(estado.loja.faixaBaseKm ?? 2);
    const valorPorKmNovo = Number.isFinite(Number(req.body.loja.valorPorKm))
      ? Math.max(0, Number(req.body.loja.valorPorKm))
      : Number(estado.loja.valorPorKm ?? 7);
    const taxaMinimaNovo = Number.isFinite(Number(req.body.loja.taxaMinima))
      ? Math.max(0, Number(req.body.loja.taxaMinima))
      : Number(estado.loja.taxaMinima ?? 7);

    estado.loja = {
      ...estado.loja,
      ...req.body.loja,
      raioMaximoKm: raioMaximoKmNovo,
      faixaBaseKm: faixaBaseKmNovo,
      valorPorKm: valorPorKmNovo,
      taxaMinima: taxaMinimaNovo,
      banner: bannerNovo,
      upsell: upsellNovo,
      horariosFuncionamento: hf
    };
  }
  if (req.body?.horariosFuncionamento && typeof req.body.horariosFuncionamento === 'object') {
    estado.loja.horariosFuncionamento = normalizarHorariosFuncionamento(req.body.horariosFuncionamento);
  }
  if (Array.isArray(req.body?.produtos)) {
    estado.produtos = req.body.produtos
      .filter((p) => p && String(p.nome || '').trim())
      .map((p, i) => {
        const ativo = p.ativo !== undefined ? Boolean(p.ativo) : (p.disponivel !== undefined ? Boolean(p.disponivel) : true);
        return { ...p, id: String(p.id || `prod-${Date.now()}-${i}`), ativo, disponivel: ativo };
      });
  }
  if (Array.isArray(req.body?.adicionais)) {
    estado.adicionais = req.body.adicionais;
  }
  const statusLoja = obterStatusLoja(estado.loja);
  estado.loja.lojaAberta = statusLoja.aberta;
  salvarEstado(estado);
  await persistirPostgres(estado);
  res.json({ ok: true, statusLoja, cardapio: estado });
});

app.post('/api/entrega/calcular', async (req, res) => {
  const endereco = String(req.body?.endereco || '').trim();
  const cepInformado = String(req.body?.cep || '').replace(/\D/g, '');
  const latInformada = Number(req.body?.lat);
  const lonInformada = Number(req.body?.lon);
  const accuracyInformada = Number(req.body?.accuracy);
  const temGps = Number.isFinite(latInformada) && Number.isFinite(lonInformada);

  if (!endereco && !temGps && cepInformado.length !== 8) {
    return res.status(400).json({ error: 'Informe o endereço de entrega, CEP ou as coordenadas GPS.' });
  }

  if (estado.loja.entregaAtiva === false) {
    return res.status(400).json({
      disponivel: false,
      error: 'As entregas estão pausadas no momento.'
    });
  }

  const raioMaximoKm = Math.max(1, Math.min(50, Number(estado.loja.raioMaximoKm || 30)));
  const faixaBaseKm = Math.max(0, Math.min(20, Number(estado.loja.faixaBaseKm ?? 2)));
  const valorPorKm = Math.max(0, Number(estado.loja.valorPorKm ?? 7));
  const taxaMinima = Math.max(0, Number(estado.loja.taxaMinima ?? 7));

  const normalizarTexto = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const extrairCep = (s) => {
    const m = String(s || '').match(/\b(\d{5})-?(\d{3})\b/);
    return m ? `${m[1]}${m[2]}` : '';
  };

  const cepEfetivo = cepInformado.length === 8 ? cepInformado : extrairCep(endereco);

  // Cache em memória (TTL 30 min) para evitar oscilações entre requisições
  if (!global.__entregaCache) global.__entregaCache = new Map();
  const chaveCache = temGps
    ? `gps:${latInformada.toFixed(4)},${lonInformada.toFixed(4)}:${raioMaximoKm}:${faixaBaseKm}:${valorPorKm}:${taxaMinima}`
    : `addr:${normalizarTexto(endereco)}:${cepEfetivo}:${raioMaximoKm}:${faixaBaseKm}:${valorPorKm}:${taxaMinima}`;

  const cached = global.__entregaCache.get(chaveCache);
  if (cached && Date.now() - cached.ts < 30 * 60 * 1000) {
    return res.json({ ...cached.payload, cacheHit: true });
  }

  try {
    let lat = latInformada;
    let lon = lonInformada;
    let enderecoFormatado = endereco || `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    let fonteGeo = temGps ? 'gps' : 'nominatim';
    let cepEncontrado = cepEfetivo;

    // 1. Se houver CEP de 8 dígitos e não for GPS, consulta ViaCEP para enriquecer logradouro/bairro
    let enderecoConsulta = endereco;
    if (!temGps && cepEfetivo.length === 8) {
      try {
        const vcResp = await fetch(`https://viacep.com.br/ws/${cepEfetivo}/json/`, {
          signal: AbortSignal.timeout(4000)
        });
        if (vcResp.ok) {
          const vc = await vcResp.json();
          if (vc && !vc.erro && vc.logradouro) {
            const numMatch = endereco.match(/\b\d{1,5}[a-zA-Z]?\b/);
            const numParte = numMatch ? `, ${numMatch[0]}` : '';
            const bairroParte = vc.bairro ? `, ${vc.bairro}` : '';
            enderecoConsulta = `${vc.logradouro}${numParte}${bairroParte}, ${vc.localidade || 'Porto Alegre'}, ${vc.uf || 'RS'}, Brasil`;
            if (!endereco) enderecoFormatado = enderecoConsulta;
          }
        }
      } catch {
        // Ignora falha do ViaCEP e segue com o endereço digitado
      }
    }

    // 2. Geocodificação estruturada (com fallback para busca livre)
    if (!temGps) {
      const headersGeo = { 'User-Agent': 'PastelDoGloria/1.0 (contato@pasteldogloria.local)' };
      const ruaMatch = enderecoConsulta.match(/^([^,]+)/);
      const ruaLimpa = ruaMatch ? ruaMatch[1].trim() : enderecoConsulta;
      const structUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=3&street=${encodeURIComponent(ruaLimpa)}&city=${encodeURIComponent('Porto Alegre')}&state=${encodeURIComponent('Rio Grande do Sul')}`;
      let resultados = [];

      try {
        const r1 = await fetch(structUrl, { headers: headersGeo, signal: AbortSignal.timeout(7000) });
        if (r1.ok) resultados = await r1.json();
      } catch {}

      if (!Array.isArray(resultados) || resultados.length === 0) {
        const q = encodeURIComponent(`${enderecoConsulta}, Porto Alegre, RS, Brasil`);
        const r2 = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=3&q=${q}`, {
          headers: headersGeo,
          signal: AbortSignal.timeout(7000)
        });
        resultados = await r2.json();
      }

      if (!Array.isArray(resultados) || resultados.length === 0) {
        return res.status(404).json({
          disponivel: false,
          error: 'Endereço não encontrado. Tente incluir rua, número e bairro.'
        });
      }

      // Escolhe o candidato mais próximo da loja em caso de homônimos
      let melhor = resultados[0];
      let menorDist = Infinity;
      for (const cand of resultados) {
        const cLat = Number(cand.lat);
        const cLon = Number(cand.lon);
        if (!Number.isFinite(cLat) || !Number.isFinite(cLon)) continue;
        const d = distanciaHaversineKm(LOJA_ORIGEM.lat, LOJA_ORIGEM.lon, cLat, cLon);
        if (d < menorDist) {
          menorDist = d;
          melhor = cand;
        }
      }

      lat = Number(melhor.lat);
      lon = Number(melhor.lon);
      enderecoFormatado = melhor.display_name || enderecoConsulta;
      cepEncontrado = cepEfetivo || String(melhor.address?.postcode || '').replace(/\D/g, '');
    }

    const linhaRetaKm = Number(distanciaHaversineKm(LOJA_ORIGEM.lat, LOJA_ORIGEM.lon, lat, lon).toFixed(2));

    let distanciaKm = linhaRetaKm;
    let origemRota = 'haversine-fallback';
    let duracaoMin = null;
    let rotaSuspeita = false;

    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${LOJA_ORIGEM.lon},${LOJA_ORIGEM.lat};${lon},${lat}?overview=false`;
      const osrmResp = await fetch(osrmUrl, {
        headers: { 'User-Agent': 'PastelDoGloria/1.0 (contato@pasteldogloria.local)' },
        signal: AbortSignal.timeout(6000)
      });
      if (osrmResp.ok) {
        const osrmJson = await osrmResp.json();
        const rota = osrmJson?.routes?.[0];
        if (rota && Number.isFinite(Number(rota.distance))) {
          const rotaKm = Number((Number(rota.distance) / 1000).toFixed(2));
          // Sanidade anti-anomalia: se a rota for curta em linha reta mas OSRM estourar >3x, sinaliza suspeita
          if (linhaRetaKm < 2.5 && rotaKm > Math.max(4.5, linhaRetaKm * 3)) {
            rotaSuspeita = true;
            distanciaKm = Number((linhaRetaKm * 1.25).toFixed(2));
            origemRota = 'haversine-sanitized';
          } else {
            distanciaKm = rotaKm;
            origemRota = 'osrm';
          }
          duracaoMin = Number.isFinite(Number(rota.duration)) ? Math.round(Number(rota.duration) / 60) : null;
        }
      }
    } catch {
      // Fallback para distância em linha reta caso o OSRM falhe ou demore
    }

    if (distanciaKm > raioMaximoKm) {
      return res.json({
        disponivel: false,
        distanciaKm,
        linhaRetaKm,
        raioMaximoKm,
        mensagem: `Fora do raio de ${raioMaximoKm} km (${distanciaKm.toFixed(1)} km).`
      });
    }

    // 3. Validação estruturada do endereço da loja (sem depender só de texto solto)
    const endNorm = normalizarTexto(endereco);
    const temRuaLoja = endNorm.includes('manduca nunes');
    const temNumeroLoja = /\b160[a-z]?\b/.test(endNorm);
    const cepLoja = extrairCep(LOJA_ORIGEM.endereco);
    const matchEstruturadoLoja = (temRuaLoja && temNumeroLoja) || (cepLoja && cepEncontrado === cepLoja && temNumeroLoja);
    const dentroRaioPontoLoja = linhaRetaKm <= 0.15;
    const mesmoEnderecoOuProximo = matchEstruturadoLoja || dentroRaioPontoLoja;

    const distanciaEfetivaKm = mesmoEnderecoOuProximo ? 0 : distanciaKm;
    const taxaBaseAteFaixa = taxaMinima;
    const taxa = distanciaEfetivaKm <= faixaBaseKm
      ? Number(taxaBaseAteFaixa.toFixed(2))
      : Number((taxaBaseAteFaixa + (distanciaEfetivaKm - faixaBaseKm) * valorPorKm).toFixed(2));

    const gpsAproximado = temGps && Number.isFinite(accuracyInformada) && accuracyInformada > 150;

    // Log de auditoria para diagnóstico rápido
    console.log('[entrega/calcular]', JSON.stringify({
      endereco,
      cep: cepEncontrado || null,
      fonteGeo,
      lat,
      lon,
      linhaRetaKm,
      distanciaKm,
      distanciaEfetivaKm,
      origemRota,
      rotaSuspeita,
      matchEstruturadoLoja,
      gpsAproximado,
      taxa
    }));

    const payload = {
      disponivel: true,
      endereco: enderecoFormatado,
      cep: cepEncontrado || null,
      lat,
      lon,
      origem: fonteGeo,
      origemRota,
      rotaSuspeita,
      gpsAproximado,
      accuracy: Number.isFinite(accuracyInformada) ? accuracyInformada : null,
      distanciaKm: distanciaEfetivaKm,
      linhaRetaKm,
      duracaoMin,
      raioMaximoKm,
      faixaBaseKm,
      taxaBaseAte2Km: taxaBaseAteFaixa,
      valorPorKm,
      taxa,
      loja: {
        raioMaximoKm,
        valorPorKm,
        taxaMinima,
        tempoEntrega: estado.loja.tempoEntrega,
        entregaAtiva: estado.loja.entregaAtiva
      }
    };

    global.__entregaCache.set(chaveCache, { ts: Date.now(), payload });
    return res.json(payload);
  } catch {
    return res.status(502).json({
      disponivel: false,
      error: 'Falha ao consultar a distância do endereço.'
    });
  }
});

function dataIsoBrasil(isoOrDate = new Date()) {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '';
  const br = new Date(d.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const y = br.getFullYear();
  const m = String(br.getMonth() + 1).padStart(2, '0');
  const day = String(br.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function resumirFluxoCaixa(lancamentos) {
  let entradas = 0;
  let saidas = 0;
  let pedidosCount = 0;
  const totaisPorPagamento = {};

  for (const item of lancamentos) {
    const valor = Number(item.valor || 0);
    const pg = String(item.pagamento || 'Outros');
    if (item.tipo === 'saida') {
      saidas += valor;
    } else {
      entradas += valor;
      if (item.origem === 'pedido') pedidosCount += 1;
      totaisPorPagamento[pg] = Number(((totaisPorPagamento[pg] || 0) + valor).toFixed(2));
    }
  }

  return {
    entradas: Number(entradas.toFixed(2)),
    saidas: Number(saidas.toFixed(2)),
    saldo: Number((entradas - saidas).toFixed(2)),
    pedidosCount,
    totaisPorPagamento
  };
}

app.get('/api/fluxo-caixa', exigirAdmin, (req, res) => {
  const filtroData = String(req.query?.data || '').trim();
  const todos = Array.isArray(estado.fluxoCaixa) ? estado.fluxoCaixa : [];
  const lancamentos = /^\d{4}-\d{2}-\d{2}$/.test(filtroData)
    ? todos.filter((l) => l.data === filtroData)
    : todos;

  res.json({
    data: filtroData || null,
    resumo: resumirFluxoCaixa(lancamentos),
    resumoGeral: resumirFluxoCaixa(todos),
    lancamentos
  });
});

app.post('/api/fluxo-caixa', exigirAdmin, (req, res) => {
  const tipo = req.body?.tipo === 'saida' ? 'saida' : 'entrada';
  const valor = Number(req.body?.valor);
  if (!Number.isFinite(valor) || valor <= 0) {
    return res.status(400).json({ error: 'Informe um valor maior que zero.' });
  }

  const criadoEm = new Date().toISOString();
  const data = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.data || '').trim())
    ? String(req.body.data).trim()
    : dataIsoBrasil(criadoEm);

  const lancamento = {
    id: `cx-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    origem: 'manual',
    tipo,
    categoria: String(req.body?.categoria || (tipo === 'saida' ? 'Insumos' : 'Caixa')).trim(),
    descricao: String(req.body?.descricao || (tipo === 'saida' ? 'Saída manual' : 'Entrada manual')).trim(),
    pagamento: String(req.body?.pagamento || 'Dinheiro').trim(),
    valor: Number(valor.toFixed(2)),
    data,
    criadoEm
  };

  estado.fluxoCaixa = [lancamento, ...(estado.fluxoCaixa || [])].slice(0, 2000);
  salvarEstado(estado);

  return res.status(201).json({
    ok: true,
    lancamento,
    resumoGeral: resumirFluxoCaixa(estado.fluxoCaixa)
  });
});

app.delete('/api/fluxo-caixa/:id', exigirAdmin, (req, res) => {
  const id = String(req.params.id || '').trim();
  const atual = Array.isArray(estado.fluxoCaixa) ? estado.fluxoCaixa : [];
  const alvo = atual.find((l) => l.id === id);
  if (!alvo) return res.status(404).json({ error: 'Lançamento não encontrado.' });

  estado.fluxoCaixa = atual.filter((l) => l.id !== id);
  salvarEstado(estado);
  return res.json({ ok: true, id });
});

app.post('/api/pedidos', (req, res) => {
  const pedido = {
    id: String(req.body?.id || `PED-${Date.now()}`),
    clienteNome: String(req.body?.clienteNome || 'Cliente'),
    telefone: String(req.body?.telefone || ''),
    tipoEntrega: String(req.body?.tipoEntrega || 'Entrega (Delivery)'),
    endereco: String(req.body?.endereco || ''),
    distanciaKm: req.body?.distanciaKm ?? null,
    pagamento: String(req.body?.pagamento || 'Pix'),
    obs: String(req.body?.obs || ''),
    subtotal: Number(req.body?.subtotal || 0),
    taxaEntrega: Number(req.body?.taxaEntrega || 0),
    total: Number(req.body?.total || 0),
    itens: Array.isArray(req.body?.itens) ? req.body.itens : [],
    dataHoraLocal: String(req.body?.dataHoraLocal || ''),
    criadoEm: String(req.body?.criadoEm || new Date().toISOString())
  };

  estado.pedidos.unshift(pedido);
  estado.pedidos = estado.pedidos.slice(0, 500);
  estado.fluxoCaixa = Array.isArray(estado.fluxoCaixa) ? estado.fluxoCaixa : [];
  const jaRegistrado = estado.fluxoCaixa.some((l) => l.origem === 'pedido' && l.pedidoId === pedido.id);
  if (!jaRegistrado && pedido.total > 0) {
    estado.fluxoCaixa.unshift({
      id: `cx-ped-${pedido.id}`,
      origem: 'pedido',
      pedidoId: pedido.id,
      tipo: 'entrada',
      categoria: 'Venda',
      descricao: `Pedido ${pedido.id} • ${pedido.clienteNome}`,
      pagamento: pedido.pagamento || 'Pix',
      valor: Number(pedido.total.toFixed(2)),
      data: dataIsoBrasil(pedido.criadoEm) || dataIsoBrasil(),
      criadoEm: pedido.criadoEm
    });
    estado.fluxoCaixa = estado.fluxoCaixa.slice(0, 2000);
  }
  salvarEstado(estado);
  res.status(201).json({ ok: true, id: pedido.id });
});

app.get('/api/pedidos', exigirAdmin, (req, res) => {
  res.json({ pedidos: estado.pedidos });
});

app.use((err, req, res, next) => {
  console.error('[express]', err?.message || err);
  res.status(500).json({ error: 'Erro interno no servidor.' });
});

process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});

process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err);
});


app.get('/api/db/status', exigirAdmin, (req, res) => {
  let counts = { pedidos: 0, fluxoCaixa: 0, auditLog: 0 };
  if (dbAtivo) {
    try {
      counts.pedidos = dbAtivo.prepare('SELECT COUNT(*) AS n FROM pedidos').get()?.n ?? 0;
      counts.fluxoCaixa = dbAtivo.prepare('SELECT COUNT(*) AS n FROM fluxo_caixa').get()?.n ?? 0;
      counts.auditLog = dbAtivo.prepare('SELECT COUNT(*) AS n FROM audit_log').get()?.n ?? 0;
    } catch (_) {}
  }
  res.json({
    ok: true,
    modo: pgConectado ? `postgres+${dbModo}` : dbModo,
    postgresConectado: pgConectado,
    arquivoDb: DB_FILE,
    arquivoJson: DATA_FILE,
    persistenciaEmMemoria,
    counts
  });
});


app.get('/api/sync', (req, res) => {
  res.json({ ok: true, versao: estadoVersao, postgres: pgConectado });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor rodando na porta ${PORT}`);
  inicializarPostgres().catch(() => {});
});
