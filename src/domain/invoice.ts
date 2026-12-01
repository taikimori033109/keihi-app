// ============================================================
// インボイス制度(適格請求書)と消費税の計算
//   ・登録番号の形の確認
//   ・仕入税額控除の割合(適格請求書が無い仕入れの経過措置・少額特例・帳簿のみの保存で足りる取引〔公共交通機関・出張旅費等〕)
//   ・税込金額から消費税額・控除できる税額を出す
//   金額はすべて円の整数。端数は切り捨て
// ============================================================

/** 税区分: 標準税率 10%・軽減税率 8%・税がかからない(非課税・不課税) */
export type TaxCategory = 'standard10' | 'reduced8' | 'none'

export const TAX_CATEGORY_LABEL: Record<TaxCategory, string> = {
  standard10: '10%',
  reduced8: '8%(軽減)',
  none: '対象外',
}

const RATE_PERCENT: Record<TaxCategory, number> = { standard10: 10, reduced8: 8, none: 0 }

/** 税込金額に含まれる消費税額(国税・地方税の合計。切り捨て) */
export function taxIncluded(amount: number, category: TaxCategory): number {
  const rate = RATE_PERCENT[category]
  if (rate === 0 || amount <= 0) return 0
  return Math.floor((amount * rate) / (100 + rate))
}

/** 登録番号を整える: 全角・空白・ハイフンを除き、先頭の t を T にする。空なら '' */
export function normalizeInvoiceNumber(raw: string): string {
  return raw.normalize('NFKC').replace(/[\s-]/g, '').replace(/^t/, 'T')
}

/** 整えたあとの登録番号の形(T + 13 桁の数字) */
export const INVOICE_NUMBER_PATTERN = /^T\d{13}$/

/** 登録番号の形(T + 13 桁の数字)か。国税庁の公表サイトでの実在の確認はしない(サーバーを持たないため) */
export function isValidInvoiceNumber(raw: string): boolean {
  return INVOICE_NUMBER_PATTERN.test(normalizeInvoiceNumber(raw))
}

/**
 * 適格請求書が無い仕入れ(免税事業者などからの仕入れ)の経過措置。控除できる割合(%)と期間
 *   令和 8 年度税制改正で 80% → 70% → 50% → 30% → 0% に見直された
 *   法改正で変わったときは、この表だけを直す
 */
export const TRANSITIONAL_RATIOS: readonly { from: string; to: string; percent: number }[] = [
  { from: '2023-10-01', to: '2026-09-30', percent: 80 },
  { from: '2026-10-01', to: '2028-09-30', percent: 70 },
  { from: '2028-10-01', to: '2030-09-30', percent: 50 },
  { from: '2030-10-01', to: '2031-09-30', percent: 30 },
]

/** 少額特例(税込 1 万円未満の仕入れは、適格請求書が無くても帳簿だけで控除できる)の期限と上限 */
export const SMALL_AMOUNT_SPECIAL = { until: '2029-09-30', belowAmount: 10_000 } as const

/** 公共交通機関の運賃は、税込 3 万円未満なら適格請求書が要らない(帳簿のみの保存で控除できる) */
export const PUBLIC_TRANSPORT_EXEMPT_BELOW = 30_000

export type DeductionBasis =
  | 'travelAllowance'    // 出張旅費等の特例(旅費規程の日当・宿泊費)
  | 'qualified'          // 適格請求書あり(登録番号あり)
  | 'publicTransport'    // 公共交通機関の 3 万円未満
  | 'smallAmount'        // 少額特例
  | 'transitional'       // 経過措置
  | 'none'               // 控除できない
  | 'notTaxable'         // 税がかからない取引

export const DEDUCTION_BASIS_LABEL: Record<DeductionBasis, string> = {
  travelAllowance: '出張旅費等の特例',
  qualified: '適格請求書',
  publicTransport: '公共交通機関(3 万円未満)',
  smallAmount: '少額特例(1 万円未満)',
  transitional: '経過措置',
  none: '控除できない',
  notTaxable: '税の対象外',
}

export interface DeductionInput {
  /** 支払った日(YYYY-MM-DD) */
  date: string
  /** 税込金額 */
  amount: number
  taxCategory: TaxCategory
  /** 登録番号(形が正しいときだけ適格請求書として扱う) */
  invoiceNumber: string | null
  /** 公共交通機関の運賃か(経費の種類で決まる) */
  isPublicTransport: boolean
  /** 旅費規程にもとづく出張の日当・宿泊費か(出張旅費等の特例で、適格請求書が無くても全額を控除できる) */
  isTravelAllowance?: boolean
  /** 会社が少額特例の対象か(基準期間の課税売上高が 1 億円以下など。会社の設定) */
  smallAmountSpecial: boolean
}

export interface Deduction {
  basis: DeductionBasis
  /** 控除できる割合(%) */
  percent: number
  /** 支払いに含まれる消費税額 */
  tax: number
  /** 控除できる消費税額(切り捨て) */
  deductible: number
}

/** 経過措置の割合(%)。期間の外なら 0 */
export function transitionalPercent(date: string): number {
  return TRANSITIONAL_RATIOS.find((r) => r.from <= date && date <= r.to)?.percent ?? 0
}

/** 仕入税額控除: どの根拠で、何 % を控除できるか */
export function deductionOf(input: DeductionInput): Deduction {
  const tax = taxIncluded(input.amount, input.taxCategory)
  const result = (basis: DeductionBasis, percent: number): Deduction => ({ basis, percent, tax, deductible: Math.floor((tax * percent) / 100) })

  if (input.taxCategory === 'none') return result('notTaxable', 0)
  if (input.isTravelAllowance) return result('travelAllowance', 100)
  if (input.invoiceNumber !== null && isValidInvoiceNumber(input.invoiceNumber)) return result('qualified', 100)
  if (input.isPublicTransport && input.amount < PUBLIC_TRANSPORT_EXEMPT_BELOW) return result('publicTransport', 100)
  if (input.smallAmountSpecial && input.amount < SMALL_AMOUNT_SPECIAL.belowAmount && input.date <= SMALL_AMOUNT_SPECIAL.until) {
    return result('smallAmount', 100)
  }
  const percent = transitionalPercent(input.date)
  return percent > 0 ? result('transitional', percent) : result('none', 0)
}

/** 控除の根拠と割合の短い表示(例: 経過措置 70%) */
export const deductionLabel = (d: Deduction): string => d.basis === 'notTaxable' ? DEDUCTION_BASIS_LABEL[d.basis] : `${DEDUCTION_BASIS_LABEL[d.basis]} ${d.percent}%`
