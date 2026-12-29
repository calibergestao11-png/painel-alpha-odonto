// Dados públicos do projeto no Supabase (Settings > API Keys).
// Use só a chave "publishable". NUNCA coloque aqui a chave "secret".
export const SUPABASE_URL = 'https://kgznvbodlxhqicqfawzs.supabase.co';
export const SUPABASE_CHAVE = 'sb_publishable_9woClB2ihzV02Mm2zvrtkQ_jy1zvEPC';

// Vendedor com total separado (total com e total sem). Basta o começo do nome.
export const VENDEDOR_SEPARADO = 'Laurem';

// Dias sem expediente, além dos feriados nacionais. Todo ano: 'mês-dia'. Um ano só: 'ano-mês-dia'.
export const SEM_EXPEDIENTE = { '12-24': 'Véspera de Natal', '12-31': 'Véspera de Ano-Novo' };
