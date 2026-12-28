import { chromium } from 'playwright-core'
import binary from '@sparticuz/chromium'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ executablePath: await binary.executablePath(), args: binary.args })
const base = 'http://127.0.0.1:8080'
const folder = base + '/index.php/apps/files/files?dir=' + encodeURIComponent('/Archiv/Fahrzeuge und Mobilität')
const menu = 'mojito-folder-tags'

async function login(user) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'de-DE' })
    page.setDefaultTimeout(25000)
    page.on('pageerror', error => console.error(error.message))
    await page.goto(base + '/index.php/login')
    await page.locator('input[name="user"]').fill(user)
    await page.locator('input[name="password"]').fill('Mojito-Test-Only-123!')
    await page.locator('button[type="submit"], input[type="submit"]').first().click()
    await page.waitForURL(value => !value.pathname.endsWith('/login'))
    return page
}

async function open(page) {
    await page.goto(folder)
    const filters = page.locator('[data-test-id="files-list-filters"]')
    const button = filters.getByRole('button', { name: /^(Schlagworte|Tags|Personal tags|Persönliche Schlagworte)$/ })
    await button.click()
    assert.equal(await button.count(), 1)
    await page.locator(menu + ' .mojito-tag').first().waitFor()
    assert.equal(await page.locator('personal-tags-file-list-filter, systemtags-file-list-filter-tags').count(), 0)
    return page.locator(menu)
}

try {
    const bob = await login('bob')
    await bob.goto(base + '/index.php/apps/files/files')
    const own = bob.locator('[data-cy-files-list-row-name="Eigener Vertrag.pdf"]')
    await own.waitFor()
    const fileId = await own.getAttribute('data-cy-files-list-row-fileid')
    const catalog = await bob.request.get(base + '/ocs/v2.php/apps/mojito_file_filters/api/v1/catalog?format=json', {
        headers: { 'OCS-APIRequest': 'true' },
    })
    const { ocs } = await catalog.json()
    const assign = name => {
        const id = ocs.data.tags.find(tag => tag.name === name).id
        return bob.request.put(base + '/remote.php/dav/systemtags-relations/files/' + fileId + '/' + id, {
            headers: { 'OCS-APIRequest': 'true' },
        })
    }
    assert.equal((await assign('BMW')).status(), 403)
    assert.equal((await assign('Vertrag')).status(), 201)
    assert.equal((await assign('2026')).status(), 201)
    const creation = await bob.request.post(base + '/remote.php/dav/systemtags/', {
        headers: { 'OCS-APIRequest': 'true' }, data: { name: 'Neuer Tag', userVisible: true, userAssignable: true },
    })
    assert.equal(creation.status(), 403)
    console.log('PASS: Bob can assign an existing group tag but cannot create system tags or assign an admin-only tag')
    const tags = await open(bob)
    const bmw = tags.getByRole('button', { name: /BMW/i })
    assert.equal(await bmw.count(), 2)
    assert.match(await bmw.first().innerText(), /3/)
    assert.match(await bmw.last().innerText(), /2/)
    assert.equal(await tags.getByText('Automobil').count(), 1)
    assert.equal(await tags.getByText('Alice privat').count(), 0)
    await bmw.first().click()
    assert.equal(await bob.locator('[data-cy-files-list-row]').count(), 3)
    await bmw.last().click()
    assert.equal(await bob.locator('[data-cy-files-list-row]').count(), 2)
    await bmw.last().click()
    await tags.getByRole('button', { name: /Offen/ }).click()
    assert.equal(await bob.locator('[data-cy-files-list-row]').count(), 1)
    console.log('PASS: distinct BMW entries, private scope, AND')
    await tags.getByRole('button', { name: /Offen/ }).click()
    await bmw.first().click()
    const extra = bob.locator('[data-cy-files-list-row-name="2026-06-18 TÜV Prüfbericht.pdf"]')
    await extra.waitFor()
    const id = await extra.getAttribute('data-cy-files-list-row-fileid')
    const added = await bob.request.patch(base + '/ocs/v2.php/apps/personal_tags/api/v1/files/' + id + '/tags?format=json', {
        headers: { 'OCS-APIRequest': 'true' }, data: { add: ['Sophie'] },
    })
    assert.equal(added.status(), 200)
    await open(bob)
    assert.match(await tags.getByRole('button', { name: /Sophie/ }).innerText(), /1/)
    const alice = await login('alice')
    const aliceTags = await open(alice)
    assert.equal(await aliceTags.getByText('Sophie').count(), 0)
    assert.equal(await aliceTags.getByText('Alice privat').count(), 1)
    console.log('PASS: Sophie is private on a shared file')
} finally {
    await browser.close()
}
