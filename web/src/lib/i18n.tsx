import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "es" | "pt" | "en";
export const LANGS: { id: Lang; label: string }[] = [
  { id: "es", label: "Español" }, { id: "pt", label: "Português" }, { id: "en", label: "English" },
];

const es = {
  tagline: "Tu plata rinde hasta el día que pagas.",
  s1_t: "Guarda en dólares", s1_b: "Tu saldo rinde a la mejor tasa del momento — bonos Etherfuse o Blend — y cambias cuando quieras.",
  s2_t: "Programa tus cuotas", s2_b: "El arriendo en Brasil, el colegio, la mesada: llegan solos por PIX el día que toca.",
  s3_t: "Saca a PIX cuando quieras", s3_b: "Retira a cualquier llave PIX en Brasil, vía Abroad.",
  start_demo: "Probar la demo", start_demo_sub: "Sin registro", testnet: "Testnet · dinero de prueba",
  login_wallet: "Tengo wallet", creating_wallet: "Creando tu wallet…",
  tab_home: "Inicio", tab_plans: "Cuotas", tab_pix: "PIX", tab_more: "Más",
  yield_src: "Dónde rinde tu plata", rates_live: "tasas reales, al día", best: "MEJOR", current: "Actual", switch: "Cambiar",
  switch_to: "Mover a {x}", better_hint: "Hoy rinde más {x} ({r}). Un toque y tus ahorros se mueven, sin perder nada.",
  src_ustry: "Bonos del Tesoro de EE. UU. · en dólares", src_cetes: "Bonos de México · en pesos (riesgo cambiario)",
  src_tesouro: "Tesouro de Brasil · en reales (riesgo cambiario)", src_blend: "Préstamos USDC en Blend · tasa variable",
  yield_note: "Las tasas vienen de Etherfuse y Blend en vivo. En testnet el dinero no se invierte de verdad.",
  savings: "Tus ahorros", earning: "rindiendo {apy} al año", today: "+{x} desde que entraste",
  in_wallet: "En tu wallet", deposit: "Guardar", withdraw: "Sacar", top_up: "Recargar",
  amount: "Monto", max: "Máx.",
  demo_title: "Prueba Rinde en 6 pasos",
  d1: "Pide 500 dólares de prueba", d1_b: "Se crea tu cuenta y te llegan 500 TUSD.",
  d2: "Guarda 100", d2_b: "Empiezan a rendir desde este segundo.",
  d3: "Programa 3 cuotas de 40 por PIX", d3_b: "El arriendo de Ana (ana@exemplo.com.br), una cada minuto. Ojo: 100 no alcanza para 120.",
  d4: "Mira cómo se pagan solas", d4_b: "El cobrador automático cobra cada minuto. La 3ª quedará parcial.",
  d5: "Recarga y se completa", d5_b: "Recarga 30: el siguiente intento cobra solo lo que faltaba.",
  d6: "Saca el resto a PIX", d6_b: "Retira a una llave PIX vía Abroad.",
  go: "Hacer", done_step: "Listo",
  plans: "Tus cuotas", incoming: "Te pagan", new_plan: "Nueva cuota",
  to: "¿A quién?", to_ph: "Dirección G…", every: "Cada", count: "Cuotas", first: "Primera",
  per_min: "minuto", per_day: "día", per_month: "mes", now: "ahora", memo: "Concepto", memo_ph: "arriendo, colegio…",
  create: "Programar", cancel: "Cancelar plan", collect_now: "Cobrar ahora",
  st_active: "Activa", st_completed: "Completada", st_cancelled: "Cancelada",
  o_paid: "Pagada", o_partial: "Parcial", o_failed: "Sin fondos", o_late: "Vencida", o_pending: "Pendiente",
  of: "de", next_in: "próxima en {t}", due_now: "toca ahora", paid_total: "Pagado",
  partial_hint: "Faltan {x}. Se reintenta solo cada minuto; recarga para completarla.",
  failed_hint: "No había saldo. Se reintenta solo cada minuto; recarga y se cobra.",
  no_plans: "Aún no tienes cuotas programadas.",
  pix_title: "Sacar a PIX", pix_sub: "Vía Abroad · USDC en Stellar → reales por PIX",
  pix_key: "Llave PIX", pix_key_ph: "email, CPF, celular…", brl: "Reales a recibir", you_send: "Envías",
  fee: "Comisión", rate: "Cambio", quote: "Cotizar", confirm_pix: "Confirmar y enviar",
  pix_fail_tip: "Tip: una llave con \"falla\" simula que el banco la rechaza (y ves el reembolso).",
  ps_quote: "Cotización", ps_withdraw: "Sacar de ahorros", ps_send: "Enviar a Abroad", ps_pix: "PIX al banco",
  AWAITING_PAYMENT: "Esperando tu envío", PROCESSING: "Procesando", PAYMENT_COMPLETED: "PIX enviado",
  PAYMENT_FAILED: "El banco rechazó el PIX", WRONG_AMOUNT: "Monto distinto", EXPIRED: "Cotización vencida", REFUNDED: "Reembolsado a tu wallet",
  pix_pending_send: "Sacaste de ahorros pero no se envió a Abroad. Tu plata está en tu wallet.",
  retry_send: "Reintentar envío", back_to_savings: "Devolver a ahorros",
  history: "Retiros PIX", new_pix: "Nuevo retiro",
  more: "Más", account: "Cuenta", language: "Idioma", market: "Activo", contracts: "Contratos",
  how: "Cómo funciona", copied: "Copiado", logout: "Salir",
  working: "firmando…", done: "listo", view_tx: "Ver tx", funding: "Creando tu cuenta de prueba…", trustline: "Activando TUSD en tu cuenta…",
  connect_first: "Conecta una wallet primero",
  err_amount: "Monto inválido", err_savings: "No tienes tantos ahorros", err_liquidity: "El fondo no tiene liquidez ahora",
  err_plan: "Revisa los datos de la cuota", err_noplan: "Esa cuota no existe", err_inactive: "La cuota ya no está activa",
  err_notdue: "Todavía no toca esa cuota", err_claimed: "Ya pediste tus dólares de prueba", err_faucet_empty: "El faucet está vacío",
  err_balance: "Saldo insuficiente", err_trust: "Falta activar el activo (trustline)",
  dest: "Destino", dest_pix: "Llave PIX (Brasil)", dest_stellar: "Cuenta Stellar", pix_out: "PIX enviados", pix_partial: "PIX parcial", payee_no_trust: "Esa cuenta no tiene activado TUSD: no podría recibir las cuotas.", pix_plan_note: "Cada cuota sale de tus ahorros y llega como PIX vía Abroad. Tu llave no queda pública: solo su hash.",
  usdc_note: "Mismo contrato sobre USDC de Circle. Pide USDC en faucet.circle.com.",
};
type Dict = typeof es;

const pt: Dict = {
  tagline: "Seu dinheiro rende até o dia de pagar.",
  s1_t: "Guarde em dólares", s1_b: "Seu saldo rende à melhor taxa do momento — títulos Etherfuse ou Blend — e você troca quando quiser.",
  s2_t: "Programe suas parcelas", s2_b: "Aluguel, escola, a mesada da família: chegam sozinhos por PIX no dia certo.",
  s3_t: "Saque no PIX quando quiser", s3_b: "Retire para qualquer chave PIX no Brasil, via Abroad.",
  start_demo: "Testar a demo", start_demo_sub: "Sem cadastro", testnet: "Testnet · dinheiro de teste",
  login_wallet: "Tenho carteira", creating_wallet: "Criando sua carteira…",
  tab_home: "Início", tab_plans: "Parcelas", tab_pix: "PIX", tab_more: "Mais",
  yield_src: "Onde seu dinheiro rende", rates_live: "taxas reais, atualizadas", best: "MELHOR", current: "Atual", switch: "Trocar",
  switch_to: "Mover para {x}", better_hint: "Hoje {x} rende mais ({r}). Um toque e suas economias mudam, sem perder nada.",
  src_ustry: "Títulos do Tesouro dos EUA · em dólares", src_cetes: "Títulos do México · em pesos (risco cambial)",
  src_tesouro: "Tesouro do Brasil · em reais (risco cambial)", src_blend: "Empréstimos USDC na Blend · taxa variável",
  yield_note: "As taxas vêm ao vivo da Etherfuse e da Blend. Na testnet o dinheiro não é investido de verdade.",
  savings: "Suas economias", earning: "rendendo {apy} ao ano", today: "+{x} desde que entrou",
  in_wallet: "Na sua carteira", deposit: "Guardar", withdraw: "Sacar", top_up: "Recarregar",
  amount: "Valor", max: "Máx.",
  demo_title: "Teste o Rinde em 6 passos",
  d1: "Peça 500 dólares de teste", d1_b: "Sua conta é criada e chegam 500 TUSD.",
  d2: "Guarde 100", d2_b: "Começam a render neste segundo.",
  d3: "Programe 3 parcelas de 40 por PIX", d3_b: "O aluguel da Ana (ana@exemplo.com.br), uma por minuto. 100 não cobre 120.",
  d4: "Veja pagarem sozinhas", d4_b: "O cobrador automático roda a cada minuto. A 3ª ficará parcial.",
  d5: "Recarregue e completa", d5_b: "Recarregue 30: a próxima tentativa cobra só o que faltava.",
  d6: "Saque o resto no PIX", d6_b: "Retire para uma chave PIX via Abroad.",
  go: "Fazer", done_step: "Pronto",
  plans: "Suas parcelas", incoming: "Te pagam", new_plan: "Nova parcela",
  to: "Para quem?", to_ph: "Endereço G…", every: "A cada", count: "Parcelas", first: "Primeira",
  per_min: "minuto", per_day: "dia", per_month: "mês", now: "agora", memo: "Descrição", memo_ph: "aluguel, escola…",
  create: "Programar", cancel: "Cancelar plano", collect_now: "Cobrar agora",
  st_active: "Ativa", st_completed: "Concluída", st_cancelled: "Cancelada",
  o_paid: "Paga", o_partial: "Parcial", o_failed: "Sem saldo", o_late: "Vencida", o_pending: "Pendente",
  of: "de", next_in: "próxima em {t}", due_now: "vence agora", paid_total: "Pago",
  partial_hint: "Faltam {x}. Tenta de novo a cada minuto; recarregue para completar.",
  failed_hint: "Não havia saldo. Tenta de novo a cada minuto; recarregue e cobra.",
  no_plans: "Você ainda não tem parcelas programadas.",
  pix_title: "Sacar no PIX", pix_sub: "Via Abroad · USDC na Stellar → reais por PIX",
  pix_key: "Chave PIX", pix_key_ph: "email, CPF, celular…", brl: "Reais a receber", you_send: "Você envia",
  fee: "Taxa", rate: "Câmbio", quote: "Cotar", confirm_pix: "Confirmar e enviar",
  pix_fail_tip: "Dica: uma chave com \"falla\" simula recusa do banco (e você vê o reembolso).",
  ps_quote: "Cotação", ps_withdraw: "Sacar das economias", ps_send: "Enviar à Abroad", ps_pix: "PIX ao banco",
  AWAITING_PAYMENT: "Aguardando seu envio", PROCESSING: "Processando", PAYMENT_COMPLETED: "PIX enviado",
  PAYMENT_FAILED: "O banco recusou o PIX", WRONG_AMOUNT: "Valor diferente", EXPIRED: "Cotação vencida", REFUNDED: "Reembolsado na sua carteira",
  pix_pending_send: "Você sacou das economias mas não enviou à Abroad. O dinheiro está na sua carteira.",
  retry_send: "Tentar enviar de novo", back_to_savings: "Voltar às economias",
  history: "Saques PIX", new_pix: "Novo saque",
  more: "Mais", account: "Conta", language: "Idioma", market: "Ativo", contracts: "Contratos",
  how: "Como funciona", copied: "Copiado", logout: "Sair",
  working: "assinando…", done: "pronto", view_tx: "Ver tx", funding: "Criando sua conta de teste…", trustline: "Ativando TUSD na sua conta…",
  connect_first: "Conecte uma carteira primeiro",
  err_amount: "Valor inválido", err_savings: "Você não tem tudo isso guardado", err_liquidity: "O fundo está sem liquidez agora",
  err_plan: "Revise os dados da parcela", err_noplan: "Essa parcela não existe", err_inactive: "A parcela não está mais ativa",
  err_notdue: "Essa parcela ainda não venceu", err_claimed: "Você já pediu seus dólares de teste", err_faucet_empty: "O faucet está vazio",
  err_balance: "Saldo insuficiente", err_trust: "Falta ativar o ativo (trustline)",
  dest: "Destino", dest_pix: "Chave PIX (Brasil)", dest_stellar: "Conta Stellar", pix_out: "PIX enviados", pix_partial: "PIX parcial", payee_no_trust: "Essa conta não ativou TUSD: não poderia receber as parcelas.", pix_plan_note: "Cada parcela sai das suas economias e chega como PIX via Abroad. Sua chave não fica pública: só o hash.",
  usdc_note: "Mesmo contrato sobre USDC da Circle. Peça USDC em faucet.circle.com.",
};

const en: Dict = {
  tagline: "Your money earns until the day you pay.",
  s1_t: "Save in dollars", s1_b: "Your balance earns at the best live rate — Etherfuse bonds or Blend — and you can switch anytime.",
  s2_t: "Schedule installments", s2_b: "Rent in Brazil, school, money for family: delivered by PIX on the due date.",
  s3_t: "Cash out to PIX anytime", s3_b: "Withdraw to any PIX key in Brazil, via Abroad.",
  start_demo: "Try the demo", start_demo_sub: "No sign-up", testnet: "Testnet · test money",
  login_wallet: "I have a wallet", creating_wallet: "Creating your wallet…",
  tab_home: "Home", tab_plans: "Plans", tab_pix: "PIX", tab_more: "More",
  yield_src: "Where your money earns", rates_live: "real rates, live", best: "BEST", current: "Current", switch: "Switch",
  switch_to: "Move to {x}", better_hint: "{x} earns more today ({r}). One tap moves your savings, nothing lost.",
  src_ustry: "US Treasury bills · in dollars", src_cetes: "Mexican bonds · in pesos (FX risk)",
  src_tesouro: "Brazilian Tesouro · in reais (FX risk)", src_blend: "USDC lending on Blend · variable rate",
  yield_note: "Rates come live from Etherfuse and Blend. On testnet the money isn't actually invested.",
  savings: "Your savings", earning: "earning {apy} a year", today: "+{x} since you joined",
  in_wallet: "In your wallet", deposit: "Save", withdraw: "Withdraw", top_up: "Top up",
  amount: "Amount", max: "Max",
  demo_title: "Try Rinde in 6 steps",
  d1: "Get 500 test dollars", d1_b: "Your account is created and 500 TUSD arrive.",
  d2: "Save 100", d2_b: "They start earning this very second.",
  d3: "Schedule 3 × 40 by PIX", d3_b: "Ana's rent (ana@exemplo.com.br), one per minute. Note: 100 doesn't cover 120.",
  d4: "Watch them pay themselves", d4_b: "The keeper collects every minute. The 3rd will be partial.",
  d5: "Top up and it completes", d5_b: "Top up 30: the next attempt charges only what was missing.",
  d6: "Cash out the rest to PIX", d6_b: "Withdraw to a PIX key via Abroad.",
  go: "Do it", done_step: "Done",
  plans: "Your plans", incoming: "Paying you", new_plan: "New plan",
  to: "To whom?", to_ph: "G… address", every: "Every", count: "Installments", first: "First",
  per_min: "minute", per_day: "day", per_month: "month", now: "now", memo: "Concept", memo_ph: "rent, school…",
  create: "Schedule", cancel: "Cancel plan", collect_now: "Collect now",
  st_active: "Active", st_completed: "Completed", st_cancelled: "Cancelled",
  o_paid: "Paid", o_partial: "Partial", o_failed: "No funds", o_late: "Late", o_pending: "Pending",
  of: "of", next_in: "next in {t}", due_now: "due now", paid_total: "Paid",
  partial_hint: "{x} missing. Retries every minute; top up to complete it.",
  failed_hint: "No balance. Retries every minute; top up and it's collected.",
  no_plans: "No installments scheduled yet.",
  pix_title: "Cash out to PIX", pix_sub: "Via Abroad · USDC on Stellar → reais over PIX",
  pix_key: "PIX key", pix_key_ph: "email, CPF, phone…", brl: "Reais to receive", you_send: "You send",
  fee: "Fee", rate: "Rate", quote: "Get quote", confirm_pix: "Confirm and send",
  pix_fail_tip: "Tip: a key containing \"falla\" simulates a bank rejection (and you see the refund).",
  ps_quote: "Quote", ps_withdraw: "Withdraw from savings", ps_send: "Send to Abroad", ps_pix: "PIX to bank",
  AWAITING_PAYMENT: "Waiting for your transfer", PROCESSING: "Processing", PAYMENT_COMPLETED: "PIX sent",
  PAYMENT_FAILED: "Bank rejected the PIX", WRONG_AMOUNT: "Wrong amount", EXPIRED: "Quote expired", REFUNDED: "Refunded to your wallet",
  pix_pending_send: "You withdrew from savings but it wasn't sent to Abroad. The money is in your wallet.",
  retry_send: "Retry sending", back_to_savings: "Back to savings",
  history: "PIX withdrawals", new_pix: "New withdrawal",
  more: "More", account: "Account", language: "Language", market: "Asset", contracts: "Contracts",
  how: "How it works", copied: "Copied", logout: "Log out",
  working: "signing…", done: "done", view_tx: "View tx", funding: "Creating your test account…", trustline: "Enabling TUSD on your account…",
  connect_first: "Connect a wallet first",
  err_amount: "Invalid amount", err_savings: "You don't have that much saved", err_liquidity: "The fund has no liquidity right now",
  err_plan: "Check the plan details", err_noplan: "That plan doesn't exist", err_inactive: "The plan is no longer active",
  err_notdue: "That installment isn't due yet", err_claimed: "You already got your test dollars", err_faucet_empty: "The faucet is empty",
  err_balance: "Insufficient balance", err_trust: "Asset not enabled (trustline)",
  dest: "Destination", dest_pix: "PIX key (Brazil)", dest_stellar: "Stellar account", pix_out: "PIX sent", pix_partial: "Partial PIX", payee_no_trust: "That account hasn't enabled TUSD: it couldn't receive the installments.", pix_plan_note: "Each installment leaves your savings and arrives as PIX via Abroad. Your key isn't public: only its hash.",
  usdc_note: "Same contract on Circle USDC. Get USDC at faucet.circle.com.",
};

const DICTS: Record<Lang, Dict> = { es, pt, en };
export type Key = keyof Dict;
export const locale = (l: Lang) => (l === "pt" ? "pt-BR" : l === "en" ? "en-US" : "es-CO");

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: Key | string, p?: Record<string, string | number>) => string };
const C = createContext<Ctx>(null!);
export const useI18n = () => useContext(C);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    const s = localStorage.getItem("rinde.lang") as Lang | null;
    if (s) return s;
    const n = navigator.language.slice(0, 2);
    return n === "pt" ? "pt" : n === "en" ? "en" : "es";
  });
  useEffect(() => { localStorage.setItem("rinde.lang", lang); document.documentElement.lang = lang; }, [lang]);
  const t: Ctx["t"] = (k, p) => {
    let s = (DICTS[lang] as Record<string, string>)[k] ?? (es as Record<string, string>)[k] ?? k;
    if (p) for (const [a, b] of Object.entries(p)) s = s.replace(`{${a}}`, String(b));
    return s;
  };
  return <C.Provider value={{ lang, setLang, t }}>{children}</C.Provider>;
}
