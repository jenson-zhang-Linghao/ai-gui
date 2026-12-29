import { renderToStaticMarkup } from 'react-dom/server'
export { createHuman, type ListTemplateProps, type MenuTemplateProps, type TreeTemplateProps, type DialogTemplateProps, type ModalTemplateProps } from './renderers/html.js'
import { formId, Human as DefaultHuman } from './renderers/html.js'
import { isSubmit, visibleControls } from './components/index.js'
import { normalizeBasePath } from './protocol.js'
import type { Page } from './model.js'

// A native form works on its own. The lab enhances the same markup with live updates.
export function createHtmlRenderer(Human = DefaultHuman) {
  return (page: Page, version: number, basePath?: string) => {
    const action = normalizeBasePath(basePath) + '/ui-action'
    return renderToStaticMarkup(
      <><form className="gui-view" action={action} method="post" noValidate
        data-screen={JSON.stringify([page.path, page.kind, page.title, 'target' in page && page.target])}>
        <input type="hidden" name="version" value={version}/>
        <Human page={page} server/>
        {page.kind !== 'menu' && <div className="gui-native">
          {!visibleControls(page).some(c => c.form) && <button type="submit">更新页面</button>}
          {/* Without JS a disabled button cannot react to a locally edited draft. */}
          {visibleControls(page).filter(c => c.disabled && !c.busy && isSubmit(page, c)).map(c =>
            <button key={c.ref} form={formId(c.form)} name="command" value={'click(' + c.ref + ')'}>校验并{c.label}</button>)}
          {page.navigation?.map(c =>
            <button key={c.ref} name="command" value={'click(' + c.ref + ')'} disabled={!!c.disabled || !!c.busy}>{c.label}</button>)}
          <button name="command" value="back()">返回</button>
        </div>}
      </form>
      {Array.from(new Set(visibleControls(page).map(c => c.form))).map(name => name &&
        <form key={name} id={formId(name)} action={action} method="post" hidden noValidate
          encType={visibleControls(page).some(c => c.form === name && c.field?.type === 'file') ? 'multipart/form-data' : undefined}>
          <input type="hidden" name="version" value={version}/>
        </form>)}</>
    )
  }
}
