// content_script.js -- VERSIONE CORRETTA: Ripristinato lo scorrimento del carosello Pinterest, mantenendo i fix.

if (typeof window.captureScriptInjected === 'undefined') {
  window.captureScriptInjected = true;

  function sendMessageAsync(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          return reject(new Error(chrome.runtime.lastError.message));
        }
        resolve(response);
      });
    });
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function getMetaCategory() {
    try {
      const menuButton = document.querySelector('div[role="button"][aria-haspopup="menu"][aria-expanded="false"]');
      if (menuButton) {
        const categoryElement = menuButton.querySelector('span > div > div');
        if (categoryElement && categoryElement.textContent) {
          const category = categoryElement.textContent.trim();
          console.log(`Categoria Meta trovata: "${category}"`);
          return category;
        }
      }
    } catch (e) {
      console.warn("Errore durante la ricerca della categoria Meta:", e);
    }
    return null;
  }

  async function waitForPinterestImage(timeout = 7000) {
      console.log("Pinterest: In attesa che l'immagine principale del Pin sia caricata...");
      const startTime = Date.now();
      while (Date.now() - startTime < timeout) {
          const mainImage = document.querySelector('div[data-test-id="pin-closeup-image"] img, div[data-test-id="pin-visual-wrapper"] img');
          if (mainImage && mainImage.complete && mainImage.naturalHeight > 0) {
              console.log("Pinterest: Immagine principale trovata e caricata.");
              await wait(500);
              return true;
          }
          await wait(250);
      }
      console.warn("Pinterest: Timeout. L'immagine principale del Pin non è stata caricata in tempo.");
      return false;
  }

  async function captureCarouselByScrolling(options = {}) {
    console.log("Avvio cattura carosello specifica per Pinterest (basata su scroll)...");

    try {
        const clickableElements = document.querySelectorAll('div[role="button"]');
        let foundButton = null;
        for (const btn of clickableElements) {
            const buttonText = (btn.textContent || "").replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
            if (buttonText === "... altro" || buttonText === "... more") {
                foundButton = btn;
                break;
            }
        }
        if (foundButton) {
            console.log('Trovato pulsante "... altro", cliccando...');
            foundButton.click();
            await wait(1500);
        } else {
            console.log('Nessun pulsante "... altro" trovato.');
        }
    } catch (e) {
        console.warn("Errore durante il click su '... altro':", e);
    }

    // --- FIX: Ripristinato il selettore originale e corretto per il contenitore del carosello ---
    const carouselContainer = document.querySelector('ul.carousel--mode-single');

    if (!carouselContainer) {
        console.log("Nessun contenitore carosello (ul.carousel--mode-single) trovato. Fallback a cattura singola.");
        await waitForPinterestImage();
        return captureVisibleArea(options);
    }

    const capturedChunks = [];
    // --- FIX: Il calcolo della larghezza deve basarsi sulla larghezza del contenitore stesso, non del figlio ---
    const slideWidth = carouselContainer.offsetWidth;
    let currentScrollPosition = 0;

    for (let i = 0; i < options.maxCarouselSlides; i++) {
        console.log(`Catturo slide ${i + 1} (Pinterest)...`);
        carouselContainer.scrollLeft = currentScrollPosition;
        
        await waitForPinterestImage();

        try {
            const response = await sendMessageAsync({ action: 'captureChunk' });
            if (response && response.dataUrl) {
                capturedChunks.push({ dataUrl: response.dataUrl, category: null });
            } else {
                throw new Error("Pezzo di screenshot non ricevuto.");
            }
        } catch (error) {
            console.error("Errore durante la cattura della slide:", error);
            break;
        }

        const nextScrollPosition = currentScrollPosition + slideWidth;
        // --- FIX: Controllo di fine corsa più preciso ---
        if (nextScrollPosition >= carouselContainer.scrollWidth - 10) {
            console.log("Raggiunta la fine del carosello di Pinterest.");
            break;
        }
        currentScrollPosition = nextScrollPosition;
        await wait(options.carouselSwipeDelay || 1000);
    }

    return capturedChunks.length > 0 ? capturedChunks : captureVisibleArea(options);
  }

  async function findCarouselButton() {
    const nextButtonSelectors = [
        'div[aria-label="Next photo"]', 'div[aria-label="Foto successiva"]',
        'div[aria-label="Vedi allegato successivo"]', 'div[aria-label="See next attachment"]',
        'button[aria-label="Avanti"]', 'button[aria-label="Next"]',
        'div[role="button"][aria-label="Avanti"]', 'div[role="button"][aria-label="Next"]',
        'button[aria-label="Successivo"]', 'div[role="button"][aria-label="Successivo"]',
        'button._af_g._al5g', 'button[data-test-id="UnauthBestInShow-carousel-next-btn"]',
        'button[aria-label="Carousel next"]', 'button[data-e2e="arrow-right"]'
    ];
    const buttonTexts = ["Formato pubblicitario successivo", "Next ad format"];

    for (let attempt = 0; attempt < 10; attempt++) {
        for (const selector of nextButtonSelectors) {
            const button = document.querySelector(selector);
            if (button && button.offsetParent !== null) {
                console.log(`Pulsante carosello trovato con il selettore: "${selector}"`);
                return button;
            }
        }
        const potentialButtons = document.querySelectorAll('div[role="button"]');
        for (const btn of potentialButtons) {
            if (btn.offsetParent !== null) {
                const innerText = btn.textContent || "";
                for (const textToFind of buttonTexts) {
                    if (innerText.includes(textToFind)) {
                        console.log(`Pulsante carosello trovato con testo interno: "${textToFind}"`);
                        return btn;
                    }
                }
            }
        }
        await wait(500);
    }
    console.log("Nessun pulsante per carosello (basato su click o testo) trovato dopo 5 secondi.");
    return null;
  }

  async function captureVisibleArea(options = {}) {
    console.log("Inizio cattura area visibile con opzioni:", options);
    if (options.removePopups) {
        try {
            const selectors = '[aria-label*="lose"], [aria-label*="ccept"], [data-cookiebanner="accept_button"], div[role="dialog"] button';
            document.querySelectorAll(selectors).forEach(btn => btn.click());
        } catch (e) { console.warn("Errore chiusura popup:", e); }
    }
    await wait(options.screenshotDelay || options.initialDelay || 2000);

    const category = getMetaCategory();

    console.log("Catturo la schermata visibile...");
    try {
      const response = await sendMessageAsync({ action: 'captureChunk' });
      if (response && response.dataUrl) {
        return { dataUrl: response.dataUrl, category: category };
      } else {
        throw new Error("Screenshot non ricevuto. Dettagli: " + JSON.stringify(response));
      }
    } catch(error) {
        throw new Error("Comunicazione con il background script fallita.");
    }
  }

  async function captureCarousel(options = {}) {
    console.log("Inizio cattura carosello con opzioni:", options);
    if (options.removePopups) {
        try {
            const selectors = '[aria-label*="lose"], [aria-label*="ccept"], [data-cookiebanner="accept_button"], div[role="dialog"] button';
            document.querySelectorAll(selectors).forEach(btn => btn.click());
        } catch (e) { console.warn("Errore chiusura popup:", e); }
    }
    await wait(options.initialDelay || 3000);

    if (window.location.hostname.includes('pinterest.com')) {
        console.log("Rilevato Pinterest: avvio la cattura basata sullo SCROLL.");
        return captureCarouselByScrolling(options);
    } else {
        console.log("Sito non-Pinterest: avvio la cattura basata sul CLICK o sul TESTO del pulsante.");
        const nextButton = await findCarouselButton();
        if (!nextButton) {
            console.log("Nessun carosello trovato, procedo con screenshot singolo.");
            return captureVisibleArea(options);
        }

        const capturedChunks = [];
        for (let i = 0; i < options.maxCarouselSlides; i++) {
            console.log(`Catturo slide ${i + 1}...`);
            await wait(Math.min(options.screenshotDelay || 500, 1000));
            const category = getMetaCategory();
            try {
                const response = await sendMessageAsync({ action: 'captureChunk' });
                if (response && response.dataUrl) {
                    capturedChunks.push({ dataUrl: response.dataUrl, category: category });
                } else {
                    throw new Error("Pezzo di screenshot non ricevuto.");
                }
            } catch (error) {
                console.error("Errore durante la cattura della slide:", error);
                break;
            }

            function isLastMetaSlideFound() {
                const allDivs = document.querySelectorAll('div');
                const regex = /(\d+)\s+di\s+(\d+)/;
                for (const div of allDivs) {
                    if (div.offsetParent === null) continue;
                    const text = div.textContent || '';
                    if (text.includes(' di ')) {
                        const match = text.match(regex);
                        if (match) {
                            const current = parseInt(match[1], 10);
                            const total = parseInt(match[2], 10);
                            if (current > 0 && current === total) {
                                console.log(`Paginazione Meta Trovata: ${current} di ${total}. È l'ultima slide.`);
                                return true;
                            }
                        }
                    }
                }
                return false;
            }

            let stopCarousel = false;
            if (window.location.hostname.includes('meta.com') || window.location.hostname.includes('facebook.com')) {
                if (isLastMetaSlideFound()) {
                    stopCarousel = true;
                }
            }
            if (stopCarousel) {
                console.log("Raggiunta l'ultima slide di Meta. La cattura del carosello termina qui.");
                break;
            }

            const currentNextButton = await findCarouselButton();
            const isButtonVisible = currentNextButton && currentNextButton.offsetParent !== null && !currentNextButton.disabled;
            if (i < options.maxCarouselSlides - 1 && isButtonVisible) {
                currentNextButton.click();
                await wait(options.carouselSwipeDelay || 1000);
            } else {
                console.log("Fine del carosello (limite slide o pulsante non visibile).");
                break;
            }
        }
        return capturedChunks.length > 0 ? capturedChunks : captureVisibleArea(options);
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'startFullPageCapture') {
      let captureFunction = message.options.captureCarousel ? captureCarousel : captureVisibleArea;
      captureFunction(message.options)
        .then(dataUrlOrUrls => {
          sendResponse({ status: 'success', dataUrl: dataUrlOrUrls });
        })
        .catch(error => {
          console.error("Errore finale nella cattura:", error);
          sendResponse({ status: 'error', message: error.message });
        });
      return true;
    }
  });
}