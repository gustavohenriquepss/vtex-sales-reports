import { method, Service } from '@vtex/api'

import { Clients } from './clients'
import { requireAdmin } from './middlewares/auth'
import {
  newVsReturningHandler,
  promotionsHandler,
  salesByPeriodHandler,
  topProductsHandler,
} from './middlewares/reports'

const TIMEOUT_MS = 45000

export default new Service({
  clients: {
    implementation: Clients,
    options: {
      default: {
        retries: 2,
        timeout: TIMEOUT_MS,
      },
    },
  },
  routes: {
    salesByPeriod: method({ GET: [requireAdmin, salesByPeriodHandler] }),
    newVsReturning: method({ GET: [requireAdmin, newVsReturningHandler] }),
    topProducts: method({ GET: [requireAdmin, topProductsHandler] }),
    promotions: method({ GET: [requireAdmin, promotionsHandler] }),
  },
})
