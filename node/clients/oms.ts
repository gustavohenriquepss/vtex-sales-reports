import { InstanceOptions, IOContext, JanusClient } from '@vtex/api'

import { HttpClient } from '../ordersDataLayer'

/**
 * Cliente da Orders/OMS API via Janus (roteia pro host da própria conta).
 *
 * Auth: repassa o token do usuário admin logado (VtexIdclientAutCookie).
 * O usuário precisa do recurso "OMS - View order" (ou Orders Full Access) —
 * o mesmo que já enxerga a tela de pedidos do Admin.
 */
export class OMS extends JanusClient {
  constructor(ctx: IOContext, options?: InstanceOptions) {
    super(ctx, {
      ...options,
      headers: {
        ...(options && options.headers),
        VtexIdclientAutCookie: ctx.adminUserAuthToken || ctx.authToken,
      },
    })
  }

  public rawGet<T>(path: string, params: Record<string, string | number>): Promise<T> {
    return this.http.get<T>(path, { params, metric: 'oms-get' })
  }

  /** Adaptador no formato que o ordersDataLayer espera. */
  public asHttpClient(): HttpClient {
    return { get: (path, params) => this.rawGet(path, params) }
  }
}
