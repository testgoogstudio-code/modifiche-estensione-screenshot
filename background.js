// background.js -- AGGIUNTO LISTENER PER APRIRE LA SCHEDA

// NUOVA SEZIONE: Gestisce il click sull'icona dell'estensione
chrome.action.onClicked.addListener((tab) => {
    const extensionUrl = chrome.runtime.getURL('popup.html');
    
    // Controlla se una scheda con la nostra interfaccia è già aperta
    chrome.tabs.query({ url: extensionUrl }, (tabs) => {
        if (tabs.length > 0) {
            // Se esiste, portala in primo piano
            chrome.tabs.update(tabs[0].id, { active: true });
            chrome.windows.update(tabs[0].windowId, { focused: true });
        } else {
            // Altrimenti, creane una nuova
            chrome.tabs.create({ url: extensionUrl });
        }
    });
});


let capturedScreenshots = [];
let isProcessing = false;
let workerTabId = null;
let workerWindowId = null; 

// Carica gli screenshot salvati all'avvio del service worker
chrome.storage.local.get('capturedScreenshots', (result) => {
    if (result.capturedScreenshots) {
        capturedScreenshots = result.capturedScreenshots;
        console.log('Sessione screenshot caricata dal local storage.');
    }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'startProcessing' && message.urls) {
        if (isProcessing) {
            console.warn("Un processo è già in esecuzione.");
            sendResponse({ status: "busy" });
            return false;
        }
        capturedScreenshots = [];
        chrome.storage.local.remove('capturedScreenshots');

        processUrlQueue(message.urls, message.options);
        
        sendResponse({ status: "started" });
        return false;
    }

    if (message.action === 'getScreenshots') {
        chrome.storage.local.get('capturedScreenshots', (result) => {
            capturedScreenshots = result.capturedScreenshots || [];
            sendResponse({ screenshots: capturedScreenshots });
        });
        return true; // Risposta asincrona
    }

    if (message.action === 'updateScreenshots') {
        capturedScreenshots = message.screenshots;
        chrome.storage.local.set({ capturedScreenshots: capturedScreenshots }, () => {
            console.log('Screenshots aggiornati e salvati.');
            sendResponse({ status: 'updated' });
        });
        return true; // Risposta asincrona
    }

    if (message.action === 'clearScreenshots') {
        capturedScreenshots = [];
        chrome.storage.local.remove('capturedScreenshots', () => {
            console.log('Sessione screenshot pulita.');
            sendResponse({ status: 'cleared' });
        });
        return true; // Risposta asincrona
    }

    if (message.action === 'captureChunk') {
        chrome.windows.update(sender.tab.windowId, { focused: true }).then(() => {
            chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' }, (dataUrl) => {
                if (chrome.runtime.lastError) {
                    console.error("Errore in captureChunk:", chrome.runtime.lastError.message);
                    sendResponse({ error: chrome.runtime.lastError.message });
                } else {
                    sendResponse({ dataUrl: dataUrl });
                }
            });
        });
        return true; // Risposta asincrona
    }
    
    return false;
});

async function processUrlQueue(urls, options) {
  isProcessing = true;

  console.log(`--- AVVIO PROCESSO PER ${urls.length} URL ---`);
  console.log("Opzioni di cattura:", options);
  chrome.runtime.sendMessage({ action: 'processingStarted', total: urls.length });

  try {
    const worker = await getWorker();
    workerTabId = worker.tabId;
    workerWindowId = worker.windowId;
  } catch(error) {
    console.error("Impossibile creare la finestra di lavoro.", error);
    isProcessing = false;
    chrome.runtime.sendMessage({ action: 'processingError', error: "Impossibile creare la finestra di lavoro." });
    return;
  }
  
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    console.log(`[${i + 1}/${urls.length}] Inizio elaborazione: ${url}`);
    chrome.runtime.sendMessage({ action: 'updateStatus', current: i + 1, total: urls.length, url: url });
    
    try {
      let screenshotData = await navigateAndCapture(url, workerTabId, workerWindowId, options);
      let wereScreenshotsAdded = false;

      // MODIFICA 1 (AGGIORNATA): Logica per eliminare il primo screenshot SOLO se ce n'è più di uno (es. caroselli)
      if (screenshotData) {
        // Se è un array e contiene PIÙ di un'immagine, rimuovi la prima.
        const shouldKeepFirstSlide = url.includes('facebook.com') || url.includes('meta.com') || url.includes('pinterest.com') || url.includes('fb.me');
        
        if (Array.isArray(screenshotData) && screenshotData.length > 1) {
          if (shouldKeepFirstSlide) {
            console.log(`Sito speciale (Meta/Pinterest) rilevato. Il primo screenshot (da un gruppo di ${screenshotData.length}) è stato conservato.`);
          } else {
            const originalCount = screenshotData.length;
            screenshotData.shift(); // Rimuove il primo elemento per i siti generici
            console.log(`Primo screenshot (da un gruppo di ${originalCount}) eliminato. Ne restano ${screenshotData.length}.`);
          }
        }
        // NESSUNA AZIONE se è uno screenshot singolo (stringa) o un array con una sola immagine. In questo modo viene conservato.
      }

      if (screenshotData) {
        const urlObject = new URL(url);
        const domain = urlObject.hostname.replace('www.', '');
        const baseFilename = `screenshot-${domain}-${Date.now()}`;

        // MODIFICA 1: La logica ora gestisce oggetti contenenti dataUrl E category
        if (Array.isArray(screenshotData)) {
          if (screenshotData.length > 0) {
            screenshotData.forEach((shotInfo, index) => {
              const filename = `${baseFilename}-slide-${index + 1}.png`;
              capturedScreenshots.push({ url: shotInfo.dataUrl, filename: filename, category: shotInfo.category });
            });
            console.log(`[${i + 1}/${urls.length}] Catturati ${screenshotData.length} screenshot dal carosello.`);
            wereScreenshotsAdded = true;
          }
        } else { // Altrimenti, è un oggetto singolo
          const filename = `${baseFilename}.png`;
          capturedScreenshots.push({ url: screenshotData.dataUrl, filename: filename, category: screenshotData.category });
          console.log(`[${i + 1}/${urls.length}] Screenshot singolo catturato con successo.`);
          wereScreenshotsAdded = true;
        }
      }
      
      // Aggiorna lo storage e l'interfaccia solo se sono stati aggiunti nuovi screenshot
      if (wereScreenshotsAdded) {
        await chrome.storage.local.set({ capturedScreenshots: capturedScreenshots });
        chrome.runtime.sendMessage({ action: 'screenshotTaken' });
      }

    } catch (error) {
        const errorMessage = error.message || 'Errore sconosciuto';
        console.error(`[${i + 1}/${urls.length}] ERRORE durante l'elaborazione di ${url}:`, errorMessage);
        chrome.runtime.sendMessage({ action: 'processingError', error: errorMessage });
    }
    await new Promise(resolve => setTimeout(resolve, 500)); 
  }

  console.log("--- PROCESSO COMPLETATO ---");
  isProcessing = false;
  if (workerWindowId) {
      chrome.windows.remove(workerWindowId, () => {
          // MODIFICA 1: Al termine del processo, trova la scheda attiva e ripristina lo zoom.
          // Questo viene eseguito nel callback per assicurarsi che la finestra di lavoro sia chiusa
          // e il focus sia tornato alla finestra principale dell'utente.
          chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
              if (tabs.length > 0 && tabs[0].id) {
                  chrome.tabs.setZoom(tabs[0].id, 1.0, () => {
                      console.log(`Zoom ripristinato al 100% per la scheda attiva: ${tabs[0].id}`);
                  });
              }
          });
      });
      workerWindowId = null;
      workerTabId = null;
  }
  chrome.runtime.sendMessage({ action: 'processingFinished' });
}

async function navigateAndCapture(url, tabId, windowId, options) {
  return new Promise(async (resolve, reject) => {
    
    const navigationTimeout = setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        reject(new Error(`Timeout di navigazione per ${url} (30 secondi).`));
    }, 30000);

    const listener = (updatedTabId, changeInfo, tab) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete' && tab.url && tab.url.startsWith('http')) {
        chrome.tabs.onUpdated.removeListener(listener);
        clearTimeout(navigationTimeout);

        setTimeout(async () => {
          try {
            // MODIFICA 1: Logica di zoom potenziata. Pinterest è sempre al 50%.
            let zoom = 1.0;
            if (url.includes('pinterest.com')) {
                zoom = 0.50; // Requisito: Pinterest sempre al 50%, indipendentemente dall'opzione zoom.
            } else if (options.enableZoom) {
                zoom = 0.67;
            }
            await chrome.tabs.setZoom(tabId, zoom);
            console.log(`[navigateAndCapture] Zoom impostato a ${(zoom*100).toFixed(0)}% per ${url}`);

            // --- IG-carousel: crop only the chosen selector ---
            if (url.includes('instagram.com')) {
              await chrome.scripting.executeScript({
                target: { tabId },
                func: () => {
                  window.igCarouselSelector =
                    '#mount_0_0_vF > div > div > div.x9f619.x1n2onr6.x1ja2u2z > div > div > div.x78zum5.xdt5ytf.x1t2pt76.x1n2onr6.x1ja2u2z.x10cihs4 > div.html-div.xdj266r.x14z9mp.xat24cr.x1lziwak.xexx8yu.xyri2b.x18d9i69.x1c1uobl.x9f619.x16ye13r.xvbhtw8.x78zum5.x15mokao.x1ga7v0g.x16uus16.xbiv7yw.x1uhb9sk.x1plvlek.xryxfnj.x1c4vz4f.x2lah0s.x1q0g3np.xqjyukv.x1qjc9v5.x1oa3qoh.x1qughib > div.xvc5jky.xh8yej3.x10o80wk.x14k21rp.x17snn68.x6osk4m.x1porb0y.x8vgawa > section > main > div > div.x6s0dn4.x78zum5.xdt5ytf.xdj266r.x11t971q.xat24cr.xvc5jky.x1n2onr6.xh8yej3 > div > div.x6s0dn4.xjd31um.x18b5jzi.x1lun4ml.x78zum5.x1iyjqo2.x1tjbqro > div > div > div > div > div.x1iyjqo2 > div > div.x1lliihq.x1n2onr6 > div.html-div.xdj266r.x14z9mp.xat24cr.x1lziwak.xexx8yu.xyri2b.x18d9i69.x1c1uobl.x9f619.xjbqb8w.x78zum5.x15mokao.x1ga7v0g.x16uus16.xbiv7yw.x10l6tqk.x1ey2m1c.x13vifvy.x1o0tod.xtijo5x.x1plvlek.xryxfnj.x1c4vz4f.x2lah0s.xdt5ytf.xqjyukv.x1qjc9v5.x1oa3qoh.x1nhvcw1 > div > div > div > ul > li:nth-child(2) > div > div > div > div > div._aagu._aa20 > div._aagw';
                },
              });
            }
            // --- end IG-carousel cropper ---
            
            await chrome.scripting.executeScript({
              target: { tabId: tabId },
              files: ['content_script.js'],
            });
            console.log(`[navigateAndCapture] Script iniettato con successo in ${url}`);
            
            const response = await Promise.race([
              chrome.tabs.sendMessage(tabId, { action: 'startFullPageCapture', options: options }),
              new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout cattura screenshot (60 secondi).')), 60000))
            ]);

            if (response && response.status === 'success' && response.dataUrl) {
              resolve(response.dataUrl);
            } else {
              const errorMessage = response ? response.message : "Nessuna risposta dal content script.";
              console.error(`[navigateAndCapture] Errore dal content script:`, errorMessage);
              reject(new Error(errorMessage || `Risposta non valida dal content script per ${url}.`));
            }
          } catch (e) {
            console.error(`[navigateAndCapture] ERRORE CRITICO per ${url}:`, e.message);
            reject(new Error(`Impossibile eseguire lo script su ${url}. Controllare le permissioni o la console della pagina.`));
          }
        }, 4000);
      }
    };

    chrome.tabs.onUpdated.addListener(listener);

    try {
        await chrome.windows.update(windowId, { focused: true });
        await chrome.tabs.update(tabId, { url: url, active: true });
    } catch (error) {
        chrome.tabs.onUpdated.removeListener(listener);
        clearTimeout(navigationTimeout);
        reject(new Error(error.message || `Impossibile navigare la scheda di lavoro a ${url}`));
    }
  });
}

async function getWorker() {
    return new Promise((resolve, reject) => {
        if (workerWindowId) {
            chrome.windows.get(workerWindowId, { populate: true }, (window) => {
                if (chrome.runtime.lastError || !window) {
                    workerWindowId = null;
                    workerTabId = null;
                    getWorker().then(resolve).catch(reject);
                } else {
                    resolve({ windowId: workerWindowId, tabId: window.tabs[0].id });
                }
            });
        } else {
            chrome.windows.create({
                url: "about:blank",
                type: "normal",
                state: "maximized" 
            }, (window) => {
                if (chrome.runtime.lastError) {
                    return reject(new Error(chrome.runtime.lastError.message));
                }
                workerWindowId = window.id;
                workerTabId = window.tabs[0].id;
                resolve({ windowId: workerWindowId, tabId: workerTabId });
            });
        }
    });
}