// Made up for the tests: leaves a mark the page itself can see.
document.documentElement.setAttribute('data-fixture-extension', 'ran');
// The panel asks for the page to be marked (panel.js).
chrome.runtime.onMessage.addListener((message) => {
  if (message && message.fixture === 'mark') document.documentElement.setAttribute('data-fixture-panel', 'marked');
});
