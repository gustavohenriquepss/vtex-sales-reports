import { InstanceOptions, IOContext, JanusClient } from '@vtex/api'

import { type HttpClient } from '../adapters/vtex'

/**
 * Transporte HTTP da Orders API dentro do runtime VTEX IO.
 *
 * Esta classe é a ÚNICA parte do backend que sabe que estamos rodando dentro da
 * VTEX: ela implementa o seam `HttpClient` do adapter. Um serviço standalone
 * trocaria isto por um cliente axios com appKey/appToken e reusaria o adapter e
 * o core inteiros, sem alterar uma linha de lógica.
 *
 * Auth: repassa o token do usuário admin logado. O usuário precisa do recurso
 * "OMS - View order" (ou Orders Full Access).
 */
export class OMS extends JanusClient implements HttpClient {
  constructor(ctx: IOContext, options?: InstanceOptions) {
    super(ctx, {
      ...options,
      headers: {
        ...(options && options.headers),
        VtexIdclientAutCookie: ctx.adminUserAuthToken || ctx.authToken,
      },
    })
  }

  public get<T>(path: string, params: Record<string, string | number>): Promise<T> {
    return this.http.get<T>(path, { params, metric: 'oms-get' })
  }
}
