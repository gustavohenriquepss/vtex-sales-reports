import { IOClients } from '@vtex/api'

import { OMS } from './oms'

export class Clients extends IOClients {
  public get oms() {
    return this.getOrSet('oms', OMS)
  }
}
