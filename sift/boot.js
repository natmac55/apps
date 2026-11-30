import(chrome.runtime.getURL("src/content.js")).catch((error) => {
  console.error("Sift failed to start", error);
});
