// ============================================================
// デモの初期データ(すべて架空)。「初期データに戻す」でもこれを入れ直す
//   2 社分を持ち、会社を切り替えて、データが混ざらないことを見せられるようにする
// ============================================================
import type { Employee } from '@/domain/types'
import { DATA_VERSION, type AppData } from './schema'

const emp = (companyId: string, id: string, name: string, title: string, managerId: string | null, flags: Partial<Pick<Employee, 'isAccounting' | 'isAdmin'>> = {}): Employee => ({
  id, companyId, name, title, managerId, isAccounting: flags.isAccounting ?? false, isAdmin: flags.isAdmin ?? false,
})

export function seedData(): AppData {
  return {
    version: DATA_VERSION,
    companies: [
      { id: 'c-mihon', name: '株式会社ミホン商事' },
      { id: 'c-sample', name: '合同会社サンプル工房' },
    ],
    employees: [
      // 株式会社ミホン商事: 社長 → 営業部長 → 営業部員 2 人。経理担当は社長の直下
      emp('c-mihon', 'e-m-ceo', '見本 一郎', '代表取締役', null, { isAdmin: true }),
      emp('c-mihon', 'e-m-sales-mgr', '架空 花子', '営業部長', 'e-m-ceo'),
      emp('c-mihon', 'e-m-sales-1', '試験 太郎', '営業部員', 'e-m-sales-mgr'),
      emp('c-mihon', 'e-m-sales-2', '仮名 次郎', '営業部員', 'e-m-sales-mgr'),
      emp('c-mihon', 'e-m-acc', '例示 三郎', '経理担当', 'e-m-ceo', { isAccounting: true }),
      // 合同会社サンプル工房: 代表 → 社員。代表が経理も兼ねる小さな会社
      emp('c-sample', 'e-s-rep', '模擬 四郎', '代表社員', null, { isAccounting: true, isAdmin: true }),
      emp('c-sample', 'e-s-staff', '仮置 五月', '社員', 'e-s-rep'),
    ],
  }
}
