import { TABLE_ROWS } from '@/lib/structure'

// Grupos de usuário = agrupamentos editáveis da tabela. Manutenção e
// Qualidade são linhas avulsas editadas pelo grupo Eng (ver DEPT_OWNER).
export const USER_GROUPS = [
  { key: 'outros', label: 'Outros', tableGroup: 'OUTROS' },
  { key: 'pcp', label: 'PCP', tableGroup: 'PCP' },
  { key: 'eng', label: 'Eng', tableGroup: 'Eng' },
  { key: 'prensa', label: 'Prensa', tableGroup: 'PRENSA' },
  { key: 'producao', label: 'Produção', tableGroup: 'Produção' },
] as const

export type UserGroup = (typeof USER_GROUPS)[number]['key']

export function isUserGroup(value: unknown): value is UserGroup {
  return USER_GROUPS.some(g => g.key === value)
}

export function userGroupLabel(group: string | null | undefined): string {
  return USER_GROUPS.find(g => g.key === group)?.label ?? '—'
}

// departmentKey -> chave do grupo de usuário dono da linha (undefined = só admin)
const DEPT_OWNER: Record<string, UserGroup | undefined> = {}
for (const row of TABLE_ROWS) {
  if (row.type !== 'leaf') continue
  DEPT_OWNER[row.key] = USER_GROUPS.find(g => g.tableGroup === row.group)?.key
}
// Manutenção e Qualidade são linhas avulsas, mas quem edita é o grupo Eng
// (além do admin): Engenharia, Pintura Interna, Manutenção e Qualidade.
DEPT_OWNER['manut'] = 'eng'
DEPT_OWNER['qual'] = 'eng'

export function canEditDept(
  role: string | null | undefined,
  group: string | null | undefined,
  departmentKey: string
): boolean {
  if (role === 'admin') return true
  const owner = DEPT_OWNER[departmentKey]
  return !!owner && owner === group
}
