import { AppContext } from '../types'

/**
 * As rotas são públicas no roteador do IO, então o corte de acesso é feito
 * aqui: só segue quem chegou com sessão de admin (VtexIdclientAutCookie).
 * Sem isso, qualquer pessoa com a URL da loja leria números de faturamento.
 */
export async function requireAdmin(ctx: AppContext, next: () => Promise<unknown>) {
  if (!ctx.vtex.adminUserAuthToken) {
    ctx.status = 401
    ctx.body = { error: 'Acesso restrito a usuários do Admin VTEX.' }
    return
  }
  await next()
}
