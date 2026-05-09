export {}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) {
    return
  }

  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'toggle' })
  } catch {
    // content scriptが無いページ (chrome://, Web Storeなど) は黙って無視
  }
})
