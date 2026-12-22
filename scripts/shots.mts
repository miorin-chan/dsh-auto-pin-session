import { fixtureText, moveAway, q as query, sendMessage, sessionRow, type Pilot } from '@miorin/dsh-plugin-shots'

const finder = query('[data-sidebar-list-area] [role="tree"]')

export default {
  locales: ['zh', 'en'],
  scenes: [{
    id: 'main',
    async capture(page, { locale, pick }) {
      const text = fixtureText(locale)
      const blank = sessionRow(text.newSession)
      const row = sessionRow(text.title)
      const pinned = pick('已置顶', 'Pinned')
      const before = await page.waitFor(`(() => {
        const row = ${blank}
        if (!row || row.getAttribute('aria-selected') !== 'true' || row.querySelector('[aria-label="${pinned}"]')) return false
        return { title: row.innerText.trim(), pinned: false }
      })()`)
      const rowKey = await page.eval(`(${blank}).dataset.rowKey`)
      await sendMessage(page, text.prompt, locale)
      await moveAway(page)
      const after = await page.waitFor(`(() => {
        const row = ${row}
        const pin = row?.querySelector('[role="img"][aria-label="${pinned}"]')
        if (!pin?.getClientRects().length || row.dataset.rowKey !== ${JSON.stringify(rowKey)}
          || !document.body.innerText.includes(${JSON.stringify(text.reply)})) return false
        return { title: row.children[1].textContent, pin: pin.getAttribute('aria-label'), selected: row.getAttribute('aria-selected') === 'true' }
      })()`, 30_000)
      return { finder, padding: 6, witness: { before, after } }
    },
  }],
} satisfies Pilot
