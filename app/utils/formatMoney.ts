/** تنسيق المبالغ بخط mono مع رمز العملة بجانبها */
export function formatMoney(amount: number | string | null | undefined, currency: 'EGP' | 'USD' | 'EUR' | string = 'EGP') {
  const value = Number(amount ?? 0)
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0)

  return `${formatted} ${currency}`
}
