/* Categorias e regras automáticas de classificação.
 * Cada categoria tem palavras-chave (minúsculas, sem acento) procuradas na
 * descrição do lançamento. O usuário pode criar regras próprias pelo app
 * ("aplicar a todos parecidos"), que têm prioridade sobre estas. */
(function () {
  const CATEGORIES = [
    // vem primeiro para "clínica veterinária" não cair em Saúde, nem "Petlove" em Compras online
    { id: 'dev', name: 'Dev', emoji: '🐶', keywords: ['petz', 'cobasi', 'petlove', 'pet love', 'petshop', 'pet shop', 'pet center', 'petcenter', ' pet ', ' pets ', 'veterin', ' vet ', 'vetclin', 'hospital vet', 'racao', 'banho e tosa', ' tosa', ' dogs ', ' dog ', 'cachorro', 'zee.dog', 'zeedog', 'premier pet', 'royal canin', 'fressnapf', 'futterhaus', 'tierarzt', 'tierklinik', 'tierbedarf', 'hundesalon', ' hunde', 'zooplus', ' zoo ', 'finpet'] },
    // casamento antes de Varejo: loja de noivas não é loja de roupa comum
    { id: 'casamento', name: 'Casamento', emoji: '💍', keywords: ['noiva', 'noivas', 'casamento', 'cerimonial', 'buffet', 'casar *', 'casar.com', 'alianca', 'convites'] },
    { id: 'mercado', name: 'Mercado', emoji: '🛒', keywords: ['supermerc', 'mercado ', 'carrefour', 'pao de acucar', 'assai', 'atacad', 'extra ', 'hortifruti', 'sacolao', 'billa', 'spar', 'hofer', 'lidl', 'rewe', 'penny', 'aldi', 'edeka', 'merkur', 'dm drogerie', 'padaria', 'acougue', 'casa de carnes', 'peixaria', 'emporio', 'quitanda'] },
    { id: 'restaurantes', name: 'Restaurantes & Delivery', emoji: '🍽️', keywords: ['ifood', 'rappi', 'uber eats', 'ubereats', 'lieferando', 'foodora', 'wolt', 'restaur', 'lanchon', 'pizz', 'burger', 'mcdonald', 'starbucks', 'cafe', 'bar ', 'sushi', 'kebab', 'bistro', 'ifd*', 'jim.com', 'jim com', 'balcao', 'ristorante', 'trattoria', 'osteria', 'churrasc', 'cervejaria', 'boteco', 'diner', 'brasserie', 'temaki', 'gastronomia', 'churros'] },
    { id: 'transporte', name: 'Transporte', emoji: '🚗', keywords: ['uber', '99 ', '99app', 'posto', 'shell', 'ipiranga', 'petrobras', 'combust', 'estacion', 'sem parar', 'conectcar', 'wiener linien', 'oebb', 'obb', 'bolt', 'taxi', 'parking', 'omv', 'bp ', 'premmia', 'martelinho', 'auto center', 'autocenter', 'oficina', 'lava car', 'lavacar', 'pneu', 'estapar', 'zona azul'] },
    { id: 'assinaturas', name: 'Assinaturas', emoji: '📺', keywords: ['netflix', 'spotify', 'prime video', 'amazon prime', 'disney', 'hbo', 'max.com', 'apple.com', 'icloud', 'google one', 'youtube', 'deezer', 'globoplay', 'paramount', 'chatgpt', 'openai', 'claude', 'anthropic', 'adobe', 'microsoft'] },
    { id: 'compras', name: 'Compras online', emoji: '📦', keywords: ['amazon', 'amzn', 'mercadolivre', 'mercado livre', 'mercadopago', 'mp *', 'shopee', 'shein', 'aliexpress', 'magalu', 'magazine luiza', 'americanas', 'temu', 'zalando', 'ebay', 'kabum', 'netshoes', 'dafiti', 'casas bahia', 'pontofrio', 'submarino'] },
    { id: 'varejo', name: 'Varejo & Lojas', emoji: '🛍️', keywords: ['renner', 'riachuelo', 'c&a', 'cea ', 'zara', 'h&m', 'hm ', 'decathlon', 'centauro', 'pernambucanas', 'marisa', 'hering', 'havaianas', 'nike', 'adidas', 'puma', 'primark', 'kik ', 'mango', 'uniqlo', 'lojas', 'loja ', 'shopping', 'mediamarkt', 'media markt', 'saturn', 'fnac', 'kalunga', 'thalia', 'muller', 'intimissimi', 'schutz', 'arezzo', 'anacapri', 'bagaggio', 'samsonite', 'track & field', 'track&field', 'track field', 'farm rio', 'animale', 'osklen'] },
    { id: 'saude', name: 'Saúde & Beleza', emoji: '💊', keywords: ['farmac', 'drogasil', 'droga raia', 'drogaria', 'pague menos', 'apotheke', 'hospital', 'clinic', 'laborat', 'medic', 'odonto', 'academia', 'smartfit', 'gym', 'salao', 'barbear', 'otica', 'fisioterap', 'raia', 'skinceuticals', 'estetica', 'dermato', 'pilates', 'fitness', 'crossfit', 'nutricion', 'sephora', 'boticario', 'natura', 'douglas', 'bipa', 'perfumaria', 'cosmetic', 'makeup', 'make up', 'loccitane'] },
    // pagamentos a pessoas (personal, terapia, faxina…); "ASA*" = cobranças feitas pelo Asaas
    { id: 'servicos', name: 'Serviços', emoji: '🧰', keywords: [' asa*', ' asa *', 'asaas', 'personal', 'faxina', 'diarista', 'lavanderia', 'costureira', 'psicolog', 'terapia'] },
    // Viagem vem antes de Lazer: "HEADOUT TEAMLAB" é passeio comprado na viagem
    { id: 'viagem', name: 'Viagem', emoji: '✈️', keywords: ['airbnb', 'booking', 'hotel', 'hostel', 'pousada', 'resort', 'latam', 'gol linhas', 'azul linhas', 'tap air', ' tap ', 'ryanair', 'easyjet', 'austrian', 'lufthansa', 'wizz', 'emirates', 'qatar', 'klm', 'air france', 'iberia', 'turkish', 'decolar', 'expedia', 'hoteis.com', 'hotels.com', 'trivago', 'skyscanner', 'kiwi.com', 'maxmilhas', '123milhas', 'getyourguide', 'viator', 'klook', 'headout', 'civitatis', 'localiza', 'movida', 'rentcars', 'hertz', 'sixt', 'europcar', 'flixbus', 'trainline', 'duty free', 'aeroporto', 'airport', 'seguro viagem', 'assist card', 'travel'] },
    { id: 'lazer', name: 'Lazer', emoji: '🎟️', keywords: ['cinema', 'cinemark', 'ingresso', 'sympla', 'eventim', 'ticketmaster', 'oeticket', 'wien ticket', 'steam', 'playstation', 'xbox', 'nintendo', 'teatro', 'show ', 'museu', 'museum', 'parque', 'teamlab', 'boliche', 'karaoke', 'escape', 'theater', 'konzert'] },
    { id: 'casa', name: 'Casa', emoji: '🏠', keywords: ['leroy', 'ikea', 'tok&stok', 'telhanorte', 'obi ', 'hornbach', 'casas bahia', 'mobly', 'xxxlutz', 'consul', 'brastemp', 'electrolux', 'planejados', 'moveis', 'marcenaria', 'camicado', 'westwing'] },
    { id: 'contas', name: 'Contas & Moradia', emoji: '💡', keywords: ['aluguel', 'condominio', 'energia', 'enel', 'cemig', 'light ', 'sabesp', 'agua', 'internet', 'vivo', 'claro', 'tim ', 'oi ', 'net ', 'wien energie', 'a1 ', 'magenta', 'drei', 'fibra', 'seguro', 'yelum', 'tarifa', 'anuidade', 'allianz', 'porto seguro', 'mapfre'] },
    { id: 'educacao', name: 'Educação', emoji: '📚', keywords: ['udemy', 'alura', 'coursera', 'escola', 'faculdade', 'curso', 'livraria', 'duolingo'] },
    { id: 'creditos', name: 'Estornos & Créditos', emoji: '↩️', keywords: [] },
    { id: 'outros', name: 'Outros', emoji: '🧾', keywords: [] },
  ];

  const byId = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

  function normalize(s) {
    return (' ' + String(s || '') + ' ')
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/\s+/g, ' ');
  }

  /** Chave do "estabelecimento": descrição sem números, parcelas e pontuação. */
  function merchantKey(desc) {
    return normalize(desc)
      .replace(/parcela\s*\d+\s*(de|\/)\s*\d+/g, '')
      .replace(/\d+\s*\/\s*\d+/g, '')
      .replace(/[^a-z ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ').slice(0, 3).join(' ');
  }

  // palavras-chave próprias do casal (lojas do bairro, profissionais…): vêm do arquivo de
  // ajustes pessoais, ficam só no aparelho e têm prioridade sobre as padrão
  let extra = [];
  function setKeywords(map) {
    extra = Object.entries(map || {}).flatMap(([id, kws]) => (kws || []).map(k => [normalize(k).trim(), id])).filter(([k]) => k);
  }

  function categorize(desc, userRules) {
    const key = merchantKey(desc);
    if (userRules && key && userRules[key]) return userRules[key];
    const n = normalize(desc);
    for (const [k, id] of extra) if (byId[id] && n.includes(k)) return id;
    for (const c of CATEGORIES) {
      if (c.keywords.some(k => n.includes(k))) return c.id;
    }
    return 'outros';
  }

  /** Categorias criadas pelo casal (ex.: gastos com os pais). Entram antes de Estornos/Outros
   *  e não têm palavras-chave: são escolhidas à mão ou por regra aprendida. */
  function setCustom(list) {
    for (let i = CATEGORIES.length - 1; i >= 0; i--) if (CATEGORIES[i].custom) { delete byId[CATEGORIES[i].id]; CATEGORIES.splice(i, 1); }
    const at = CATEGORIES.findIndex(c => c.id === 'creditos');
    (list || []).forEach((c, i) => {
      const cat = { id: c.id, name: c.name, emoji: c.emoji || '🏷️', keywords: [], custom: true };
      CATEGORIES.splice(at + i, 0, cat); byId[cat.id] = cat;
    });
  }

  window.Cats = { CATEGORIES, byId, categorize, merchantKey, normalize, setCustom, setKeywords };
})();
