/**
 * FLAG CENTRAL DE FUNCIONALIDADES EXTRAS (REVERSÍVEL)
 *
 * Como controlar:
 * - `false` (padrão atual): oculta da interface os módulos secundários/extras
 *   (Marketplace & Parceiros, Wearables/Sensores/Saúde Conectada, Banners/Promoções internas,
 *   Assistente 360° e telas decorativas/não centrais), mantendo TODO o código, componentes,
 *   dados e rotas originais preservados e redirecionando acessos diretos a rotas ocultas
 *   com segurança para a aba "Plano" (`plan`).
 *
 * COMO RELIGAR TUDO NO FUTURO:
 * - Basta alterar a linha abaixo para:
 *     export const SHOW_EXTRAS = true;
 *   e salvar o arquivo. Todos os menus, cards, banners, buscas, tours e rotas extras
 *   voltarão a ser exibidos imediatamente sem necessidade de recriar componentes.
 */
export const SHOW_EXTRAS = false;

/**
 * FLAG DO BOTÃO FLUTUANTE DE RECEITAS MÁGICAS (CHEF FAB)
 * - `false` (padrão atual): oculta o botão flutuante de chapéu de chef do canto inferior direito.
 * - Para reativar facilmente, basta mudar para `true`.
 */
export const SHOW_CHEF_FAB = false;

/**
 * Aba inicial padrão do aplicativo quando o usuário abre ou clica na logo.
 * - Com `SHOW_EXTRAS = false`: abre diretamente em `plan` (Plano).
 * - Com `SHOW_EXTRAS = true`: abre em `assistant360` (Assistente 360°).
 */
export const DEFAULT_LANDING_TAB = SHOW_EXTRAS ? 'assistant360' : 'plan';

/**
 * Lista de abas/rotas consideradas extras (ocultas enquanto `SHOW_EXTRAS = false`).
 * Nenhuma lógica ou componente foi removido — apenas bloqueado na renderização/navegação.
 */
export const HIDDEN_EXTRA_TABS: ReadonlySet<string> = new Set([
  // 1) Marketplace, loja interna, parceiros comerciais e academias
  'market',
  'frescor',
  'smartplate',
  'academies',
  'partner',
  'delivery',

  // 2) Wearables, sensores, saúde conectada e leitores biométricos/código
  'bloodpressure',
  'glucose',
  'barcode',
  'body',

  // 3) Banners/guias de restaurantes e promoções internas
  'dining',

  // 4) Telas decorativas / extras não centrais
  'assistant360',
  'garden',
  'herbs',
  'juice',
  'habits',
  'comparer',
  'emotional',
  'wellness',
  'gamification',
  'ranking',
  'prediction',
  'notes',
]);

/**
 * Verifica se uma aba/rota pode ser exibida e acessada no modo atual.
 */
export function isTabAllowed(tab: string | null | undefined): boolean {
  if (SHOW_EXTRAS) return true;
  if (!tab) return false;
  return !HIDDEN_EXTRA_TABS.has(tab);
}

/**
 * Resolve uma aba com segurança: se `SHOW_EXTRAS` estiver `false` e a aba solicitada
 * estiver oculta (ex.: acesso via URL `?tab=market`, evento customizado ou link antigo),
 * redireciona com segurança para `'plan'` (Plano) sem erro nem tela branca.
 */
export function resolveAllowedTab<T extends string>(
  tab: string | null | undefined,
  fallback: T = 'plan' as T
): T {
  if (!tab || typeof tab !== 'string') return fallback;
  if (!isTabAllowed(tab)) return fallback;
  return tab as T;
}
