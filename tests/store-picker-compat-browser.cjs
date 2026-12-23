'use strict';
// Run against a staged or published Pages build. Point PLAYWRIGHT_CORE at a
// legacy WebKit build as well as a current one to cover the original no-op.
const assert = require('node:assert/strict');
const {devices, webkit} = require(process.env.PLAYWRIGHT_CORE || 'playwright');
const base = process.env.QA_URL || 'http://localhost:8000/';
const key = 'sabi-prices-stores-v2';
(async () => {
  const browser = await webkit.launch();
  try {
    const context = await browser.newContext({...devices['iPhone 13'],deviceScaleFactor:1});
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const opener = page.getByRole('button',{name:'בחירת חנויות',exact:true});
    const dialog = page.getByRole('dialog',{name:'בחירת חנויות'});
    const save = page.locator('#applyStores');
    const city = page.locator('#branchCity');
    const chosen = page.locator('#branchSelected');
    const selection = page.locator('#price-travel-shuk-hayir-16');
    const selected = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    await page.goto(base);
    // Intentionally tap without waiting for the price cards or catalogs.
    await opener.tap();
    await dialog.waitFor();
    assert.equal(await save.isDisabled(),true,'defaults are active until a custom choice is saved');
    assert.equal(await selected(),null);
    await page.locator('#nearbyCities').waitFor();
    await city.selectOption('3650');
    await selection.selectOption('walk');
    assert.equal(await save.isEnabled(),true);
    await save.tap();
    await dialog.waitFor({state:'hidden'});
    assert.deepEqual(await selected(),{selected:[['shuk-hayir-16','walk']]});
    await page.reload();
    await opener.tap();
    await dialog.waitFor();
    await chosen.getByRole('button',{name:/שוק העיר אפרת/}).waitFor();
    await city.selectOption('3650');
    assert.equal(await selection.inputValue(),'walk');
    await page.locator('#resetStores').tap();
    await dialog.waitFor({state:'hidden'});
    assert.deepEqual(await selected(),{selected:null});
    await opener.tap();
    await dialog.waitFor();
    assert.equal(await save.isDisabled(),true);
    await page.locator('#closeStores').tap();
    await dialog.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log(`WebKit ${browser.version()}: opens from defaults, saves/reopens custom stores, resets defaults, no script errors.`);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
