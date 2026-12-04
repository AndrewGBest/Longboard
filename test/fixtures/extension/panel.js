// The made-up extension's panel: says which tab the browser calls the one in front, and can mark that tab's page.
const front = () => chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => tabs[0]);
front().then(
  (tab) => {
    document.getElementById('tab').textContent = tab ? `front tab ${tab.id}` : 'no front tab';
  },
  () => {
    document.getElementById('tab').textContent = 'refused';
  },
);
document.getElementById('mark').addEventListener('click', async () => {
  const tab = await front();
  if (tab) await chrome.tabs.sendMessage(tab.id, { fixture: 'mark' }).catch(() => undefined);
  document.getElementById('mark').textContent = 'Marked';
});
document.getElementById('shut').addEventListener('click', () => window.close());
