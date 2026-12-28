import { createMiddleware } from '@linghao-ai/ai-gui/server'
import { commerce } from '../examples/commerce/app'
import { listen } from '../examples/shared/fixture-server'

const service = await listen(createMiddleware(commerce))
process.send!(service.origin)
process.once('disconnect', service.close)
