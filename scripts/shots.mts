import { click, fixtureReply, moveAway, q as query, sendMessage, sessionRow, type Pilot } from '@miorin/dsh-plugin-shots'

const blank = sessionRow('新会话')
const row = sessionRow()
const finder = query('[data-sidebar-list-area] [role="tree"]')

export default {
  scenes: [{
    id: 'main',
    async capture(page) {
      const before = await page.waitFor(`(() => {
        const row = ${blank}
        if (!row || row.getAttribute('aria-selected') !== 'true' || row.querySelector('[aria-label="已置顶"]')) return false
        return { title: row.innerText.trim(), pinned: false }
      })()`)
      const rowKey = await page.eval(`(${blank}).dataset.rowKey`)
      await sendMessage(page)
      await moveAway(page)
      const after = await page.waitFor(`(() => {
        const row = ${row}
        const pin = row?.querySelector('[role="img"][aria-label="已置顶"]')
        if (!pin?.getClientRects().length || row.dataset.rowKey !== ${JSON.stringify(rowKey)}
          || !document.body.innerText.includes(${JSON.stringify(fixtureReply)})) return false
        return { title: row.children[1].textContent, pin: pin.getAttribute('aria-label'), selected: row.getAttribute('aria-selected') === 'true' }
      })()`, 30_000)
      return { finder, padding: 6, witness: { before, after } }
    },
  }],
} satisfies Pilot
