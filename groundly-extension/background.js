// Adds "Ask Groundly about this" to the right-click menu for selected text, and opens the popup
// with that text ready to ask about.

import { savePendingSelection } from "./lib/settings.js";

const MENU_ID = "ask-groundly";

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.create({ id: MENU_ID, title: "Ask Groundly about \u201c%s\u201d", contexts: ["selection"] });
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !info.selectionText) return;
  await savePendingSelection({ text: info.selectionText, title: tab?.title ?? "", url: tab?.url ?? "" });
  try {
    await chrome.action.openPopup();
  } catch {
    // Older browsers can't open the popup from a menu, so the same page opens in a small window.
    await chrome.windows.create({ url: chrome.runtime.getURL("popup.html?window=1"), type: "popup", width: 420, height: 620 });
  }
});
