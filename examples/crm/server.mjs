import { createServer } from 'node:http'
import { basePath, mount } from './host.mjs'
import crm from './dist/ai/crm.mjs'

const middleware = mount(crm)
const server = createServer((req, res) => {
  if (req.url === '/') {
    res.writeHead(302, { Location: basePath + '/view' })
    return res.end()
  }
  middleware(req, res, error => {
    if (error) console.error(error)
    res.writeHead(error ? 500 : 404)
    res.end()
  })
})

server.listen(Number(process.env.PORT ?? 5194), '127.0.0.1', () => {
  console.log('http://127.0.0.1:' + server.address().port + basePath + '/view')
})
