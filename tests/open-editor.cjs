// Home deliberately keeps the underlying editor inert until a work is selected.
module.exports = async function openEditor(page) {
  await page.locator("#studioHome .rpWork").first().click();
  await page.locator("#studioHome").waitFor({state: "hidden"});
  await page.locator("body:not([inert]) > main:not([inert]) #art").waitFor();
};
