import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gzipSync, gunzipSync } from 'node:zlib'

import { account, makeSnapshot, makeStatus, mockPublicApi } from './fixtures'

test.use({ timezoneId: 'Europe/Moscow' })

test('shows the requested public information and position links on one page', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const state = makeSnapshot()
  state.updatedAt = '2026-11-29T09:00:00.000Z'
  await mockPublicApi(page, state)
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Фонд Free Mine', exact: true }),
  ).toBeVisible()
  for (const name of [
    'Цена входа',
    'Торговые пары',
    'Преемники',
    'Держатели MagicOre · топ-10',
    'Активные заявки',
  ]) {
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  }
  await expect(page.locator('.price-value')).toHaveText('$2,5')
  await expect(page.getByRole('textbox', { name: 'Вы платите' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Продолжить' })).toHaveCount(0)
  await expect(
    page.getByRole('link', { name: /Открыть DeBank/ }),
  ).toHaveAttribute(
    'href',
    `https://debank.com/profile/${state.chain.oreVein}?chain=avax`,
  )
  const positions = page.locator('a[href*="app.uniswap.org/positions/"]')
  await expect(positions).toHaveCount(2)
  await expect(positions.nth(0)).toHaveAttribute(
    'href',
    'https://app.uniswap.org/positions/v3/avalanche/15835',
  )
  await expect(positions.nth(1)).toHaveAttribute(
    'href',
    'https://app.uniswap.org/positions/v3/avalanche/15836',
  )
  await expect(page.getByText('WAVAX / USDC', { exact: true })).toBeVisible()
  await expect(page.getByText(/18,5.*32,5/)).toBeVisible()
  await expect(page.locator('.trading-pairs')).not.toContainText('за 1')
  await expect(
    page.getByText('Данные актуальны на 29.11.2026, 12:00', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Скачать бэкап данных', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Обновить данные', exact: true }),
  ).toHaveCount(0)
  await expect(page.locator('.footer')).toContainText('Free Mine by Nelkor')
  await expect(
    page.locator('a[href*="app.uniswap.org/explore/pools/"]'),
  ).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Администраторы' }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Заёмные средства' }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('link', { name: 'Мой кошелёк', exact: true }),
  ).toHaveCount(0)
  await page.screenshot({
    path: '.tmp/screenshots/desktop-fund.png',
    fullPage: true,
    animations: 'disabled',
  })
  expect(errors).toEqual([])
})

test('shows successor names, explorer links and eligibility dates', async ({
  page,
}) => {
  const state = makeSnapshot()
  const known = {
    '0x8a021c8f718f01fa3f6a86db2d06ec14bbd51c96': 'Андрей Тузов',
    '0x4563b78ff3663ebad8b20d77b343a20468b54717': 'Владислав Бобырев',
    '0xbe053740c915872944ffc7a8aaec9494a9b13c5c': 'Роман Тютюнник',
    '0xdc2d9bf40e1b94a37daa0734254aaffe333b8f96': 'Сергей Николаев',
  }
  const claimableAt = String(Date.parse('2026-11-29T09:00:00.000Z') / 1000)
  state.fund.oreVein.successors = Object.fromEntries(
    Object.keys(known).map(address => [address, claimableAt]),
  )
  state.fund.oreVein.successors[account] = claimableAt
  await mockPublicApi(page, state)
  await page.goto('/')
  const successors = page.locator('.successors-list')
  for (const [address, name] of Object.entries(known)) {
    const row = successors.locator('li').filter({ hasText: name })
    await expect(row.locator('strong')).toHaveText(name)
    await expect(row.getByRole('link')).toHaveAttribute(
      'href',
      `https://snowtrace.io/address/${address}`,
    )
    await expect(row.locator('.successor-date')).toHaveText('29.11.2026')
  }
  await expect(successors.locator('strong').last()).toHaveText('0x1111…1111')
  await expect(successors.locator('.address')).toHaveCount(0)
  const removed = Object.keys(known)[0] as keyof typeof known
  delete state.fund.oreVein.successors[removed]
  await page.reload()
  await expect(successors.locator('li')).toHaveCount(4)
  await expect(successors.getByText(known[removed])).toHaveCount(0)
})

test('downloads the server backup and can retry a failed download', async ({
  page,
}) => {
  const state = makeSnapshot()
  const backup = gzipSync(JSON.stringify(state))
  await mockPublicApi(page, state)
  let unavailable = true
  await page.route('**/api/v1/backup', route =>
    unavailable
      ? route.fulfill({ status: 503, json: { error: 'Unavailable' } })
      : route.fulfill({ contentType: 'application/gzip', body: backup }),
  )
  await page.goto('/')
  const button = page.getByRole('button', {
    name: 'Скачать бэкап данных',
    exact: true,
  })
  await button.click()
  await expect(page.locator('.backup-error')).toContainText(
    'Не удалось скачать бэкап',
  )
  await expect(page.getByRole('heading', { name: 'Цена входа' })).toBeVisible()
  await expect(button).toBeEnabled()

  unavailable = false
  const downloaded = page.waitForEvent('download')
  await button.click()
  const download = await downloaded
  expect(download.suggestedFilename()).toBe('public-snapshot.json.gz')
  const file = await download.path()
  expect(file).not.toBeNull()
  expect(JSON.parse(gunzipSync(await readFile(file!)).toString())).toEqual(
    state,
  )
  await expect(page.locator('.backup-error')).toHaveCount(0)
  await expect(button).toBeEnabled()
})

test('shows the ten largest holders using exact balances and links to all holders', async ({
  page,
}) => {
  const state = makeSnapshot()
  const holders = Array.from({ length: 12 }, (_, index) => ({
    address: `0x${(index + 100).toString(16).padStart(40, '0')}`,
    balance: 10n ** 30n + BigInt(index),
  }))
  state.fund.magicOre.holders = Object.fromEntries(
    holders.map(holder => [holder.address, holder.balance.toString()]),
  )
  state.fund.magicOre.totalSupply = holders
    .reduce((sum, holder) => sum + holder.balance, 0n)
    .toString()
  await mockPublicApi(page, state)
  await page.goto('/')
  const rows = page.locator('.holders-table tbody tr')
  await expect(rows).toHaveCount(10)
  for (let index = 0; index < 10; index++) {
    await expect(rows.nth(index)).toContainText(holders[11 - index].address)
  }
  await expect(page.locator('.holders-table')).not.toContainText(
    holders[0].address,
  )
  await expect(page.locator('.holders-table')).not.toContainText(
    holders[1].address,
  )
  await expect(
    page.locator('a[href*="/token/"][href$="/balances"]'),
  ).toHaveAttribute(
    'href',
    new RegExp(
      `^https://snowtrace\\.io/token/${state.chain.magicOre}/balances$`,
      'i',
    ),
  )
})

test('renders all active claims and the ORE share inside and outside claims', async ({
  page,
}) => {
  const state = makeSnapshot()
  state.fund.freeMine.claims = Object.fromEntries(
    Array.from({ length: 25 }, (_, index) => {
      const claimId = String(index + 1)
      return [
        `8:${claimId}`,
        {
          miner: account,
          shiftId: '8',
          claimId,
          oreAmount: (4n * 10n ** 18n).toString(),
        },
      ]
    }),
  )
  await mockPublicApi(page, state)
  await page.goto('/')
  await expect(page.locator('.claims-table tbody tr')).toHaveCount(25)
  await expect(page.locator('.claims-table')).toContainText('#8 / #25')
  await expect(page.locator('.claims-totals')).toContainText('100 ORE')
  await expect(page.locator('.claims-totals')).toContainText('900 ORE')
  await expect(page.locator('.claims-totals')).toContainText('10%')
  await expect(page.locator('.claims-totals')).toContainText('90%')
  await expect(page.getByRole('button', { name: /Показать ещё/ })).toHaveCount(
    0,
  )
})

test('recovers from initial synchronization failure on refresh', async ({
  page,
}) => {
  const state = makeSnapshot()
  await mockPublicApi(page, state)
  let unavailable = true
  await page.route('**/api/v1/state', route =>
    unavailable
      ? route.fulfill({
          status: 503,
          json: { error: 'Initial synchronization has not completed' },
        })
      : route.fulfill({ json: state }),
  )
  await page.goto('/')
  await expect(
    page.getByText('Сервер пока недоступен или ещё готовит первый снимок'),
  ).toBeVisible()
  unavailable = false
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Цена входа' })).toBeVisible()
  await expect(
    page.getByText('Сервер пока недоступен или ещё готовит первый снимок'),
  ).toHaveCount(0)
})

test('keeps the last snapshot visible when synchronization reports an error', async ({
  page,
}) => {
  const state = makeSnapshot()
  const status = { ...makeStatus(state), lastError: 'RPC unavailable' }
  await mockPublicApi(page, state, status)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Цена входа' })).toBeVisible()
  await expect(page.getByText(/RPC unavailable/)).toBeVisible()
})

test('keeps the single page within a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockPublicApi(page)
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Активные заявки', exact: true }),
  ).toBeVisible()
  await page.screenshot({
    path: '.tmp/screenshots/mobile-fund.png',
    fullPage: true,
    animations: 'disabled',
  })
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391)
})

test('opens existing fragment links on the same page and skips to content', async ({
  page,
}) => {
  await mockPublicApi(page)
  await page.goto('/#portfolio')
  await expect(page.getByRole('heading', { name: 'Цена входа' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Торговые пары' }),
  ).toBeVisible()
  const skip = page.getByRole('link', { name: 'К содержимому', exact: true })
  await skip.focus()
  await skip.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})

test('offers wallet installation when no injected provider exists', async ({
  page,
}) => {
  await mockPublicApi(page)
  await page.goto('/')
  await page
    .getByRole('button', { name: 'Подключить кошелёк', exact: true })
    .click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText(/MetaMask|Rabby/)
  await expect(page.getByRole('dialog').getByRole('link')).toHaveCount(2)
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('discovers an EIP-6963 wallet and explains a rejected connection', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const provider = {
      request: async ({ method }: { method: string }) => {
        sessionStorage.setItem('wallet-last-method', method)
        throw { code: 4001, message: 'User rejected request' }
      },
      on: () => {},
      removeListener: () => {},
    }
    window.addEventListener('eip6963:requestProvider', () => {
      window.dispatchEvent(
        new CustomEvent('eip6963:announceProvider', {
          detail: {
            info: {
              uuid: 'test-provider',
              name: 'Test Wallet',
              rdns: 'test.wallet',
            },
            provider,
          },
        }),
      )
    })
  })
  await mockPublicApi(page)
  await page.goto('/')
  await page
    .getByRole('button', { name: 'Подключить кошелёк', exact: true })
    .click()
  await page.getByRole('button', { name: /Test Wallet/ }).click()
  await expect(
    page.getByText('Вы отклонили запрос в кошельке', { exact: true }),
  ).toBeVisible()
  expect(
    await page.evaluate(() => sessionStorage.getItem('wallet-last-method')),
  ).toBe('eth_requestAccounts')
})
