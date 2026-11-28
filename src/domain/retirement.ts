import type { Cents, RetirementParams } from './types';

export interface RetirementYear {
  age: number;
  year: number;
  /** Patrimônio nominal ao final do ano */
  balance: Cents;
  /** Patrimônio em poder de compra de hoje */
  balanceReal: Cents;
  contributed: Cents;
  earnings: Cents;
}

export interface RetirementResult {
  years: RetirementYear[];
  months: number;
  finalNominal: Cents;
  finalReal: Cents;
  totalContributed: Cents;
  totalEarnings: Cents;
  /** Renda mensal sustentável vivendo apenas do rendimento real (valores de hoje) */
  perpetualIncomeReal: Cents;
  /** Renda mensal consumindo o patrimônio até a expectativa de vida (valores de hoje) */
  drawdownIncomeReal: Cents;
  /** Patrimônio necessário (valores de hoje) para a renda desejada via rendimento real */
  requiredCapitalReal: Cents;
  /** Aporte mensal (valores de hoje) necessário para atingir o patrimônio necessário */
  requiredMonthlyContribution: Cents | null;
  monthlyRealRate: number;
  reachesGoal: boolean;
}

export const monthlyRate = (annualPct: number) => Math.pow(1 + annualPct / 100, 1 / 12) - 1;
export const realAnnualPct = (nominalPct: number, inflationPct: number) => ((1 + nominalPct / 100) / (1 + inflationPct / 100) - 1) * 100;

export function validateRetirement(p: RetirementParams): string | null {
  if (!Number.isFinite(p.currentAge) || p.currentAge < 14 || p.currentAge > 100) return 'Informe uma idade atual entre 14 e 100 anos.';
  if (!Number.isFinite(p.retirementAge) || p.retirementAge <= p.currentAge) return 'A idade de aposentadoria precisa ser maior que a idade atual.';
  if (p.retirementAge > 100) return 'Idade de aposentadoria máxima: 100 anos.';
  if (p.lifeExpectancy <= p.retirementAge) return 'A expectativa de vida precisa ser maior que a idade de aposentadoria.';
  if (p.currentSavings < 0 || p.monthlyContribution < 0 || p.desiredMonthlyIncome < 0) return 'Valores não podem ser negativos.';
  if (p.annualReturnPct < -50 || p.annualReturnPct > 100) return 'Rentabilidade anual fora do intervalo aceito (−50% a 100%).';
  if (p.annualInflationPct < -10 || p.annualInflationPct > 100) return 'Inflação anual fora do intervalo aceito (−10% a 100%).';
  return null;
}

/** Valor presente de uma renda mensal por n meses à taxa r (anuidade). */
const annuityPayment = (pv: number, r: number, n: number) => (n <= 0 ? 0 : r === 0 ? pv / n : (pv * r) / (1 - Math.pow(1 + r, -n)));

/**
 * Simula mês a mês com juros compostos.
 * - Aportes no fim de cada mês.
 * - Se `adjustContributionForInflation`, o aporte é corrigido a cada 12 meses pela inflação.
 * - Valores "reais" são deflacionados pela inflação acumulada (poder de compra de hoje).
 */
export function simulateRetirement(p: RetirementParams): RetirementResult {
  const months = Math.round((p.retirementAge - p.currentAge) * 12);
  const r = monthlyRate(p.annualReturnPct);
  const inf = monthlyRate(p.annualInflationPct);
  const rReal = monthlyRate(realAnnualPct(p.annualReturnPct, p.annualInflationPct));

  let balance = p.currentSavings;
  let contributed = p.currentSavings;
  let contribution = p.monthlyContribution;
  let deflator = 1;
  const startYear = new Date().getFullYear();
  const years: RetirementYear[] = [
    { age: p.currentAge, year: startYear, balance: Math.round(balance), balanceReal: Math.round(balance), contributed: Math.round(contributed), earnings: 0 },
  ];

  for (let m = 1; m <= months; m++) {
    balance = balance * (1 + r) + contribution;
    contributed += contribution;
    deflator *= 1 + inf;
    if (m % 12 === 0 || m === months) {
      const age = p.currentAge + m / 12;
      years.push({
        age: Math.round(age * 10) / 10,
        year: startYear + Math.ceil(m / 12),
        balance: Math.round(balance),
        balanceReal: Math.round(balance / deflator),
        contributed: Math.round(contributed),
        earnings: Math.round(balance - contributed),
      });
    }
    if (m % 12 === 0 && p.adjustContributionForInflation) contribution *= 1 + p.annualInflationPct / 100;
  }

  const finalReal = balance / deflator;
  const drawMonths = Math.round((p.lifeExpectancy - p.retirementAge) * 12);
  const perpetualIncomeReal = Math.max(finalReal * rReal, 0);
  const drawdownIncomeReal = Math.max(annuityPayment(finalReal, rReal, drawMonths), 0);
  const requiredCapitalReal = rReal > 0 ? p.desiredMonthlyIncome / rReal : p.desiredMonthlyIncome * drawMonths;

  // Aporte mensal real constante necessário: FV(real) = PV*(1+rr)^n + PMT*((1+rr)^n − 1)/rr
  const growth = Math.pow(1 + rReal, months);
  const fvFromCurrent = p.currentSavings * growth;
  const gap = requiredCapitalReal - fvFromCurrent;
  let requiredMonthlyContribution: number | null;
  if (gap <= 0) requiredMonthlyContribution = 0;
  else if (months <= 0) requiredMonthlyContribution = null;
  else requiredMonthlyContribution = rReal === 0 ? gap / months : (gap * rReal) / (growth - 1);

  return {
    years,
    months,
    finalNominal: Math.round(balance),
    finalReal: Math.round(finalReal),
    totalContributed: Math.round(contributed),
    totalEarnings: Math.round(balance - contributed),
    perpetualIncomeReal: Math.round(perpetualIncomeReal),
    drawdownIncomeReal: Math.round(drawdownIncomeReal),
    requiredCapitalReal: Math.round(requiredCapitalReal),
    requiredMonthlyContribution: requiredMonthlyContribution == null ? null : Math.round(requiredMonthlyContribution),
    monthlyRealRate: rReal,
    reachesGoal: p.desiredMonthlyIncome === 0 || perpetualIncomeReal >= p.desiredMonthlyIncome,
  };
}

export const DEFAULT_RETIREMENT: RetirementParams = {
  currentAge: 35,
  retirementAge: 65,
  currentSavings: 0,
  monthlyContribution: 50000,
  annualReturnPct: 10,
  annualInflationPct: 4.5,
  desiredMonthlyIncome: 500000,
  lifeExpectancy: 90,
  adjustContributionForInflation: true,
};
