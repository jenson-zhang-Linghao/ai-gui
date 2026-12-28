import { renderToStaticMarkup } from 'react-dom/server'
export { createHuman } from './renderers/html.js'
import { Human as DefaultHuman } from './renderers/html.js'
import { isSubmit, visibleControls } from './components/index.js'
import type { Page } from './model.js'

// A native form works on its own. The lab enhances the same markup with live updates.
export function createHtmlRenderer(Human = DefaultHuman) {
  return (page: Page, version: number) => renderToStaticMarkup(
    <form className="gui-view" action="/ai/ui-action" method="post" noValidate
      data-screen={JSON.stringify([page.path, page.kind, page.title, 'target' in page && page.target])}>
      <input type="hidden" name="version" value={version}/>
      <Human page={page} server/>
      {page.kind !== 'menu' && <div className="gui-native">
        <button type="submit">更新页面</button>
        {/* Without JS a disabled button cannot react to a locally edited draft. */}
        {visibleControls(page).filter(c => c.disabled && !c.busy && isSubmit(page, c)).map(c =>
          <button key={c.ref} name="command" value={'click(' + c.ref + ')'}>校验并{c.label}</button>)}
        {page.navigation?.map(c =>
          <button key={c.ref} name="command" value={'click(' + c.ref + ')'} disabled={!!c.disabled || !!c.busy}>{c.label}</button>)}
        <button name="command" value="back()">返回</button>
      </div>}
    </form>
  )
}
