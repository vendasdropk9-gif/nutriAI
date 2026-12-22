import ptBRJson from '../../locales/pt-BR/common.json';

/**
 * Brazilian Portuguese (BR / pt-BR) Localization Bundle
 * Features authentic Brazilian Portuguese nutrition, culinary terminology, metric measurements, and R$ BRL.
 */
export const ptBR = {
  ...ptBRJson,
  locale: 'pt-BR',
  country: 'Brasil',
  currency: 'BRL',
  currency_symbol: 'R$',
  region_name: 'Brasil',

  // Weekdays (full & short) & meals for bidirectional parity with en-US
  'Segunda-feira': 'Segunda-feira',
  'Terça-feira': 'Terça-feira',
  'Quarta-feira': 'Quarta-feira',
  'Quinta-feira': 'Quinta-feira',
  'Sexta-feira': 'Sexta-feira',
  'Sábado': 'Sábado',
  'Domingo': 'Domingo',
  'Segunda': 'Segunda',
  'Terça': 'Terça',
  'Quarta': 'Quarta',
  'Quinta': 'Quinta',
  'Sexta': 'Sexta',
  'Seg': 'Seg',
  'Ter': 'Ter',
  'Qua': 'Qua',
  'Qui': 'Qui',
  'Sex': 'Sex',
  'Sáb': 'Sáb',
  'Sab': 'Sáb',
  'Dom': 'Dom',
  'Café da Manhã': 'Café da Manhã',
  'Almoço': 'Almoço',
  'Lanche': 'Lanche',
  'Lanches': 'Lanches',
  'Jantar': 'Jantar',
  snacks: 'Lanches',

  common: {
    save: 'Salvar',
    cancel: 'Cancelar',
    back: 'Voltar',
    next: 'Próximo',
    recipes: 'Receitas',
    my_progress: 'Meu progresso',
    lose_weight: 'Quero emagrecer',
    gain_mass: 'Quero ganhar massa',
    loading: 'Carregando...',
    close: 'Fechar',
    confirm: 'Confirmar',
    customise: 'Personalizar',
    customize: 'Personalizar',
    favourites: 'Favoritos',
    favorites: 'Favoritos',
    colour: 'Cor',
    color: 'Cor',
    flavour: 'Sabor',
    flavor: 'Sabor',
    fibre: 'Fibras',
    fiber: 'Fibras',
    programme: 'Programa',
    program: 'Programa',
    optimised: 'Otimizado',
    optimized: 'Otimizado',
    personalised: 'Personalizado',
    personalized: 'Personalizado'
  },
  my_progress: 'Meu progresso',
  lose_weight: 'Quero emagrecer',
  gain_mass: 'Quero ganhar massa',
};

export default ptBR;
