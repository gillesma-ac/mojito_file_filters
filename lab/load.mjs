import { chromium } from 'playwright-core'
import binary from '@sparticuz/chromium'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const size = Number(process.argv[2])
const browser = await chromium.launch({ executablePath: await binary.executablePath(), args: binary.args })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.setDefaultTimeout(120000)
page.on('pageerror', error => console.error(error.message))
const url = 'http://127.0.0.1:8080/index.php'
const filters = page.locator('[data-test-id="files-list-filters"]')
const button = filters.getByRole('button', { name: /^(Schlagworte|Tags)$/ })
const menu = page.locator('mojito-folder-tags')
const tag = name => menu.getByRole('button', { name: 'Test-' + name })
const row = name => page.locator('[data-cy-files-list-row-name="' + name + '"]').first()
const parent = page.locator('[data-cy-files-content-breadcrumbs]').getByText('Lasttest', { exact: true })
let requests = 0
page.on('request', request => {
    if (/\/mojito_file_filters\/api\/v1\/(facets|list)\?/.test(request.url())) requests++
})

async function check(name, count) {
    const value = tag(name).locator('.mojito-tag > span:last-child')
    await value.waitFor()
    assert.equal(await value.innerText(), String(count), 'Test-' + name)
}

async function measure(scope, expected) {
    const previous = requests
    const start = performance.now()
    await button.click()
    for (const [name, count] of Object.entries(expected)) await check(name, count)
    console.log('METRIC', size, scope, Math.round(performance.now() - start), 'ms', requests - previous, 'requests')
    await button.click()
    await menu.waitFor({ state: 'hidden' })
}

async function measureList() {
    const ids = JSON.parse(readFileSync(process.env.MOJITO_LOAD_IDS, 'utf8'))
    assert.equal(ids.length, size + 1)
    const counts = { 'Test-A': 0, 'Test-B': 0, 'Test-C': 0 }
    const start = performance.now()
    for (let i = 0; i < ids.length; i += 250) {
        const response = await page.request.post('http://127.0.0.1:8080/ocs/v2.php/apps/mojito_file_filters/api/v1/list?format=json', {
            headers: { 'OCS-APIRequest': 'true' },
            data: { fileIds: ids.slice(i, i + 250) },
        })
        assert.equal(response.status(), 200)
        const { ocs } = await response.json()
        for (const item of ocs.data.tags) {
            if (item.name in counts) counts[item.name] += item.count
        }
    }
    assert.deepEqual(counts, { 'Test-A': size / 2, 'Test-B': size / 4, 'Test-C': size / 4 + 1 })
    console.log('METRIC', ids.length, 'list-api', Math.round(performance.now() - start), 'ms', Math.ceil(ids.length / 250), 'requests')
}

try {
    await page.goto(url + '/login')
    await page.locator('input[name="user"]').fill('alice')
    await page.locator('input[name="password"]').fill('Mojito-Test-Only-123!')
    await page.locator('button[type="submit"], input[type="submit"]').first().click()
    await page.waitForURL(value => !value.pathname.endsWith('/login'))
    const navigationStart = performance.now()
    await page.goto(url + '/apps/files/files?dir=/Lasttest/Dateien')
    await row('Probe-00000.pdf').waitFor()
    console.log('LOADED', size, Math.round(performance.now() - navigationStart), 'ms')
    for (let i = 0; i < 3; i++) await measure('folder', { A: size / 2, B: size / 4, C: size / 4 })
    assert.equal(requests, 0, 'Folder counters must use the existing file list')
    await button.click()
    await tag('A').click()
    await check('C', 0)
    await check('B', size / 4)
    await tag('B').click()
    await check('A', size / 4)
    await tag('B').click()
    await tag('A').click()
    await button.click()
    const type = filters.getByRole('button', { name: /^(Typ|Type)$/ })
    const pdf = page.locator('files-file-list-filter-type').getByRole('button', { name: /PDF/ })
    await type.click()
    await pdf.click()
    await type.click()
    await button.click()
    await check('A', size / 4)
    await check('C', 0)
    await button.click()
    await type.click()
    await pdf.click()
    await type.click()
    console.log('PASS: combined counts', size)

    // Hold a real response until the user has left the directory.
    await page.reload()
    await row('Probe-00000.pdf').waitFor()
    let release
    const gate = new Promise(resolve => { release = resolve })
    let intercepted
    const pending = new Promise(resolve => { intercepted = resolve })
    await page.route('**/api/v1/catalog?*', async route => {
        const response = await route.fetch({ timeout: 120000 })
        intercepted()
        await gate
        await route.fulfill({ response }).catch(() => {})
    }, { times: 1 })
    await button.click()
    await Promise.race([pending, page.waitForTimeout(120000).then(() => {
        throw new Error('No folder response intercepted')
    })])
    await check('A', size / 2)
    await check('B', size / 4)
    assert.equal(await tag('C').isVisible(), true)
    await parent.click()
    await row('Weitere').waitFor()
    if (!await menu.isVisible()) await button.click()
    await check('A', 0)
    release()
    await check('B', 0)
    await check('C', 0)
    await button.click()
    await row('Weitere').click()
    await row('Probe-extra.txt').waitFor()
    await button.click()
    await check('A', 0)
    await check('C', 1)
    await button.click()
    console.log('PASS: delayed response and folder changes', size)
    await parent.click()
    await row('Weitere').waitFor()
    const search = page.locator('[data-cy-files-navigation]').locator('input[type="search"], input[type="text"]').first()
    const results = page.waitForResponse(response => response.request().method() === 'SEARCH')
    await search.fill('Probe')
    const response = await results
    assert.equal(response.status(), 207)
    const xml = await response.text()
    const names = [...new Set(Array.from(xml.matchAll(/Probe-(\d{5}|extra)\.(?:txt|pdf)/g), match => match[1]))]
    assert.ok(names.length > 0 && names.length <= 100)
    const expected = {
        A: names.filter(name => Number(name) % 2 === 0).length,
        B: names.filter(name => Number(name) % 4 === 0).length,
        C: names.filter(name => name === 'extra' || Number(name) % 4 === 1).length,
    }
    await page.locator('[data-cy-files-list-row-name^="Probe-"]').first().waitFor()
    await measure('search', expected)
    assert.equal(requests, 0, 'Search counters must use the existing results')
    console.log('PASS: search across folders', names.length, 'of', size + 1)
    await measureList()
} catch (error) {
    console.error('Menu:', (await menu.allTextContents()).join(' ').slice(0, 250))
    console.error('Rows:', (await page.locator('[data-cy-files-list-row]').allTextContents()).slice(0, 3))
    throw error
} finally {
    await browser.close()
}
